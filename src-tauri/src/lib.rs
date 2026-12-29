//! App desktop: collega il motore `md-core` all'interfaccia web.
//!
//! Ogni documento vive in una propria finestra. Una finestra "vergine"
//! (vuota, senza titolo, mai modificata) viene riutilizzata quando si apre
//! un file; altrimenti si apre una nuova finestra.

mod integration;
mod recent;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[derive(Default)]
struct WindowState {
    /// Finestre vuote e non modificate, riutilizzabili per aprire un file.
    pristine: Mutex<HashSet<String>>,
    /// File in attesa di essere caricati da una finestra (label -> percorso).
    pending: Mutex<HashMap<String, String>>,
    /// File attualmente aperto in ogni finestra (label -> percorso).
    documents: Mutex<HashMap<String, String>>,
}

static WINDOW_COUNTER: AtomicU32 = AtomicU32::new(0);

/// "Esci" in corso: le finestre si stanno chiudendo (ognuna chiede se salvare).
/// Chiusa l'ultima, l'app esce; se una finestra annulla, l'uscita si ferma.
static QUITTING: AtomicBool = AtomicBool::new(false);

// ---------------------------------------------------------------- lingua

/// Lingua dei menu nativi: inglese, oppure italiano. All'avvio segue il sistema;
/// poi la sceglie l'interfaccia (che può forzarla dalle impostazioni).
static ITALIAN: AtomicBool = AtomicBool::new(false);

/// La lingua preferita del sistema, es. "it-IT" (solo lettere, cifre e trattini).
fn system_locale() -> String {
    sys_locale::get_locale()
        .unwrap_or_else(|| "en".into())
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect()
}

/// Il testo nella lingua corrente.
fn tr<'a>(en: &'a str, it: &'a str) -> &'a str {
    if ITALIAN.load(Ordering::Relaxed) {
        it
    } else {
        en
    }
}

/// L'interfaccia comunica la lingua scelta: i menu nativi la seguono.
#[tauri::command]
fn set_language(app: AppHandle, lang: String) {
    let italian = lang == "it";
    if ITALIAN.swap(italian, Ordering::Relaxed) != italian {
        refresh_menu(&app);
    }
}

/// Ricostruisce la barra dei menu (solo macOS): lingua o file recenti sono cambiati.
fn refresh_menu(app: &AppHandle) {
    if cfg!(target_os = "macos") {
        if let Ok(menu) = build_menu(app) {
            let _ = app.set_menu(menu);
        }
    }
}

#[derive(Serialize)]
struct LoadedDocument {
    path: String,
    content: String,
    crlf: bool,
}

fn err_to_string(e: md_core::Error) -> String {
    e.to_string()
}

// ---------------------------------------------------------------- comandi

#[tauri::command]
fn read_file(path: String) -> Result<LoadedDocument, String> {
    let doc = md_core::read_document(&path).map_err(err_to_string)?;
    Ok(LoadedDocument {
        path,
        content: doc.content,
        crlf: doc.crlf,
    })
}

#[tauri::command]
fn write_file(path: String, content: String, crlf: bool) -> Result<(), String> {
    md_core::write_document(&path, &content, crlf).map_err(err_to_string)
}

#[tauri::command]
fn export_html(
    path: String,
    markdown: String,
    title: String,
    css: Option<String>,
) -> Result<(), String> {
    let page = match css {
        Some(css) => md_core::to_html_page_with_css(&markdown, &title, &css),
        None => md_core::to_html_page(&markdown, &title),
    };
    md_core::write_document(&path, &page, false).map_err(err_to_string)
}

/// HTML del documento (senza pagina intorno): serve all'anteprima di esportazione.
#[tauri::command]
fn render_html(markdown: String) -> String {
    md_core::to_html(&markdown)
}

/// Scrive un file binario (es. il PDF). I dati arrivano grezzi nel corpo della
/// richiesta, il percorso nell'intestazione `x-path` (codificato come URL).
#[tauri::command]
fn write_binary(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let path = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("Missing path")?;
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("Invalid data".into());
    };
    md_core::write_bytes(&path, data).map_err(err_to_string)
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
fn document_stats(markdown: String) -> (usize, usize, usize) {
    let s = md_core::stats(&markdown);
    (s.words, s.characters, s.reading_minutes)
}

/// Apre un file: nella finestra vergine se c'è, altrimenti in una nuova.
#[tauri::command]
fn open_path(app: AppHandle, path: String) -> Result<(), String> {
    open_in_window(&app, path).map_err(|e| e.to_string())
}

