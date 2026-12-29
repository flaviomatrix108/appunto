// Correzioni alla lettura e scrittura del Markdown, perché un file aperto e salvato
// resti com'era: escape a inizio riga, elenchi numerati, spazi di rientro,
// immagini con link e blocchi HTML.

import { mergeAttributes, Node, type Editor, type JSONContent, type MarkdownToken } from "@tiptap/core";
import { Paragraph as BaseParagraph } from "@tiptap/extension-paragraph";
import { OrderedList as BaseOrderedList } from "@tiptap/extension-list";
import BaseImage from "@tiptap/extension-image";
import { resolveImageSrc } from "./platform";

/** Inizi di riga che il Markdown leggerebbe come titolo, elenco, citazione o riga orizzontale. */
const LINE_START_ESCAPES: [RegExp, string][] = [
  [/^#(?=#{0,5}(?:\s|$))/, "\\#"],
  [/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2"],
  [/^([-+])(?=\s|$)/, "\\$1"],
  [/^>/, "\\>"],
  [/^([=-])(?=[=-]*\s*$)/, "\\$1"],
];

function escapeLineStarts(md: string): string {
  return md
    .split("\n")
    .map((line) => LINE_START_ESCAPES.reduce((l, [re, to]) => l.replace(re, to), line))
    .join("\n");
}

const hasCode = (n: JSONContent) => (n.marks ?? []).some((m) => m.type === "code");

/**
 * Toglie gli spazi di rientro che restano a inizio riga, che il Markdown non considera
 * testo: dopo un rientro dentro un elenco, o dopo un a capo scritto come `<br>`.
 */
function trimLineIndents(content: JSONContent[] | undefined): JSONContent[] | undefined {
  if (!content) return content;
  const out: JSONContent[] = [];
  let lineStart = true;
  for (const n of content) {
    if (n.type === "hardBreak") {
      lineStart = true;
      out.push(n);
      continue;
    }
    if (n.type === "text" && !hasCode(n)) {
      let text = n.text ?? "";
      if (lineStart) text = text.replace(/^\s+/, "");
      text = text.replace(/\n[ \t]+/g, "\n");
      if (!text) continue;
      out.push({ ...n, text });
    } else {
      out.push(n);
    }
    lineStart = false;
  }
  return out;
}

/** `[![alt](img)](url)`: l'immagine porta con sé il link, invece di perderlo. */
function liftLinkedImages(tokens: MarkdownToken[] | undefined): MarkdownToken[] | undefined {
  return tokens?.map((t) => {
    const only = t.type === "link" && t.tokens?.length === 1 ? t.tokens[0] : null;
    return only?.type === "image" ? ({ ...only, linkHref: t.href } as MarkdownToken) : t;
  });
}

export const Paragraph = BaseParagraph.extend({
  parseMarkdown(token, helpers) {
    const parsed = this.parent!({ ...token, tokens: liftLinkedImages(token.tokens) }, helpers);
    const fix = (n: JSONContent) => (n?.type === "paragraph" ? { ...n, content: trimLineIndents(n.content) } : n);
    return Array.isArray(parsed) ? parsed.map(fix) : fix(parsed as JSONContent);
  },
  renderMarkdown(node, h, ctx) {
    return escapeLineStarts(this.parent!(node, h, ctx));
  },
});

/**
 * Il lettore di elenchi numerati di Tiptap sbaglia il rientro del contenuto
 * (un sottoelenco rientrato di 4 spazi diventa annidato due volte): si usa quello
 * standard di marked, come per gli elenchi puntati. Anche le voci si leggono come negli
 * elenchi puntati: il lettore di Tiptap si aspetta i token del suo tokenizer e con
 * quelli di marked perderebbe grassetto, corsivo e link.
 */
export const OrderedList = BaseOrderedList.extend({
  markdownTokenizer: null as never,
  parseMarkdown(token, helpers) {
    if (token.type !== "list" || !token.ordered) return [];
    const start = Number(token.start ?? 1);
    return {
      type: "orderedList",
      ...(start !== 1 ? { attrs: { start } } : {}),
      content: token.items ? helpers.parseChildren(token.items) : [],
    };
  },
});

/**
 * Immagini: quelle locali (percorsi relativi al documento) vanno tradotte in un indirizzo
 * che la finestra può caricare, mentre nel Markdown resta il percorso originale.
 * L'attributo `href` tiene il link attorno all'immagine, `[![alt](img)](url)`.
 */
export const LocalImage = BaseImage.extend({
  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { src: resolveImageSrc(HTMLAttributes.src ?? "") })];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      href: { default: null, renderHTML: () => ({}), parseHTML: (el) => el.closest("a")?.getAttribute("href") ?? null },
    };
  },
  parseMarkdown(token, helpers) {
    const node = this.parent!(token, helpers) as JSONContent;
    const href = (token as { linkHref?: string }).linkHref;
    return href ? { ...node, attrs: { ...node.attrs, href } } : node;
  },
  renderMarkdown(node, h, ctx) {
    const md = this.parent!(node, h, ctx);
    const href = node.attrs?.href as string | null;
    return href ? `[${md}](${href})` : md;
  },
});

/**
 * Blocchi HTML (`<div>`, `<details>`, commenti…): restano nel file esattamente come
 * sono stati scritti, e nell'editor si vedono come testo da modificare.
 */
export const HtmlBlock = Node.create({
  name: "htmlBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  parseHTML: () => [{ tag: "pre[data-html-block]", preserveWhitespace: "full" }],
  renderHTML: () => ["pre", { "data-html-block": "", class: "html-block" }, ["code", 0]],
  markdownTokenName: "html",
  parseMarkdown(token) {
    if (!token.block) return [];
    const raw = String(token.raw ?? token.text ?? "").replace(/\s+$/, "");
    return raw ? { type: "htmlBlock", content: [{ type: "text", text: raw }] } : [];
  },
  renderMarkdown(node) {
    return (node.content ?? []).map((c) => c.text ?? "").join("");
  },
});

/**
 * Nel testo, `&`, `<` e `>` restano come sono: si scrivono come entità (`&amp;`, `&lt;`)
 * solo dove il Markdown li leggerebbe come entità o come tag HTML.
 */
export function keepPlainSymbols(editor: Editor) {
  const manager = editor.markdown as unknown as {
    encodeTextForMarkdown?: (text: string, node: JSONContent, parent?: JSONContent) => string;
  };
  const original = manager?.encodeTextForMarkdown?.bind(manager);
  if (!original) return;
  manager.encodeTextForMarkdown = (text, node, parent) => {
    const encoded = original(text, node, parent);
    if (encoded === text) return text; // codice, o testo senza simboli da trattare
    return text
      .replace(/&(?=#\d{1,7};|#[xX][0-9a-fA-F]{1,6};|[A-Za-z][A-Za-z0-9]{1,31};)/g, "&amp;")
      .replace(/<(?=[A-Za-z/!?])/g, "&lt;")
      .replace(/([\\`*_[\]~])/g, "\\$1");
  };
}
