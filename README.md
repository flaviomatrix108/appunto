# Appunto

Editor Markdown minimale per macOS, Windows e Linux, pensato per arrivare anche nel browser.

- **Testo formattato** o **codice Markdown**: si passa dall'uno all'altro con le impostazioni oppure con `⌘/` (`Ctrl+/`).
- **Barra di formattazione** che compare quando selezioni del testo: stile del paragrafo, grassetto, corsivo, barrato, codice, link, elenchi, checkbox e altro nel menu `…`.
- **Una finestra per ogni file.** Una finestra vuota viene riutilizzata; se il file è già aperto, viene portato in primo piano.
- **Impostazioni** (ingranaggio in alto a destra): tema chiaro, scuro o di sistema, carattere, dimensione, larghezza della colonna, conteggio parole, controllo ortografico, schermo intero.
- **Esporta in PDF o HTML** (`⇧⌘E`) con formato pagina (A4, A5, A3, Lettera o pagina unica), carattere, dimensione del testo e margini, e un'anteprima della pagina.
- Salvataggio sicuro (scrittura atomica), conserva i fine riga Windows.

## Struttura

```
crates/md-core/   Motore in Rust: lettura/scrittura, HTML, statistiche. Nessuna dipendenza dall'interfaccia.
src-tauri/        App desktop (Tauri 2): finestre, menu, comandi verso md-core.
ui/               Interfaccia web (TypeScript): editor, barra di formattazione, impostazioni.
assets/           Icona sorgente dell'app.
```

`ui/src/platform.ts` è l'unico punto che sa se l'app gira sul desktop o nel browser:
è da lì che partirà la versione online.

## Comandi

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

## Rilasci per tutti i sistemi

GitHub compila da solo le versioni per macOS (Apple Silicon e Intel), Windows e Linux
quando pubblichi un tag di versione:

```bash
git tag v0.1.0
git push --tags
```

Gli installabili compaiono come bozza in **Releases** sul repository.

> Su macOS, finché l'app non è firmata con un certificato Apple Developer, al primo avvio
> serve clic destro → **Apri**.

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

## Icone

Le icone vengono dalla collezione [Minimalistic Linear Icons](https://www.svgrepo.com/collection/minimalistic-linear-icons/);
quelle mancanti sono disegnate nello stesso stile in `ui/src/icons.ts`.
