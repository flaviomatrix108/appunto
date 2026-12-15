//! `md-core`: il "motore" dell'app, indipendente dall'interfaccia.
//!
//! Non sa nulla di finestre o browser: legge e scrive file Markdown,
//! li converte in HTML e calcola statistiche. Così lo stesso codice
//! potrà essere compilato anche in WebAssembly per la versione web.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use comrak::{markdown_to_html, Options};

/// Estensioni riconosciute come file Markdown.
pub const MARKDOWN_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd", "mkdn", "mdx", "txt"];

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("impossibile leggere {path}: {source}")]
    Read {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("impossibile scrivere {path}: {source}")]
    Write {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("il file {0} non è testo UTF-8 valido")]
    NotUtf8(PathBuf),
}

pub type Result<T> = std::result::Result<T, Error>;

/// Un documento letto dal disco.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Document {
    /// Contenuto con fine riga normalizzati a `\n`.
    pub content: String,
    /// `true` se il file originale usava `\r\n` (Windows): lo ripristiniamo al salvataggio.
    pub crlf: bool,
}

/// Legge un file Markdown, togliendo l'eventuale BOM e normalizzando i fine riga.
pub fn read_document(path: impl AsRef<Path>) -> Result<Document> {
    let path = path.as_ref();
    let bytes = fs::read(path).map_err(|source| Error::Read {
        path: path.to_path_buf(),
        source,
    })?;
    let text = String::from_utf8(bytes).map_err(|_| Error::NotUtf8(path.to_path_buf()))?;
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let crlf = text.contains("\r\n");
    let content = if crlf {
        text.replace("\r\n", "\n")
    } else {
        text.to_string()
    };
    Ok(Document { content, crlf })
}

/// Scrive un file in modo atomico: prima su un file temporaneo nella stessa
/// cartella, poi lo rinomina. Se qualcosa va storto a metà, il file originale
/// resta intatto.
pub fn write_document(path: impl AsRef<Path>, content: &str, crlf: bool) -> Result<()> {
    let data = if crlf {
        content.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        content.to_string()
    };
    write_bytes(path, data.as_bytes())
}

/// Come `write_document`, per dati qualsiasi (es. un PDF): scrittura atomica.
pub fn write_bytes(path: impl AsRef<Path>, data: &[u8]) -> Result<()> {
    let path = path.as_ref();
    let err = |source| Error::Write {
        path: path.to_path_buf(),
        source,
    };

    let dir = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let tmp = dir.join(format!(".{file_name}.{}.tmp", std::process::id()));

    let result = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
        // Mantiene i permessi del file originale, se esiste.
        if let Ok(meta) = fs::metadata(path) {
            fs::set_permissions(&tmp, meta.permissions())?;
        }
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(err)
}

/// `true` se il percorso ha un'estensione Markdown riconosciuta.
pub fn is_markdown_path(path: impl AsRef<Path>) -> bool {
    path.as_ref()
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| MARKDOWN_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn gfm_options() -> Options<'static> {
    let mut o = Options::default();
    o.extension.strikethrough = true;
    o.extension.table = true;
    o.extension.autolink = true;
    o.extension.tasklist = true;
    o.extension.footnotes = true;
    o.render.r#unsafe = true; // permette l'HTML scritto dall'utente (es. <u>)
    o
}

/// Converte Markdown (GitHub Flavored) in un frammento HTML.
pub fn to_html(markdown: &str) -> String {
    markdown_to_html(markdown, &gfm_options())
}

/// Produce una pagina HTML completa e autonoma, pronta da salvare o stampare.
pub fn to_html_page(markdown: &str, title: &str) -> String {
    to_html_page_with_css(markdown, title, EXPORT_CSS)
}

/// Come `to_html_page`, con un foglio di stile scelto da chi chiama.
pub fn to_html_page_with_css(markdown: &str, title: &str, css: &str) -> String {
    let body = to_html(markdown);
    let css = css.replace("</", "<\\/"); // non può chiudere il tag <style>
    let title = html_escape(title);
    format!(
        "<!DOCTYPE html>\n<html lang=\"it\">\n<head>\n<meta charset=\"utf-8\">\n\
<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{title}</title>\n\
<style>{css}</style>\n</head>\n<body>\n<main>\n{body}</main>\n</body>\n</html>\n"
    )
}

const EXPORT_CSS: &str = "body{margin:0;background:#fffaf1;color:#33433f;font:17px/1.7 -apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif}\
main{max-width:720px;margin:64px auto;padding:0 24px}h1,h2,h3{line-height:1.25}\
code{font-family:ui-monospace,Menlo,monospace;background:#f4ecdc;padding:.15em .35em;border-radius:4px}\
pre{background:#f7f0e2;padding:16px;border-radius:10px;overflow:auto}pre code{background:none;padding:0}\
blockquote{margin:0;padding-left:16px;border-left:3px solid #b9e5c8;color:#666}\
table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px 12px}img{max-width:100%}\
a{color:#2c6a62}h1,h2,h3{color:#1f4f4a}hr{border:0;border-top:1px solid #e5e5e5}";

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Statistiche del testo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Stats {
    pub words: usize,
    pub characters: usize,
    /// Minuti di lettura stimati (circa 220 parole al minuto, minimo 1 se c'è testo).
    pub reading_minutes: usize,
}

pub fn stats(markdown: &str) -> Stats {
    let words = markdown
        .split_whitespace()
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .count();
    let characters = markdown.chars().filter(|c| !c.is_whitespace()).count();
    let reading_minutes = if words == 0 { 0 } else { words.div_ceil(220) };
    Stats {
        words,
        characters,
        reading_minutes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_preserves_crlf_and_strips_bom() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.md");
        fs::write(&p, "\u{feff}# Titolo\r\n\r\nTesto\r\n").unwrap();

        let doc = read_document(&p).unwrap();
        assert_eq!(doc.content, "# Titolo\n\nTesto\n");
        assert!(doc.crlf);

        write_document(&p, &doc.content, doc.crlf).unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "# Titolo\r\n\r\nTesto\r\n");
        // nessun file temporaneo rimasto
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn write_creates_new_file() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("nuovo.md");
        write_document(&p, "ciao\n", false).unwrap();
        assert_eq!(read_document(&p).unwrap().content, "ciao\n");
    }

    #[test]
    fn rejects_binary() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("x.md");
        fs::write(&p, [0xff, 0xfe, 0x00, 0xd8]).unwrap();
        assert!(matches!(read_document(&p), Err(Error::NotUtf8(_))));
    }

    #[test]
    fn markdown_extensions() {
        assert!(is_markdown_path("note.MD"));
        assert!(is_markdown_path("/a/b/readme.markdown"));
        assert!(!is_markdown_path("foto.png"));
    }

    #[test]
    fn html_supports_gfm() {
        let html = to_html("- [x] fatto\n\n~~via~~\n\n| a | b |\n|---|---|\n| 1 | 2 |\n");
        assert!(html.contains("checkbox"));
        assert!(html.contains("<del>via</del>"));
        assert!(html.contains("<table>"));
        let page = to_html_page("# Ciao", "A <b>");
        assert!(page.contains("<title>A &lt;b&gt;</title>"));
        let page = to_html_page_with_css("ciao", "t", "body{color:red}");
        assert!(page.contains("<style>body{color:red}</style>"));
    }

    #[test]
    fn counts_words() {
        let s = stats("# Ciao mondo\n\n- uno due\n");
        assert_eq!(s.words, 4);
        assert_eq!(s.reading_minutes, 1);
        assert_eq!(stats("").reading_minutes, 0);
    }
}
