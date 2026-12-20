// Editor "testo formattato": si scrive vedendo il risultato, ma il file resta Markdown.

import { Editor, mergeAttributes } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import type { Cmd, FormatTarget } from "./toolbar";
import type { EditTarget, TextTransform } from "./context-menu";
import { resolveImageSrc } from "./platform";
import { onLangChange, t } from "./i18n";
import { openTableDialog, type TableShape } from "./table-dialog";
import { TableMenu } from "./table-menu";
import type { Node as PMNode } from "@tiptap/pm/model";
import { CellSelection, isInTable, selectedRect } from "@tiptap/pm/tables";

// Le immagini locali (percorsi relativi al documento) vanno tradotte in un indirizzo
// che la finestra può caricare; nel Markdown resta il percorso originale.
const LocalImage = Image.extend({
  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { src: resolveImageSrc(HTMLAttributes.src ?? "") })];
  },
});

export interface EditorCallbacks {
  onChange: () => void;
  onSelection: () => void;
  onLinkShortcut: () => void;
}

const WORD = /[\p{L}\p{N}_'’-]/u;
/** "/" a inizio riga o dopo uno spazio, seguito da quello che si sta scrivendo. */
export const SLASH = /(?:^|\s)\/([^\s/]{0,24})$/u;

export class RichEditor implements FormatTarget, EditTarget {
  readonly host: HTMLElement;
  private editor: Editor;
  private silent = false;

  constructor(host: HTMLElement, cb: EditorCallbacks) {
    this.host = host;
    const self = this;
    this.editor = new Editor({
      element: host,
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4, 5, 6] },
          link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: "https" },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        TableKit.configure({ table: { resizable: false } }),
        LocalImage.configure({ inline: false, allowBase64: true }),
        Placeholder.configure({ placeholder: () => t("placeholder") }),
        Markdown.configure({ indentation: { style: "space", size: 2 } }),
      ],
      editorProps: {
        attributes: { class: "doc", spellcheck: "false" },
        handleKeyDown(_view, e) {
          if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
            e.preventDefault();
            cb.onLinkShortcut();
            return true;
          }
          return false;
        },
      },
      onUpdate() {
        if (!self.silent) cb.onChange();
      },
      onSelectionUpdate: () => cb.onSelection(),
      onFocus: () => cb.onSelection(),
      onBlur: () => setTimeout(cb.onSelection, 0),
    });
    // Il testo segnaposto si rilegge al prossimo aggiornamento: ne provochiamo uno.
    onLangChange(() => this.editor.view.dispatch(this.editor.state.tr));
    new TableMenu(this);
  }

  get view() {
    return this.editor.view;
  }

  onEditorEvent(name: "update" | "selectionUpdate" | "blur", fn: () => void) {
    this.editor.on(name, fn);
  }

  setMarkdown(md: string) {
    this.silent = true;
    this.editor.commands.setContent(md, { contentType: "markdown", emitUpdate: false });
    this.dropEmptyHeaders();
    this.silent = false;
    this.editor.commands.setTextSelection(0);
  }

  getMarkdown(): string {
    return tidyMarkdown(this.editor.getMarkdown());
  }

  setSpellcheck(on: boolean) {
    this.editor.view.dom.setAttribute("spellcheck", String(on));
  }

  isEmpty() {
    return this.editor.isEmpty;
  }

  // ---------------------------------------------------------------- EditTarget (menu del tasto destro)

  hasSelection() {
    return !this.editor.state.selection.empty;
  }

  selectedText() {
    const { from, to } = this.editor.state.selection;
    return this.editor.state.doc.textBetween(from, to, "\n", " ");
  }

  inTable() {
    return this.editor.isActive("table");
  }

  /** Cambia il testo selezionato mantenendo grassetto, link e gli altri stili. */
  transformSelection(fn: TextTransform) {
    const { state, view } = this.editor;
    const { from, to } = state.selection;
    if (from === to) return;
    const edits: { start: number; end: number; text: string; node: import("@tiptap/pm/model").Node }[] = [];
    // Carattere che precede ogni pezzo: serve a "Iniziali maiuscole" per riconoscere l'inizio delle parole.
    let prev = state.doc.textBetween(Math.max(0, from - 1), from, " ", " ");
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.isBlock && pos >= from) prev = " "; // un nuovo paragrafo inizia una nuova parola
      if (!node.isText) return true;
      const start = Math.max(from, pos);
      const end = Math.min(to, pos + node.nodeSize);
      const original = node.text!.slice(start - pos, end - pos);
      const text = fn(original, prev);
      prev = original.slice(-1) || prev;
      if (text !== original) edits.push({ start, end, text, node });
      return false;
    });
    if (!edits.length) return;
    const tr = state.tr;
    for (const e of edits.reverse()) tr.replaceWith(e.start, e.end, state.schema.text(e.text, e.node.marks));
    tr.setSelection(TextSelection.create(tr.doc, from, tr.mapping.map(to)));
    view.dispatch(tr);
    view.focus();
  }

  replaceSelectionWithMarkdown(md: string) {
    const { from, to } = this.editor.state.selection;
    this.editor.chain().focus().insertContentAt({ from, to }, md, { contentType: "markdown" }).run();
  }

  insertImage(src: string, alt: string) {
    this.editor.chain().focus().setImage({ src, alt }).run();
  }

  /** Tasto destro: se il punto è fuori dalla selezione, seleziona la parola (o mette lì il cursore). */
  selectAtPoint(x: number, y: number) {
    const { view, state } = this.editor;
    const hit = view.posAtCoords({ left: x, top: y });
    if (!hit) return this.focus();
    const { from, to, empty } = state.selection;
    if (!empty && hit.pos >= from && hit.pos <= to) return this.focus();
    const $p = state.doc.resolve(hit.pos);
    let range = { from: hit.pos, to: hit.pos };
    if ($p.parent.inlineContent) {
      const text = $p.parent.textBetween(0, $p.parent.content.size, undefined, "\ufffc");
      let a = $p.parentOffset;
      let b = a;
      while (a > 0 && WORD.test(text[a - 1])) a--;
      while (b < text.length && WORD.test(text[b])) b++;
      if (a < b) range = { from: $p.start() + a, to: $p.start() + b };
    }
    this.editor.chain().focus().setTextSelection(range).run();
  }

  caretRect(): DOMRect | null {
    const c = this.editor.view.coordsAtPos(this.editor.state.selection.head);
    return new DOMRect(c.left, c.top, 0, c.bottom - c.top);
  }

  slashQuery() {
    const { state, view } = this.editor;
    const sel = state.selection;
    if (!sel.empty || sel.$from.parent.type.spec.code) return null;
    const before = sel.$from.parent.textBetween(0, sel.$from.parentOffset, undefined, "\ufffc");
    const m = SLASH.exec(before);
    if (!m) return null;
    const from = sel.from - m[1].length - 1;
    const c = view.coordsAtPos(from);
    return { from, to: sel.from, query: m[1], rect: new DOMRect(c.left, c.top, 0, c.bottom - c.top) };
  }

  deleteText(from: number, to: number) {
    this.editor.chain().focus().deleteRange({ from, to }).run();
  }

  // ---------------------------------------------------------------- tabelle

  /** La tabella che contiene il nodo DOM indicato: posizione e nodo. */
  tableAt(el: HTMLElement): { pos: number; node: PMNode } | null {
    let pos: number;
    try {
      pos = this.editor.view.posAtDOM(el, 0);
    } catch {
      return null;
    }
    const $p = this.editor.state.doc.resolve(pos);
    for (let d = $p.depth; d >= 0; d--) {
      const n = $p.node(d);
      if (n.type.name === "table") return { pos: d === 0 ? 0 : $p.before(d), node: n };
    }
    return null;
  }

  tableShape(node: PMNode): TableShape {
    let cols = 0;
    node.forEach((row) => (cols = Math.max(cols, row.childCount)));
    const first = node.firstChild;
    const header = !!first && first.childCount > 0 && first.firstChild!.type.name === "tableHeader";
    return { rows: node.childCount, cols, header };
  }

  /** Ricostruisce la tabella con nuove dimensioni (aggiungendo o togliendo in fondo e a destra). */
  reshapeTable(pos: number, shape: TableShape) {
    const { state, view } = this.editor;
    const table = state.doc.nodeAt(pos);
    if (!table || table.type.name !== "table") return;
    const { tableRow, tableCell, tableHeader } = state.schema.nodes;
    const rows: PMNode[] = [];
    for (let r = 0; r < shape.rows; r++) {
      const old = r < table.childCount ? table.child(r) : null;
      const type = shape.header && r === 0 ? tableHeader : tableCell;
      const cells: PMNode[] = [];
      for (let c = 0; c < shape.cols; c++) {
        const prev = old && c < old.childCount ? old.child(c) : null;
        cells.push(prev ? type.create(prev.attrs, prev.content, prev.marks) : emptyCell(type));
      }
      rows.push(tableRow.create(old?.attrs ?? null, cells));
    }
    view.focus();
    const tr = state.tr.replaceWith(pos, pos + table.nodeSize, table.type.create(table.attrs, rows));
    view.dispatch(tr.scrollIntoView());
  }

  toggleTableHeader(pos: number) {
    const table = this.editor.state.doc.nodeAt(pos);
    if (!table) return;
    const shape = this.tableShape(table);
    this.reshapeTable(pos, { ...shape, header: !shape.header });
  }

  /**
   * Dove si trova la selezione dentro una tabella: posizione della tabella e righe/colonne
   * coinvolte (indici). `kind` dice se è una cella sola, una riga, una colonna o un'area.
   */
  tableSelection(): { pos: number; top: number; bottom: number; left: number; right: number; kind: "cell" | "row" | "column" | "area" } | null {
    const { state } = this.editor;
    if (!isInTable(state)) return null;
    const r = selectedRect(state);
    const rows = r.bottom - r.top;
    const cols = r.right - r.left;
    const cellSel = state.selection instanceof CellSelection;
    const kind = !cellSel || (rows === 1 && cols === 1) ? "cell" : rows === 1 ? "row" : cols === 1 ? "column" : "area";
    return { pos: r.tableStart - 1, top: r.top, bottom: r.bottom, left: r.left, right: r.right, kind };
  }

  deleteTable(pos: number) {
    const { state, view } = this.editor;
    const table = state.doc.nodeAt(pos);
    if (!table || table.type.name !== "table") return;
    view.focus();
    const tr = state.tr.delete(pos, pos + table.nodeSize);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size))));
    view.dispatch(tr.scrollIntoView());
  }

  deleteFromTable(what: "row" | "column") {
    const chain = this.editor.chain().focus();
    if (what === "row") chain.deleteRow().run();
    else chain.deleteColumn().run();
  }

  /** Inserisce una tabella e mette il cursore nella prima cella. */
  insertTable(o: TableShape) {
    // Il focus va dato prima: altrimenti il browser rimette il cursore dove era rimasto.
    this.editor.view.focus();
    const start = this.editor.state.selection.from;
    this.editor.chain().insertTable({ rows: o.rows, cols: o.cols, withHeaderRow: o.header }).run();
    const { state, view } = this.editor;
    let at = -1;
    state.doc.descendants((node, pos) => {
      if (at >= 0) return false;
      if (node.type.name === "table" && pos + node.nodeSize > start) at = pos;
      return node.type.name !== "table";
    });
    if (at >= 0) view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(at + 4))).scrollIntoView());
  }

  /** Aggiunge una riga sotto (o una colonna a destra) della cella dov'è il cursore; se il cursore è fuori, in fondo. */
  addToTable(pos: number, what: "row" | "column") {
    const { state } = this.editor;
    const table = state.doc.nodeAt(pos);
    if (!table) return;
    const { from } = state.selection;
    const inside = from > pos && from < pos + table.nodeSize;
    const chain = this.editor.chain().focus();
    if (!inside) {
      // Ultima cella della prima riga (per la colonna) o dell'ultima riga (per la riga).
      const rowIndex = what === "row" ? table.childCount - 1 : 0;
      let p = pos + 1;
      for (let r = 0; r < rowIndex; r++) p += table.child(r).nodeSize;
      const row = table.child(rowIndex);
      p += 1;
      for (let c = 0; c < row.childCount - 1; c++) p += row.child(c).nodeSize;
      chain.setTextSelection(p + 2);
    }
    if (what === "row") chain.addRowAfter().run();
    else chain.addColumnAfter().run();
  }

  /**
   * Il Markdown non ha tabelle senza intestazione: si salvano con una prima riga vuota.
   * Riaprendo il file, quella riga vuota si toglie e la tabella torna senza intestazione.
   */
  private dropEmptyHeaders() {
    const { state, view } = this.editor;
    const cuts: { from: number; to: number }[] = [];
    state.doc.descendants((node, pos) => {
      if (node.type.name !== "table") return true;
      const first = node.firstChild;
      if (
        node.childCount > 1 &&
        first &&
        first.childCount > 0 &&
        first.firstChild!.type.name === "tableHeader" &&
        first.textContent.trim() === ""
      ) {
        cuts.push({ from: pos + 1, to: pos + 1 + first.nodeSize });
      }
      return false;
    });
    if (!cuts.length) return;
    const tr = state.tr;
    for (const c of cuts.reverse()) tr.delete(c.from, c.to);
    tr.setMeta("addToHistory", false);
    view.dispatch(tr);
  }

  // ---------------------------------------------------------------- FormatTarget

  focus() {
    this.editor.commands.focus();
  }

  hasFocus() {
    return this.editor.view.hasFocus();
  }

  selectionRect(): DOMRect | null {
    const { from, to, empty } = this.editor.state.selection;
    if (empty) return null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width || r.height) return r;
    }
    const a = this.editor.view.coordsAtPos(from);
    const b = this.editor.view.coordsAtPos(to);
    return new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.abs(b.right - a.left), Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top));
  }

  currentLink(): string {
    return (this.editor.getAttributes("link").href as string) ?? "";
  }

  isActive(cmd: Cmd): boolean {
    const e = this.editor;
    switch (cmd) {
      case "h1":
      case "h2":
      case "h3":
        return e.isActive("heading", { level: Number(cmd[1]) });
      case "quote":
        return e.isActive("blockquote");
      case "paragraph":
      case "bold":
      case "italic":
      case "underline":
      case "strike":
      case "code":
      case "link":
      case "bulletList":
      case "orderedList":
      case "taskList":
      case "codeBlock":
        return e.isActive(cmd);
      default:
        return false;
    }
  }

  run(cmd: Cmd, arg?: string) {
    const c = this.editor.chain().focus();
    switch (cmd) {
      case "bold": c.toggleBold().run(); break;
      case "italic": c.toggleItalic().run(); break;
      case "underline": c.toggleUnderline().run(); break;
      case "strike": c.toggleStrike().run(); break;
      case "code": c.toggleCode().run(); break;
      case "paragraph": c.setParagraph().run(); break;
      case "h1": case "h2": case "h3":
        c.toggleHeading({ level: Number(cmd[1]) as 1 | 2 | 3 }).run();
        break;
      case "bulletList": c.toggleBulletList().run(); break;
      case "orderedList": c.toggleOrderedList().run(); break;
      case "taskList": c.toggleTaskList().run(); break;
      case "quote": c.toggleBlockquote().run(); break;
      case "codeBlock": c.toggleCodeBlock().run(); break;
      case "divider": c.setHorizontalRule().run(); break;
      case "table":
        openTableDialog(
          { rows: 3, cols: 3, header: true },
          "insert",
          (o) => this.insertTable(o),
          () => this.focus(),
        );
        break;
      case "clear": c.unsetAllMarks().clearNodes().run(); break;
      case "link":
        if (arg) c.extendMarkRange("link").setLink({ href: arg }).run();
        else c.extendMarkRange("link").unsetLink().run();
        break;
      case "image":
        if (arg) c.setImage({ src: arg, alt: "" }).run();
        break;
    }
  }
}

/** Cella vuota del tipo giusto (intestazione o normale). */
function emptyCell(type: import("@tiptap/pm/model").NodeType) {
  return type.createAndFill()!;
}

/** Toglie le righe vuote in eccesso (fuori dai blocchi di codice) e chiude con un solo a capo. */
export function tidyMarkdown(md: string): string {
  const parts = md.split(/(^```[\s\S]*?^```[^\n]*$)/m);
  const out = parts.map((p, i) => (i % 2 ? p : p.replace(/\n{3,}/g, "\n\n"))).join("");
  const trimmed = out.replace(/\s+$/, "");
  return trimmed ? trimmed + "\n" : "";
}
