// Esportazione in PDF: il Markdown viene letto con `marked` e trasformato in un
// documento pdfmake (testo vero, selezionabile, con salti pagina automatici).
// I caratteri sono quelli standard del PDF (Helvetica, Times, Courier): non serve
// incorporarli, ma coprono solo l'alfabeto latino occidentale.

import { Marked, type Token, type Tokens } from "marked";
import type { ExportSettings } from "./export-settings";
import { PAGE_SIZES } from "./export-settings";

type Node = Record<string, unknown> | string;
type Run = Record<string, unknown>;

const FONTS = { sans: "Helvetica", serif: "Times", mono: "Courier" } as const;
const MM = 72 / 25.4;

const COLORS = {
  text: "#222222",
  heading: "#1f4f4a",
  muted: "#666666",
  link: "#2c6a62",
  codeBg: "#f4ecdc",
  code: "#8a3f27",
  rule: "#d9d9d9",
  quote: "#b9e5c8",
};

// ------------------------------------------------------------------ testo compatibile con i font standard

// Caratteri della codifica WinAnsi oltre al Latin-1.
const WIN_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACE: Record<string, string> = {
  "→": "->", "←": "<-", "⇒": "=>", "≤": "<=", "≥": ">=", "≠": "!=", "✓": "v", "✔": "v", "✗": "x", "✘": "x",
  " ": " ", " ": " ", " ": " ", "‐": "-", "‑": "-", "−": "-", "′": "'", "″": '"',
};

function safe(text: string): string {
  let out = "";
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || c === 0x0a || WIN_EXTRA.has(ch)) out += ch;
    else if (REPLACE[ch] !== undefined) out += REPLACE[ch];
    else if (c === 0x09) out += "    ";
    else {
      // Lettere accentate non previste: si tiene la lettera base (ő → o).
      const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
      if (base !== ch && [...base].every((b) => b.charCodeAt(0) < 0x100)) out += base;
    }
  }
  return out;
}

const decode = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'" })[e as string]!);

// ------------------------------------------------------------------ conversione

interface Ctx {
  s: ExportSettings;
  font: string;
  size: number;
  width: number; // larghezza utile della pagina, in punti
  images: Map<string, string | null>;
}

interface InlineStyle {
  bold?: boolean;
  italics?: boolean;
  strike?: boolean;
  underline?: boolean;
  code?: boolean;
  link?: string;
}

function inline(tokens: Token[] | undefined, ctx: Ctx, style: InlineStyle = {}): Run[] {
  const out: Run[] = [];
  let underline = style.underline ?? false;
  for (const t of tokens ?? []) {
    const st = { ...style, underline };
    switch (t.type) {
      case "text":
      case "escape":
        if ("tokens" in t && t.tokens?.length) out.push(...inline(t.tokens, ctx, st));
        else out.push(run(decode(t.text), ctx, st));
        break;
      case "strong":
        out.push(...inline(t.tokens, ctx, { ...st, bold: true }));
        break;
      case "em":
        out.push(...inline(t.tokens, ctx, { ...st, italics: true }));
        break;
      case "del":
        out.push(...inline(t.tokens, ctx, { ...st, strike: true }));
        break;
      case "codespan":
        out.push(run(decode(t.text), ctx, { ...st, code: true }));
        break;
      case "link":
        out.push(...inline(t.tokens, ctx, { ...st, link: t.href }));
        break;
      case "image":
        out.push(run(t.text ? `[${t.text}]` : "", ctx, { ...st, italics: true }));
        break;
      case "br":
        out.push({ text: "\n" });
        break;
      case "html": {
        const tag = t.text.trim().toLowerCase();
        if (tag === "<u>") underline = true;
        else if (tag === "</u>") underline = false;
        else if (/^<br\s*\/?>$/.test(tag)) out.push({ text: "\n" });
        else {
          const plain = t.text.replace(/<[^>]*>/g, "");
          if (plain) out.push(run(decode(plain), ctx, st));
        }
        break;
      }
      default:
        if ("text" in t && typeof t.text === "string") out.push(run(decode(t.text), ctx, st));
    }
  }
  return out;
}

