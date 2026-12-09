# Ekleap Labs Document Reader

**A Visual Studio Code extension.** A fast, secure, offline PDF viewer, plus a Markdown preview
that reads like a documentation website. Open any `.pdf` file and it shows as a document instead of binary text.
Open any Markdown preview and it gets a clean page layout that follows your theme.

![The PDF viewer showing a document with search matches highlighted](images/screenshots/pdf-viewer.png)

## Features

### PDF viewer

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

### Markdown preview

The extension restyles VS Code's own Markdown preview (Cmd+Shift+V on macOS, Ctrl+Shift+V on
Windows and Linux; Cmd+K V or Ctrl+K V opens it beside the editor). You can also click the
**Preview with Ekleap Reader** book icon in a Markdown file's title bar, or right-click a `.md`
file in the Explorer. By default a document reads like a page on a documentation website:

![The Markdown preview in website style, light theme](images/screenshots/markdown-preview-light.png)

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
- Images with rounded corners, a caption from the image title (the quoted text after the image
  path) and click to enlarge.

Colors come from your VS Code theme, so light, dark and high contrast themes all work. Fonts are
the system fonts, so nothing is downloaded.

![The Markdown preview in website style, dark theme](images/screenshots/markdown-preview-dark.png)

Everything else stays the built-in preview: scroll sync, double-click to jump to the source line,
links, math, Mermaid diagrams and its security settings.

## Install

The extension is not on the Marketplace yet. Build it from source in a couple of minutes.

You need [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 22.18 or newer, and VS Code
1.95 or newer (or an editor based on it, such as Cursor or VSCodium).

```sh
git clone https://github.com/ekleaplabs/ekleap_document_reader.git
cd ekleap_document_reader
npm ci
npm run package
```

This writes `ekleap-labs-document-reader-<version>.vsix` in the project folder. Install it in
either of these ways:

- In VS Code, open the Extensions view, click the `...` menu, choose **Install from VSIX...** and
  pick the file.
- From a terminal:
  `code --install-extension ekleap-labs-document-reader-<version>.vsix`
  (on macOS, run **Shell Command: Install 'code' command in PATH** from the Command Palette first
  if `code` is not found).

Then open any PDF, or any Markdown file and its preview.

To update later, run `git pull`, then `npm ci` and `npm run package` again, and install the new
file over the old one.

If you forked the repository, clone your fork instead. The steps are the same.

### Profiles

VS Code installs an extension into the current profile only. To use it in other profiles, either
right-click it in the Extensions view and choose **Apply Extension to all Profiles**, or install it
per profile (the name must match exactly, or VS Code creates a new empty profile):
`code --profile "Work" --install-extension ekleap-labs-document-reader-<version>.vsix`

### Other PDF extensions

If another PDF extension is installed, VS Code may ask which one to use. You can switch at any
time with **Reopen Editor With...** from the Command Palette.

## Settings

| Setting | Values | Default |
|---|---|---|
| `ekleapLabs.markdownPreview.style` | `website`: the documentation website layout. `github`: GitHub's look, with alerts, task lists and footnotes. `off`: VS Code's plain preview. | `website` |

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

Found a security problem? Please report it privately as described in [SECURITY.md](SECURITY.md).

## Not included

Annotations, editing, form filling, printing, an outline sidebar, thumbnails and the browser
version of VS Code (vscode.dev).

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how
to set up the project, run it in a development window, test your change and open a pull request.
Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE). Bundled third-party components keep their own licenses, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
