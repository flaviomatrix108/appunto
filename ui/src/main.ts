import "./style.css";
import { icons } from "./icons";
import { RichEditor } from "./editor-rich";
import { SourceEditor } from "./editor-source";
import { Toolbar } from "./toolbar";
import { SettingsPanel } from "./settings-panel";
import { openMenu, closeMenu, isMenuOpen, type MenuEntry } from "./menu";
import { setupContextMenu } from "./context-menu";
import { SlashMenu } from "./slash-menu";
import { ExportDialog } from "./export-dialog";
import { applyAppearance, getSettings, onSettingsChange, resolvedTheme, updateSettings } from "./settings";
import { fileName, isDesktop, isMac, platform, setDocumentPath, type RecentFile } from "./platform";
import { getLang, num, onLangChange, resolveLang, setLang, t } from "./i18n";
import { askDefaultAppOnce } from "./default-app";
import { checkForUpdate } from "./update";

// La lingua va scelta prima di costruire qualsiasi parte dell'interfaccia.
setLang(resolveLang(getSettings().language));

// ------------------------------------------------------------------ struttura della pagina

document.documentElement.classList.toggle("mac", isMac);
document.documentElement.classList.toggle("desktop", isDesktop);

const app = document.querySelector<HTMLElement>("#app")!;
app.innerHTML = `
  <header class="titlebar" data-tauri-drag-region>
    <button class="title" type="button" aria-haspopup="menu" data-menu-align="center"><span class="name"></span><span class="dirty"></span><span class="title-chev">${icons.chevronDown}</span></button>
    <button class="icon-btn settings-btn" type="button">${icons.settings}</button>
  </header>
  <main class="scroller">
    <div class="page">
      <div class="editor rich"></div>
      <div class="editor source"></div>
    </div>
  </main>
  <footer class="status"><span class="count"></span></footer>
`;

const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!;
const scroller = $(".scroller");
const nameEl = $(".title .name");
const countEl = $(".count");

/** Testi fissi della barra del titolo, da riscrivere quando cambia la lingua. */
function renderChrome() {
  $(".title").title = t("title.file");
  $(".title .dirty").title = t("title.unsaved");
  $(".settings-btn").title = t("settings");
  $(".settings-btn").setAttribute("aria-label", t("settings"));
}
renderChrome();

// ------------------------------------------------------------------ stato del documento

const doc = {
  path: null as string | null,
  crlf: false,
  dirty: false,
};

const toolbar = new Toolbar();
const slash = new SlashMenu();
const callbacks = {
  onChange: () => {
    markDirty();
    slash.update(active(), true);
  },
  onSelection: () => {
    toolbar.update();
    slash.update(active(), false);
  },
  onLinkShortcut: () => {
    toolbar.update();
    app.dispatchEvent(new CustomEvent("link-shortcut"));
  },
};
const rich = new RichEditor($(".editor.rich"), callbacks);
const source = new SourceEditor($(".editor.source"), callbacks);
let mode = getSettings().view;

const active = () => (mode === "rich" ? rich : source);
const getMarkdown = () => active().getMarkdown();

// Cmd/Ctrl+K: entra direttamente nella modifica del link.
app.addEventListener("link-shortcut", () => {
  if (active().selectionRect()) {
    (document.querySelector(".toolbar [aria-label='Link']") as HTMLButtonElement | null)?.click();
  }
});

function setMode(next: "rich" | "source") {
  if (next !== mode) {
    const md = getMarkdown();
    mode = next;
    active().setMarkdown(md);
  }
  toolbar.attach(active(), active().host);
  app.dataset.mode = mode;
  toolbar.hide();
  active().focus();
}

function markDirty() {
  if (!doc.dirty) {
    doc.dirty = true;
    renderTitle();
    report();
  }
  scheduleCount();
}

function renderTitle() {
  const name = fileName(doc.path);
  nameEl.textContent = name;
  app.classList.toggle("is-dirty", doc.dirty);
  document.title = name;
  platform.desktop?.window().setTitle(`${name}${doc.dirty ? ` — ${t("title.edited")}` : ""}`);
}

/** Comunica a Rust il file mostrato e se la finestra è riutilizzabile. */
function report() {
  const pristine = !doc.path && !doc.dirty && active().isEmpty();
  platform.desktop?.reportDocument(doc.path, pristine);
}

