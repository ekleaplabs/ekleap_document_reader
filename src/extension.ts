import * as vscode from "vscode";
import type MarkdownIt from "markdown-it";
import { isSafeExternalUrl } from "./links";
import { extendMarkdownIt, type PreviewStyle } from "./markdown";

export const VIEW_TYPE = "ekleapLabs.pdfReader";

/** Messages the webview sends to the extension. */
export type ViewerMessage =
  | { type: "ready" }
  | { type: "rendered"; pages: number }
  | { type: "error"; message: string }
  | { type: "cspViolation"; directive: string; blockedURI: string }
  | { type: "openLink"; url: string }
  | { type: "password"; retry: boolean };

class PdfProvider implements vscode.CustomReadonlyEditorProvider {
  /** Every webview message, exported so the smoke test can watch the real viewer. */
  readonly messages = new vscode.EventEmitter<{ uri: vscode.Uri; message: ViewerMessage }>();

  constructor(private readonly extensionUri: vscode.Uri) {}

  openCustomDocument(uri: vscode.Uri): vscode.CustomDocument {
    return { uri, dispose: () => {} };
  }

  resolveCustomEditor(document: vscode.CustomDocument, panel: vscode.WebviewPanel): void {
    const { webview } = panel;
    const root = vscode.Uri.joinPath(this.extensionUri, "dist", "webview");
    // The PDF itself is sent as bytes, so the webview can read nothing but our own bundle.
    webview.options = { enableScripts: true, localResourceRoots: [root] };
    webview.html = html(webview, root);

    let version = ""; // mtime:size of the last bytes sent, to skip duplicate change events
    const send = async (onlyIfChanged = false) => {
      try {
        const { mtime, size } = await vscode.workspace.fs.stat(document.uri);
        if (onlyIfChanged && `${mtime}:${size}` === version) return;
        version = `${mtime}:${size}`;
        const file = await vscode.workspace.fs.readFile(document.uri);
        // readFile may return a Node Buffer; only a plain Uint8Array crosses to the webview as binary.
        const data = new Uint8Array(file.buffer, file.byteOffset, file.byteLength);
        await webview.postMessage({ type: "load", data });
      } catch (err) {
        await webview.postMessage({ type: "loadError", message: String(err) });
      }
    };

    const sub = webview.onDidReceiveMessage(async (message: ViewerMessage) => {
      this.messages.fire({ uri: document.uri, message });
      switch (message.type) {
        case "ready": // sent again each time the tab becomes visible and the webview is rebuilt
          return send();
        case "openLink":
          return openLink(message.url);
        case "password": {
          const value = await vscode.window.showInputBox({
            password: true,
            ignoreFocusOut: true,
            title: vscode.workspace.asRelativePath(document.uri),
            prompt: message.retry ? "Incorrect password. Try again." : "This PDF is password protected.",
          });
          return webview.postMessage({ type: "password", value });
        }
      }
    });

    // Reload when the file changes on disk (LaTeX, Typst, generated reports). The folder is watched
    // and events filtered, because file names may contain glob characters such as [ or {.
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.joinPath(document.uri, ".."), "*"),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = (uri: vscode.Uri) => {
      if (uri.toString() !== document.uri.toString()) return;
      clearTimeout(timer);
      // Hidden webviews are discarded; they read the file afresh ("ready") when shown again.
      timer = setTimeout(() => panel.visible && void send(true), 300);
    };
    const watchSubs = [watcher, watcher.onDidChange(onChange), watcher.onDidCreate(onChange)];

    panel.onDidDispose(() => {
      clearTimeout(timer);
      sub.dispose();
      watchSubs.forEach((d) => d.dispose());
    });
  }
}

/** The webview reads untrusted PDFs, so the decision to open a link is made here, after checking it. */
async function openLink(url: unknown) {
  if (!isSafeExternalUrl(url)) {
    void vscode.window.showWarningMessage(`Blocked a link from this PDF: ${String(url).slice(0, 200)}`);
    return;
  }
  const choice = await vscode.window.showInformationMessage(
    "Open this link from the PDF?",
    { modal: true, detail: url },
    "Open",
    "Copy Link",
  );
  if (choice === "Open") await vscode.env.openExternal(vscode.Uri.parse(url, true));
  else if (choice === "Copy Link") await vscode.env.clipboard.writeText(url);
}

