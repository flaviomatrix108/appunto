// Menu dei comandi: scrivendo "/" a inizio riga o dopo uno spazio compare l'elenco di
// stili e blocchi; continuando a scrivere si filtra ("/tit", "/elenco"...).
// Frecce per scegliere, Invio o Tab per applicare, Esc per chiudere.

import { icons, type IconName } from "./icons";
import { insertImage, type EditTarget } from "./context-menu";
import type { Cmd } from "./toolbar";
import { getLang, t, type Key } from "./i18n";

interface Command {
  cmd: Cmd;
  /** Chiave di traduzione del nome. */
  label: Key;
  icon: IconName;
  /** Altre parole con cui trovarlo, in inglese e in italiano. */
  alias: string;
}

const COMMANDS: Command[] = [
  { cmd: "h1", label: "fmt.h1", icon: "h1", alias: "h1 heading title titolo intestazione" },
  { cmd: "h2", label: "fmt.h2", icon: "h2", alias: "h2 heading subtitle titolo sottotitolo" },
  { cmd: "h3", label: "fmt.h3", icon: "h3", alias: "h3 heading titolo" },
  { cmd: "paragraph", label: "fmt.paragraph", icon: "paragraph", alias: "text paragraph normal testo paragrafo p" },
  { cmd: "bold", label: "fmt.bold", icon: "bold", alias: "bold b strong grassetto neretto" },
  { cmd: "italic", label: "fmt.italic", icon: "italic", alias: "italic i emphasis corsivo" },
  { cmd: "strike", label: "fmt.strike", icon: "strike", alias: "strike strikethrough barrato" },
  { cmd: "bulletList", label: "fmt.bulletList", icon: "bulletList", alias: "list bullet ul elenco lista punti" },
  { cmd: "orderedList", label: "fmt.orderedList", icon: "orderedList", alias: "list numbered ol elenco lista numeri" },
  { cmd: "taskList", label: "fmt.taskList", icon: "taskList", alias: "checklist checkbox todo task lista controllo cose da fare" },
  { cmd: "quote", label: "fmt.quote", icon: "quote", alias: "quote blockquote citazione" },
  { cmd: "codeBlock", label: "fmt.codeBlock", icon: "codeBlock", alias: "code block codice blocco" },
  { cmd: "table", label: "fmt.table", icon: "table", alias: "table grid tabella griglia" },
  { cmd: "image", label: "fmt.image", icon: "image", alias: "image img picture photo immagine foto" },
  { cmd: "divider", label: "fmt.divider", icon: "divider", alias: "divider hr line rule separator linea separatore riga" },
];

const norm = (s: string) => s.toLocaleLowerCase(getLang()).normalize("NFD").replace(/\p{M}/gu, "");

export class SlashMenu {
  private root = document.createElement("div");
  private open = false;
  private anchor = -1;
  private dismissedAt = -1;
  private list: Command[] = [];
  private index = 0;
  private target: EditTarget | null = null;

  constructor() {
    this.root.className = "menu popup slash";
    this.root.setAttribute("role", "listbox");
    this.root.addEventListener("mousedown", (e) => e.preventDefault()); // il focus resta nell'editor
    document.body.append(this.root);
    document.addEventListener("keydown", (e) => this.onKey(e), true);
    document.addEventListener("mousedown", (e) => {
      if (this.open && !this.root.contains(e.target as Node)) this.close();
    });
    window.addEventListener("blur", () => this.close());
  }

  get isOpen() {
    return this.open;
  }

  /** Da chiamare a ogni modifica (`typed`) e a ogni spostamento del cursore. */
  update(target: EditTarget, typed: boolean) {
    this.target = target;
    const q = target.hasFocus() ? target.slashQuery() : null;
    if (!q) {
      this.dismissedAt = -1;
      return this.close();
    }
    if (q.from === this.dismissedAt) return;
    if (!this.open) {
      // Si apre solo quando "/" è appena stato scritto, non spostandosi su testo esistente.
      if (!typed || q.query !== "") return;
      this.anchor = q.from;
    } else if (q.from !== this.anchor) {
      return this.close();
    }

    const query = norm(q.query);
    this.list = COMMANDS.filter((c) => !query || norm(`${t(c.label)} ${c.alias}`).split(/\s+/).some((w) => w.startsWith(query)) || norm(t(c.label)).includes(query));
    if (!this.list.length) {
      this.dismissedAt = q.from;
      return this.close();
    }
    // Senza filtro la scelta predefinita è "Testo", anche se viene dopo i titoli.
    if (!this.open || typed) this.index = query ? 0 : Math.max(0, this.list.findIndex((c) => c.cmd === "paragraph"));
    this.render();
    this.place(q.rect);
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove("visible");
    this.root.style.visibility = "hidden";
  }

  private render() {
    this.root.replaceChildren(
      ...this.list.map((c, i) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "menu-item";
        row.setAttribute("role", "option");
        row.classList.toggle("selected", i === this.index);
        row.innerHTML = `${icons[c.icon]}<span>${t(c.label)}</span>`;
        row.addEventListener("mouseenter", () => this.select(i));
        row.addEventListener("click", () => this.choose(i));
        return row;
      }),
    );
  }

  private place(rect: DOMRect) {
    const r = this.root;
    r.style.visibility = "hidden";
    r.classList.add("visible");
    const h = r.offsetHeight;
    const w = r.offsetWidth;
    let top = rect.bottom + 6;
    if (top + h > innerHeight - 8) top = Math.max(8, rect.top - h - 6);
    const left = Math.min(Math.max(8, rect.left - 10), innerWidth - w - 8);
    r.style.left = `${left}px`;
    r.style.top = `${top}px`;
    r.style.visibility = "";
    this.open = true;
  }

  private select(i: number) {
    this.index = i;
    [...this.root.children].forEach((c, j) => c.classList.toggle("selected", j === i));
    (this.root.children[i] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }

  private choose(i: number) {
    const t = this.target;
    const c = this.list[i];
    this.close();
    if (!t || !c) return;
    const q = t.slashQuery();
    if (q) t.deleteText(q.from, q.to);
    if (c.cmd === "image") insertImage(t);
    else t.run(c.cmd);
  }

  private onKey(e: KeyboardEvent) {
    if (!this.open) return;
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case "ArrowDown":
        stop();
        return this.select((this.index + 1) % this.list.length);
      case "ArrowUp":
        stop();
        return this.select((this.index - 1 + this.list.length) % this.list.length);
      case "Enter":
      case "Tab":
        stop();
        return this.choose(this.index);
      case "Escape":
        stop();
        this.dismissedAt = this.anchor;
        return this.close();
    }
  }
}
