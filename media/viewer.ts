import { pdfjsLib } from "./pdfjs-global";
import { EventBus, PDFLinkService, PDFViewer } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

const vscode = acquireVsCodeApi();
const base = document.querySelector<HTMLScriptElement>("script[data-pdfjs]")!.dataset.pdfjs!;
const container = document.getElementById("viewerContainer") as HTMLDivElement;
const message = document.getElementById("message") as HTMLDivElement;

// Workers can't load scripts from VS Code's resource URLs (the request stalls), so each worker is
// built from its fetched source. The parser worker is shared by every load, so reloads skip startup.
async function blobWorker(file: string): Promise<Worker> {
  const source = await (await fetch(`${base}${file}`)).blob();
  return new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })), { type: "module" });
}
const parserWorker = blobWorker("pdf.worker.min.mjs");
// Renderer workers draw pages on an OffscreenCanvas off the main thread (PDF.js falls back to the
// main thread if that fails). Each open document holds one, so a reload briefly needs a second.
const rendererPorts: Worker[] = [];
pdfjsLib.GlobalWorkerOptions.rendererPorts = rendererPorts;

const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus });
const viewer = new PDFViewer({ container, eventBus, linkService });
linkService.setViewer(viewer);

let pdf: PDFDocumentProxy | null = null;
let task: PDFDocumentLoadingTask | null = null;

eventBus.on("pagesinit", () => {
  viewer.currentScaleValue = "auto";
});
eventBus.on("pagerendered", () => vscode.postMessage({ type: "rendered", pages: pdf?.numPages ?? 0 }), {
  once: true,
});

document.addEventListener("securitypolicyviolation", (e) =>
  vscode.postMessage({ type: "cspViolation", directive: e.effectiveDirective, blockedURI: e.blockedURI }),
);

function showMessage(text: string) {
  message.textContent = text;
  message.hidden = false;
}

async function open(data: Uint8Array) {
  try {
    pdfjsLib.GlobalWorkerOptions.workerPort ??= await parserWorker;
    if (rendererPorts.length < (task ? 2 : 1)) rendererPorts.push(await blobWorker("pdf.renderer.min.mjs"));
    const nextTask = pdfjsLib.getDocument({
      data,
      useWorkerFetch: false, // workers can't fetch our resource URLs either; the main thread does it.
      cMapUrl: `${base}cmaps/`,
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      iccUrl: `${base}iccs/`,
      enableXfa: false, // XFA forms are HTML-like content from the file; keep them off.
      enableHWA: true,
    });
    const next = await nextTask.promise;
    const oldTask = task;
    task = nextTask;
    pdf = next;
    message.hidden = true;
    viewer.setDocument(next);
    linkService.setDocument(next);
    await oldTask?.destroy();
  } catch (err) {
    showMessage(`Could not open this PDF: ${(err as Error).message}`);
    vscode.postMessage({ type: "error", message: String(err) });
  }
}

window.addEventListener("message", (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === "load") void open(msg.data);
  else if (msg.type === "loadError") showMessage(`Could not read this file: ${msg.message}`);
});

vscode.postMessage({ type: "ready" });
