// Editor "codice": il Markdown puro, con evidenziazione della sintassi.
// La barra di formattazione funziona anche qui, inserendo i simboli Markdown.

import { EditorState, EditorSelection, type ChangeSpec, type Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder, drawSelection, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import type { Cmd, FormatTarget } from "./toolbar";
import { SLASH, type EditorCallbacks } from "./editor-rich";
import type { EditTarget, TextTransform } from "./context-menu";
import { onLangChange, t as tr } from "./i18n";
import { openTableDialog } from "./table-dialog";

/** Il suggerimento del documento vuoto: un elemento il cui testo segue la lingua. */
function placeholderText(): HTMLElement {
  const el = document.createElement("span");
  el.textContent = tr("placeholder");
  onLangChange(() => (el.textContent = tr("placeholder")));
  return el;
}

const highlight = HighlightStyle.define([
  { tag: t.heading1, fontWeight: "700", fontSize: "1.3em", color: "var(--text-strong)" },
  { tag: t.heading2, fontWeight: "700", fontSize: "1.15em", color: "var(--text-strong)" },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: "700", color: "var(--text-strong)" },
  { tag: t.strong, fontWeight: "700", color: "var(--text-strong)" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: [t.link, t.url], color: "var(--accent)" },
  { tag: t.monospace, fontFamily: "var(--font-mono)", color: "var(--code-text)" },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: "var(--muted)" },
  { tag: t.quote, color: "var(--muted-strong)", fontStyle: "italic" },
  { tag: [t.keyword, t.operator], color: "var(--accent)" },
  { tag: [t.string, t.special(t.string)], color: "var(--code-text)" },
  { tag: [t.number, t.bool, t.atom], color: "var(--code-text)" },
  { tag: t.comment, color: "var(--muted)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.typeName, t.className], color: "var(--accent)" },
]);

// Simboli Markdown per gli stili in linea: il primo è quello usato per applicarli.
const INLINE: Partial<Record<Cmd, [string, string][]>> = {
  bold: [["**", "**"], ["__", "__"]],
  italic: [["_", "_"], ["*", "*"]],
  strike: [["~~", "~~"]],
  code: [["`", "`"]],
  underline: [["<u>", "</u>"]],
};

const PREFIX_RE = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;
const LINE_PREFIX: Partial<Record<Cmd, (i: number) => string>> = {
  h1: () => "# ",
  h2: () => "## ",
  h3: () => "### ",
  quote: () => "> ",
  bulletList: () => "- ",
  orderedList: (i) => `${i + 1}. `,
  taskList: () => "- [ ] ",
};
const PREFIX_TEST: Partial<Record<Cmd, RegExp>> = {
  h1: /^#\s/,
  h2: /^##\s/,
  h3: /^###\s/,
  quote: /^>/,
  taskList: /^[-*+]\s+\[[ xX]\]\s/,
  bulletList: /^[-*+]\s+(?!\[[ xX]\]\s)/,
  orderedList: /^\d+[.)]\s/,
};

export class SourceEditor implements FormatTarget, EditTarget {
  readonly host: HTMLElement;
  private view: EditorView;
  private extensions: Extension[];
  private silent = false;
  private spell = false;

