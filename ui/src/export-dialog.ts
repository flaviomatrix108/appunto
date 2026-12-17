// Finestra di esportazione: formato (PDF o HTML), pagina, carattere, dimensione del
// testo e margini, con un'anteprima della prima pagina che si aggiorna mentre si cambia.

import { icons } from "./icons";
import {
  exportCss,
  loadExportSettings,
  PAGE_SIZES,
  pageLabel,
  saveExportSettings,
  type ExportSettings,
} from "./export-settings";
import { imageAsDataUrl, platform, resolveImageSrc } from "./platform";
import { num, onLangChange, t } from "./i18n";

const PT = 4 / 3; // pixel per punto

type Option<K extends keyof ExportSettings> = { value: ExportSettings[K]; label: string };

export interface ExportSource {
  markdown(): string;
  /** Nome del file senza estensione. */
  baseName(): string;
}

export class ExportDialog {
  private overlay = document.createElement("div");
  private s = loadExportSettings();
  private refreshers: (() => void)[] = [];
  private previewArea!: HTMLElement;
  private pageEl!: HTMLElement;
  private docEl!: HTMLElement;
  private styleEl = document.createElement("style");
  private info!: HTMLElement;
  private exportBtn!: HTMLButtonElement;
  private html = "";
  private busy = false;
  private returnFocus: HTMLElement | null = null;