function run(text: string, ctx: Ctx, st: InlineStyle): Run {
  const r: Run = { text: safe(text) };
  if (st.bold) r.bold = true;
  if (st.italics) r.italics = true;
  const deco = [st.strike && "lineThrough", st.underline && "underline"].filter(Boolean);
  if (st.link) {
    r.link = st.link;
    r.color = COLORS.link;
    deco.push("underline");
  }
  if (deco.length) r.decoration = deco.length === 1 ? deco[0] : deco;
  if (st.code) {
    r.font = FONTS.mono;
    r.fontSize = ctx.size * 0.9;
    r.color = COLORS.code;
    r.background = COLORS.codeBg;
  }
  return r;
}

function block(t: Token, ctx: Ctx, tight = false): Node | null {
  const { size } = ctx;
  const gap = tight ? 2 : size * 0.6;
  switch (t.type) {
    case "space":
      return null;
    case "heading": {
      const scale = [2, 1.6, 1.3, 1.12, 1, 1][t.depth - 1];
      return {
        text: inline(t.tokens, ctx),
        fontSize: size * scale,
        bold: true,
        color: COLORS.heading,
        lineHeight: 1.15,
        margin: [0, size * (t.depth <= 2 ? 1.2 : 0.9), 0, size * 0.45],
        headlineLevel: t.depth,
      };
    }
    case "paragraph":
    case "text": {
      const tokens = "tokens" in t ? t.tokens : undefined;
      // Un paragrafo fatto solo di un'immagine diventa un'immagine a tutta larghezza.
      const only = tokens?.filter((x) => !(x.type === "text" && !x.raw.trim()));
      if (only?.length === 1 && only[0].type === "image") return image(only[0] as Tokens.Image, ctx, gap);
      return { text: inline(tokens ?? [{ type: "text", raw: t.raw, text: t.text } as Token], ctx), margin: [0, 0, 0, gap] };
    }
    case "list":
      return list(t as Tokens.List, ctx, gap);
    case "blockquote":
      return {
        table: { widths: ["*"], body: [[{ stack: blocks(t.tokens ?? [], ctx), color: COLORS.muted, italics: true }]] },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: (i: number) => (i === 0 ? 3 : 0),
          vLineColor: () => COLORS.quote,
          paddingLeft: () => size,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0,
        },
        margin: [0, 0, 0, gap],
      };
    case "code":
      return {
        table: {
          widths: ["*"],
          body: [[{ text: safe(t.text), font: FONTS.mono, fontSize: size * 0.85, lineHeight: 1.25, preserveLeadingSpaces: true, color: COLORS.text }]],
        },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: () => 0,
          fillColor: () => COLORS.codeBg,
          paddingLeft: () => size * 0.8,
          paddingRight: () => size * 0.8,
          paddingTop: () => size * 0.6,
          paddingBottom: () => size * 0.6,
        },
        margin: [0, 0, 0, gap],
      };
    case "table":
      return table(t as Tokens.Table, ctx, gap);
    case "hr":
      return {
        canvas: [{ type: "line", x1: 0, y1: 0, x2: ctx.width, y2: 0, lineWidth: 0.75, lineColor: COLORS.rule }],
        margin: [0, size * 0.6, 0, size * 1.2],
      };
    case "html": {
      const plain = decode(t.text.replace(/<[^>]*>/g, "")).trim();
      return plain ? { text: safe(plain), margin: [0, 0, 0, gap] } : null;
    }
    default:
      return null;
  }
}

function blocks(tokens: Token[], ctx: Ctx, tight = false): Node[] {
  return tokens.map((t) => block(t, ctx, tight)).filter((n): n is Node => n !== null);
}

function list(t: Tokens.List, ctx: Ctx, gap: number): Node {
  const { size } = ctx;
  const items = t.items.map((item) => {
    const content = blocks(item.tokens.filter((x) => x.type !== "checkbox"), ctx, !t.loose);
    if (!item.task) return { stack: content };
    // Lista di controllo: casella disegnata (i font standard non hanno ☐/☑).
    const box = size * 0.75;
    const shapes: Record<string, unknown>[] = [
      { type: "rect", x: 0, y: size * 0.25, w: box, h: box, r: 2, lineWidth: 0.8, lineColor: COLORS.heading },
    ];
    if (item.checked) {
      shapes.push({
        type: "polyline",
        points: [
          { x: box * 0.22, y: size * 0.25 + box * 0.52 },
          { x: box * 0.42, y: size * 0.25 + box * 0.74 },
          { x: box * 0.8, y: size * 0.25 + box * 0.28 },
        ],
        lineWidth: 1.2,
        lineColor: COLORS.heading,
      });
    }
    return {
      listType: "none",
      columns: [
        { width: box + size * 0.5, canvas: shapes },
        { width: "*", stack: content, ...(item.checked ? { color: COLORS.muted, decoration: "lineThrough" } : {}) },
      ],
    };
  });
  const node: Record<string, unknown> = t.ordered ? { ol: items, start: Number(t.start) || 1 } : { ul: items };
  if (t.items.every((i) => i.task)) node.type = "none";
  node.margin = [0, 0, 0, gap];
  node.markerColor = COLORS.heading;
  return node;
}

