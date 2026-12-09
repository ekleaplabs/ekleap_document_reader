import { test } from "node:test";
import assert from "node:assert/strict";
import MarkdownIt from "markdown-it";
import { extendMarkdownIt, type PreviewStyle } from "../src/markdown.ts";

const render = (src: string, style: PreviewStyle, crumb?: string) =>
  extendMarkdownIt(new MarkdownIt({ html: true }), () => style, () => crumb).render(src, {});

const doc = `# Project plan

Intro words here.

> [!WARNING]
> Mind the gap.

> [!NOTE]

> Plain quote.

- [ ] open task
- [x] done task
- normal item

\`\`\`ts
const a = 1;
\`\`\`

\`\`\`mermaid
graph TD; A-->B;
\`\`\`

| A | B |
|---|---|
| 1 | 2 |

Footnote here[^1].

[^1]: The note.

## Second
`;

test("website style: marker, title, callouts, tasks, code and table cards, footnotes", () => {
  const out = render(doc, "website", "docs / plans");
  assert.match(out, /^<div class="ekl-config ekl-style-website" hidden><\/div>/);
  assert.match(out, /<p class="ekl-eyebrow">docs \/ plans<\/p>\s*<h1 class="ekl-title">Project plan<\/h1>\s*<p class="ekl-meta"><span>1 min read<\/span><span>\d+ words<\/span><span>1 section<\/span><\/p>/);
  assert.match(out, /<blockquote class="ekl-callout ekl-callout-warning">\s*<p class="ekl-callout-title"><svg[^>]*>.*?<\/svg><span>Warning<\/span><\/p>\s*<p>Mind the gap.<\/p>/s);
  assert.doesNotMatch(out, /\[!WARNING\]|\[!NOTE\]/);
  assert.match(out, /<blockquote class="ekl-callout ekl-callout-note">\s*<p class="ekl-callout-title">/); // marker-only callout
  assert.match(out, /<blockquote>\s*<p>Plain quote.<\/p>/);
  assert.match(out, /<ul class="ekl-tasks">\s*<li class="ekl-task"><input class="ekl-checkbox" type="checkbox" disabled> open task<\/li>/);
  assert.match(out, /<li class="ekl-task"><input class="ekl-checkbox" type="checkbox" disabled checked> done task<\/li>/);
  assert.match(out, /<li>normal item<\/li>/);
  assert.match(out, /<div class="ekl-code"><div class="ekl-code-bar"><span class="ekl-code-lang">ts<\/span><button class="ekl-copy"/);
  assert.doesNotMatch(out, /ekl-code-lang">mermaid/);
  assert.match(out, /<div class="ekl-table"><table>[\s\S]*<\/table>\s*<\/div>/);
  assert.match(out, /<sup class="footnote-ref"><a href="#fn1" id="fnref1">1<\/a><\/sup>/);
  assert.match(out, /<section class="footnotes">/);
});

test("github style: GitHub features without the website layout", () => {
  const out = render(doc, "github", "docs");
  assert.match(out, /ekl-style-github/);
  assert.match(out, /ekl-callout-warning/);
  assert.match(out, /ekl-checkbox/);
  assert.doesNotMatch(out, /ekl-title|ekl-meta|ekl-eyebrow|ekl-code"|ekl-table/);
});

test("off: no changes beyond the marker", () => {
  const out = render(doc, "off");
  assert.match(out, /ekl-style-off/);
  assert.doesNotMatch(out, /ekl-callout|ekl-checkbox|ekl-title|ekl-code"|ekl-table/);
  assert.match(out, /\[!WARNING\]/);
});

test("title stats only for a leading h1, and escape the breadcrumb", () => {
  assert.doesNotMatch(render("Text first\n\n# Late title", "website", "x"), /ekl-title|ekl-eyebrow/);
  assert.match(render("# T", "website", "<b>"), /<p class="ekl-eyebrow">&lt;b&gt;<\/p>/);
  assert.match(render("# T\n\n" + "word ".repeat(1200), "website"), /<span>5 min read<\/span><span>1,201 words<\/span><\/p>/);
});

test("website wrappers survive separate parse and render env objects, as VS Code uses", () => {
  const md = extendMarkdownIt(new MarkdownIt(), () => "website");
  const html = md.renderer.render(md.parse("```js\nx\n```\n\n| a |\n|---|\n| 1 |\n", {}), md.options, {});
  assert.match(html, /class="ekl-code"/);
  assert.match(html, /class="ekl-table"/);
});
