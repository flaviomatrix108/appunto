// Impostazioni: salvate in localStorage e condivise in tempo reale tra tutte
// le finestre (l'evento "storage" arriva alle altre finestre).

import type { LangSetting } from "./i18n";

export type Theme = "light" | "dark" | "system";
export type ViewMode = "rich" | "source";
export type FontFamily = "sans" | "serif" | "mono";
export type Width = "narrow" | "medium" | "wide";

export interface Settings {
  theme: Theme;
  view: ViewMode;
  font: FontFamily;
  fontSize: number;
  width: Width;
  wordCount: boolean;
  spellcheck: boolean;
  language: LangSetting;
}

const KEY = "appunto.settings";

export const defaults: Settings = {
  theme: "system",
  view: "rich",
  font: "sans",
  fontSize: 16,
  width: "medium",
  wordCount: true,
  spellcheck: false,
  language: "system",
};

type Listener = (s: Settings, changed: Partial<Settings>) => void;
const listeners = new Set<Listener>();

function load(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...defaults };
  }
}

let current = load();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l(current, patch));
}

export function onSettingsChange(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

// La modalità di visualizzazione resta per-finestra: cambiarla in una finestra
// non deve stravolgere le altre. Tutto il resto si propaga.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  const next = load();
  const changed: Partial<Settings> = {};
  for (const k of Object.keys(next) as (keyof Settings)[]) {
    if (k === "view") continue;
    if (next[k] !== current[k]) (changed as Record<string, unknown>)[k] = next[k];
  }
  current = { ...next, view: current.view };
  if (Object.keys(changed).length) listeners.forEach((l) => l(current, changed));
});

// ------------------------------------------------------------------ applicazione visiva

const media = window.matchMedia("(prefers-color-scheme: dark)");

export function resolvedTheme(s = current): "light" | "dark" {
  return s.theme === "system" ? (media.matches ? "dark" : "light") : s.theme;
}

export function applyAppearance(s = current) {
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme(s);
  root.dataset.font = s.font;
  root.dataset.width = s.width;
  root.style.setProperty("--text-size", `${s.fontSize}px`);
  root.classList.toggle("show-count", s.wordCount);
}

media.addEventListener("change", () => {
  if (current.theme === "system") {
    applyAppearance();
    listeners.forEach((l) => l(current, { theme: "system" }));
  }
});
