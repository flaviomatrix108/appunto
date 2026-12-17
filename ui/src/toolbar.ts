// Barra di formattazione flottante: compare sopra il testo selezionato.
// Funziona sia con l'editor "testo formattato" sia con quello "codice":
// entrambi implementano l'interfaccia FormatTarget.

import { icons, type IconName } from "./icons";
import { isMac } from "./platform";
import { isAnchoredMenuOpen } from "./menu";
import { onLangChange, t, type Key } from "./i18n";

export type Cmd =
  | "bold" | "italic" | "underline" | "strike" | "code" | "link"
  | "paragraph" | "h1" | "h2" | "h3"
  | "bulletList" | "orderedList" | "taskList"
  | "quote" | "codeBlock" | "table" | "divider" | "image" | "clear";

export interface FormatTarget {
  run(cmd: Cmd, arg?: string): void;
  isActive(cmd: Cmd): boolean;
  /** Link già presente nella selezione (per modificarlo). */
  currentLink(): string;
  /** Rettangolo della selezione in coordinate finestra, o null se vuota. */
  selectionRect(): DOMRect | null;
  hasFocus(): boolean;
  focus(): void;
}

const mod = isMac ? "⌘" : "Ctrl+";
const shift = isMac ? "⇧" : "Shift+";
const alt = isMac ? "⌥" : "Alt+";

interface Item {
  cmd: Cmd;
  icon: IconName;
  /** Chiave di traduzione del nome. */
  label: Key;
  keys?: string;
}

const BLOCKS: Item[] = [
  { cmd: "h1", icon: "h1", label: "fmt.h1", keys: `${mod}${alt}1` },
  { cmd: "h2", icon: "h2", label: "fmt.h2", keys: `${mod}${alt}2` },
  { cmd: "h3", icon: "h3", label: "fmt.h3", keys: `${mod}${alt}3` },
  { cmd: "paragraph", icon: "paragraph", label: "fmt.paragraph", keys: `${mod}${alt}0` },
];

const INLINE: Item[] = [
  { cmd: "bold", icon: "bold", label: "fmt.bold", keys: `${mod}B` },
  { cmd: "italic", icon: "italic", label: "fmt.italic", keys: `${mod}I` },
  { cmd: "strike", icon: "strike", label: "fmt.strike", keys: `${mod}${shift}X` },
  { cmd: "code", icon: "code", label: "fmt.code", keys: `${mod}E` },
  { cmd: "link", icon: "link", label: "fmt.link", keys: `${mod}K` },
];

const LISTS: Item[] = [
  { cmd: "bulletList", icon: "bulletList", label: "fmt.bulletList", keys: `${mod}${shift}8` },
  { cmd: "orderedList", icon: "orderedList", label: "fmt.orderedList", keys: `${mod}${shift}7` },
  { cmd: "taskList", icon: "taskList", label: "fmt.taskList", keys: `${mod}${shift}9` },
];

