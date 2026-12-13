// Editor "testo formattato": si scrive vedendo il risultato, ma il file resta Markdown.

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import type { Cmd, FormatTarget } from "./toolbar";

export interface EditorCallbacks {
  onChange: () => void;
  onSelection: () => void;
  onLinkShortcut: () => void;
}

export class RichEditor implements FormatTarget {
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
        Image.configure({ inline: false, allowBase64: true }),
        Placeholder.configure({ placeholder: "Inizia a scrivere…" }),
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

  // ---------------------------------------------------------------- FormatTarget

  focus() {
    this.editor.commands.focus();
  }

  hasFocus() {
    return this.editor.isFocused;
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
