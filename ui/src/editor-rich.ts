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
  }

  setMarkdown(md: string) {
    this.silent = true;
    this.editor.commands.setContent(md, { contentType: "markdown", emitUpdate: false });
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
      case "table": c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break;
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

/** Toglie le righe vuote in eccesso (fuori dai blocchi di codice) e chiude con un solo a capo. */
export function tidyMarkdown(md: string): string {
  const parts = md.split(/(^```[\s\S]*?^```[^\n]*$)/m);
  const out = parts.map((p, i) => (i % 2 ? p : p.replace(/\n{3,}/g, "\n\n"))).join("");
  const trimmed = out.replace(/\s+$/, "");
  return trimmed ? trimmed + "\n" : "";
}
