//! File aperti di recente: l'elenco vive qui, è condiviso da tutte le finestre
//! e si conserva in `recent.json` nella cartella dati dell'app.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::{focused_window, open_in_window, refresh_menu, tr};

const MAX: usize = 10;

/// I percorsi, dal più recente. `None` finché l'elenco non è stato letto dal disco.
#[derive(Default)]
pub struct Recent(Mutex<Option<Vec<String>>>);

#[derive(Serialize, Debug, PartialEq)]
pub struct RecentFile {
    pub path: String,
    /// Il nome del file, con la cartella se nell'elenco ce n'è un altro uguale.
    pub label: String,
}

fn store_path(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("recent.json"))
}

/// Legge l'elenco dal disco: da chiamare una volta, all'avvio.
pub fn load(app: &AppHandle) {
    let mut paths: Vec<String> = store_path(app)
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|data| serde_json::from_slice(&data).ok())
        .unwrap_or_default();
    paths.truncate(MAX);
    *app.state::<Recent>().0.lock().unwrap() = Some(paths);
    refresh_menu(app);
}

/// Modifica l'elenco; se è cambiato lo salva e aggiorna il menu nativo.
fn change(app: &AppHandle, edit: impl FnOnce(&mut Vec<String>)) {
    let paths = {
        let state = app.state::<Recent>();
        let mut guard = state.0.lock().unwrap();
        let Some(paths) = guard.as_mut() else { return };
        let before = paths.clone();
        edit(paths);
        if *paths == before {
            return;
        }
        paths.clone()
    };
    // Un elenco non salvato non è un errore da mostrare: resta valido fino all'uscita.
    if let (Some(file), Ok(data)) = (store_path(app), serde_json::to_vec_pretty(&paths)) {
        if let Some(dir) = file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = md_core::write_bytes(&file, &data);
    }
    refresh_menu(app);
}

fn push(paths: &mut Vec<String>, path: &str) {
    paths.retain(|p| p != path);
    paths.insert(0, path.to_string());
    paths.truncate(MAX);
}

/// Mette un file in cima all'elenco.
pub fn remember(app: &AppHandle, path: &str) {
    change(app, |paths| push(paths, path));
}

pub fn list(app: &AppHandle) -> Vec<RecentFile> {
    let state = app.state::<Recent>();
    let guard = state.0.lock().unwrap();
    with_labels(guard.as_deref().unwrap_or_default())
}

fn with_labels(paths: &[String]) -> Vec<RecentFile> {
    let name = |p: &str| {
        Path::new(p)
            .file_name()
            .map_or_else(|| p.to_string(), |n| n.to_string_lossy().into_owned())
    };
    paths
        .iter()
        .map(|path| {
            let mut label = name(path);
            if paths.iter().filter(|p| name(p) == label).count() > 1 {
                if let Some(dir) = Path::new(path).parent().and_then(Path::file_name) {
                    label = format!("{label} — {}", dir.to_string_lossy());
                }
            }
            RecentFile {
                path: path.clone(),
                label,
            }
        })
        .collect()
}

/// Apre un file dell'elenco. Se non esiste più lo toglie e avvisa.
pub fn open(app: &AppHandle, path: &str) {
    if Path::new(path).is_file() {
        let _ = open_in_window(app, path.to_string());
        return;
    }
    change(app, |paths| paths.retain(|p| p != path));
    let text = tr(
        "This file no longer exists or has been moved. It has been removed from the recent files.",
        "Questo file non esiste più o è stato spostato. È stato tolto dai file recenti.",
    );
    let mut dialog = app
        .dialog()
        .message(format!("{text}\n\n{path}"))
        .title(tr("Error", "Errore"))
        .kind(MessageDialogKind::Error);
    if let Some(w) = focused_window(app) {
        dialog = dialog.parent(&w);
    }
    dialog.show(|_| {});
}

pub fn clear(app: &AppHandle) {
    change(app, Vec::clear);
}

// ---------------------------------------------------------------- comandi

#[tauri::command]
pub fn recent_files(app: AppHandle) -> Vec<RecentFile> {
    list(&app)
}

#[tauri::command]
pub fn open_recent(app: AppHandle, path: String) {
    open(&app, &path);
}

#[tauri::command]
pub fn clear_recent(app: AppHandle) {
    clear(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn most_recent_first_without_duplicates() {
        let mut v = vec![];
        for p in ["a", "b", "a"] {
            push(&mut v, p);
        }
        assert_eq!(v, ["a", "b"]);
        for i in 0..20 {
            push(&mut v, &i.to_string());
        }
        assert_eq!(v.len(), MAX);
        assert_eq!(v[0], "19");
    }

    #[test]
    fn folder_shown_only_for_equal_names() {
        let v = ["/x/note.md", "/y/note.md", "/y/todo.md"].map(String::from);
        let labels: Vec<_> = with_labels(&v).into_iter().map(|f| f.label).collect();
        assert_eq!(labels, ["note.md — x", "note.md — y", "todo.md"]);
    }
}
