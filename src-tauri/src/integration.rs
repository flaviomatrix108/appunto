//! Appunto come app predefinita per i file Markdown.
//!
//! Ogni sistema lo fa a modo suo:
//! - macOS: Launch Services;
//! - Windows: la scelta la fa l'utente nelle Impostazioni (Windows non permette
//!   di impostarla da programma);
//! - Linux: `xdg-mime`.

/// true se i file .md si aprono già con Appunto.
#[tauri::command]
pub async fn is_default_app() -> bool {
    imp::is_default()
}

/// Rende Appunto l'app predefinita per i file Markdown (su Windows apre le
/// Impostazioni, dove la scelta va confermata dall'utente).
#[tauri::command]
pub async fn make_default_app() -> Result<(), String> {
    imp::make_default()
}

// ---------------------------------------------------------------- macOS

#[cfg(target_os = "macos")]
mod imp {
    use core_foundation::base::TCFType;
    use core_foundation::string::{CFString, CFStringRef};

    const BUNDLE_ID: &str = "it.freemindstudio.appunto";
    const ROLES_ALL: u32 = 0xFFFF_FFFF;

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        fn LSSetDefaultRoleHandlerForContentType(
            content_type: CFStringRef,
            role: u32,
            handler: CFStringRef,
        ) -> i32;
        fn LSCopyDefaultRoleHandlerForContentType(
            content_type: CFStringRef,
            role: u32,
        ) -> CFStringRef;
        fn UTTypeCreatePreferredIdentifierForTag(
            tag_class: CFStringRef,
            tag: CFStringRef,
            conforming_to: CFStringRef,
        ) -> CFStringRef;
    }

    /// I tipi di file con cui il sistema identifica il Markdown.
    fn markdown_types() -> Vec<String> {
        let mut types = vec!["net.daringfireball.markdown".to_string()];
        let class = CFString::new("public.filename-extension");
        for ext in ["md", "markdown"] {
            let tag = CFString::new(ext);
            // SAFETY: argomenti validi; il risultato (se c'è) è nostro e viene rilasciato.
            let r = unsafe {
                UTTypeCreatePreferredIdentifierForTag(
                    class.as_concrete_TypeRef(),
                    tag.as_concrete_TypeRef(),
                    std::ptr::null(),
                )
            };
            if !r.is_null() {
                let t = unsafe { CFString::wrap_under_create_rule(r) }.to_string();
                if !types.contains(&t) {
                    types.push(t);
                }
            }
        }
        types
    }

    pub fn is_default() -> bool {
        markdown_types().iter().all(|t| {
            let t = CFString::new(t);
            // SAFETY: come sopra.
            let r = unsafe {
                LSCopyDefaultRoleHandlerForContentType(t.as_concrete_TypeRef(), ROLES_ALL)
            };
            !r.is_null()
                && unsafe { CFString::wrap_under_create_rule(r) }
                    .to_string()
                    .eq_ignore_ascii_case(BUNDLE_ID)
        })
    }

    pub fn make_default() -> Result<(), String> {
        let handler = CFString::new(BUNDLE_ID);
        for t in markdown_types() {
            let t = CFString::new(&t);
            // SAFETY: argomenti validi, nessuna proprietà trasferita.
            let status = unsafe {
                LSSetDefaultRoleHandlerForContentType(
                    t.as_concrete_TypeRef(),
                    ROLES_ALL,
                    handler.as_concrete_TypeRef(),
                )
            };
            if status != 0 {
                return Err(format!("Launch Services error {status}"));
            }
        }
        Ok(())
    }
}

// ---------------------------------------------------------------- Windows

