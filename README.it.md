<div align="center">

<img src="assets/app-icon.svg" width="96" height="96" alt="">

# Appunto

**Un editor Markdown semplice e silenzioso, per macOS, Windows e Linux.**

Scrivi come in un normale editor di testo: i file restano normali `.md`, leggibili ovunque.

<!-- Link diretti: aggiornare la versione (qui e in README.md) a ogni release. -->
[**Windows**](https://github.com/flaviomatrix108/appunto/releases/download/v0.1.4/Appunto_0.1.4_x64-setup.exe) · [**macOS (chip Apple)**](https://github.com/flaviomatrix108/appunto/releases/download/v0.1.4/Appunto_0.1.4_aarch64.dmg)

[**Scarica l'ultima versione**](https://github.com/flaviomatrix108/appunto/releases/latest)

[English](README.md) · **Italiano**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark-it.png">
  <img src="docs/screenshot-light-it.png" alt="Appunto con un documento aperto: titoli, elenchi, lista di controllo e una citazione">
</picture>

</div>

## Cosa sa fare

- **Testo formattato o codice Markdown.** Passi dall'uno all'altro con `⌘/` (`Ctrl+/`), senza perdere nulla.
- **Una barra che compare quando serve.** Selezioni del testo, o fai clic destro, e trovi stile del paragrafo, grassetto, corsivo, link, elenchi e liste di controllo.
- **Comandi con `/`.** Scrivi `/` all'inizio di una riga o dopo uno spazio e scegli cosa inserire: titoli, elenchi, tabelle, immagini, citazioni, blocchi di codice. Basta scrivere qualche lettera per filtrare.
- **Clic destro utile.** Taglia, copia e incolla; maiuscolo, minuscolo o iniziali maiuscole; trasforma delle righe in una tabella; inserisci un'immagine.
- **Esporta in PDF o HTML** (`⇧⌘E`), con formato pagina (A4, A5, A3, Lettera o pagina unica), carattere, dimensione del testo, margini e anteprima.
- **In italiano o in inglese.** Appunto usa l'italiano se il sistema è in italiano, altrimenti l'inglese; la lingua si può anche scegliere nelle impostazioni.
- **Tema chiaro, scuro o di sistema**, tre caratteri, larghezza della colonna, conteggio parole e controllo ortografico.
- **Una finestra per ogni file.** Se un file è già aperto, Appunto lo porta in primo piano invece di aprirlo due volte.
- **Salvataggio sicuro.** Il file non resta mai scritto a metà, e i fine riga di Windows vengono conservati.

## Installazione

Dalla pagina [Releases](https://github.com/flaviomatrix108/appunto/releases/latest) scarica il file per il tuo sistema:

| Sistema | File da scaricare |
| --- | --- |
| macOS con chip Apple (M1 e successivi) | `Appunto_x.y.z_aarch64.dmg` |
| macOS con processore Intel | `Appunto_x.y.z_x64.dmg` |
| Windows | `Appunto_x.y.z_x64-setup.exe` (oppure il `.msi`) |
| Linux (Debian, Ubuntu) | `.deb` |
| Linux (Fedora, openSUSE) | `.rpm` |
| Linux (qualsiasi) | `.AppImage`: rendilo eseguibile e avvialo |

**Al primo avvio** il sistema potrebbe avvisarti che l'app non viene da uno sviluppatore registrato:

- **macOS:** apri la cartella Applicazioni, fai clic destro su Appunto → **Apri** → **Apri**. Serve solo la prima volta.
- **Windows:** se compare "Windows ha protetto il PC", fai clic su **Ulteriori informazioni** → **Esegui comunque**.

Dopo l'installazione puoi aprire i file `.md` con un doppio clic.

## Scorciatoie

| Azione | macOS | Windows / Linux |
| --- | --- | --- |
| Nuovo, apri, salva | `⌘N` `⌘O` `⌘S` | `Ctrl+N` `Ctrl+O` `Ctrl+S` |
| Salva con nome | `⇧⌘S` | `Ctrl+Shift+S` |
| Esporta | `⇧⌘E` | `Ctrl+Shift+E` |
| Testo ↔ codice | `⌘/` | `Ctrl+/` |
| Impostazioni | `⌘,` | `Ctrl+,` |
| Grassetto, corsivo, link | `⌘B` `⌘I` `⌘K` | `Ctrl+B` `Ctrl+I` `Ctrl+K` |
| Titolo 1–3, testo | `⌥⌘1–3`, `⌥⌘0` | `Ctrl+Alt+1–3`, `Ctrl+Alt+0` |
| Menu dei comandi | `/` | `/` |

Il menu **File** (nuovo, apri, apri recenti, salva, esporta) si apre facendo clic sul nome del documento in alto.

---

## Per sviluppatori

Appunto è fatto con [Tauri 2](https://tauri.app) (Rust) e un'interfaccia web in TypeScript
([TipTap](https://tiptap.dev) per il testo formattato, [CodeMirror](https://codemirror.net) per il codice).

### Struttura

```
crates/md-core/   Motore in Rust: lettura/scrittura, HTML, statistiche. Nessuna dipendenza dall'interfaccia.
src-tauri/        App desktop (Tauri 2): finestre, menu, comandi verso md-core.
ui/               Interfaccia web (TypeScript): editor, menu, esportazione, impostazioni.
                  I testi in inglese e italiano sono in ui/src/i18n.ts.
assets/           Icona sorgente dell'app.
docs/             Immagini del README.
```

`ui/src/platform.ts` è l'unico punto che sa se l'app gira sul desktop o nel browser:
è da lì che partirà la versione online.

### Comandi

Servono [Node.js](https://nodejs.org) e [Rust](https://rustup.rs), più i
[prerequisiti di Tauri](https://tauri.app/start/prerequisites/) per il tuo sistema.

Una volta sola, dopo aver scaricato il progetto:

```bash
npm install
```

Avviare l'app in sviluppo (si ricarica da sola quando cambi il codice):

```bash
npm run app
```

Creare l'installabile per il sistema su cui sei:

```bash
npm run bundle
```

Eseguire i test del motore:

```bash
cargo test --workspace
```

### Pubblicare una versione

1. Aggiorna il numero di versione in `package.json`, `src-tauri/tauri.conf.json` e nel `Cargo.toml` principale.
2. Crea e invia il tag:

   ```bash
   git tag v0.1.0 && git push --tags
   ```

3. GitHub compila da solo le versioni per macOS (Apple Silicon e Intel), Windows e Linux.
   Dopo una quindicina di minuti trovi una **bozza** in Releases: controllala e premi **Publish**.

### Icone

Le icone dell'interfaccia vengono dalla collezione
[Minimalistic Linear Icons](https://www.svgrepo.com/collection/minimalistic-linear-icons/);
quelle mancanti sono disegnate nello stesso stile in `ui/src/icons.ts`.

## Licenza

[MIT](LICENSE) © 2026 Flavio Salvi
