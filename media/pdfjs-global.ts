// pdf_viewer.mjs reads the core library from globalThis.pdfjsLib, so this module must load first.
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

(globalThis as unknown as { pdfjsLib: typeof pdfjsLib }).pdfjsLib = pdfjsLib;

export { pdfjsLib };