#[cfg(windows)]
mod imp {
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER};
    use winreg::RegKey;

    fn exe() -> String {
        std::env::current_exe()
            .map(|p| p.to_string_lossy().to_lowercase())
            .unwrap_or_default()
    }

    /// true se il tipo di file (ProgId) apre i file con questo programma.
    fn progid_is_ours(progid: &str) -> bool {
        let exe = exe();
        !exe.is_empty()
            && RegKey::predef(HKEY_CLASSES_ROOT)
                .open_subkey(format!(r"{progid}\shell\open\command"))
                .and_then(|k| k.get_value::<String, _>(""))
                .is_ok_and(|cmd| cmd.to_lowercase().contains(&exe))
    }

    /// Il tipo di file di Appunto per .md, registrato dall'installazione.
    fn our_progid() -> Option<String> {
        let md = RegKey::predef(HKEY_CLASSES_ROOT).open_subkey(".md").ok()?;
        if let Ok(p) = md.get_value::<String, _>("") {
            if progid_is_ours(&p) {
                return Some(p);
            }
        }
        let others = md.open_subkey("OpenWithProgids").ok()?;
        others
            .enum_values()
            .filter_map(|v| v.ok().map(|(name, _)| name))
            .find(|p| progid_is_ours(p))
    }

    pub fn is_default() -> bool {
        let choice = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(
                r"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.md\UserChoice",
            )
            .and_then(|k| k.get_value::<String, _>("ProgId"));
        match choice {
            Ok(p) => progid_is_ours(&p),
            Err(_) => our_progid().is_some_and(|p| {
                RegKey::predef(HKEY_CLASSES_ROOT)
                    .open_subkey(".md")
                    .and_then(|k| k.get_value::<String, _>(""))
                    .is_ok_and(|d| d == p)
            }),
        }
    }

    /// Windows non permette di cambiare l'app predefinita da programma: registra
    /// Appunto tra le app disponibili e apre la sua pagina nelle Impostazioni.
    pub fn make_default() -> Result<(), String> {
        let mut uri = "ms-settings:defaultapps".to_string();
        if let Some(progid) = our_progid() {
            let hkcu = RegKey::predef(HKEY_CURRENT_USER);
            let registered = (|| -> std::io::Result<()> {
                let (caps, _) = hkcu.create_subkey(r"Software\Appunto\Capabilities")?;
                caps.set_value("ApplicationName", &"Appunto")?;
                caps.set_value("ApplicationDescription", &"Markdown editor")?;
                let (assoc, _) = caps.create_subkey("FileAssociations")?;
                for ext in [".md", ".markdown", ".mdown", ".mkd"] {
                    assoc.set_value(ext, &progid)?;
                }
                let (apps, _) = hkcu.create_subkey(r"Software\RegisteredApplications")?;
                apps.set_value("Appunto", &r"Software\Appunto\Capabilities")
            })();
            if registered.is_ok() {
                uri.push_str("?registeredAppUser=Appunto");
            }
        }
        std::process::Command::new("explorer")
            .arg(uri)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

// ---------------------------------------------------------------- Linux

#[cfg(target_os = "linux")]
mod imp {
    use std::path::PathBuf;
    use std::process::Command;

    const MIME: &str = "text/markdown";

    /// Il nome del file .desktop di Appunto (installato dal pacchetto).
    fn desktop_file() -> String {
        let mut dirs: Vec<PathBuf> = Vec::new();
        if let Some(home) = std::env::var_os("HOME") {
            dirs.push(PathBuf::from(home).join(".local/share/applications"));
        }
        let data =
            std::env::var("XDG_DATA_DIRS").unwrap_or_else(|_| "/usr/local/share:/usr/share".into());
        dirs.extend(
            data.split(':')
                .map(|d| PathBuf::from(d).join("applications")),
        );
        dirs.iter()
            .filter_map(|d| std::fs::read_dir(d).ok())
            .flatten()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .find(|n| n.to_lowercase().contains("appunto") && n.ends_with(".desktop"))
            .unwrap_or_else(|| "Appunto.desktop".into())
    }

    pub fn is_default() -> bool {
        Command::new("xdg-mime")
            .args(["query", "default", MIME])
            .output()
            .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).trim() == desktop_file())
    }

    pub fn make_default() -> Result<(), String> {
        let status = Command::new("xdg-mime")
            .args(["default", &desktop_file(), MIME])
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err(format!("xdg-mime: {status}"))
        }
    }
}

// ---------------------------------------------------------------- altri sistemi

#[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
mod imp {
    pub fn is_default() -> bool {
        true
    }
    pub fn make_default() -> Result<(), String> {
        Ok(())
    }
}
