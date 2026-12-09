# ekleap labs Document Reader

A fast, secure, offline PDF viewer for VS Code. Open any `.pdf` file and it shows here instead
of as binary text.

## Features

- Opens large files quickly: pages are drawn only as you scroll to them, and drawing happens
  in a background worker so scrolling stays smooth.
- Zoom with the toolbar, Ctrl or Cmd + mouse wheel, or a trackpad pinch. Presets for fit
  width, fit page and fixed sizes.
- Jump to a page by typing its number.
- Find text with Ctrl+F or Cmd+F. Enter goes to the next match, Shift+Enter to the previous,
  Escape clears.
- Select and copy text.
- Internal links (table of contents, cross references) jump within the document.
- External links ask before opening, and you can copy them instead.
- Password protected PDFs prompt for the password.
- Reloads automatically when the file changes on disk, keeping your page and zoom. Useful
  for LaTeX, Typst and generated reports. If the file is read halfway through a write, the
  last good version stays on screen.
- Invert colors button for reading in a dark theme.
- Remembers page, zoom and scroll position when you switch tabs or restart VS Code.
- Works in remote and virtual workspaces (SSH, WSL, containers, Codespaces).
- Chinese, Japanese and Korean text, JPEG 2000 and JBIG2 images and color-managed images
  all work without a network connection.

## Markdown preview

The extension also restyles VS Code's own Markdown preview (Cmd+Shift+V on macOS, Ctrl+Shift+V on
Windows and Linux; Cmd+K V or Ctrl+K V opens it beside the editor). By default a document reads
like a page on a documentation website:

- A centered reading column at a comfortable line length, with a page header built from the first
  `# Title`: the folder path above it, reading time, word count and number of sections below it.
- An **On this page** sidebar listing the sections, with the one you are reading highlighted. In a
  narrow window it folds into a **Contents** button.
- A reading progress bar, a back to top button, and a `#` link on each heading.
- Code blocks in cards with the language name and a **Copy** button.
- Tables in rounded cards with a shaded header, row stripes and wrapping cells. A wide table may
  extend past the text column, and scrolls sideways only when it can't fit.
- GitHub alerts (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) as colored
  callouts, task lists (`- [ ]`, `- [x]`) with checkboxes, and footnotes (`[^1]`) collected in a
  Notes section.
- Images with rounded corners, a caption from the image title (the quoted text after the image path) and
  click to enlarge.

Colors come from your VS Code theme, so light, dark and high contrast themes all work. Fonts are
the system fonts, so nothing is downloaded.

Choose the look with the **ekleapLabs.markdownPreview.style** setting:

| Value | Look |
|---|---|
| `website` (default) | The documentation website layout described above |
| `github` | GitHub's look, with alerts, task lists and footnotes |
| `off` | VS Code's plain preview |

Everything else stays the built-in preview: scroll sync, double-click to jump to the source line,
links, math, Mermaid diagrams and its security settings.

## Security

PDFs are untrusted input, so the viewer is locked down:

- **No PDF scripts.** PDF.js scripting is never enabled, and XFA forms are turned off.
- **No network.** The viewer's Content Security Policy only allows loading the extension's
  own files. Nothing is fetched from a CDN or the internet.
- **No file access.** The extension reads the PDF and passes its bytes to the viewer. The
  viewer itself cannot read any file on disk except the extension's bundle.
- **Checked links.** A link from a PDF is passed to the extension, which only accepts
  `http`, `https` and `mailto` links and asks before opening them. `file:`, `command:`,
  `javascript:` and other schemes are blocked.
- **Current PDF.js.** Built on pdfjs-dist 6.5, well past the fix for CVE-2024-4367.

## Install

1. Get `ekleap-labs-document-reader-<version>.vsix` (see Packaging below).
2. In VS Code, open the Extensions view, click the `...` menu, choose **Install from VSIX...**
   and pick the file. Or run:
   `code --install-extension ekleap-labs-document-reader-<version>.vsix`
3. Open any PDF.

VS Code installs an extension into the current profile only. To use it in other profiles, either
right-click it in the Extensions view and choose **Apply Extension to all Profiles**, or install it
per profile (the name must match exactly, or VS Code creates a new empty profile):
`code --profile "Private" --install-extension ekleap-labs-document-reader-<version>.vsix`

If another PDF extension is installed, VS Code may ask which one to use. You can switch at any
time with **Reopen Editor With...** from the Command Palette.

Requires VS Code 1.95 or newer, or an editor based on it.

## Development

Requires Node.js 22.13 or newer.

```sh
npm install
npm run build       # bundle into dist/
npm run watch       # rebuild on change
npm test            # type check, unit tests and end-to-end tests
```

Press F5 in VS Code to start a development window with the test PDFs open.

To check the Markdown preview design without VS Code, render a file to a standalone page:
`node test/render-preview.ts in.md out.html [dark|light] [website|github|off]` (after
`npm run build`), then open `out.html` in a browser.

`npm run test:e2e` opens a real VS Code window with a throwaway profile, opens generated test
PDFs and checks what the viewer reports: page counts, load errors, the password flow, reload on
change and that no Content Security Policy violation happened. It also renders a sample Markdown
file through VS Code's preview renderer in each style. On macOS it uses the installed VS
Code; set `VSCODE_PATH` to use another build, or leave it unset elsewhere to download one.

| Path | What it is |
|---|---|
| `src/extension.ts` | Custom editor: reads the file, watches it, opens links, asks for passwords |
| `src/links.ts` | Which links may open outside VS Code |
| `media/viewer.ts` | The viewer page: PDF.js, toolbar, find, view state |
| `media/viewer.css` | Viewer styles, using VS Code theme colors |
| `src/markdown.ts` | markdown-it plugin for the preview: alerts, task lists, footnotes, page header |
| `media/markdown-preview.css` | Website and GitHub styles for the built-in Markdown preview |
| `media/markdown-preview.ts` | Preview script: sidebar, progress bar, copy buttons, image zoom |
| `esbuild.mjs` | Bundles the code and copies the PDF.js runtime files into `dist/` |
| `test/` | Test PDF generator, unit tests and end-to-end tests |

### How the viewer loads PDF.js

- It uses the PDF.js **legacy** build. The modern build relies on JavaScript features that
  are newer than the Chromium in VS Code 1.95.
- Workers can't load scripts from VS Code's resource URLs, so each worker is created from a
  blob of its fetched source code.
- For the same reason, CMaps, fonts and wasm files are fetched on the main thread
  (`useWorkerFetch: false`).
- One parser worker is shared by every load, so reloads skip worker startup.

## Packaging

```sh
npm run package
```

This builds a production bundle and writes `ekleap-labs-document-reader-<version>.vsix`. Only `dist/` and
the documents in the project root go into the package (see `.vscodeignore`).

## Not included

Annotations, editing, form filling, printing, an outline sidebar, thumbnails and the browser
version of VS Code (vscode.dev).

## License

MIT. See `LICENSE`. Bundled third-party components keep their own licenses, listed in
`THIRD_PARTY_NOTICES.md`.
