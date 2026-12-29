// Ponte verso il sistema: su desktop parla con Rust (Tauri), nel browser usa
// le API web. Il resto dell'interfaccia non sa dove sta girando: è questo che
// renderà semplice la futura versione online.

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import * as dialog from "@tauri-apps/plugin-dialog";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { Marked } from "marked";
import { t } from "./i18n";

// Istanza propria: quella globale di `marked` viene estesa dall'editor.
const md = new Marked({ gfm: true });

export const isDesktop = "__TAURI_INTERNALS__" in window;
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const isWindows = /Win/.test(navigator.platform || navigator.userAgent);

export interface LoadedDocument {
  path: string;
  content: string;
  crlf: boolean;
}

export interface RecentFile {
  path: string;
  label: string;
}

export interface Stats {
  words: number;
  characters: number;
  minutes: number;
}

const MD_FILTER = [{ name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "txt"] }];
const IMAGE_EXT = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"];

export function fileName(path: string | null): string {
  if (!path) return t("untitled");
  return path.split(/[\\/]/).pop() || path;
}

// ------------------------------------------------------------------ desktop

const desktop = {
  readFile: (path: string) => invoke<LoadedDocument>("read_file", { path }),
  writeFile: (path: string, content: string, crlf: boolean) => invoke<void>("write_file", { path, content, crlf }),

  async pickFileToOpen(): Promise<string[]> {
    const res = await dialog.open({ multiple: true, directory: false, filters: MD_FILTER });
    if (!res) return [];
    return Array.isArray(res) ? res : [res];
  },

  pickSavePath: (suggested: string, ext = "md") =>
    dialog.save({
      defaultPath: suggested,
      filters: ext === "html" ? [{ name: "HTML", extensions: ["html"] }] : ext === "pdf" ? [{ name: "PDF", extensions: ["pdf"] }] : MD_FILTER,
    }),

  openPath: (path: string) => invoke<void>("open_path", { path }),
  recentFiles: () => invoke<RecentFile[]>("recent_files"),
  /** Come openPath, ma se il file non c'è più avvisa e lo toglie dall'elenco. */
  openRecent: (path: string) => invoke<void>("open_recent", { path }),
  clearRecent: () => invoke<void>("clear_recent"),
  newWindow: () => invoke<void>("new_window"),
  exportHtml: (path: string, markdown: string, title: string, css?: string) => invoke<void>("export_html", { path, markdown, title, css }),
  renderHtml: (markdown: string) => invoke<string>("render_html", { markdown }),
  writeBinary: (path: string, data: Uint8Array) => invoke<void>("write_binary", data, { headers: { "x-path": encodeURIComponent(path) } }),

  async stats(markdown: string): Promise<Stats> {
    const [words, characters, minutes] = await invoke<[number, number, number]>("document_stats", { markdown });
    return { words, characters, minutes };
  },

  reportDocument: (path: string | null, pristine: boolean) => invoke<void>("report_document", { path, pristine }),
  takePendingFile: () => invoke<string | null>("take_pending_file"),
  /** La finestra ha annullato la chiusura: ferma l'uscita dall'app in corso. */
  cancelQuit: () => invoke<void>("cancel_quit"),
  /** Lingua dei menu nativi (macOS). */
  setLanguage: (lang: string) => invoke<void>("set_language", { lang }),
  // Solo gli eventi indirizzati a questa finestra (`listen` li riceverebbe tutti).
  onPendingFile: (cb: () => void) => getCurrentWindow().listen("pending-file", cb),

  /** true se i file .md si aprono già con Appunto. */
  isDefaultApp: () => invoke<boolean>("is_default_app"),
  /** Rende Appunto l'app predefinita per i .md (su Windows apre le Impostazioni). */
  makeDefaultApp: () => invoke<void>("make_default_app"),

  /** Domanda sì/no con i pulsanti indicati: true se si sceglie il primo. */
  ask: (text: string, title: string, okLabel: string, cancelLabel: string) =>
    dialog.ask(text, { title, kind: "info", okLabel, cancelLabel }),
  onMenu: (cb: (id: string) => void) => getCurrentWindow().listen<string>("menu", (e) => cb(e.payload)),

  /** Chiede cosa fare delle modifiche non salvate: "save" | "discard" | "cancel". */
  async confirmUnsaved(name: string): Promise<"save" | "discard" | "cancel"> {
    const save = t("dialog.save");
    const dontSave = t("dialog.dontSave");
    const r = await dialog.message(t("dialog.unsavedQuestion", { name }), {
      title: t("dialog.unsavedTitle"),
      kind: "warning",
      buttons: { yes: save, no: dontSave, cancel: t("dialog.cancel") },
    });
    if (r === save || r === "Yes") return "save";
    if (r === dontSave || r === "No") return "discard";
    return "cancel";
  },

  async error(text: string) {
    await dialog.message(text, { title: t("dialog.error"), kind: "error" });
  },

  readClipboard: () => readText(),

  async pickImage(): Promise<string | null> {
    const res = await dialog.open({ multiple: false, directory: false, filters: [{ name: t("dialog.images"), extensions: IMAGE_EXT }] });
    return typeof res === "string" ? imageReference(res) : null;
  },

  window: () => getCurrentWindow(),
};

// ------------------------------------------------------------------ browser (base per la versione web)

let browserFiles = new Map<string, File>();