#[tauri::command]
fn new_window(app: AppHandle) -> Result<(), String> {
    create_window(&app, None)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// La finestra comunica quale file mostra e se è vergine (riutilizzabile).
#[tauri::command]
fn report_document(
    window: WebviewWindow,
    state: tauri::State<WindowState>,
    path: Option<String>,
    pristine: bool,
) {
    let label = window.label().to_string();
    {
        let mut set = state.pristine.lock().unwrap();
        if pristine {
            set.insert(label.clone());
        } else {
            set.remove(&label);
        }
    }
    let previous = {
        let mut docs = state.documents.lock().unwrap();
        match &path {
            Some(p) => docs.insert(label, p.clone()),
            None => docs.remove(&label),
        }
    };
    // Aperto o salvato con un nuovo nome: va tra i recenti.
    if let Some(p) = path.filter(|p| previous.as_ref() != Some(p)) {
        recent::remember(window.app_handle(), &p);
    }
}

/// Una finestra ha annullato la chiusura: l'uscita dall'app si ferma.
#[tauri::command]
fn cancel_quit() {
    QUITTING.store(false, Ordering::SeqCst);
}

/// Esce dall'app chiudendo prima le finestre, così ognuna può chiedere di salvare.
fn quit(app: &AppHandle) {
    let windows = app.webview_windows();
    if windows.is_empty() {
        app.exit(0);
        return;
    }
    QUITTING.store(true, Ordering::SeqCst);
    for w in windows.values() {
        let _ = w.close();
    }
}

/// La finestra ritira il file che deve caricare (se ce n'è uno).
#[tauri::command]
fn take_pending_file(window: WebviewWindow, state: tauri::State<WindowState>) -> Option<String> {
    state.pending.lock().unwrap().remove(window.label())
}

// ---------------------------------------------------------------- finestre

fn create_window(app: &AppHandle, file: Option<String>) -> tauri::Result<WebviewWindow> {
    let n = WINDOW_COUNTER.fetch_add(1, Ordering::SeqCst);
    let label = format!("doc-{n}");
    let state = app.state::<WindowState>();
    match &file {
        Some(path) => {
            state
                .pending
                .lock()
                .unwrap()
                .insert(label.clone(), path.clone());
        }
        None => {
            state.pristine.lock().unwrap().insert(label.clone());
        }
    }

    let title = file
        .as_deref()
        .and_then(|p| {
            PathBuf::from(p)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| tr("Untitled", "Senza titolo").into());

    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title(title)
        .inner_size(1200.0, 820.0)
        .min_inner_size(520.0, 360.0)
        // La lingua del sistema, che la pagina da sola potrebbe non conoscere.
        .initialization_script(format!(
            "window.__APPUNTO_LOCALE__ = \"{}\";",
            system_locale()
        ))
        .visible(false); // la mostra il frontend quando è pronto: niente lampi bianchi

    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);

    let window = builder.build()?;
    fit_to_screen(&window);
    window.on_window_event({
        let app = app.clone();
        let label = label.clone();
        move |event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = app.state::<WindowState>();
                state.pristine.lock().unwrap().remove(&label);
                state.pending.lock().unwrap().remove(&label);
                state.documents.lock().unwrap().remove(&label);
            }
        }
    });
    Ok(window)
}

/// Porta la finestra a circa due terzi dell'area utile dello schermo, centrata.
fn fit_to_screen(window: &WebviewWindow) {
    const SHARE: f64 = 0.65;
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let area = monitor.work_area();
    let w = (area.size.width as f64 * SHARE).round() as u32;
    let h = (area.size.height as f64 * SHARE).round() as u32;
    let x = area.position.x + ((area.size.width - w) / 2) as i32;
    let y = area.position.y + ((area.size.height - h) / 2) as i32;
    let _ = window.set_size(tauri::PhysicalSize::new(w, h));
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
}

