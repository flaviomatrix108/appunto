// Quello che finisce negli appunti copiando dal testo formattato. Tiptap mette ogni voce
// di elenco in un paragrafo e separa ogni livello con righe vuote: incollate altrove, le
// liste risultavano distanziate. Qui le voci restano una sotto l'altra, in HTML e in testo.

import { Extension } from "@tiptap/core";
import { DOMSerializer, type Fragment, type Node as PMNode, type Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

// ------------------------------------------------------------------ testo semplice

const inlineText = (n: PMNode) => n.textBetween(0, n.content.size, "", (leaf) => (leaf.type.name === "hardBreak" ? "\n" : ""));

function children(parent: PMNode | Fragment): PMNode[] {
  const out: PMNode[] = [];
  parent.forEach((n) => out.push(n));
  return out;
}

/** Il segno davanti a una voce: "- ", "3. " oppure "- [x] ". */
function marker(list: PMNode, item: PMNode, index: number): string {
  if (list.type.name === "orderedList") return `${(list.attrs.start ?? 1) + index}. `;
  if (list.type.name === "taskList") return item.attrs.checked ? "- [x] " : "- [ ] ";
  return "- ";
}

function blockText(n: PMNode): string {
  if (n.isTextblock) return inlineText(n);
  switch (n.type.name) {
    case "bulletList":
    case "orderedList":
    case "taskList":
      return children(n)
        .map((item, i) => {
          const mark = marker(n, item, i);
          // Le righe successive e i sottoelenchi rientrano sotto il testo della voce.
          const indent = " ".repeat(n.type.name === "taskList" ? 2 : mark.length);
          return mark + blocksText(item, "\n").replace(/\n(?=[^\n])/g, `\n${indent}`);
        })
        .join("\n");
    case "table":
      return blocksText(n, "\n");
    case "tableRow":
      return children(n)
        .map((cell) => blocksText(cell, " "))
        .join("\t");
    default:
      return blocksText(n, "\n\n");
  }
}

function blocksText(parent: PMNode | Fragment, separator: string): string {
  return children(parent).map(blockText).filter(Boolean).join(separator);
}

export function sliceToText(slice: Slice): string {
  // Una selezione dentro un solo paragrafo o una sola voce è semplice testo, senza segni di elenco.
  let content = slice.content;
  while (content.childCount === 1) {
    const only = content.firstChild!;
    if (only.isTextblock) return inlineText(only);
    content = only.content;
  }
  return blocksText(slice.content, "\n\n");
}

// ------------------------------------------------------------------ HTML

/** `<li><p>voce</p></li>` diventa `<li>voce</li>`; le voci con più paragrafi restano come sono. */
function tightenLists(root: ParentNode) {
  for (const li of root.querySelectorAll("li")) {
    // Nelle liste di controllo il contenuto sta in un <div> accanto alla casella.
    const box = li.querySelector(":scope > label + div");
    box?.replaceWith(...box.childNodes);
    const paragraphs = li.querySelectorAll(":scope > p");
    if (paragraphs.length === 1) paragraphs[0].replaceWith(...paragraphs[0].childNodes);
  }
}

class ClipboardSerializer extends DOMSerializer {
  serializeFragment(...args: Parameters<DOMSerializer["serializeFragment"]>) {
    const dom = super.serializeFragment(...args);
    // Le chiamate interne ricevono un elemento di destinazione: basta sistemare il risultato finale.
    if (!args[2]) tightenLists(dom as DocumentFragment);
    return dom;
  }
}

export const Clipboard = Extension.create({
  name: "tightClipboard",
  priority: 1000, // prima del serializzatore di testo di Tiptap
  addProseMirrorPlugins() {
    const { schema } = this.editor;
    return [
      new Plugin({
        props: {
          clipboardTextSerializer: sliceToText,
          clipboardSerializer: new ClipboardSerializer(DOMSerializer.nodesFromSchema(schema), DOMSerializer.marksFromSchema(schema)),
        },
      }),
    ];
  },
});
