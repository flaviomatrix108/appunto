// Menu dei comandi: scrivendo "/" a inizio riga o dopo uno spazio compare l'elenco di
// stili e blocchi; continuando a scrivere si filtra ("/tit", "/elenco"...).
// Frecce per scegliere, Invio o Tab per applicare, Esc per chiudere.

import { icons, type IconName } from "./icons";
import { insertImage, type EditTarget } from "./context-menu";
import type { Cmd } from "./toolbar";

interface Command {
  cmd: Cmd;
  label: string;
  icon: IconName;
  /** Altre parole con cui trovarlo. */
  alias: string;
}

const COMMANDS: Command[] = [
  { cmd: "h1", label: "Titolo 1", icon: "h1", alias: "h1 heading intestazione" },
  { cmd: "h2", label: "Titolo 2", icon: "h2", alias: "h2 heading sottotitolo" },
  { cmd: "h3", label: "Titolo 3", icon: "h3", alias: "h3 heading" },
  { cmd: "paragraph", label: "Testo", icon: "paragraph", alias: "paragrafo normale p" },
  { cmd: "bold", label: "Grassetto", icon: "bold", alias: "bold b neretto" },
  { cmd: "italic", label: "Corsivo", icon: "italic", alias: "italic i" },
  { cmd: "strike", label: "Barrato", icon: "strike", alias: "strike strikethrough" },
  { cmd: "bulletList", label: "Elenco puntato", icon: "bulletList", alias: "lista punti bullet ul" },
  { cmd: "orderedList", label: "Elenco numerato", icon: "orderedList", alias: "lista numeri ol" },
  { cmd: "taskList", label: "Lista di controllo", icon: "taskList", alias: "checkbox todo cose da fare task" },
  { cmd: "quote", label: "Citazione", icon: "quote", alias: "quote blockquote" },
  { cmd: "codeBlock", label: "Blocco di codice", icon: "codeBlock", alias: "code codice" },
  { cmd: "table", label: "Tabella", icon: "table", alias: "table griglia" },
  { cmd: "image", label: "Immagine", icon: "image", alias: "image img foto" },
  { cmd: "divider", label: "Linea divisoria", icon: "divider", alias: "divider hr separatore riga" },
];

const norm = (s: string) => s.toLocaleLowerCase("it").normalize("NFD").replace(/\p{M}/gu, "");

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
    this.list = COMMANDS.filter((c) => !query || norm(`${c.label} ${c.alias}`).split(/\s+/).some((w) => w.startsWith(query)) || norm(c.label).includes(query));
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
        row.innerHTML = `${icons[c.icon]}<span>${c.label}</span>`;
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
