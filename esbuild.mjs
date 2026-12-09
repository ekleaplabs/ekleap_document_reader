import * as esbuild from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

const watch = process.argv.includes("--watch");
const pdfjs = "node_modules/pdfjs-dist";
const out = "dist/webview";

rmSync("dist", { recursive: true, force: true });
mkdirSync(`${out}/pdfjs`, { recursive: true });

// Legacy build: the modern one needs JS newer than VS Code 1.95's Chromium 128 (e.g. Math.sumPrecise).
// PDF.js runtime files the webview loads by URL (workers, CMaps, fonts, ICC, wasm decoders).
cpSync(`${pdfjs}/legacy/build/pdf.worker.min.mjs`, `${out}/pdfjs/pdf.worker.min.mjs`);
cpSync(`${pdfjs}/legacy/build/pdf.renderer.min.mjs`, `${out}/pdfjs/pdf.renderer.min.mjs`);
cpSync(`${pdfjs}/LICENSE`, `${out}/pdfjs/LICENSE`);
for (const dir of ["cmaps", "standard_fonts", "iccs"]) {
  cpSync(`${pdfjs}/${dir}`, `${out}/pdfjs/${dir}`, { recursive: true });
}
// shortcut: the no-wasm JS fallbacks and QuickJS are not shipped; VS Code's Chromium always has
// WebAssembly and PDF scripts never run here. Ship them only if a target lacks wasm.
cpSync(`${pdfjs}/wasm`, `${out}/pdfjs/wasm`, {
  recursive: true,
  filter: (src) => !/nowasm_fallback|quickjs/i.test(src),
});

const common = {
  bundle: true,
  minify: !watch,
  sourcemap: watch ? "linked" : false,
  logLevel: "info",
};

const contexts = await Promise.all([
  // Extension host. VS Code 1.95 ships Node 20.
  esbuild.context({
    ...common,
    entryPoints: ["src/extension.ts"],
    outfile: "dist/extension.js",
    platform: "node",
    format: "cjs",
    target: "node20",
    external: ["vscode"],
  }),
  // Stylesheet and script layered onto VS Code's built-in Markdown preview.
  esbuild.context({
    ...common,
    entryPoints: ["media/markdown-preview.css", "media/markdown-preview.ts"],
    outdir: "dist",
    platform: "browser",
    format: "iife",
    target: "chrome128",
  }),
  // Webview. VS Code 1.95 ships Chromium 128.
  esbuild.context({
    ...common,
    entryPoints: ["media/viewer.ts", "media/viewer.css"],
    outdir: out,
    platform: "browser",
    format: "esm",
    target: "chrome128",
    loader: { ".svg": "file", ".gif": "file" },
    assetNames: "assets/[name]",
  }),
]);

if (watch) {
  await Promise.all(contexts.map((ctx) => ctx.watch()));
} else {
  await Promise.all(contexts.map((ctx) => ctx.rebuild()));
  await Promise.all(contexts.map((ctx) => ctx.dispose()));
}
