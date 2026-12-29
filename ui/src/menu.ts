// Menu a comparsa: lo usano il menu File (in alto a sinistra) e il menu del tasto destro.
// Supporta separatori, voci disattivate, scorciatoie e un livello di sottomenu.

import { icons, type IconName } from "./icons";

export type MenuEntry =
  | "sep"
  | {
      label: string;
      /** Suggerimento al passaggio del mouse. */
      title?: string;
      icon?: IconName;
      keys?: string;
      /** Voce accesa/spenta: mostra un segno di spunta a destra. */
      checked?: boolean;
      disabled?: boolean;
      action?: () => void;
      submenu?: MenuEntry[];
    };

type Where = { x: number; y: number } | HTMLElement;

let current: PopupMenu | null = null;

/** Apre un menu (chiudendo quello eventualmente aperto). */
export function openMenu(entries: MenuEntry[], where: Where, onClose?: () => void) {
  current?.close();
  current = new PopupMenu(entries, where, onClose);
  return current;
}

export function closeMenu() {
  current?.close();
}

export function isMenuOpen() {
  return current !== null;
}

/** Un menu aperto da un pulsante (es. File): la barra di formattazione resta nascosta. */
export function isAnchoredMenuOpen() {
  return current?.anchor != null;
}

class PopupMenu {
  private root: HTMLElement;
  private sub: HTMLElement | null = null;
  private subOwner: HTMLElement | null = null;
  private subTimer = 0;
  private cleanup: (() => void)[] = [];

