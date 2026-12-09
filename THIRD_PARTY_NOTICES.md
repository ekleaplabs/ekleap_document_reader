# Third-party notices

ekleap labs Document Reader includes the following third-party software. Each component's full license
text ships inside the extension at the path shown.

| Component | License | License file in the extension |
|---|---|---|
| PDF.js (pdfjs-dist 6.5.438), Mozilla Foundation | Apache License 2.0 | `dist/webview/pdfjs/LICENSE` |
| Adobe CMap resources | BSD-3-Clause style (Adobe) | `dist/webview/pdfjs/cmaps/LICENSE` |
| Foxit standard fonts (from PDFium) | BSD-3-Clause style | `dist/webview/pdfjs/standard_fonts/LICENSE_FOXIT` |
| Liberation fonts | Liberation font license | `dist/webview/pdfjs/standard_fonts/LICENSE_LIBERATION` |
| OpenJPEG (JPEG 2000 decoder, wasm) | BSD-2-Clause | `dist/webview/pdfjs/wasm/LICENSE_OPENJPEG`, `LICENSE_PDFJS_OPENJPEG` |
| JBIG2 decoder from PDFium (wasm) | BSD-3-Clause style | `dist/webview/pdfjs/wasm/LICENSE_JBIG2`, `LICENSE_PDFJS_JBIG2` |
| qcms color management (wasm) | MIT | `dist/webview/pdfjs/wasm/LICENSE_QCMS`, `LICENSE_PDFJS_QCMS` |
| ICC color profile | CC0 1.0 | `dist/webview/pdfjs/iccs/LICENSE` |

PDF.js is used unmodified. It is bundled into `dist/webview/viewer.js`, and its worker files
are copied to `dist/webview/pdfjs/`.