  constructor(host: HTMLElement, cb: EditorCallbacks) {
    this.host = host;
    const fmt = (cmd: Cmd) => () => (this.run(cmd), true);
    this.extensions = [
          history(),
          drawSelection(),
          highlightActiveLine(),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          syntaxHighlighting(highlight),
          placeholder(placeholderText()),
          keymap.of([
            { key: "Mod-b", run: fmt("bold") },
            { key: "Mod-i", run: fmt("italic") },
            { key: "Mod-u", run: fmt("underline") },
            { key: "Mod-Shift-x", run: fmt("strike") },
            { key: "Mod-e", run: fmt("code") },
            { key: "Mod-k", run: () => (cb.onLinkShortcut(), true) },
            { key: "Mod-Alt-1", run: fmt("h1") },
            { key: "Mod-Alt-2", run: fmt("h2") },
            { key: "Mod-Alt-3", run: fmt("h3") },
            { key: "Mod-Alt-0", run: fmt("paragraph") },
            { key: "Mod-Shift-7", run: fmt("orderedList") },
            { key: "Mod-Shift-8", run: fmt("bulletList") },
            { key: "Mod-Shift-9", run: fmt("taskList") },
            { key: "Mod-Shift-b", run: fmt("quote") },
            indentWithTab,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !this.silent) cb.onChange();
            if (u.selectionSet || u.focusChanged || u.docChanged) cb.onSelection();
          }),
          EditorView.contentAttributes.of({ autocorrect: "off", autocapitalize: "off" }),
    ];
    this.view = new EditorView({ parent: host, state: EditorState.create({ doc: "", extensions: this.extensions }) });
  }

  setMarkdown(md: string) {
    this.silent = true;
    this.view.setState(EditorState.create({ doc: md, extensions: this.extensions }));
    this.view.contentDOM.setAttribute("spellcheck", String(this.spell));
    this.silent = false;
  }

  getMarkdown() {
    return this.view.state.doc.toString();
  }

  setSpellcheck(on: boolean) {
    this.spell = on;
    this.view.contentDOM.setAttribute("spellcheck", String(on));
  }

  isEmpty() {
    return this.view.state.doc.length === 0;
  }

  // ---------------------------------------------------------------- EditTarget (menu del tasto destro)

  hasSelection() {
    return !this.view.state.selection.main.empty;
  }

  selectedText() {
    const { from, to } = this.view.state.selection.main;
    return this.doc.sliceString(from, to);
  }

  inTable() {
    return /^\s*\|/.test(this.doc.lineAt(this.view.state.selection.main.from).text);
  }

  transformSelection(fn: TextTransform) {
    const { from, to } = this.view.state.selection.main;
    if (from === to) return;
    const text = fn(this.doc.sliceString(from, to), this.doc.sliceString(Math.max(0, from - 1), from));
    this.dispatch({ from, to, insert: text }, EditorSelection.single(from, from + text.length));
    this.view.focus();
  }

  /** Sostituisce la selezione con un blocco Markdown, separato da righe vuote. */
  replaceSelectionWithMarkdown(md: string) {
    const { from, to } = this.view.state.selection.main;
    const before = this.doc.sliceString(Math.max(0, from - 2), from);
    const after = this.doc.sliceString(to, to + 2);
    const lead = from === 0 || before === "\n\n" ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const trail = to === this.doc.length || after === "\n\n" ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const insert = lead + md.trimEnd() + trail;
    this.dispatch({ from, to, insert }, EditorSelection.single(from + lead.length));
    this.view.focus();
  }

  selectAtPoint(x: number, y: number) {
    const pos = this.view.posAtCoords({ x, y });
    this.view.focus();
    if (pos == null) return;
    const { from, to, empty } = this.view.state.selection.main;
    if (!empty && pos >= from && pos <= to) return;
    const w = this.view.state.wordAt(pos);
    this.view.dispatch({ selection: w ? { anchor: w.from, head: w.to } : { anchor: pos } });
  }

  caretRect(): DOMRect | null {
    const c = this.view.coordsAtPos(this.view.state.selection.main.head);
    return c ? new DOMRect(c.left, c.top, 0, c.bottom - c.top) : null;
  }

  slashQuery() {
    const sel = this.view.state.selection.main;
    if (!sel.empty) return null;
    const line = this.doc.lineAt(sel.head);
    const m = SLASH.exec(line.text.slice(0, sel.head - line.from));
    if (!m) return null;
    const from = sel.head - m[1].length - 1;
    const c = this.view.coordsAtPos(from);
    if (!c) return null;
    return { from, to: sel.head, query: m[1], rect: new DOMRect(c.left, c.top, 0, c.bottom - c.top) };
  }

  deleteText(from: number, to: number) {
    this.dispatch({ from, to }, EditorSelection.single(from));
    this.view.focus();
  }

  insertImage(src: string, alt: string) {
    const { from, to } = this.view.state.selection.main;
    const insert = `![${alt}](${src})`;
    this.dispatch({ from, to, insert }, EditorSelection.single(from + insert.length));
    this.view.focus();
  }

  // ---------------------------------------------------------------- FormatTarget

  focus() {
    this.view.focus();
  }

  hasFocus() {
    return this.view.hasFocus;
  }

  selectionRect(): DOMRect | null {
    const r = this.view.state.selection.main;
    if (r.empty) return null;
    const a = this.view.coordsAtPos(r.from);
    const b = this.view.coordsAtPos(r.to, -1);
    if (!a || !b) return null;
    if (Math.abs(a.top - b.top) < 4) return new DOMRect(a.left, a.top, b.right - a.left, a.bottom - a.top);
    const c = this.view.contentDOM.getBoundingClientRect();
    return new DOMRect(c.left, a.top, c.width, b.bottom - a.top);
  }

  private get doc() {
    return this.view.state.doc;
  }

  private findInlineMarker(
    cmd: Cmd,
  ): { kind: "inside" | "around" | "enclosing"; open: string; close: string; start?: number; end?: number } | null {
    const { from, to } = this.view.state.selection.main;
    const text = this.doc.sliceString(from, to);
    for (const [open, close] of INLINE[cmd] ?? []) {
      const single = open.length === 1;
      const ch = open[0];
      if (text.length >= open.length + close.length && text.startsWith(open) && text.endsWith(close)) {
        if (!single || (text[1] !== ch && text[text.length - 2] !== ch)) return { kind: "inside", open, close };
      }
      const before = this.doc.sliceString(Math.max(0, from - open.length), from);
      const after = this.doc.sliceString(to, to + close.length);
      if (before === open && after === close) {
        if (single) {
          const b2 = this.doc.sliceString(Math.max(0, from - 2), from - 1);
          const a2 = this.doc.sliceString(to + 1, to + 2);
          if (b2 === ch || a2 === ch) continue;
        }
        return { kind: "around", open, close };
      }
    }
    // Selezione dentro uno span più lungo sulla stessa riga (es. parte di un **grassetto**).
    const line = this.doc.lineAt(from);
    if (this.doc.lineAt(to).number === line.number) {
      for (const [open, close] of INLINE[cmd] ?? []) {
        if (open.length === 1 && open !== "`") continue;
        const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`${esc(open)}(.+?)${esc(close)}`, "g");
        for (let m; (m = re.exec(line.text)); ) {
          const start = line.from + m.index;
          const end = start + m[0].length;
          if (start <= from && to <= end) return { kind: "enclosing", open, close, start, end };
        }
      }
    }
    return null;
  }

  private lines() {
    const { from, to } = this.view.state.selection.main;
    const first = this.doc.lineAt(from).number;
    const last = this.doc.lineAt(to).number;
    const out = [];
    for (let n = first; n <= last; n++) out.push(this.doc.line(n));
    return out;
  }

  currentLink(): string {
    const { from, to } = this.view.state.selection.main;
    const line = this.doc.lineAt(from);
    const re = /\[([^\]]*)\]\(([^)\s]*)[^)]*\)/g;
    for (let m; (m = re.exec(line.text)); ) {
      const s = line.from + m.index;
      if (s <= from && to <= s + m[0].length) return m[2];
    }
    return "";
  }

  isActive(cmd: Cmd): boolean {
    if (INLINE[cmd]) return this.findInlineMarker(cmd) !== null;
    if (cmd === "link") return this.currentLink() !== "";
    const text = this.doc.lineAt(this.view.state.selection.main.from).text.trimStart();
    if (cmd === "paragraph") return !/^(#{1,6}\s)/.test(text);
    if (cmd === "codeBlock") return this.fenceAround() !== null;
    return PREFIX_TEST[cmd]?.test(text) ?? false;
  }

  private fenceAround(): [number, number] | null {
    const ls = this.lines();
    const firstN = ls[0].number;
    const lastN = ls[ls.length - 1].number;
    if (firstN <= 1 || lastN >= this.doc.lines) return null;
    const above = this.doc.line(firstN - 1);
    const below = this.doc.line(lastN + 1);
    if (/^\s*```/.test(above.text) && /^\s*```\s*$/.test(below.text)) return [above.number, below.number];
    return null;
  }

  private dispatch(changes: ChangeSpec, selection?: EditorSelection) {
    this.view.dispatch({ changes, selection, scrollIntoView: true, userEvent: "input.format" });
  }

  run(cmd: Cmd, arg?: string) {
    const sel = this.view.state.selection.main;
    const { from, to } = sel;
    const text = this.doc.sliceString(from, to);

    if (INLINE[cmd]) {
      const found = this.findInlineMarker(cmd);
      if (found?.kind === "inside") {
        const inner = text.slice(found.open.length, text.length - found.close.length);
        this.dispatch({ from, to, insert: inner }, EditorSelection.single(from, from + inner.length));
      } else if (found?.kind === "enclosing") {
        const { start, end, open, close } = found as Required<typeof found>;
        this.dispatch(
          [{ from: start, to: start + open.length }, { from: end - close.length, to: end }],
          EditorSelection.single(from - open.length, to - open.length),
        );
      } else if (found?.kind === "around") {
        const a = from - found.open.length;
        this.dispatch(
          [{ from: a, to: from }, { from: to, to: to + found.close.length }],
          EditorSelection.single(a, a + text.length),
        );
      } else {
        const [open, close] = INLINE[cmd]![0];
        this.dispatch({ from, to, insert: open + text + close }, EditorSelection.single(from + open.length, to + open.length));
      }
      return;
    }

    switch (cmd) {
      case "link": {
        const line = this.doc.lineAt(from);
        const re = /\[([^\]]*)\]\(([^)]*)\)/g;
        for (let m; (m = re.exec(line.text)); ) {
          const s = line.from + m.index;
          const e = s + m[0].length;
          if (s <= from && to <= e) {
            const insert = arg ? `[${m[1]}](${arg})` : m[1];
            return this.dispatch({ from: s, to: e, insert }, EditorSelection.single(s + (arg ? 1 : 0), s + (arg ? 1 : 0) + m[1].length));
          }
        }
        if (!arg) return;
        const label = text || arg;
        return this.dispatch({ from, to, insert: `[${label}](${arg})` }, EditorSelection.single(from + 1, from + 1 + label.length));
      }
      case "image": {
        if (!arg) return;
        return this.dispatch({ from, to, insert: `![${text}](${arg})` });
      }
      case "clear": {
        const cleaned = text
          .replace(/<\/?u>/g, "")
          .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
          .replace(/(^|[^*_\w])([*_])(?!\s)(.+?)(?<!\s)\2(?![*_\w])/g, "$1$3")
          .replace(/`([^`]+)`/g, "$1");
        return this.dispatch({ from, to, insert: cleaned }, EditorSelection.single(from, from + cleaned.length));
      }
      case "divider": {
        const line = this.doc.lineAt(to);
        return this.dispatch({ from: line.to, insert: "\n\n---\n" }, EditorSelection.single(line.to + 6));
      }
      case "table":
        return openTableDialog(
          { rows: 3, cols: 3, header: true },
          "insert",
          (o) => {
            const at = this.doc.lineAt(Math.min(to, this.doc.length)).to;
            const cols = Array.from({ length: o.cols }, (_, i) => i + 1);
            const row = (cells: string[]) => `| ${cells.join(" | ")} |\n`;
            const head = row(cols.map((n) => (o.header ? tr("table.column", { n }) : " ")));
            const body = row(cols.map(() => " ")).repeat(Math.max(1, o.header ? o.rows - 1 : o.rows));
            const tpl = `\n\n${head}${row(cols.map(() => "---"))}${body}`;
            // Con l'intestazione si seleziona il primo titolo; senza, il cursore va nella prima cella.
            const sel = o.header
              ? EditorSelection.single(at + 4, at + 4 + tr("table.column", { n: 1 }).length)
              : EditorSelection.single(at + 2 + head.length + row(cols.map(() => "---")).length + 2);
            this.view.focus();
            this.dispatch({ from: at, insert: tpl }, sel);
          },
          () => this.focus(),
        );
      case "codeBlock": {
        const fence = this.fenceAround();
        if (fence) {
          const a = this.doc.line(fence[0]);
          const b = this.doc.line(fence[1]);
          return this.dispatch([
            { from: a.from, to: Math.min(a.to + 1, this.doc.length) },
            { from: Math.max(b.from - 1, 0), to: b.to },
          ]);
        }
        const ls = this.lines();
        return this.dispatch([
          { from: ls[0].from, insert: "```\n" },
          { from: ls[ls.length - 1].to, insert: "\n```" },
        ]);
      }
      default: {
        // Prefissi di riga: titoli, citazioni, elenchi.
        const ls = this.lines();
        const allHave = cmd !== "paragraph" && ls.every((l) => PREFIX_TEST[cmd]?.test(l.text.trimStart()));
        const changes: ChangeSpec[] = ls.map((l, i) => {
          const m = PREFIX_RE.exec(l.text)!;
          const indent = m[1];
          const existing = m[2] ?? "";
          let next = "";
          if (cmd === "paragraph") {
            next = /^#/.test(existing) ? "" : existing;
          } else if (!allHave) {
            next = LINE_PREFIX[cmd]!(i);
          }
          return { from: l.from + indent.length, to: l.from + indent.length + existing.length, insert: next };
        });
        this.view.dispatch({ changes, scrollIntoView: true, userEvent: "input.format" });
      }
    }
  }
}
