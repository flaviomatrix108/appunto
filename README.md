<div align="center">

<img src="assets/app-icon.svg" width="96" height="96" alt="">

# Appunto

**A simple, quiet Markdown editor for macOS, Windows and Linux.**

Write as you would in any text editor: your files stay plain `.md`, readable anywhere.

<!-- Direct links: update the version (here and in README.it.md) at every release. -->
[**Windows**](https://github.com/flaviomatrix108/appunto/releases/download/v0.1.5/Appunto_0.1.5_x64-setup.exe) · [**macOS (Apple chip)**](https://github.com/flaviomatrix108/appunto/releases/download/v0.1.5/Appunto_0.1.5_aarch64.dmg)

[**Download the latest version**](https://github.com/flaviomatrix108/appunto/releases/latest)

**English** · [Italiano](README.it.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="Appunto with a document open: headings, lists, a checklist and a quote">
</picture>

</div>

## Features

- **Formatted text or Markdown code.** Switch between the two with `⌘/` (`Ctrl+/`) without losing anything.
- **A toolbar that shows up when you need it.** Select some text, or right-click, to get paragraph style, bold, italic, links, lists and checklists.
- **Commands with `/`.** Type `/` at the start of a line or after a space and pick what to insert: headings, lists, tables, images, quotes, code blocks. Type a few letters to filter.
- **A useful right-click menu.** Cut, copy and paste; UPPERCASE, lowercase or Capitalize Each Word; turn lines of text into a table; insert an image.
- **Export to PDF or HTML** (`⇧⌘E`), with page size (A4, A5, A3, Letter or a single page), font, text size, margins and a preview.
- **English or Italian.** Appunto follows your system language, and you can change it in Settings.
- **Light, dark or system theme**, three fonts, column width, word count and spell check.
- **One window per file.** If a file is already open, Appunto brings it to the front instead of opening it twice.
- **Safe saving.** A file is never left half-written, and Windows line endings are kept.

## Installation

From the [Releases](https://github.com/flaviomatrix108/appunto/releases/latest) page, download the file for your system:

| System | File |
| --- | --- |
| macOS with Apple chip (M1 and later) | `Appunto_x.y.z_aarch64.dmg` |
| macOS with Intel processor | `Appunto_x.y.z_x64.dmg` |
| Windows | `Appunto_x.y.z_x64-setup.exe` (or the `.msi`) |
| Linux (Debian, Ubuntu) | `.deb` |
| Linux (Fedora, openSUSE) | `.rpm` |
| Linux (any) | `.AppImage`: make it executable and run it |

**The first time you open it**, your system may warn you that the app doesn't come from a registered developer:

- **macOS:** open the Applications folder, right-click Appunto → **Open** → **Open**. You only need to do this once.
- **Windows:** if you see "Windows protected your PC", click **More info** → **Run anyway**.

Once installed, you can open `.md` files with a double click.

## Keyboard shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| New, open, save | `⌘N` `⌘O` `⌘S` | `Ctrl+N` `Ctrl+O` `Ctrl+S` |
| Save as | `⇧⌘S` | `Ctrl+Shift+S` |
| Export | `⇧⌘E` | `Ctrl+Shift+E` |
| Text ↔ code | `⌘/` | `Ctrl+/` |
| Settings | `⌘,` | `Ctrl+,` |
| Bold, italic, link | `⌘B` `⌘I` `⌘K` | `Ctrl+B` `Ctrl+I` `Ctrl+K` |
| Heading 1–3, text | `⌥⌘1–3`, `⌥⌘0` | `Ctrl+Alt+1–3`, `Ctrl+Alt+0` |
| Command menu | `/` | `/` |

The **File** menu (new, open, open recent, save, export) opens when you click the document name at the top.

---

## For developers

Appunto is built with [Tauri 2](https://tauri.app) (Rust) and a web interface in TypeScript
([TipTap](https://tiptap.dev) for formatted text, [CodeMirror](https://codemirror.net) for code).

### Project layout

```
crates/md-core/   Rust engine: reading/writing, HTML, statistics. No UI dependencies.
src-tauri/        Desktop app (Tauri 2): windows, menus, commands to md-core.
ui/               Web interface (TypeScript): editor, menus, export, settings.
                  English and Italian texts live in ui/src/i18n.ts.
assets/           App icon source.
docs/             README images.
```

`ui/src/platform.ts` is the only place that knows whether the app runs on the desktop or in a browser:
that is where the web version will start from.

### Commands

You need [Node.js](https://nodejs.org) and [Rust](https://rustup.rs), plus the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system.

Once, after cloning the project:

```bash
npm install
```

Run the app in development (it reloads when you change the code):

```bash
npm run app
```

Build the installer for the system you are on:

```bash
npm run bundle
```

Run the engine tests:

```bash
cargo test --workspace
```

### Adding a language

Add a dictionary next to `en` and `it` in `ui/src/i18n.ts`, add it to the Language row in
`ui/src/settings-panel.ts`, and translate the native macOS menu in `src-tauri/src/lib.rs`.

### Publishing a version

1. Update the version number in `package.json`, `src-tauri/tauri.conf.json` and the root `Cargo.toml`.
2. Create and push the tag:

   ```bash
   git tag v0.1.0 && git push --tags
   ```

3. GitHub builds the macOS (Apple Silicon and Intel), Windows and Linux versions on its own.
   After about fifteen minutes you will find a **draft** in Releases: check it and click **Publish**.

### Icons

Interface icons come from the
[Minimalistic Linear Icons](https://www.svgrepo.com/collection/minimalistic-linear-icons/) collection;
missing ones are drawn in the same style in `ui/src/icons.ts`.

## License

[MIT](LICENSE) © 2026 Flavio Salvi