  constructor(private source: ExportSource) {
    this.overlay.className = "export-overlay";
    this.build();
    onLangChange(() => {
      this.overlay.replaceChildren();
      this.refreshers = [];
      this.build();
      if (this.isOpen) {
        this.refresh();
        this.layoutPreview();
      }
    });
    this.overlay.addEventListener("mousedown", (e) => {
      if (e.target === this.overlay) this.close();
    });
    this.overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        this.export();
      }
    });
    window.addEventListener("resize", () => this.isOpen && this.layoutPreview());
  }

  get isOpen() {
    return this.overlay.isConnected;
  }

  async open() {
    if (this.isOpen) return;
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.s = loadExportSettings();
    document.body.append(this.overlay);
    this.refresh();
    try {
      this.html = await platform.renderHtml(this.source.markdown());
    } catch {
      this.html = "";
    }
    this.docEl.innerHTML = this.html;
    for (const img of this.docEl.querySelectorAll("img")) img.src = resolveImageSrc(img.getAttribute("src") ?? "");
    this.docEl.querySelectorAll("input").forEach((i) => (i.disabled = true));
    requestAnimationFrame(() => {
      this.overlay.classList.add("visible");
      this.layoutPreview();
      this.exportBtn.focus();
    });
  }

  close() {
    if (!this.isOpen || this.busy) return;
    this.overlay.classList.remove("visible");
    this.overlay.remove();
    this.returnFocus?.focus();
  }

  // ---------------------------------------------------------------- costruzione

  private build() {
    const card = document.createElement("div");
    card.className = "export-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", t("export.title"));

    const side = document.createElement("div");
    side.className = "export-side";
    side.innerHTML = `<div class="export-title">${t("export.title")}</div>`;
    side.append(
      this.segmented(t("export.format"), "format", [
        { value: "pdf", label: "PDF" },
        { value: "html", label: "HTML" },
      ]),
      this.segmented(t("export.page"), "page", (Object.keys(PAGE_SIZES) as (keyof typeof PAGE_SIZES)[]).map((k) => ({ value: k, label: pageLabel(k) }))),
      this.segmented(t("export.font"), "font", [
        { value: "sans", label: "Sans" },
        { value: "serif", label: "Serif" },
        { value: "mono", label: "Mono" },
      ]),
      this.slider(t("export.textSize"), "size", 8, 16, 0.5, "pt"),
      this.slider(t("export.margins"), "margin", 5, 40, 1, "mm"),
    );

    const actions = document.createElement("div");
    actions.className = "export-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn";
    cancel.textContent = t("export.cancel");
    cancel.addEventListener("click", () => this.close());
    this.exportBtn = document.createElement("button");
    this.exportBtn.type = "button";
    this.exportBtn.className = "btn primary";
    this.exportBtn.addEventListener("click", () => this.export());
    actions.append(cancel, this.exportBtn);
    side.append(actions);

    this.previewArea = document.createElement("div");
    this.previewArea.className = "export-preview";
    const frame = document.createElement("div");
    frame.className = "export-page-frame";
    this.pageEl = document.createElement("div");
    this.pageEl.className = "export-page";
    this.docEl = document.createElement("div");
    this.docEl.className = "export-doc";
    this.pageEl.append(this.docEl);
    frame.append(this.pageEl);
    this.info = document.createElement("div");
    this.info.className = "export-info";
    this.previewArea.append(this.styleEl, frame, this.info);

    card.append(side, this.previewArea);
    this.overlay.append(card);
  }

  private row(label: string) {
    const r = document.createElement("div");
    r.className = "settings-row stacked";
    const l = document.createElement("span");
    l.className = "settings-label";
    l.textContent = label;
    r.append(l);
    return r;
  }

  private segmented<K extends keyof ExportSettings>(label: string, key: K, options: Option<K>[]) {
    const r = this.row(label);
    const seg = document.createElement("div");
    seg.className = "segmented";
    const btns = options.map((o) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = o.label;
      b.addEventListener("click", () => this.set({ [key]: o.value } as Partial<ExportSettings>));
      seg.append(b);
      return b;
    });
    this.refreshers.push(() => btns.forEach((b, i) => b.classList.toggle("active", this.s[key] === options[i].value)));
    r.append(seg);
    return r;
  }

  private slider(label: string, key: "size" | "margin", min: number, max: number, step: number, unit: string) {
    const r = this.row(label);
    r.classList.remove("stacked");
    const wrap = document.createElement("div");
    wrap.className = "slider";
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.setAttribute("aria-label", label);
    const out = document.createElement("output");
    input.addEventListener("input", () => this.set({ [key]: Number(input.value) }));
    this.refreshers.push(() => {
      input.value = String(this.s[key]);
      out.textContent = `${num(this.s[key])} ${unit}`;
    });
    wrap.append(input, out);
    r.append(wrap);
    return r;
  }

  private set(patch: Partial<ExportSettings>) {
    this.s = { ...this.s, ...patch };
    saveExportSettings(this.s);
    this.refresh();
    this.layoutPreview();
  }

  private refresh() {
    this.refreshers.forEach((f) => f());
    this.styleEl.textContent = exportCss(this.s, ".export-doc");
    this.exportBtn.innerHTML = `${icons.export}<span>${t("export.button", { format: this.s.format.toUpperCase() })}</span>`;
  }

  // ---------------------------------------------------------------- anteprima

  /** Disegna la pagina in scala dentro l'area di anteprima. */
  private layoutPreview() {
    const p = PAGE_SIZES[this.s.page];
    const w = p.width * PT;
    const area = this.previewArea.getBoundingClientRect();
    const availW = area.width - 64;
    const availH = area.height - 80;
    this.pageEl.style.width = `${w}px`;
    this.docEl.style.minHeight = "";

    let h: number;
    if (p.height) {
      h = p.height * PT;
      this.pageEl.classList.remove("full");
    } else {
      // "Completa": una pagina sola, alta quanto il testo.
      this.pageEl.style.height = "auto";
      h = Math.max(this.docEl.scrollHeight, w * 0.5);
      this.pageEl.classList.add("full");
    }
    const k = Math.min(availW / w, p.height ? availH / h : Infinity, 1);
    this.pageEl.style.height = `${h}px`;
    this.pageEl.style.transform = `scale(${k})`;
    const frame = this.pageEl.parentElement!;
    frame.style.width = `${w * k}px`;
    frame.style.height = `${h * k}px`;

    if (p.height) {
      const usable = h - (this.s.margin / 25.4) * 96 * 2;
      const pages = Math.max(1, Math.ceil((this.docEl.scrollHeight - (this.s.margin / 25.4) * 96 * 2) / usable));
      const pdfInfo = pages === 1 ? t("export.onePage") : t("export.pages", { n: pages });
      this.info.textContent = `${pageLabel(this.s.page)} · ${this.s.format === "pdf" ? pdfInfo : t("export.pageWidth")}`;
    } else {
      this.info.textContent = t(this.s.format === "pdf" ? "export.fullPdf" : "export.fullHtml");
    }
  }

  // ---------------------------------------------------------------- esportazione

  private async export() {
    if (this.busy) return;
    const s = this.s;
    const base = this.source.baseName();
    const path = await platform.pickSavePath(`${base}.${s.format}`, s.format);
    if (!path) return;
    this.busy = true;
    this.exportBtn.disabled = true;
    this.exportBtn.querySelector("span")!.textContent = t("export.busy");
    try {
      const md = this.source.markdown();
      if (s.format === "pdf") {
        const { markdownToPdf } = await import("./export-pdf");
        await platform.writeBinary(path, await markdownToPdf(md, base, s, imageAsDataUrl));
      } else {
        await platform.exportHtml(path, md, base, exportCss(s));
      }
      this.busy = false;
      this.close();
    } catch (e) {
      this.busy = false;
      await platform.error(`${t("dialog.exportFailed")}\n\n${e}`);
    } finally {
      this.busy = false;
      this.exportBtn.disabled = false;
      this.refresh();
    }
  }
}