function html(webview: vscode.Webview, root: vscode.Uri): string {
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const src = webview.cspSource; // VS Code's local resource origin: never the network.
  const asset = (path: string) => webview.asWebviewUri(vscode.Uri.joinPath(root, path)).toString();
  const csp = [
    "default-src 'none'",
    // 'wasm-unsafe-eval' allows compiling the wasm image decoders only, not eval().
    `script-src 'nonce-${nonce}' ${src} 'wasm-unsafe-eval'`,
    `worker-src blob:`,
    `connect-src ${src}`,
    `img-src ${src} data: blob:`,
    `style-src ${src} 'unsafe-inline'`,
    `font-src ${src} data:`,
  ].join("; ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${asset("viewer.css")}">
</head>
<body>
<div id="toolbar" role="toolbar" aria-label="PDF controls">
  <button id="zoomOut" title="Zoom out (Ctrl+scroll)" aria-label="Zoom out">&minus;</button>
  <select id="scale" title="Zoom" aria-label="Zoom">
    <option value="auto">Automatic</option>
    <option value="page-width">Fit width</option>
    <option value="page-fit">Fit page</option>
    <option value="0.5">50%</option>
    <option value="0.75">75%</option>
    <option value="1">100%</option>
    <option value="1.25">125%</option>
    <option value="1.5">150%</option>
    <option value="2">200%</option>
    <option value="3">300%</option>
    <option value="4">400%</option>
    <option id="customScale" value="custom" hidden disabled></option>
  </select>
  <button id="zoomIn" title="Zoom in (Ctrl+scroll)" aria-label="Zoom in">+</button>
  <span class="sep"></span>
  <input id="page" type="number" min="1" value="1" title="Page" aria-label="Page number">
  <span id="pageCount">of 0</span>
  <span class="sep"></span>
  <input id="find" type="search" placeholder="Find" title="Find (Ctrl+F / Cmd+F)" aria-label="Find in document">
  <span id="findResult" aria-live="polite"></span>
  <button id="findPrev" title="Previous match (Shift+Enter)" aria-label="Previous match">&uarr;</button>
  <button id="findNext" title="Next match (Enter)" aria-label="Next match">&darr;</button>
  <span class="spacer"></span>
  <span id="status" role="status"></span>
  <button id="invert" title="Invert colors for dark themes" aria-label="Invert colors" aria-pressed="false">&#9680;</button>
</div>
<div id="viewerContainer" tabindex="0"><div id="viewer" class="pdfViewer"></div></div>
<div id="message" role="alert" hidden></div>
<script type="module" nonce="${nonce}" src="${asset("viewer.js")}" data-pdfjs="${asset("pdfjs/")}"></script>
</body>
</html>`;
}

export function activate(context: vscode.ExtensionContext) {
  const provider = new PdfProvider(context.extensionUri);
  context.subscriptions.push(
    provider.messages,
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
      supportsMultipleEditorsPerDocument: true,
    }),
  );
  // Title bar and Explorer pass the file's Uri; from the Command Palette it is undefined and the active editor is used.
  context.subscriptions.push(
    vscode.commands.registerCommand("ekleapLabs.previewMarkdown", (uri?: vscode.Uri) =>
      vscode.commands.executeCommand("markdown.showPreviewToSide", uri),
    ),
  );
  // Re-render open Markdown previews when the style setting changes.
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("ekleapLabs.markdownPreview")) void vscode.commands.executeCommand("markdown.preview.refresh");
    }),
  );
  return {
    messages: provider.messages.event,
    // Called by VS Code's Markdown extension (contributes "markdown.markdownItPlugins").
    extendMarkdownIt: (md: MarkdownIt) =>
      extendMarkdownIt(
        md,
        () => vscode.workspace.getConfiguration("ekleapLabs.markdownPreview").get<PreviewStyle>("style", "website"),
        ({ currentDocument }) => breadcrumb(currentDocument),
      ),
  };
}

/** "docs / proposal" for docs/proposal/PROPOSAL.md; the folder name for files at the workspace root. */
function breadcrumb(doc: unknown): string | undefined {
  if (!(doc instanceof vscode.Uri)) return undefined;
  const folder = vscode.workspace.getWorkspaceFolder(doc);
  if (!folder) return undefined;
  const dirs = vscode.workspace.asRelativePath(doc, false).split("/").slice(0, -1);
  return (dirs.length ? dirs : [folder.name]).join(" / ");
}

export function deactivate() {}
