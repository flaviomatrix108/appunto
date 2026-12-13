// Ponte verso il sistema: su desktop parla con Rust (Tauri), nel browser usa
// le API web. Il resto dell'interfaccia non sa dove sta girando: è questo che
// renderà semplice la futura versione online.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import * as dialog from "@tauri-apps/plugin-dialog";

export const isDesktop = "__TAURI_INTERNALS__" in window;
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export interface LoadedDocument {
  path: string;
  content: string;
  crlf: boolean;
}

export interface Stats {
  words: number;
  characters: number;
  minutes: number;
}

const MD_FILTER = [{ name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "txt"] }];

export function fileName(path: string | null): string {
  if (!path) return "Senza titolo";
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
      filters: ext === "html" ? [{ name: "HTML", extensions: ["html"] }] : MD_FILTER,
    }),

  openPath: (path: string) => invoke<void>("open_path", { path }),
  newWindow: () => invoke<void>("new_window"),
  exportHtml: (path: string, markdown: string, title: string) => invoke<void>("export_html", { path, markdown, title }),

  async stats(markdown: string): Promise<Stats> {
    const [words, characters, minutes] = await invoke<[number, number, number]>("document_stats", { markdown });
    return { words, characters, minutes };
  },

  reportDocument: (path: string | null, pristine: boolean) => invoke<void>("report_document", { path, pristine }),
  takePendingFile: () => invoke<string | null>("take_pending_file"),
  onPendingFile: (cb: () => void) => listen("pending-file", cb),
  onMenu: (cb: (id: string) => void) => listen<string>("menu", (e) => cb(e.payload)),

  /** Chiede cosa fare delle modifiche non salvate: "save" | "discard" | "cancel". */
  async confirmUnsaved(name: string): Promise<"save" | "discard" | "cancel"> {
    const r = await dialog.message(`Vuoi salvare le modifiche a “${name}”?`, {
      title: "Modifiche non salvate",
      kind: "warning",
      buttons: { yes: "Salva", no: "Non salvare", cancel: "Annulla" },
    });
    if (r === "Salva" || r === "Yes") return "save";
    if (r === "Non salvare" || r === "No") return "discard";
    return "cancel";
  },

  async error(text: string) {
    await dialog.message(text, { title: "Errore", kind: "error" });
  },

  window: () => getCurrentWindow(),
};

// ------------------------------------------------------------------ browser (base per la versione web)

let browserFiles = new Map<string, File>();

const browser = {
  async readFile(path: string): Promise<LoadedDocument> {
    const f = browserFiles.get(path);
    if (!f) throw new Error("File non disponibile");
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
    return suggested || "documento.md";
  },
  async exportHtml(path: string, markdown: string, _title: string) {
    download(fileName(path), markdown, "text/html");
  },
  async stats(markdown: string): Promise<Stats> {
    const words = markdown.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return { words, characters: markdown.replace(/\s/g, "").length, minutes: words ? Math.ceil(words / 220) : 0 };
  },
  async confirmUnsaved(name: string) {
    return confirm(`Ci sono modifiche non salvate in “${name}”. Uscire comunque?`) ? ("discard" as const) : ("cancel" as const);
  },
  async error(text: string) {
    alert(text);
  },
};

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const platform = {
  readFile: (p: string) => (isDesktop ? desktop.readFile(p) : browser.readFile(p)),
  writeFile: (p: string, c: string, crlf: boolean) => (isDesktop ? desktop.writeFile(p, c, crlf) : browser.writeFile(p, c)),
  pickFileToOpen: () => (isDesktop ? desktop.pickFileToOpen() : browser.pickFileToOpen()),
  pickSavePath: (s: string, ext?: string) => (isDesktop ? desktop.pickSavePath(s, ext) : browser.pickSavePath(s)),
  exportHtml: (p: string, md: string, t: string) => (isDesktop ? desktop.exportHtml(p, md, t) : browser.exportHtml(p, md, t)),
  stats: (md: string) => (isDesktop ? desktop.stats(md) : browser.stats(md)),
  confirmUnsaved: (n: string) => (isDesktop ? desktop.confirmUnsaved(n) : browser.confirmUnsaved(n)),
  error: (t: string) => (isDesktop ? desktop.error(t) : browser.error(t)),
  desktop: isDesktop ? desktop : null,
};