const MORE: (Item | "sep")[] = [
  { cmd: "underline", icon: "underline", label: "fmt.underline", keys: `${mod}U` },
  { cmd: "quote", icon: "quote", label: "fmt.quote", keys: `${mod}${shift}B` },
  { cmd: "codeBlock", icon: "codeBlock", label: "fmt.codeBlock", keys: `${mod}${alt}C` },
  "sep",
  { cmd: "table", icon: "table", label: "fmt.table" },
  { cmd: "image", icon: "image", label: "fmt.image" },
  { cmd: "divider", icon: "divider", label: "fmt.divider" },
  "sep",
  { cmd: "clear", icon: "eraser", label: "fmt.clear" },
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export class Toolbar {
  private root = el("div", "toolbar");
  private bar = el("div", "toolbar-row");
  private linkRow = el("div", "toolbar-row link-row");
  private linkInput = el("input", "link-input");
  private tooltip = el("div", "tooltip");
  private menu: HTMLElement | null = null;
  private buttons = new Map<Cmd, HTMLButtonElement>();
  private blockLabel = el("span", "block-label");
  private target: FormatTarget | null = null;
  private dragging = false;
  private linkMode: "link" | "image" | null = null;
  private visible = false;
  private pinned: DOMRect | null = null;

  constructor() {
    this.root.setAttribute("role", "toolbar");
    this.buildBar();
    this.buildLinkRow();
    this.root.append(this.bar, this.linkRow);
    this.linkInput.type = "url";
    this.linkInput.spellcheck = false;
    this.linkInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.applyLink();
      }
    });
    onLangChange(() => {
      this.hide();
      this.buildBar();
      this.buildLinkRow();
    });
    document.body.append(this.root, this.tooltip);

    // Cliccare sulla barra non deve togliere la selezione dall'editor.
    this.root.addEventListener("mousedown", (e) => {
      if (e.target !== this.linkInput) e.preventDefault();
    });
    window.addEventListener("pointerup", () => {
      if (this.dragging) {
        this.dragging = false;
        requestAnimationFrame(() => this.update());
      }
    });
    window.addEventListener("resize", () => this.update());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && (this.menu || this.linkMode)) {
        e.preventDefault();
        this.closeMenu();
        this.exitLinkMode(true);
      }
    });
    document.addEventListener("mousedown", (e) => {
      if (this.menu && !this.menu.contains(e.target as Node) && !this.root.contains(e.target as Node)) this.closeMenu();
    });
  }

  private hosts = new WeakSet<HTMLElement>();

  attach(target: FormatTarget, host: HTMLElement) {
    this.target = target;
    if (this.hosts.has(host)) return;
    this.hosts.add(host);
    host.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.hide();
    });
    host.addEventListener("scroll", () => this.update(), { passive: true });
    host.addEventListener("keydown", () => {
      if (this.pinned) this.hide();
    });
  }

  /** Va chiamata a ogni cambio di selezione o di contenuto. */
  update() {
    const t = this.target;
    if (!t || this.dragging) return;
    if (isAnchoredMenuOpen()) return this.hide(); // il menu File ha la precedenza
    const focusInside = this.root.contains(document.activeElement) || (this.menu?.contains(document.activeElement) ?? false);
    const rect = t.selectionRect() ?? (t.hasFocus() ? this.pinned : null);
    if (!rect || (!t.hasFocus() && !focusInside)) {
      if (!focusInside) this.hide();
      return;
    }
    this.refreshState();
    this.show(rect);
  }

  rect(): DOMRect | null {
    return this.visible ? this.root.getBoundingClientRect() : null;
  }

  /** Mostra la barra anche senza selezione (tasto destro su uno spazio vuoto). */
  pin(rect: DOMRect) {
    this.pinned = rect;
    this.refreshState();
    this.show(rect);
  }

  hide() {
    this.pinned = null;
    if (!this.visible) return;
    this.visible = false;
    this.root.classList.remove("visible");
    this.hideTooltip();
    this.closeMenu();
    this.exitLinkMode(false);
  }

  // ---------------------------------------------------------------- costruzione

  private button(item: Item, extraCls = ""): HTMLButtonElement {
    const b = el("button", `tb-btn ${extraCls}`, icons[item.icon]);
    b.type = "button";
    b.setAttribute("aria-label", t(item.label));
    b.dataset.tip = t(item.label);
    if (item.keys) b.dataset.keys = item.keys;
    this.withTooltip(b);
    return b;
  }

  private withTooltip(b: HTMLElement) {
    b.addEventListener("mouseenter", () => this.showTooltip(b));
    b.addEventListener("mouseleave", () => this.hideTooltip());
  }

  private buildBar() {
    this.root.setAttribute("aria-label", t("fmt.toolbar"));
    this.buttons.clear();
    this.bar.replaceChildren();
    // Stile del blocco (Testo / Titoli) a tendina
    const blockBtn = el("button", "tb-btn tb-select");
    blockBtn.type = "button";
    blockBtn.dataset.tip = t("fmt.blockStyle");
    blockBtn.append(this.blockLabel, el("span", "chev", icons.chevronDown));
    this.withTooltip(blockBtn);
    blockBtn.addEventListener("click", () => this.openMenu(blockBtn, BLOCKS));

    const group = (items: Item[]) => {
      const g = el("div", "tb-group");
      for (const it of items) {
        const b = this.button(it);
        b.addEventListener("click", () => this.exec(it.cmd));
        this.buttons.set(it.cmd, b);
        g.append(b);
      }
      return g;
    };

    const moreBtn = this.button({ cmd: "clear", icon: "more", label: "fmt.more" }, "tb-more");
    moreBtn.addEventListener("click", () => this.openMenu(moreBtn, MORE));

    this.bar.append(blockBtn, el("div", "tb-sep"), group(INLINE), el("div", "tb-sep"), group(LISTS), el("div", "tb-sep"), moreBtn);
  }

  private buildLinkRow() {
    const icon = el("span", "link-icon", icons.link);
    const ok = this.button({ cmd: "link", icon: "check", label: "fmt.apply" }, "tb-small");
    ok.addEventListener("click", () => this.applyLink());
    const remove = this.button({ cmd: "link", icon: "trash", label: "fmt.removeLink" }, "tb-small link-remove");
    remove.addEventListener("click", () => {
      this.target?.run("link", "");
      this.exitLinkMode(true);
    });
    this.linkRow.replaceChildren(icon, this.linkInput, ok, remove);
  }

  // ---------------------------------------------------------------- stato

  private refreshState() {
    const target = this.target!;
    for (const [cmd, b] of this.buttons) b.classList.toggle("active", target.isActive(cmd));
    // "Testo" è l'impostazione predefinita, anche se nell'elenco viene dopo i titoli.
    const block = BLOCKS.find((b) => b.cmd !== "paragraph" && target.isActive(b.cmd)) ?? BLOCKS.find((b) => b.cmd === "paragraph")!;
    this.blockLabel.textContent = t(block.label);
  }

  private exec(cmd: Cmd) {
    this.closeMenu();
    if (cmd === "link" || cmd === "image") return this.enterLinkMode(cmd);
    this.target?.run(cmd);
    this.target?.focus();
    requestAnimationFrame(() => this.update());
  }

  private enterLinkMode(kind: "link" | "image") {
    this.linkMode = kind;
    this.root.classList.add("linking");
    this.linkInput.placeholder = t(kind === "link" ? "fmt.linkPlaceholder" : "fmt.imagePlaceholder");
    this.linkInput.value = kind === "link" ? this.target?.currentLink() ?? "" : "";
    this.linkRow.querySelector<HTMLElement>(".link-remove")!.hidden = kind !== "link" || !this.linkInput.value;
    this.hideTooltip();
    requestAnimationFrame(() => {
      this.linkInput.focus();
      this.linkInput.select();
    });
  }

  private exitLinkMode(refocus: boolean) {
    if (!this.linkMode) return;
    this.linkMode = null;
    this.root.classList.remove("linking");
    if (refocus) this.target?.focus();
  }

  private applyLink() {
    let url = this.linkInput.value.trim();
    const kind = this.linkMode;
    if (url && kind === "link" && !/^([a-z][a-z0-9+.-]*:|#|\/|\.)/i.test(url)) {
      url = url.includes("@") && !url.includes("/") ? `mailto:${url}` : `https://${url}`;
    }
    this.exitLinkMode(true);
    if (kind) this.target?.run(kind, url);
    requestAnimationFrame(() => this.update());
  }

  // ---------------------------------------------------------------- tendine

  private openMenu(anchor: HTMLElement, items: (Item | "sep")[]) {
    if (this.menu?.dataset.anchor === anchor.dataset.tip) return this.closeMenu();
    this.closeMenu();
    this.hideTooltip();
    const m = el("div", "menu");
    m.dataset.anchor = anchor.dataset.tip;
    m.setAttribute("role", "menu");
    for (const it of items) {
      if (it === "sep") {
        m.append(el("div", "menu-sep"));
        continue;
      }
      const row = el("button", "menu-item", `${icons[it.icon]}<span>${t(it.label)}</span>`);
      row.type = "button";
      row.setAttribute("role", "menuitem");
      if (it.keys) row.append(el("kbd", "", it.keys));
      if (this.target?.isActive(it.cmd)) row.classList.add("active");
      row.addEventListener("mousedown", (e) => e.preventDefault());
      row.addEventListener("click", () => this.exec(it.cmd));
      m.append(row);
    }
    document.body.append(m);
    anchor.classList.add("open");
    const a = anchor.getBoundingClientRect();
    const r = m.getBoundingClientRect();
    let left = Math.min(Math.max(8, a.left), innerWidth - r.width - 8);
    let top = a.bottom + 8;
    if (top + r.height > innerHeight - 8) top = a.top - r.height - 8;
    m.style.left = `${left}px`;
    m.style.top = `${top}px`;
    requestAnimationFrame(() => m.classList.add("visible"));
    this.menu = m;
  }

  private closeMenu() {
    if (!this.menu) return;
    this.root.querySelectorAll(".open").forEach((b) => b.classList.remove("open"));
    this.menu.remove();
    this.menu = null;
  }

  // ---------------------------------------------------------------- posizione

  private show(rect: DOMRect) {
    const r = this.root;
    r.classList.add("visible");
    this.visible = true;
    const w = r.offsetWidth;
    const h = r.offsetHeight;
    const top0 = 52; // sotto la barra del titolo
    let top = rect.top - h - 12;
    let below = false;
    if (top < top0) {
      top = rect.bottom + 12;
      below = true;
    }
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - w / 2), innerWidth - w - 12);
    r.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    r.classList.toggle("below", below);
  }

  private showTooltip(b: HTMLElement) {
    if (this.menu || this.linkMode) return;
    const t = this.tooltip;
    t.innerHTML = `<span>${b.dataset.tip}</span>${b.dataset.keys ? `<kbd>${b.dataset.keys}</kbd>` : ""}`;
    t.classList.add("visible");
    const a = b.getBoundingClientRect();
    const tb = this.root.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    let top = tb.top - r.height - 8;
    if (top < 8) top = tb.bottom + 8;
    const left = Math.min(Math.max(8, a.left + a.width / 2 - r.width / 2), innerWidth - r.width - 8);
    t.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  private hideTooltip() {
    this.tooltip.classList.remove("visible");
  }
}
