# Contributing

Thanks for helping improve Ekleap Labs Document Reader. This guide covers how to report a problem,
set up the project, test a change and open a pull request.

## Reporting bugs and asking for features

Open an issue using one of the templates. For a bug, please include your VS Code version, your
operating system and, if you can share it, a small PDF or Markdown file that shows the problem.
Never attach a document that contains private information.

Security problems are different: please do not open a public issue. Follow
[SECURITY.md](SECURITY.md) instead.

## Setting up

You need Git, Node.js 22.18 or newer (the tests run TypeScript files directly) and VS Code 1.95 or
newer.

1. Fork the repository on GitHub, then clone your fork:

   ```sh
   git clone https://github.com/<your-username>/ekleap_document_reader.git
   cd ekleap_document_reader
   npm ci
   ```

2. Generate the test documents once. They are not stored in Git:

   ```sh
   npm run fixtures
   ```

3. Open the folder in VS Code and press F5. A development window opens with the test documents,
   running your local copy of the extension. After you change code, run **Developer: Reload
   Window** in that window (or keep `npm run watch` running so the bundle rebuilds on save).

## Scripts

| Command | What it does |
|---|---|
| `npm run build` | Bundle the extension into `dist/` |
| `npm run watch` | Rebuild on every change |
| `npm run fixtures` | Generate the test PDFs and the sample Markdown file in `test/fixtures/` |
| `npm run typecheck` | Type check without building |
| `npm run test:unit` | Unit tests for the link checks and the Markdown plugin |
| `npm run test:e2e` | End-to-end tests in a real VS Code window |
| `npm test` | All of the above checks |
| `npm run package` | Build a production bundle and write the `.vsix` file |

## Tests

`npm run test:e2e` opens a real VS Code window with a throwaway profile, opens the generated test
PDFs and checks what the viewer reports: page counts, load errors, the password flow, reload on
change and that no Content Security Policy violation happened. It also renders a sample Markdown
file through VS Code's preview renderer in each style.

- On macOS it uses the installed VS Code. Set `VSCODE_PATH` to use another build. Elsewhere, leave
  it unset and the test downloads VS Code.
- On Linux without a display, run it as `xvfb-run -a npm run test:e2e`.
- The password test needs macOS (it uses PDFKit to encrypt the test file) and is skipped
  elsewhere. The JPEG 2000 test image also needs macOS; elsewhere a plain image takes its place.
- On a slow first start the first PDF test can time out. Run it again before digging in.

To check the Markdown preview design without VS Code, render a file to a standalone page after
`npm run build`:

```sh
node test/render-preview.ts in.md out.html [dark|light] [website|github|off]
```

Then open `out.html` in a browser. It uses the built-in preview stylesheet from a macOS VS Code
install when it can find one.

## Project layout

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
| `test/` | Test document generator, unit tests and end-to-end tests |

### How the viewer loads PDF.js

- It uses the PDF.js **legacy** build. The modern build relies on JavaScript features that are
  newer than the Chromium in VS Code 1.95.
- Workers can't load scripts from VS Code's resource URLs, so each worker is created from a blob
  of its fetched source code.
- For the same reason, CMaps, fonts and wasm files are fetched on the main thread
  (`useWorkerFetch: false`).
- One parser worker is shared by every load, so reloads skip worker startup.

### How the Markdown plugin works

VS Code parses a document with one environment object and renders it with another, and it caches
the parsed tokens. So the chosen style travels in a hidden marker token at the start of the
document, and anything that depends on the file (such as the folder path in the page header) is
filled in at render time.

## Ground rules for changes

- **Keep the viewer locked down.** Do not loosen the Content Security Policy, enable PDF.js
  scripting, allow new link schemes or add network access. If a feature seems to need one of
  these, open an issue first so we can find another way.
- **Stay offline.** Nothing may be fetched from a CDN or the internet at runtime.
- **Support VS Code 1.95.** Do not use APIs or browser features newer than that without raising
  the minimum version in `package.json` on purpose.
- **Dependencies.** Prefer no new runtime dependency. If one is needed, add its license text to
  `THIRD_PARTY_NOTICES.md` in the same pull request.
- **Tests.** New logic comes with a unit test. Changes to the viewer or the preview should keep
  `npm test` passing.
- **Docs.** Update `README.md` for anything users will notice, and add a line under
  **Unreleased** in `CHANGELOG.md`.

## Commits and pull requests

1. Create a branch from `main`, for example `fix/zoom-reset` or `feat/outline-sidebar`.
2. Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org/) style:
   `feat: add outline sidebar`, `fix: keep zoom after reload`, `docs: explain profiles`.
3. Run `npm test` before you push.
4. Open a pull request against `main` and fill in the template. Screenshots help a lot for
   anything visual, in both a light and a dark theme.

Continuous integration runs the type check, unit tests and end-to-end tests on Linux and
Windows for every pull request. Maintainers run them on macOS before a release. A maintainer will review your change, and may ask for small
edits before merging.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
