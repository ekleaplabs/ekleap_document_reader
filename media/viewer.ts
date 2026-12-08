import { pdfjsLib } from "./pdfjs-global";
import { EventBus, FindState, PDFFindController, PDFLinkService, PDFViewer } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

interface ViewState {
  hash?: string; // PDF.js location, e.g. "page=3&zoom=auto,-13,792"
  invert?: boolean;
}
declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): ViewState | undefined;
  setState(state: ViewState): void;
};

const vscode = acquireVsCodeApi();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const base = document.querySelector<HTMLScriptElement>("script[data-pdfjs]")!.dataset.pdfjs!;
const container = $<HTMLDivElement>("viewerContainer");
const message = $<HTMLDivElement>("message");
const scaleSelect = $<HTMLSelectElement>("scale");
const customScale = $<HTMLOptionElement>("customScale");
const pageInput = $<HTMLInputElement>("page");
const pageCount = $<HTMLSpanElement>("pageCount");
const findInput = $<HTMLInputElement>("find");
const findResult = $<HTMLSpanElement>("findResult");
const status = $<HTMLSpanElement>("status");
const invertButton = $<HTMLButtonElement>("invert");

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
const findController = new PDFFindController({ eventBus, linkService });
const viewer = new PDFViewer({ container, eventBus, linkService, findController });
linkService.setViewer(viewer);

let pdf: PDFDocumentProxy | null = null;
let task: PDFDocumentLoadingTask | null = null;
const state: ViewState = vscode.getState() ?? {};
let restoreHash = state.hash; // where to put the view once the next document's pages exist
let currentHash: string | undefined;
let password: string | undefined; // remembered so reloads of a protected file don't ask again
let loadId = 0;
let announceRender = false;

// ---- Document loading ----

function showMessage(text: string) {
  message.textContent = text;
  message.hidden = false;
}

let answerPassword: ((value: string | undefined) => void) | null = null;

async function open(data: Uint8Array) {
  const id = ++loadId;
  let passwordCancelled = false;
  try {
    pdfjsLib.GlobalWorkerOptions.workerPort ??= await parserWorker;
    if (rendererPorts.length < (task ? 2 : 1)) rendererPorts.push(await blobWorker("pdf.renderer.min.mjs"));
    const nextTask = pdfjsLib.getDocument({
      data,
      password,
      useWorkerFetch: false, // workers can't fetch our resource URLs either; the main thread does it.
      cMapUrl: `${base}cmaps/`,
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      iccUrl: `${base}iccs/`,
      enableXfa: false, // XFA forms are HTML-like content from the file; keep them off.
      enableHWA: true,
      // PDF scripting is never enabled: no PDFScriptingManager is created, so document JavaScript can't run.
    });
    nextTask.onPassword = (update: (password: string) => void, reason: number) => {
      answerPassword = (value) => {
        if (value !== undefined) return update((password = value));
        passwordCancelled = true;
        void nextTask.destroy();
      };
      vscode.postMessage({ type: "password", retry: reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD });
    };
    const next = await nextTask.promise;
    if (id !== loadId) return void nextTask.destroy(); // a newer version of the file arrived meanwhile
    const oldTask = task;
    if (pdf) restoreHash = currentHash; // reload: keep the reader's place
    task = nextTask;
    pdf = next;
    message.hidden = true;
    status.textContent = "";
    announceRender = true;
    viewer.setDocument(next);
    linkService.setDocument(next);
    await oldTask?.destroy();
  } catch (err) {
    if (id !== loadId) return;
    vscode.postMessage({ type: "error", message: String(err) });
    if (pdf) {
      // Usually the file was read mid-write (LaTeX, Typst); the next change event brings the full file.
      status.textContent = "Showing the last version that opened";
      status.title = (err as Error).message;
      return;
    }
    showMessage(
      passwordCancelled ? "This PDF needs a password. Reopen it to try again." : `Could not open this PDF: ${(err as Error).message}`,
    );
  }
}

window.addEventListener("message", (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === "load") void open(msg.data);
  else if (msg.type === "loadError") {
    if (pdf) status.textContent = "Showing the last version that opened";
    else showMessage(`Could not read this file: ${msg.message}`);
  }
  else if (msg.type === "password") answerPassword?.(msg.value);
});

document.addEventListener("securitypolicyviolation", (e) =>
  vscode.postMessage({ type: "cspViolation", directive: e.effectiveDirective, blockedURI: e.blockedURI }),
);

// ---- View state: page, zoom and scroll survive tab switches and restarts ----

