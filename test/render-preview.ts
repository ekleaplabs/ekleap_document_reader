// Dev helper: renders Markdown roughly as VS Code's preview does, wrapped in our CSS and script, for visual checks.
// Usage: node test/render-preview.ts <in.md> <out.html> [dark|light] [website|github|off]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import MarkdownIt from "markdown-it";
import { extendMarkdownIt, type PreviewStyle } from "../src/markdown.ts";

const [input, output, theme = "dark", style = "website"] = process.argv.slice(2);
const md = MarkdownIt({ html: true, linkify: true, typographer: true });
extendMarkdownIt(md, () => style as PreviewStyle, () => {
  const dir = dirname(resolve(input)); // the last two folders, like the breadcrumb in VS Code
  return `${basename(dirname(dir))} / ${basename(dir)}`;
});
md.core.ruler.push("ids", (state) => {
  for (const t of state.tokens)
    if (t.type === "heading_open") {
      const text = state.tokens[state.tokens.indexOf(t) + 1].content;
      t.attrSet("id", text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-"));
    }
});
const vars = {
  dark: "--vscode-foreground:#cccccc;--vscode-editor-foreground:#d4d4d4;--vscode-editor-background:#1e1e1e;--vscode-textLink-foreground:#3794ff;--vscode-descriptionForeground:rgba(204,204,204,.7);--vscode-textCodeBlock-background:rgba(10,10,10,.4);--vscode-editorWidget-background:#252526;--vscode-focusBorder:#007fd4",
  light: "--vscode-foreground:#616161;--vscode-editor-foreground:#000000;--vscode-editor-background:#ffffff;--vscode-textLink-foreground:#006ab1;--vscode-descriptionForeground:#717171;--vscode-textCodeBlock-background:rgba(220,220,220,.4);--vscode-editorWidget-background:#f3f3f3;--vscode-focusBorder:#0090f1",
}[theme];
const builtin = "/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/markdown-language-features/media/markdown.css";
const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>:root{${vars};--vscode-font-family:-apple-system,BlinkMacSystemFont,sans-serif;--vscode-editor-font-family:Menlo,monospace}
body{background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);font-family:var(--vscode-font-family)}</style>
<style>${existsSync(builtin) ? readFileSync(builtin, "utf8") : ""}</style><style>${readFileSync("dist/markdown-preview.css", "utf8")}</style></head>
<body class="vscode-body vscode-${theme}"><div class="markdown-body" dir="auto">${md.render(readFileSync(input, "utf8"))}</div>
<script>${readFileSync("dist/markdown-preview.js", "utf8")}</script></body></html>`;
writeFileSync(output, html);