fn open_in_window(app: &AppHandle, path: String) -> tauri::Result<()> {
    let state = app.state::<WindowState>();

    // Se il file è già aperto (o sta per esserlo) in una finestra, portala in primo piano.
    let already = {
        let docs = state.documents.lock().unwrap();
        let pending = state.pending.lock().unwrap();
        docs.iter()
            .chain(pending.iter())
            .find(|(_, p)| **p == path)
            .map(|(l, _)| l.clone())
    };
    if let Some(w) = already.and_then(|l| app.get_webview_window(&l)) {
        recent::remember(app, &path);
        return w.set_focus();
    }

    let reusable = {
        let mut set = state.pristine.lock().unwrap();
        let label = set.iter().next().cloned();
        if let Some(l) = &label {
            set.remove(l);
        }
        label
    };

    match reusable.and_then(|l| app.get_webview_window(&l)) {
        Some(w) => {
            state
                .pending
                .lock()
                .unwrap()
                .insert(w.label().to_string(), path);
            w.emit_to(w.label(), "pending-file", ())?;
            w.set_focus()
        }
        None => create_window(app, Some(path)).map(|_| ()),
    }
}

fn open_paths_from_args(
    app: &AppHandle,
    args: impl IntoIterator<Item = String>,
    cwd: Option<PathBuf>,
) -> usize {
    let mut opened = 0;
    for arg in args.into_iter().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        let mut p = PathBuf::from(&arg);
        if p.is_relative() {
            if let Some(c) = &cwd {
                p = c.join(p);
            }
        }
        if p.is_file() {
            let _ = open_in_window(app, p.to_string_lossy().into_owned());
            opened += 1;
        }
    }
    opened
}

fn focused_window(app: &AppHandle) -> Option<WebviewWindow> {
    let windows = app.webview_windows();
    windows
        .values()
        .find(|w| w.is_focused().unwrap_or(false))
        .or_else(|| windows.values().next())
        .cloned()
}

// ---------------------------------------------------------------- menu

/// Gli id delle voci "Apri recenti" sono questo prefisso più il percorso.
const RECENT_PREFIX: &str = "recent:";

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item =
        |id: &str, text: &str, accel: Option<&str>| MenuItem::with_id(app, id, text, true, accel);

    let recents = recent::list(app);
    let open_recent = Submenu::new(app, tr("Open Recent", "Apri recenti"), !recents.is_empty())?;
    for f in &recents {
        // "&" nei menu nativi indica la scorciatoia: va raddoppiata.
        open_recent.append(&item(
            &format!("{RECENT_PREFIX}{}", f.path),
            &f.label.replace('&', "&&"),
            None,
        )?)?;
    }
    open_recent.append(&PredefinedMenuItem::separator(app)?)?;
    open_recent.append(&item(
        "clear-recent",
        tr("Clear Menu", "Cancella elenco"),
        None,
    )?)?;

    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item("new", tr("New", "Nuovo"), Some("CmdOrCtrl+N"))?,
            &item("open", tr("Open…", "Apri…"), Some("CmdOrCtrl+O"))?,
            &open_recent,
            &PredefinedMenuItem::separator(app)?,
            &item("save", tr("Save", "Salva"), Some("CmdOrCtrl+S"))?,
            &item(
                "save-as",
                tr("Save As…", "Salva con nome…"),
                Some("CmdOrCtrl+Shift+S"),
            )?,
            &item(
                "export",
                tr("Export…", "Esporta…"),
                Some("CmdOrCtrl+Shift+E"),
            )?,
            &PredefinedMenuItem::separator(app)?,
            &item(
                "close",
                tr("Close Window", "Chiudi finestra"),
                Some("CmdOrCtrl+W"),
            )?,
        ],
    )?;

    let edit = Submenu::with_items(
        app,
        tr("Edit", "Modifica"),
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(tr("Undo", "Annulla")))?,
            &PredefinedMenuItem::redo(app, Some(tr("Redo", "Ripeti")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some(tr("Cut", "Taglia")))?,
            &PredefinedMenuItem::copy(app, Some(tr("Copy", "Copia")))?,
            &PredefinedMenuItem::paste(app, Some(tr("Paste", "Incolla")))?,
            &PredefinedMenuItem::select_all(app, Some(tr("Select All", "Seleziona tutto")))?,
        ],
    )?;

    let view = Submenu::with_items(
        app,
        tr("View", "Vista"),
        true,
        &[
            &item(
                "toggle-mode",
                tr("Toggle Text / Code", "Alterna testo / codice"),
                Some("CmdOrCtrl+/"),
            )?,
            &item(
                "settings",
                tr("Settings…", "Impostazioni…"),
                Some("CmdOrCtrl+,"),
            )?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, Some(tr("Enter Full Screen", "Schermo intero")))?,
        ],
    )?;

    let window = Submenu::with_items(
        app,
        tr("Window", "Finestra"),
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(tr("Minimize", "Riduci")))?,
            &PredefinedMenuItem::maximize(app, Some(tr("Zoom", "Ingrandisci")))?,
        ],
    )?;

    #[cfg(target_os = "macos")]
    {
        let app_menu = Submenu::with_items(
            app,
            "Appunto",
            true,
            &[
                &PredefinedMenuItem::about(
                    app,
                    Some(tr("About Appunto", "Informazioni su Appunto")),
                    Some(AboutMetadata::default()),
                )?,
                &PredefinedMenuItem::separator(app)?,
                &item("settings-app", tr("Settings…", "Impostazioni…"), None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, Some(tr("Hide Appunto", "Nascondi Appunto")))?,
                &PredefinedMenuItem::hide_others(app, Some(tr("Hide Others", "Nascondi altre")))?,
                &PredefinedMenuItem::separator(app)?,
                // Non quello predefinito: chiuderebbe l'app senza chiedere di salvare.
                &item(
                    "quit",
                    tr("Quit Appunto", "Esci da Appunto"),
                    Some("CmdOrCtrl+Q"),
                )?,
            ],
        )?;
        Menu::with_items(app, &[&app_menu, &file, &edit, &view, &window])
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = AboutMetadata::default;
        Menu::with_items(app, &[&file, &edit, &view, &window])
    }
}