let countTimer = 0;
function scheduleCount() {
  clearTimeout(countTimer);
  countTimer = window.setTimeout(async () => {
    if (!getSettings().wordCount) return;
    const s = await platform.stats(getMarkdown());
    countEl.textContent = !s.words
      ? ""
      : s.words === 1
        ? t("count.word", { m: s.minutes })
        : t("count.words", { n: num(s.words), m: s.minutes });
  }, 250);
}

// ------------------------------------------------------------------ file

async function load(path: string) {
  try {
    const d = await platform.readFile(path);
    doc.path = d.path;
    setDocumentPath(d.path);
    doc.crlf = d.crlf;
    doc.dirty = false;
    active().setMarkdown(d.content);
    renderTitle();
    report();
    scheduleCount();
    scroller.scrollTop = 0;
    active().focus();
  } catch (e) {
    await platform.error(`${t("dialog.openFailed")}\n\n${e}`);
  }
}

async function openFiles() {
  const paths = await platform.pickFileToOpen();
  for (const p of paths) {
    if (platform.desktop) await platform.desktop.openPath(p);
    else await load(p);
  }
}

function suggestedName() {
  const firstHeading = /^#{1,6}\s+(.+)$/m.exec(getMarkdown())?.[1];
  const base = (firstHeading ?? t("untitled")).replace(/[\\/:*?"<>|#]/g, "").trim().slice(0, 60) || t("untitled");
  return `${base}.md`;
}

async function save(as = false): Promise<boolean> {
  let path = doc.path;
  if (!path || as) {
    path = await platform.pickSavePath(doc.path ?? suggestedName());
    if (!path) return false;
  }
  try {
    await platform.writeFile(path, getMarkdown(), doc.crlf);
    doc.path = path;
    setDocumentPath(path);
    doc.dirty = false;
    renderTitle();
    report();
    return true;
  } catch (e) {
    await platform.error(`${t("dialog.saveFailed")}\n\n${e}`);
    return false;
  }
}

const exportDialog = new ExportDialog({
  markdown: () => getMarkdown(),
  baseName: () => fileName(doc.path ?? suggestedName()).replace(/\.[^.]+$/, ""),
});

function openExport() {
  closeMenu();
  slash.close();
  toolbar.hide();
  exportDialog.open();
}

/** Prima di chiudere: true se si può procedere. */
async function confirmClose(): Promise<boolean> {
  if (!doc.dirty) return true;
  const choice = await platform.confirmUnsaved(fileName(doc.path));
  if (choice === "save") return save();
  return choice === "discard";
}

function newDoc() {
  if (platform.desktop) platform.desktop.newWindow();
  else window.open(location.href, "_blank");
}

// ------------------------------------------------------------------ comandi (menu e scorciatoie)

const settingsPanel = new SettingsPanel($(".settings-btn"));

// Menu File: si apre cliccando sul nome del documento.
const mod = isMac ? "⌘" : "Ctrl+";
const shift = isMac ? "⇧" : "Shift+";
const fileEntries = (recent: RecentFile[]): MenuEntry[] => [
  { label: t("file.new"), icon: "newFile", keys: `${mod}N`, action: newDoc },
  { label: t("file.open"), icon: "folder", keys: `${mod}O`, action: openFiles },
  ...recentEntries(recent),
  "sep",
  { label: t("file.save"), icon: "save", keys: `${mod}S`, action: () => save() },
  { label: t("file.saveAs"), icon: "save", keys: `${shift}${mod}S`, action: () => save(true) },
  "sep",
  { label: t("file.export"), icon: "export", keys: `${shift}${mod}E`, action: openExport },
];
/** "Apri recenti": solo su desktop, nel browser i file non hanno un percorso da riaprire. */
function recentEntries(recent: RecentFile[]): MenuEntry[] {
  const d = platform.desktop;
  if (!d) return [];
  return [
    {
      label: t("file.openRecent"),
      icon: "recent",
      disabled: !recent.length,
      submenu: [
        ...recent.map((f) => ({ label: f.label, title: f.path, action: () => d.openRecent(f.path) })),
        "sep",
        { label: t("file.clearRecent"), action: () => d.clearRecent() },
      ],
    },
  ];
}

async function toggleFileMenu(anchor: HTMLElement) {
  if (isMenuOpen() && anchor.classList.contains("active")) return closeMenu();
  const recent = (await platform.desktop?.recentFiles().catch(() => [])) ?? [];
  settingsPanel.close();
  slash.close();
  toolbar.hide();
  openMenu(fileEntries(recent), anchor);
}
const titleBtn = $(".title");
titleBtn.addEventListener("click", () => toggleFileMenu(titleBtn));

// Menu del tasto destro.
// Menu del tasto destro, con la barra di formattazione sopra (anche senza testo selezionato).
setupContextMenu(scroller, active, (t) => {
  slash.close();
  toolbar.update();
  const caret = t.hasSelection() ? null : t.caretRect();
  if (caret) toolbar.pin(caret);
  return toolbar.rect();
});

function command(id: string) {
  switch (id) {
    case "new": return newDoc();
    case "open": return openFiles();
    case "save": return save();
    case "save-as": return save(true);
    case "export":
    case "export-html": return openExport();
    case "close": return platform.desktop?.window().close();
    case "settings": return settingsPanel.toggle();
    case "toggle-mode": return updateSettings({ view: mode === "rich" ? "source" : "rich" });
  }
}

// Su macOS le scorciatoie arrivano dal menu nativo; altrove (e nel browser) le gestiamo qui.
document.addEventListener("keydown", (e) => {
  const modKey = isMac ? e.metaKey : e.ctrlKey;
  if (!modKey || e.altKey) return;
  if (isDesktop && isMac) return;
  const k = e.key.toLowerCase();
  if (k === "/") {
    e.preventDefault();
    return command("toggle-mode");
  }
  const map: Record<string, string> = { n: "new", o: "open", s: e.shiftKey ? "save-as" : "save", w: "close", ",": "settings", e: "export" };
  if (map[k] && (k === "s" || e.shiftKey === (k === "e"))) {
    e.preventDefault();
    command(map[k]);
  }
});

// ------------------------------------------------------------------ impostazioni

function applySettings() {
  const s = getSettings();
  applyAppearance(s);
  rich.setSpellcheck(s.spellcheck);
  source.setSpellcheck(s.spellcheck);
  if (!s.wordCount) countEl.textContent = "";
  else scheduleCount();
}

onSettingsChange((s, changed) => {
  applySettings();
  if (changed.view) setMode(s.view);
  if (changed.theme) platform.desktop?.window().setTheme(s.theme === "system" ? null : resolvedTheme(s));
  if (changed.language) setLang(resolveLang(s.language));
});

onLangChange(() => {
  closeMenu();
  slash.close();
  renderChrome();
  renderTitle();
  scheduleCount();
  platform.desktop?.setLanguage(getLang());
});

// ------------------------------------------------------------------ avvio

async function start() {
  applySettings();
  setMode(mode);
  renderTitle();

  const d = platform.desktop;
  if (!d) {
    report();
    return;
  }

  const win = d.window();
  const s = getSettings();

  if (s.theme !== "system") win.setTheme(resolvedTheme(s));
  d.setLanguage(getLang());

  await d.onMenu(command);
  await d.onPendingFile(async () => {
    const p = await d.takePendingFile();
    if (p) await load(p);
  });

  // Trascinare file .md sulla finestra li apre.
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  await getCurrentWebview().onDragDropEvent((e) => {
    if (e.payload.type === "drop") {
      for (const p of e.payload.paths) if (/\.(md|markdown|mdown|mkd|txt)$/i.test(p)) d.openPath(p);
    }
  });

  await win.onCloseRequested(async (e) => {
    if (!(await confirmClose())) {
      e.preventDefault();
      await d.cancelQuit(); // se si stava uscendo dall'app, l'uscita si ferma
    }
  });

  const pending = await d.takePendingFile();
  if (pending) await load(pending);
  else report();

  await win.show();
  await win.setFocus();
  active().focus();

  await askDefaultAppOnce();
  await checkForUpdate();
}

start();

// Nel browser: avvisa prima di chiudere la scheda con modifiche non salvate.
window.addEventListener("beforeunload", (e) => {
  if (!isDesktop && doc.dirty) e.preventDefault();
});

// Solo in sviluppo: aggancio per i test manuali dalla console.
if (import.meta.env.DEV) {
  Object.assign(window, { __md: { rich, source, getMarkdown, setMarkdown: (md: string) => active().setMarkdown(md) } });
}
