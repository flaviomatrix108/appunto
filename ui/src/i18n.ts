// Traduzioni. L'inglese è la lingua principale; l'italiano si usa quando il sistema è
// in italiano, oppure se lo si sceglie nelle impostazioni.
//
// I testi si leggono con t("chiave") nel momento in cui vengono mostrati, così i menu
// costruiti all'apertura sono sempre aggiornati. Le parti costruite una volta sola
// all'avvio si aggiornano con onLangChange.

export type Lang = "en" | "it";
export type LangSetting = "system" | Lang;

const en = {
  // documento e barra del titolo
  untitled: "Untitled",
  "title.file": "File",
  "title.unsaved": "Unsaved changes",
  "title.edited": "edited",
  "count.words": "{n} words · {m} min read",
  "count.word": "1 word · {m} min read",
  placeholder: "Start writing…",

  // menu File
  "file.new": "New document",
  "file.open": "Open…",
  "file.openRecent": "Open recent",
  "file.clearRecent": "Clear list",
  "file.save": "Save",
  "file.saveAs": "Save as…",
  "file.export": "Export…",

  // finestre di dialogo
  "dialog.error": "Error",
  "dialog.openFailed": "Couldn't open the file.",
  "dialog.saveFailed": "Couldn't save the file.",
  "dialog.exportFailed": "Export failed.",
  "dialog.unsavedTitle": "Unsaved changes",
  "dialog.unsavedQuestion": "Do you want to save the changes to “{name}”?",
  "dialog.unsavedBrowser": "“{name}” has unsaved changes. Leave anyway?",
  "dialog.save": "Save",
  "dialog.dontSave": "Don't save",
  "dialog.cancel": "Cancel",
  "dialog.images": "Images",
  "dialog.fileUnavailable": "File not available",
  "dialog.defaultName": "document",

  // impostazioni
  settings: "Settings",
  "settings.theme": "Theme",
  "settings.light": "Light",
  "settings.dark": "Dark",
  "settings.system": "System",
  "settings.view": "View",
  "settings.rich": "Text",
  "settings.source": "Code",
  "settings.font": "Font",
  "settings.size": "Size",
  "settings.width": "Width",
  "settings.narrow": "Narrow",
  "settings.medium": "Medium",
  "settings.wide": "Wide",
  "settings.language": "Language",
  "settings.wordCount": "Word count",
  "settings.spellcheck": "Spell check",
  "settings.defaultApp": "Default app for .md",
  "settings.makeDefault": "Use Appunto",
  "settings.isDefault": "Appunto",

  // app predefinita (domanda al primo avvio)
  "default.title": "Open Markdown files with Appunto?",
  "default.question": "Do you want Appunto to be the default app for Markdown (.md) files? You can change this later in Settings.",
  "default.windowsHint": "Windows will open Settings: choose Appunto for .md files.",
  "default.yes": "Use Appunto",
  "default.no": "Not now",
  "default.failed": "Couldn't set Appunto as the default app.",
  "update.title": "Update available",
  "update.question": "Appunto {version} is available (you have {current}). Update now? Appunto will restart.",
  "update.yes": "Update",
  "update.no": "Later",
  "update.failed": "The update couldn't be installed.",

  // formattazione
  "fmt.toolbar": "Formatting",
  "fmt.blockStyle": "Paragraph style",
  "fmt.h1": "Heading 1",
  "fmt.h2": "Heading 2",
  "fmt.h3": "Heading 3",
  "fmt.paragraph": "Text",
  "fmt.bold": "Bold",
  "fmt.italic": "Italic",
  "fmt.underline": "Underline",
  "fmt.strike": "Strikethrough",
  "fmt.code": "Code",
  "fmt.link": "Link",
  "fmt.bulletList": "Bulleted list",
  "fmt.orderedList": "Numbered list",
  "fmt.taskList": "Checklist",
  "fmt.quote": "Quote",
  "fmt.codeBlock": "Code block",
  "fmt.table": "Table",
  "fmt.image": "Image",
  "fmt.divider": "Divider",
  "fmt.clear": "Clear formatting",
  "fmt.more": "More",
  "fmt.apply": "Apply",
  "fmt.removeLink": "Remove link",
  "fmt.linkPlaceholder": "Paste or type a link…",
  "fmt.imagePlaceholder": "Image address…",
  "table.column": "Column {n}",
  "table.title": "Insert table",
  "table.resizeTitle": "Table size",
  "table.rows": "Rows",
  "table.cols": "Columns",
  "table.header": "Header row",
  "table.insert": "Insert",
  "table.apply": "Apply",
  "table.cancel": "Cancel",
  "table.options": "Table options",
  "table.addColumn": "Add column to the right",
  "table.addRow": "Add row below",
  "table.resize": "Change size…",
  "table.deleteRow": "Delete row",
  "table.deleteColumn": "Delete column",
  "table.delete": "Delete table",

  // menu del tasto destro
  "ctx.cut": "Cut",
  "ctx.copy": "Copy",
  "ctx.paste": "Paste",
  "ctx.transform": "Transform",
  "ctx.upper": "UPPERCASE",
  "ctx.lower": "lowercase",
  "ctx.capitalize": "Capitalize Each Word",
  "ctx.makeTable": "Make a table",
  "ctx.insertImage": "Insert image…",

  // esportazione
  "export.title": "Export",
  "export.format": "Format",
  "export.page": "Page",
  "export.font": "Font",
  "export.textSize": "Text size",
  "export.margins": "Margins",
  "export.cancel": "Cancel",
  "export.button": "Export {format}…",
  "export.busy": "Exporting…",
  "export.letter": "Letter",
  "export.full": "Full",
  "export.pages": "about {n} pages",
  "export.onePage": "about 1 page",
  "export.pageWidth": "page width",
  "export.fullPdf": "A single page, as tall as the text",
  "export.fullHtml": "A4 width, free height",
};