  constructor(entries: MenuEntry[], private where: Where, private onClose?: () => void) {
    this.root = this.build(entries, 0);
    document.body.append(this.root);
    this.place(this.root, where);
    if (where instanceof HTMLElement) where.classList.add("active");

    const outside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (this.root.contains(t) || this.sub?.contains(t)) return;
      if (where instanceof HTMLElement && where.contains(t)) return; // il pulsante gestisce da sé l'apri/chiudi
      this.close();
    };
    const key = (e: KeyboardEvent) => this.onKey(e);
    const away = () => this.close();
    document.addEventListener("mousedown", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("blur", away);
    window.addEventListener("resize", away);
    document.addEventListener("scroll", away, true);
    this.cleanup.push(() => {
      document.removeEventListener("mousedown", outside, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", away);
      window.removeEventListener("resize", away);
      document.removeEventListener("scroll", away, true);
    });
  }

  get anchor() {
    return this.where instanceof HTMLElement ? this.where : null;
  }

  close() {
    if (current !== this) return;
    current = null;
    clearTimeout(this.subTimer);
    this.cleanup.forEach((f) => f());
    this.root.remove();
    this.sub?.remove();
    this.anchor?.classList.remove("active");
    this.onClose?.();
  }

  // ---------------------------------------------------------------- costruzione

  private build(entries: MenuEntry[], level: number) {
    const m = document.createElement("div");
    m.className = "menu popup";
    m.setAttribute("role", "menu");
    const withIcons = entries.some((e) => e !== "sep" && e.icon);
    for (const e of entries) {
      if (e === "sep") {
        const s = document.createElement("div");
        s.className = "menu-sep";
        m.append(s);
        continue;
      }
      const row = document.createElement("button");
      row.type = "button";
      row.className = "menu-item";
      row.setAttribute("role", "menuitem");
      row.disabled = !!e.disabled;
      if (withIcons) row.insertAdjacentHTML("beforeend", e.icon ? icons[e.icon] : `<i class="menu-icon-space"></i>`);
      const label = document.createElement("span");
      label.textContent = e.label;
      if (e.title) row.title = e.title;
      row.append(label);
      if (e.checked !== undefined) {
        row.setAttribute("role", "menuitemcheckbox");
        row.setAttribute("aria-checked", String(e.checked));
        row.insertAdjacentHTML("beforeend", `<span class="menu-check">${e.checked ? icons.tick : ""}</span>`);
      }
      if (e.keys) {
        const k = document.createElement("kbd");
        k.textContent = e.keys;
        row.append(k);
      }
      if (e.submenu) {
        row.classList.add("has-sub");
        row.setAttribute("aria-haspopup", "menu");
        row.insertAdjacentHTML("beforeend", `<span class="menu-chev">${icons.chevronRight}</span>`);
      }

      // Il clic non deve togliere il focus (né la selezione) all'editor.
      row.addEventListener("mousedown", (ev) => ev.preventDefault());
      row.addEventListener("mouseenter", () => {
        if (level > 0) return;
        clearTimeout(this.subTimer);
        if (e.submenu && !e.disabled) this.subTimer = window.setTimeout(() => this.openSub(row, e.submenu!), 80);
        else if (this.sub) this.subTimer = window.setTimeout(() => this.closeSub(), 150);
      });
      row.addEventListener("click", () => {
        if (e.disabled) return;
        if (e.submenu) return this.openSub(row, e.submenu, true);
        this.close();
        e.action?.();
      });
      m.append(row);
    }
    return m;
  }

  private openSub(owner: HTMLElement, entries: MenuEntry[], focusFirst = false) {
    if (this.subOwner === owner) {
      if (focusFirst) this.items(this.sub!)[0]?.focus();
      return;
    }
    this.closeSub();
    const s = this.build(entries, 1);
    s.classList.add("submenu");
    s.addEventListener("mouseenter", () => clearTimeout(this.subTimer));
    document.body.append(s);
    const a = owner.getBoundingClientRect();
    const r = s.getBoundingClientRect();
    let left = a.right + 2;
    if (left + r.width > innerWidth - 8) left = a.left - r.width - 2;
    const top = Math.min(a.top - 6, innerHeight - r.height - 8);
    s.style.left = `${Math.max(8, left)}px`;
    s.style.top = `${Math.max(8, top)}px`;
    requestAnimationFrame(() => s.classList.add("visible"));
    owner.classList.add("open");
    this.sub = s;
    this.subOwner = owner;
    if (focusFirst) this.items(s)[0]?.focus();
  }

  private closeSub() {
    this.sub?.remove();
    this.subOwner?.classList.remove("open");
    this.sub = null;
    this.subOwner = null;
  }

  private place(m: HTMLElement, where: Where) {
    const r = m.getBoundingClientRect();
    let left: number;
    let top: number;
    if (where instanceof HTMLElement) {
      const a = where.getBoundingClientRect();
      left = where.dataset.menuAlign === "center" ? a.left + a.width / 2 - r.width / 2 : a.left;
      top = a.bottom + 6;
    } else {
      left = where.x + 2;
      top = where.y + 2;
      if (top + r.height > innerHeight - 8) top = where.y - r.height - 2;
    }
    left = Math.min(Math.max(8, left), innerWidth - r.width - 8);
    top = Math.min(Math.max(8, top), innerHeight - r.height - 8);
    m.style.left = `${left}px`;
    m.style.top = `${top}px`;
    requestAnimationFrame(() => m.classList.add("visible"));
  }

  // ---------------------------------------------------------------- tastiera

  private items(m: HTMLElement) {
    return [...m.querySelectorAll<HTMLButtonElement>(".menu-item:not(:disabled)")];
  }

  private onKey(e: KeyboardEvent) {
    const inSub = !!this.sub && this.sub.contains(document.activeElement);
    const m = inSub ? this.sub! : this.root;
    const list = this.items(m);
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case "Escape":
        stop();
        if (inSub) {
          this.subOwner?.focus();
          this.closeSub();
        } else this.close();
        break;
      case "ArrowDown":
        stop();
        list[(i + 1) % list.length]?.focus();
        break;
      case "ArrowUp":
        stop();
        list[(i - 1 + list.length) % list.length]?.focus();
        break;
      case "ArrowRight":
        if (!inSub && document.activeElement?.classList.contains("has-sub")) {
          stop();
          (document.activeElement as HTMLElement).click();
        }
        break;
      case "ArrowLeft":
        if (inSub) {
          stop();
          this.subOwner?.focus();
          this.closeSub();
        }
        break;
      case "Enter":
        stop();
        if (i >= 0) list[i].click();
        else this.close();
        break;
      case " ":
        if (i >= 0) {
          stop();
          list[i].click();
        }
        break;
      default:
        // Le altre scorciatoie (es. ⌘C) chiudono il menu e proseguono normalmente.
        if (e.metaKey || e.ctrlKey) this.close();
    }
  }
}