eventBus.on("pagesinit", () => {
  pageCount.textContent = `of ${pdf!.numPages}`;
  pageInput.max = String(pdf!.numPages);
  if (restoreHash) linkService.setHash(restoreHash);
  else viewer.currentScaleValue = "auto";
  restoreHash = undefined;
  if (findInput.value) find(""); // keep search results across reloads
});
eventBus.on("pagerendered", () => {
  if (!announceRender) return;
  announceRender = false;
  vscode.postMessage({ type: "rendered", pages: pdf?.numPages ?? 0 });
});

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => vscode.setState(state), 250);
}
eventBus.on("updateviewarea", ({ location }: { location?: { pdfOpenParams: string } }) => {
  if (!location) return;
  state.hash = currentHash = location.pdfOpenParams.slice(1);
  saveState();
});

// ---- Invert colors: a cheap GPU filter for reading in dark themes ----

function applyInvert() {
  document.body.classList.toggle("inverted", !!state.invert);
  invertButton.setAttribute("aria-pressed", String(!!state.invert));
}
invertButton.addEventListener("click", () => {
  state.invert = !state.invert;
  applyInvert();
  saveState();
});
applyInvert();

// ---- Toolbar: zoom and page ----

eventBus.on("scalechanging", ({ scale, presetValue }: { scale: number; presetValue?: string }) => {
  const preset = presetValue ?? String(scale);
  if ([...scaleSelect.options].some((o) => o.value === preset && o !== customScale)) {
    scaleSelect.value = preset;
  } else {
    customScale.textContent = `${Math.round(scale * 100)}%`;
    scaleSelect.value = "custom";
  }
});
scaleSelect.addEventListener("change", () => {
  viewer.currentScaleValue = scaleSelect.value;
});
$("zoomIn").addEventListener("click", () => viewer.increaseScale());
$("zoomOut").addEventListener("click", () => viewer.decreaseScale());

// Ctrl/Cmd + wheel and trackpad pinch (which arrives as a ctrl+wheel event) zoom around the pointer.
container.addEventListener(
  "wheel",
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    viewer.updateScale({ scaleFactor: Math.exp(-e.deltaY / 100), origin: [e.clientX, e.clientY], drawingDelay: 300 });
  },
  { passive: false },
);

eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => {
  pageInput.value = String(pageNumber);
});
pageInput.addEventListener("change", () => {
  const n = Math.round(Number(pageInput.value));
  if (pdf && n >= 1 && n <= pdf.numPages) viewer.currentPageNumber = n;
  else pageInput.value = String(viewer.currentPageNumber);
});

// ---- Find ----

function find(type: "" | "again", findPrevious = false) {
  if (!findInput.value) {
    eventBus.dispatch("findbarclose", { source: null });
    findResult.textContent = "";
    return;
  }
  eventBus.dispatch("find", {
    source: null,
    type,
    query: findInput.value,
    caseSensitive: false,
    entireWord: false,
    highlightAll: true,
    findPrevious,
    matchDiacritics: false,
  });
}
function showMatches({ matchesCount, state }: { matchesCount?: { current: number; total: number }; state?: number }) {
  if (state === FindState.NOT_FOUND) findResult.textContent = "No results";
  else if (matchesCount?.total) findResult.textContent = `${matchesCount.current} of ${matchesCount.total}`;
}
eventBus.on("updatefindmatchescount", showMatches);
eventBus.on("updatefindcontrolstate", showMatches);

findInput.addEventListener("input", () => find(""));
findInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    find("again", e.shiftKey);
  } else if (e.key === "Escape") {
    findInput.value = "";
    find("");
    container.focus();
  }
});
$("findNext").addEventListener("click", () => find("again"));
$("findPrev").addEventListener("click", () => find("again", true));

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") {
    e.preventDefault();
    findInput.focus();
    findInput.select();
  }
});

// ---- Links ----

// External links go to the extension, which checks and confirms them. Capture phase, so neither
// the webview's own link handling nor PDF.js sees the click. Internal links ("#...") stay with PDF.js.
function interceptLink(e: MouseEvent) {
  const link = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || link.getAttribute("href")!.startsWith("#")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.type === "click" || e.button === 1) vscode.postMessage({ type: "openLink", url: link.href });
}
container.addEventListener("click", interceptLink, true);
container.addEventListener("auxclick", interceptLink, true);

new ResizeObserver(() => {
  // Re-fit when the editor is resized, if a fitting mode is active.
  if (pdf && ["auto", "page-width", "page-fit"].includes(viewer.currentScaleValue)) {
    viewer.currentScaleValue = viewer.currentScaleValue;
  }
}).observe(container);

vscode.postMessage({ type: "ready" });