export type Key = keyof typeof en;

const it: Record<Key, string> = {
  untitled: "Senza titolo",
  "title.file": "File",
  "title.unsaved": "Modifiche non salvate",
  "title.edited": "modificato",
  "count.words": "{n} parole · {m} min di lettura",
  "count.word": "1 parola · {m} min di lettura",
  placeholder: "Inizia a scrivere…",

  "file.new": "Nuovo documento",
  "file.open": "Apri…",
  "file.openRecent": "Apri recenti",
  "file.clearRecent": "Cancella elenco",
  "file.save": "Salva",
  "file.saveAs": "Salva con nome…",
  "file.export": "Esporta…",

  "dialog.error": "Errore",
  "dialog.openFailed": "Impossibile aprire il file.",
  "dialog.saveFailed": "Impossibile salvare il file.",
  "dialog.exportFailed": "Esportazione non riuscita.",
  "dialog.unsavedTitle": "Modifiche non salvate",
  "dialog.unsavedQuestion": "Vuoi salvare le modifiche a “{name}”?",
  "dialog.unsavedBrowser": "Ci sono modifiche non salvate in “{name}”. Uscire comunque?",
  "dialog.save": "Salva",
  "dialog.dontSave": "Non salvare",
  "dialog.cancel": "Annulla",
  "dialog.images": "Immagini",
  "dialog.fileUnavailable": "File non disponibile",
  "dialog.defaultName": "documento",

  settings: "Impostazioni",
  "settings.theme": "Tema",
  "settings.light": "Chiaro",
  "settings.dark": "Scuro",
  "settings.system": "Sistema",
  "settings.view": "Visualizzazione",
  "settings.rich": "Testo",
  "settings.source": "Codice",
  "settings.font": "Carattere",
  "settings.size": "Dimensione",
  "settings.width": "Larghezza",
  "settings.narrow": "Stretta",
  "settings.medium": "Media",
  "settings.wide": "Ampia",
  "settings.language": "Lingua",
  "settings.wordCount": "Conteggio parole",
  "settings.spellcheck": "Controllo ortografico",
  "settings.defaultApp": "App predefinita per .md",
  "settings.makeDefault": "Usa Appunto",
  "settings.isDefault": "Appunto",

  "default.title": "Aprire i file Markdown con Appunto?",
  "default.question": "Vuoi che Appunto sia l'app predefinita per i file Markdown (.md)? Puoi cambiarlo più tardi nelle Impostazioni.",
  "default.windowsHint": "Windows aprirà le Impostazioni: scegli Appunto per i file .md.",
  "default.yes": "Usa Appunto",
  "default.no": "Non ora",
  "default.failed": "Impossibile impostare Appunto come app predefinita.",
  "update.title": "Aggiornamento disponibile",
  "update.question": "È disponibile Appunto {version} (hai la {current}). Aggiornare adesso? Appunto si riavvierà.",
  "update.yes": "Aggiorna",
  "update.no": "Più tardi",
  "update.failed": "Non è stato possibile installare l'aggiornamento.",

  "fmt.toolbar": "Formattazione",
  "fmt.blockStyle": "Stile paragrafo",
  "fmt.h1": "Titolo 1",
  "fmt.h2": "Titolo 2",
  "fmt.h3": "Titolo 3",
  "fmt.paragraph": "Testo",
  "fmt.bold": "Grassetto",
  "fmt.italic": "Corsivo",
  "fmt.underline": "Sottolineato",
  "fmt.strike": "Barrato",
  "fmt.code": "Codice",
  "fmt.link": "Link",
  "fmt.bulletList": "Elenco puntato",
  "fmt.orderedList": "Elenco numerato",
  "fmt.taskList": "Lista di controllo",
  "fmt.quote": "Citazione",
  "fmt.codeBlock": "Blocco di codice",
  "fmt.table": "Tabella",
  "fmt.image": "Immagine",
  "fmt.divider": "Linea divisoria",
  "fmt.clear": "Rimuovi formattazione",
  "fmt.more": "Altro",
  "fmt.apply": "Applica",
  "fmt.removeLink": "Rimuovi link",
  "fmt.linkPlaceholder": "Incolla o scrivi un link…",
  "fmt.imagePlaceholder": "Indirizzo dell'immagine…",
  "table.column": "Colonna {n}",
  "table.title": "Inserisci tabella",
  "table.resizeTitle": "Dimensioni della tabella",
  "table.rows": "Righe",
  "table.cols": "Colonne",
  "table.header": "Riga di intestazione",
  "table.insert": "Inserisci",
  "table.apply": "Applica",
  "table.cancel": "Annulla",
  "table.options": "Opzioni tabella",
  "table.addColumn": "Aggiungi colonna a destra",
  "table.addRow": "Aggiungi riga sotto",
  "table.resize": "Cambia dimensioni…",
  "table.deleteRow": "Elimina riga",
  "table.deleteColumn": "Elimina colonna",
  "table.delete": "Elimina tabella",

  "ctx.cut": "Taglia",
  "ctx.copy": "Copia",
  "ctx.paste": "Incolla",
  "ctx.transform": "Trasforma",
  "ctx.upper": "MAIUSCOLO",
  "ctx.lower": "minuscolo",
  "ctx.capitalize": "Iniziali Maiuscole",
  "ctx.makeTable": "Fai una tabella",
  "ctx.insertImage": "Inserisci immagine…",

  "export.title": "Esporta",
  "export.format": "Formato",
  "export.page": "Pagina",
  "export.font": "Carattere",
  "export.textSize": "Dimensione del testo",
  "export.margins": "Margini",
  "export.cancel": "Annulla",
  "export.button": "Esporta {format}…",
  "export.busy": "Esportazione…",
  "export.letter": "Lettera",
  "export.full": "Completa",
  "export.pages": "circa {n} pagine",
  "export.onePage": "circa 1 pagina",
  "export.pageWidth": "larghezza della pagina",
  "export.fullPdf": "Pagina unica, alta quanto il testo",
  "export.fullHtml": "Larghezza A4, altezza libera",
};

const dictionaries: Record<Lang, Record<Key, string>> = { en, it };

/** La lingua del sistema. Sul desktop la legge Rust dal sistema operativo (la pagina potrebbe non saperla). */
export function systemLang(): Lang {
  const w = window as { __APPUNTO_LOCALE__?: string };
  const locale = w.__APPUNTO_LOCALE__ || navigator.languages?.[0] || navigator.language || "en";
  return locale.toLowerCase().startsWith("it") ? "it" : "en";
}

export function resolveLang(setting: LangSetting): Lang {
  return setting === "system" ? systemLang() : setting;
}

let current: Lang = "en";
const listeners = new Set<(l: Lang) => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang) {
  document.documentElement.lang = l;
  if (l === current) return;
  current = l;
  listeners.forEach((f) => f(l));
}

export function onLangChange(f: (l: Lang) => void) {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Il testo di `key` nella lingua corrente, con i {segnaposto} sostituiti. */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return dictionaries[current][key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

/** Un numero scritto all'uso locale (1,234.5 oppure 1.234,5). */
export function num(n: number): string {
  return n.toLocaleString(current);
}
