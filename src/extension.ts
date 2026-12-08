import * as vscode from "vscode";

export const VIEW_TYPE = "ekleap.pdfReader";

/** Messages the webview sends to the extension. */
export type ViewerMessage =
  | { type: "ready" }
  | { type: "rendered"; pages: number }
  | { type: "error"; message: string }
  | { type: "cspViolation"; directive: string; blockedURI: string };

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

    const send = async () => {
      try {
        const file = await vscode.workspace.fs.readFile(document.uri);
        // readFile may return a Node Buffer; only a plain Uint8Array crosses to the webview as binary.
        const data = new Uint8Array(file.buffer, file.byteOffset, file.byteLength);
        await webview.postMessage({ type: "load", data });
      } catch (err) {
        await webview.postMessage({ type: "loadError", message: String(err) });
      }
    };

    const sub = webview.onDidReceiveMessage((message: ViewerMessage) => {
      this.messages.fire({ uri: document.uri, message });
      // The webview is rebuilt each time its tab becomes visible again, and says "ready" each time.
      if (message.type === "ready") void send();
    });
    panel.onDidDispose(() => sub.dispose());
  }
}

function html(webview: vscode.Webview, root: vscode.Uri): string {
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const src = webview.cspSource; // VS Code's local resource origin: never the network.
  const asset = (path: string) => webview.asWebviewUri(vscode.Uri.joinPath(root, path)).toString();
  const csp = [
    "default-src 'none'",
    // src is needed for the PDF.js workers' module imports; 'wasm-unsafe-eval' allows only wasm, not eval().
    `script-src 'nonce-${nonce}' ${src} 'wasm-unsafe-eval'`,
    `worker-src ${src} blob:`,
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
<div id="viewerContainer"><div id="viewer" class="pdfViewer"></div></div>
<div id="message" hidden></div>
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
  return { messages: provider.messages.event };
}

export function deactivate() {}