// ---------------------------------------------------------------- avvio

pub fn run() {
    ITALIAN.store(
        system_locale().to_lowercase().starts_with("it"),
        Ordering::Relaxed,
    );
    let builder = tauri::Builder::default();

    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        // Un'altra istanza è stata avviata (es. doppio clic su un .md): apri qui.
        if open_paths_from_args(app, argv, Some(PathBuf::from(cwd))) == 0 {
            let _ = create_window(app, None);
        }
    }));

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(WindowState::default())
        .manage(recent::Recent::default())
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            export_html,
            render_html,
            write_binary,
            document_stats,
            open_path,
            new_window,
            report_document,
            take_pending_file,
            cancel_quit,
            set_language,
            recent::recent_files,
            recent::open_recent,
            recent::clear_recent,
            integration::is_default_app,
            integration::make_default_app
        ])
        // Su macOS la barra dei menu è fuori dalla finestra; su Windows/Linux
        // la omettiamo per una finestra pulita (le scorciatoie sono gestite dall'interfaccia).
        .menu(|app| {
            if cfg!(target_os = "macos") {
                build_menu(app)
            } else {
                Menu::new(app)
            }
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if let Some(path) = id.strip_prefix(RECENT_PREFIX) {
                return recent::open(app, path);
            }
            match id {
                "new" => {
                    let _ = create_window(app, None);
                }
                "quit" => quit(app),
                "clear-recent" => recent::clear(app),
                _ => {
                    let id = if id == "settings-app" { "settings" } else { id };
                    if let Some(w) = focused_window(app) {
                        let _ = w.emit_to(w.label(), "menu", id);
                    } else if id == "open" {
                        // Nessuna finestra aperta (macOS): creane una e lascia che apra il dialogo.
                        if let Ok(w) = create_window(app, None) {
                            let _ = w.emit_to(w.label(), "menu", id);
                        }
                    }
                }
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            recent::load(&handle);
            let cwd = std::env::current_dir().ok();
            // Su macOS il file aperto dal Finder può arrivare (evento `Opened`)
            // prima di qui: in quel caso la sua finestra c'è già.
            if open_paths_from_args(&handle, std::env::args(), cwd) == 0
                && handle.webview_windows().is_empty()
            {
                create_window(&handle, None)?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while starting the app")
        .run(|app, event| match event {
            // macOS: file aperti dal Finder ("Apri con…", doppio clic).
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Opened { urls } => {
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        let _ = open_in_window(app, path.to_string_lossy().into_owned());
                    }
                }
            }
            // macOS: clic sull'icona nel Dock senza finestre aperte. Le finestre
            // nascono invisibili finché la pagina non è pronta: contano anche quelle.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } => {
                if app.webview_windows().is_empty() {
                    let _ = create_window(app, None);
                }
            }
            // macOS: chiusa l'ultima finestra l'app resta attiva, tranne quando
            // si sta uscendo (Cmd+Q).
            #[cfg(target_os = "macos")]
            tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } => {
                if !QUITTING.load(Ordering::SeqCst) {
                    api.prevent_exit();
                }
            }
            _ => {
                let _ = app;
            }
        });
}
