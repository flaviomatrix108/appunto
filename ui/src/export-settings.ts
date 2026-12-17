// Impostazioni di esportazione (ricordate tra un'esportazione e l'altra) e il foglio
// di stile che le applica: lo stesso per l'anteprima e per l'HTML esportato, e il più
// vicino possibile al PDF (stessi caratteri, dimensioni in punti, margini in mm).

import { t } from "./i18n";

export type ExportFormat = "pdf" | "html";
export type PageSize = "a4" | "a5" | "a3" | "letter" | "full";
export type ExportFont = "sans" | "serif" | "mono";

export interface ExportSettings {
  format: ExportFormat;
  page: PageSize;
  font: ExportFont;
  /** Dimensione del testo, in punti. */
  size: number;
  /** Margini, in millimetri. */
  margin: number;
}

/** Dimensioni in punti (1/72 di pollice). "Completa" è una pagina unica alta quanto il testo. */
export const PAGE_SIZES: Record<PageSize, { width: number; height?: number }> = {
  a4: { width: 595.28, height: 841.89 },
  a5: { width: 419.53, height: 595.28 },
  a3: { width: 841.89, height: 1190.55 },
  letter: { width: 612, height: 792 },
  full: { width: 595.28 },
};

/** Nome del formato pagina nella lingua corrente. */
export function pageLabel(p: PageSize): string {
  return p === "letter" ? t("export.letter") : p === "full" ? t("export.full") : p.toUpperCase();
}

export const FONT_STACKS: Record<ExportFont, string> = {
  sans: "Helvetica, Arial, sans-serif",
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
};

const KEY = "appunto.export";
const DEFAULTS: ExportSettings = { format: "pdf", page: "a4", font: "sans", size: 11, margin: 20 };

export function loadExportSettings(): ExportSettings {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") } as ExportSettings;
    if (!(s.page in PAGE_SIZES)) s.page = DEFAULTS.page;
    if (!(s.font in FONT_STACKS)) s.font = DEFAULTS.font;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveExportSettings(s: ExportSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** Foglio di stile del documento esportato. `scope` limita le regole a un contenitore (anteprima). */
export function exportCss(s: ExportSettings, scope = ""): string {
  const p = PAGE_SIZES[s.page];
  const $ = (sel: string) => sel.split(",").map((x) => `${scope} ${x.trim()}`.trim()).join(",");
  const page = scope ? "" : `@page{size:${p.height ? `${p.width}pt ${p.height}pt` : `${p.width}pt auto`};margin:${s.margin}mm}`;
  const body = scope
    ? `${scope}{font:${s.size}pt/1.4 ${FONT_STACKS[s.font]};color:#222;padding:${s.margin}mm;background:#fff}`
    : `body{margin:0;background:#fff;color:#222;font:${s.size}pt/1.4 ${FONT_STACKS[s.font]}}` +
      `main{max-width:${p.width}pt;margin:0 auto;padding:${s.margin}mm;box-sizing:border-box}` +
      `@media print{main{max-width:none;padding:0}}`;
  return (
    page +
    body +
    `${$("h1,h2,h3,h4,h5,h6")}{color:#1f4f4a;line-height:1.15;margin:1.1em 0 .45em}` +
    `${$("h1")}{font-size:2em}${$("h2")}{font-size:1.6em}${$("h3")}{font-size:1.3em}${$("h4")}{font-size:1.12em}${$("h5,h6")}{font-size:1em}` +
    `${scope ? `${scope} > :first-child` : "main > :first-child"}{margin-top:0}` +
    `${$("p,ul,ol,pre,blockquote,table")}{margin:0 0 .6em}` +
    `${$("ul,ol")}{padding-left:1.6em}${$("li::marker")}{color:#1f4f4a}` +
    `${$("ul:has(> li > input[type=checkbox])")}{list-style:none;padding-left:.2em}` +
    `${$("input[type=checkbox]")}{accent-color:#1f4f4a;margin:0 .5em 0 0}` +
    `${$("a")}{color:#2c6a62}` +
    `${$("code")}{font-family:${FONT_STACKS.mono};font-size:.9em;color:#8a3f27;background:#f4ecdc;padding:.05em .25em}` +
    `${$("pre")}{background:#f4ecdc;padding:.6em .8em;overflow:auto;white-space:pre-wrap}` +
    `${$("pre code")}{color:#222;background:none;padding:0;font-size:.85em}` +
    `${$("blockquote")}{border-left:3px solid #b9e5c8;padding-left:1em;color:#666;font-style:italic;margin-left:0}` +
    `${$("table")}{border-collapse:collapse;width:100%}` +
    `${$("th,td")}{border:.5pt solid #d9d9d9;padding:.3em .5em;text-align:left}${$("th")}{background:#f4ecdc}` +
    `${$("hr")}{border:0;border-top:.75pt solid #d9d9d9;margin:.6em 0 1.2em}` +
    `${$("img")}{max-width:100%;display:block;margin:0 auto}`
  );
}
