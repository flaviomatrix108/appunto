// Menu del tasto destro nell'editor: appunti, trasformazioni del testo, tabelle e immagini.
// Funziona con entrambi gli editor, che implementano EditTarget.

import { openMenu, type MenuEntry } from "./menu";
import { isMac, platform } from "./platform";
import type { FormatTarget } from "./toolbar";
import { getLang, t } from "./i18n";

/** Trasforma un pezzo di testo; `prev` è il carattere che lo precede ("" a inizio documento). */
export type TextTransform = (text: string, prev: string) => string;

export interface EditTarget extends FormatTarget {
  hasSelection(): boolean;
  selectedText(): string;
  inTable(): boolean;
  transformSelection(fn: TextTransform): void;
  replaceSelectionWithMarkdown(md: string): void;
  insertImage(src: string, alt: string): void;
  selectAtPoint(x: number, y: number): void;
  caretRect(): DOMRect | null;
  /** Il comando che si sta scrivendo dopo "/", se c'è. */
  slashQuery(): { from: number; to: number; query: string; rect: DOMRect } | null;
  deleteText(from: number, to: number): void;
}

const mod = isMac ? "⌘" : "Ctrl+";

// ------------------------------------------------------------------ trasformazioni

const upper: TextTransform = (s) => s.toLocaleUpperCase(getLang());
const lower: TextTransform = (s) => s.toLocaleLowerCase(getLang());
const isWordChar = (c: string) => /[\p{L}\p{N}]/u.test(c);
const capitalize: TextTransform = (text, prev) => {
  let out = "";
  let before = prev;
  for (const ch of text) {
    out += isWordChar(before) ? ch.toLocaleLowerCase(getLang()) : ch.toLocaleUpperCase(getLang());
    before = ch;
  }
  return out;
};

// ------------------------------------------------------------------ testo → tabella

const SEPARATORS = ["\t", "|", ";", ","];

/**
 * Trasforma righe di testo in una tabella Markdown. Le colonne si ricavano dal primo
 * separatore presente in tutte le righe (tabulazione, |, ; oppure ,); la prima riga fa da intestazione.
 */
export function textToTable(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sep = lines.length ? SEPARATORS.find((s) => lines.every((l) => l.includes(s))) : undefined;
  let rows = lines.map((l) => {
    if (!sep) return [l];
    const cells = l.split(sep).map((c) => c.trim());
    if (sep === "|") {
      if (cells[0] === "") cells.shift();
      if (cells[cells.length - 1] === "") cells.pop();
    }
    return cells;
  });
  // Righe di separazione già presenti (|---|---|) vanno scartate.
  rows = rows.filter((r) => !r.every((c) => /^:?-{3,}:?$/.test(c)));
  if (!rows.length) rows = [[1, 2, 3].map((n) => t("table.column", { n }))];
  const cols = Math.max(...rows.map((r) => r.length));
  if (rows.length === 1) rows.push(Array(cols).fill(""));
  const fmt = (r: string[]) =>
    `| ${Array.from({ length: cols }, (_, i) => (r[i] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`;
  return [fmt(rows[0]), `| ${Array(cols).fill("---").join(" | ")} |`, ...rows.slice(1).map(fmt)].join("\n") + "\n";
}

// ------------------------------------------------------------------ appunti

// Il sistema ci restituisce solo il testo degli appunti: se è quello copiato da qui,
// lo incolliamo con la sua formattazione (es. una lista resta una lista).
let lastCopy = { text: "", html: "" };
const sameText = (s: string) => s.replace(/\r\n?/g, "\n").trim();
for (const type of ["copy", "cut"] as const) {
  document.addEventListener(type, (e) => {
    lastCopy = { text: e.clipboardData?.getData("text/plain") ?? "", html: e.clipboardData?.getData("text/html") ?? "" };
  });
}

function copyOrCut(target: EditTarget, kind: "copy" | "cut") {
  target.focus();
  document.execCommand(kind);
}

async function paste(target: EditTarget) {
  let text = "";
  try {
    text = (await platform.readClipboard()) ?? "";
  } catch {
    return;
  }
  if (!text) return;
  target.focus();
  // Un evento "incolla" vero e proprio: così l'editor si comporta esattamente come con ⌘V.
  const el = document.activeElement as HTMLElement | null;
  try {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    if (lastCopy.html && sameText(text) === sameText(lastCopy.text)) data.setData("text/html", lastCopy.html);
    const ev = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    el?.dispatchEvent(ev);
    if (ev.defaultPrevented) return;
  } catch {}
  document.execCommand("insertText", false, text);
}

// ------------------------------------------------------------------ immagine

export async function insertImage(target: EditTarget) {
  const src = await platform.pickImage();
  if (!src) return target.focus();
  const name = src.startsWith("data:") ? "" : decodeURI(src.split("/").pop() ?? "");
  target.insertImage(src, name.replace(/\.[^.]+$/, ""));
}

// ------------------------------------------------------------------ menu

function entries(target: EditTarget): MenuEntry[] {
  const tg = target;
  const sel = tg.hasSelection();
  return [
    { label: t("ctx.cut"), icon: "cut", keys: `${mod}X`, disabled: !sel, action: () => copyOrCut(tg, "cut") },
    { label: t("ctx.copy"), icon: "copy", keys: `${mod}C`, disabled: !sel, action: () => copyOrCut(tg, "copy") },
    { label: t("ctx.paste"), icon: "paste", keys: `${mod}V`, action: () => paste(tg) },
    "sep",
    {
      label: t("ctx.transform"),
      icon: "textCase",
      disabled: !sel,
      submenu: [
        { label: t("ctx.upper"), action: () => tg.transformSelection(upper) },
        { label: t("ctx.lower"), action: () => tg.transformSelection(lower) },
        { label: t("ctx.capitalize"), action: () => tg.transformSelection(capitalize) },
      ],
    },
    "sep",
    {
      label: t("ctx.makeTable"),
      icon: "table",
      disabled: tg.inTable(),
      action: () => (sel ? tg.replaceSelectionWithMarkdown(textToTable(tg.selectedText())) : tg.run("table")),
    },
    { label: t("ctx.insertImage"), icon: "image", action: () => insertImage(tg) },
  ];
}

/**
 * Sostituisce il menu del tasto destro di sistema dentro `area`. Prima seleziona la parola
 * sotto il puntatore (come fa macOS), così compare anche la barra di formattazione.
 */
export function setupContextMenu(
  area: HTMLElement,
  getTarget: () => EditTarget,
  /** Mostra la barra di formattazione; restituisce dove si trova, per non coprirla. */
  showToolbar: (t: EditTarget) => DOMRect | null,
) {
  area.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const t = getTarget();
    t.selectAtPoint(e.clientX, e.clientY);
    const bar = showToolbar(t);
    let y = e.clientY;
    if (bar && bar.bottom > y && bar.top < y + 60) y = bar.bottom + 4; // la barra è sotto il testo: il menu va più in basso
    openMenu(entries(t), { x: e.clientX, y });
  });
}