function table(t: Tokens.Table, ctx: Ctx, gap: number): Node {
  const align = (i: number) => t.align[i] ?? "left";
  const cell = (c: Tokens.TableCell, i: number, header: boolean) => ({
    text: inline(c.tokens, ctx),
    bold: header,
    alignment: align(i),
    fillColor: header ? COLORS.codeBg : undefined,
  });
  return {
    table: {
      headerRows: 1,
      widths: t.header.map(() => "*"),
      body: [t.header.map((c, i) => cell(c, i, true)), ...t.rows.map((r) => r.map((c, i) => cell(c, i, false)))],
    },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => COLORS.rule,
      vLineColor: () => COLORS.rule,
      paddingLeft: () => ctx.size * 0.5,
      paddingRight: () => ctx.size * 0.5,
      paddingTop: () => ctx.size * 0.3,
      paddingBottom: () => ctx.size * 0.3,
    },
    margin: [0, 0, 0, gap],
  };
}

function image(t: Tokens.Image, ctx: Ctx, gap: number): Node {
  const data = ctx.images.get(t.href);
  if (!data) return { text: safe(t.text ? `[Immagine: ${t.text}]` : "[Immagine]"), italics: true, color: COLORS.muted, margin: [0, 0, 0, gap] };
  return { image: data, fit: [ctx.width, ctx.width * 1.2], alignment: "center", margin: [0, 0, 0, gap] };
}

function collectImages(tokens: Token[], out: Set<string>) {
  for (const t of tokens) {
    if (t.type === "image") out.add((t as Tokens.Image).href);
    if ("tokens" in t && t.tokens) collectImages(t.tokens, out);
    if (t.type === "list") for (const i of (t as Tokens.List).items) collectImages(i.tokens, out);
    if (t.type === "table") {
      const tb = t as Tokens.Table;
      for (const c of [...tb.header, ...tb.rows.flat()]) collectImages(c.tokens, out);
    }
  }
}

// ------------------------------------------------------------------ generazione

/** Crea il PDF. `loadImage` restituisce l'immagine come data URL PNG/JPEG (o null). */
export async function markdownToPdf(
  markdown: string,
  title: string,
  s: ExportSettings,
  loadImage: (src: string) => Promise<string | null>,
): Promise<Uint8Array> {
  const [{ default: pdfMake }, helvetica, times, courier] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/standard-fonts/Helvetica"),
    import("pdfmake/build/standard-fonts/Times"),
    import("pdfmake/build/standard-fonts/Courier"),
  ]);
  for (const f of [helvetica, times, courier]) pdfMake.addFontContainer(f.default ?? f);

  const page = PAGE_SIZES[s.page];
  const margin = s.margin * MM;
  const tokens = new Marked({ gfm: true }).lexer(markdown); // istanza propria: quella globale è estesa dall'editor

  const srcs = new Set<string>();
  collectImages(tokens, srcs);
  const images = new Map<string, string | null>();
  await Promise.all([...srcs].map(async (src) => images.set(src, await loadImage(src).catch(() => null))));

  const ctx: Ctx = { s, font: FONTS[s.font], size: s.size, width: page.width - margin * 2, images };
  const doc = {
    pageSize: { width: page.width, height: page.height ?? "auto" },
    pageMargins: [margin, margin, margin, margin],
    info: { title: safe(title), creator: "Appunto" },
    content: blocks(tokens, ctx),
    defaultStyle: { font: ctx.font, fontSize: s.size, lineHeight: 1.4, color: COLORS.text },
    // Un titolo non resta da solo in fondo alla pagina: va alla pagina dopo col suo testo.
    pageBreakBefore: (node: { headlineLevel?: number }, q: { getFollowingNodesOnPage(): unknown[] }) =>
      !!node.headlineLevel && q.getFollowingNodesOnPage().length === 0,
  };
  const buffer = await pdfMake.createPdf(doc as never).getBuffer();
  return new Uint8Array(buffer);
}