const browser = {
  async readFile(path: string): Promise<LoadedDocument> {
    const f = browserFiles.get(path);
    if (!f) throw new Error(t("dialog.fileUnavailable"));
    const text = (await f.text()).replace(/^﻿/, "");
    return { path, content: text.replace(/\r\n/g, "\n"), crlf: text.includes("\r\n") };
  },
  async writeFile(path: string, content: string) {
    download(fileName(path), content, "text/markdown");
  },
  pickFileToOpen(): Promise<string[]> {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), { type: "file", accept: ".md,.markdown,.txt", multiple: true });
      input.onchange = () => {
        const files = [...(input.files ?? [])];
        browserFiles = new Map(files.map((f) => [f.name, f]));
        resolve(files.map((f) => f.name));
      };
      input.click();
    });
  },
  async pickSavePath(suggested: string) {
    return suggested || `${t("dialog.defaultName")}.md`;
  },
  async exportHtml(path: string, markdown: string, title: string, css = "") {
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const page = `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>${css}</style>\n</head>\n<body>\n<main>\n${await md.parse(markdown)}</main>\n</body>\n</html>\n`;
    download(fileName(path), page, "text/html");
  },
  renderHtml: async (markdown: string) => md.parse(markdown),
  async writeBinary(path: string, data: Uint8Array) {
    download(fileName(path), data, "application/pdf");
  },
  async stats(markdown: string): Promise<Stats> {
    const words = markdown.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return { words, characters: markdown.replace(/\s/g, "").length, minutes: words ? Math.ceil(words / 220) : 0 };
  },
  async confirmUnsaved(name: string) {
    return confirm(t("dialog.unsavedBrowser", { name })) ? ("discard" as const) : ("cancel" as const);
  },
  async error(text: string) {
    alert(text);
  },
  readClipboard: () => navigator.clipboard.readText(),
  /** Nel browser non c'è un percorso su disco: l'immagine viene incorporata. */
  pickImage(): Promise<string | null> {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.readAsDataURL(f);
      };
      input.click();
    });
  },
};

function download(name: string, content: string | Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ------------------------------------------------------------------ immagini locali

let documentPath: string | null = null;

/** Il file aperto: serve per i percorsi relativi delle immagini. */
export function setDocumentPath(path: string | null) {
  documentPath = path;
}

const dirOf = (p: string) => p.replace(/[\\/][^\\/]*$/, "");
const isAbsolute = (p: string) => p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");

/** Percorso da scrivere nel Markdown: relativo al documento se l'immagine sta nella sua cartella. */
function imageReference(path: string): string {
  let ref = path;
  if (documentPath) {
    const dir = dirOf(documentPath);
    if (path.startsWith(dir + "/") || path.startsWith(dir + "\\")) ref = path.slice(dir.length + 1);
  }
  return ref.replace(/\\/g, "/").replace(/ /g, "%20");
}

/** Indirizzo con cui la finestra può mostrare un'immagine scritta nel Markdown. */
export function resolveImageSrc(src: string): string {
  if (!isDesktop || !src || /^(https?|data|blob|asset):/i.test(src) || src.startsWith("http://asset.localhost")) return src;
  let path = src.replace(/^file:\/\//i, "");
  try {
    path = decodeURI(path);
  } catch {}
  if (!isAbsolute(path)) {
    if (!documentPath) return src;
    path = `${dirOf(documentPath)}/${path.replace(/^\.\//, "")}`;
  }
  return convertFileSrc(path);
}

/**
 * Un'immagine del documento come data URL PNG o JPEG (gli unici formati del PDF);
 * gli altri formati vengono convertiti in PNG. null se non si riesce a caricarla.
 */
export async function imageAsDataUrl(src: string): Promise<string | null> {
  const res = await fetch(resolveImageSrc(src));
  if (!res.ok) return null;
  const blob = await res.blob();
  if (/^image\/(png|jpe?g)$/.test(blob.type)) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  }
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return c.toDataURL("image/png");
}

export const platform = {
  readFile: (p: string) => (isDesktop ? desktop.readFile(p) : browser.readFile(p)),
  writeFile: (p: string, c: string, crlf: boolean) => (isDesktop ? desktop.writeFile(p, c, crlf) : browser.writeFile(p, c)),
  pickFileToOpen: () => (isDesktop ? desktop.pickFileToOpen() : browser.pickFileToOpen()),
  pickSavePath: (s: string, ext?: string) => (isDesktop ? desktop.pickSavePath(s, ext) : browser.pickSavePath(s)),
  exportHtml: (p: string, md: string, t: string, css?: string) => (isDesktop ? desktop.exportHtml(p, md, t, css) : browser.exportHtml(p, md, t, css)),
  /** Il Markdown come HTML (per l'anteprima di esportazione). */
  renderHtml: (md: string) => (isDesktop ? desktop.renderHtml(md) : browser.renderHtml(md)),
  writeBinary: (p: string, data: Uint8Array) => (isDesktop ? desktop.writeBinary(p, data) : browser.writeBinary(p, data)),
  stats: (md: string) => (isDesktop ? desktop.stats(md) : browser.stats(md)),
  confirmUnsaved: (n: string) => (isDesktop ? desktop.confirmUnsaved(n) : browser.confirmUnsaved(n)),
  error: (t: string) => (isDesktop ? desktop.error(t) : browser.error(t)),
  readClipboard: () => (isDesktop ? desktop.readClipboard() : browser.readClipboard()),
  /** Fa scegliere un'immagine e restituisce l'indirizzo da scrivere nel Markdown. */
  pickImage: () => (isDesktop ? desktop.pickImage() : browser.pickImage()),
  desktop: isDesktop ? desktop : null,
};
