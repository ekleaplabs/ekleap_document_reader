import type MarkdownIt from "markdown-it";
import type { StateCore, Token } from "markdown-it";
import footnote from "markdown-it-footnote";

export type PreviewStyle = "website" | "github" | "off";

/** Context the preview gives us per render (VS Code passes the document being rendered). */
interface RenderEnv {
  currentDocument?: unknown;
}

// Inline SVG icons: no extra files to ship, and they take the surrounding text color.
const svg = (body: string) =>
  `<svg class="ekl-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  note: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
  tip: svg('<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/>'),
  important: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v2M12 13h.01"/>'),
  warning: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>'),
  caution: svg('<path d="M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86z"/><path d="M12 8v4M12 16h.01"/>'),
  copy: svg('<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
};

const ALERTS = { note: "Note", tip: "Tip", important: "Important", warning: "Warning", caution: "Caution" } as const;
type AlertType = keyof typeof ALERTS;
const ALERT_MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*$/i;
const TASK_MARKER = /^\[([ xX])\][ \t]+/;

/**
 * Adds GitHub features (alerts, task lists, footnotes) and the website layout hooks to VS Code's
 * preview renderer. A hidden marker tells the stylesheet and script which style is active, so the
 * setting switches looks without touching the preview's own markup or scroll sync.
 */
export function extendMarkdownIt(
  md: MarkdownIt,
  getStyle: () => PreviewStyle,
  locate: (env: RenderEnv) => string | undefined = () => undefined,
): MarkdownIt {
  md.use(footnote);
  const escape = md.utils.escapeHtml;

  md.core.ruler.push("ekleap_labs", (state: StateCore) => {
    const style = getStyle();
    if (style !== "off") {
      alerts(state);
      tasks(state);
    }
    if (style === "website") title(state);
    state.tokens.unshift(html(state, `<div class="ekl-config ekl-style-${style}" hidden></div>\n`));
  });

  // VS Code renders with a different env object than it parsed with, so the style travels in the marker token.
  const isWebsite = (tokens: Token[]) => tokens[0]?.content.includes("ekl-style-website") ?? false;
  wrap(md, "fence", (out, tokens, idx) => {
    const lang = tokens[idx].info.trim().split(/\s+/)[0] ?? "";
    if (!isWebsite(tokens) || lang === "mermaid") return out;
    return (
      `<div class="ekl-code"><div class="ekl-code-bar"><span class="ekl-code-lang">${escape(lang || "text")}</span>` +
      `<button class="ekl-copy" type="button" aria-label="Copy code">${ICONS.copy}<span>Copy</span></button></div>${out}</div>\n`
    );
  });
  wrap(md, "table_open", (out, tokens) => (isWebsite(tokens) ? `<div class="ekl-table">${out}` : out));
  wrap(md, "table_close", (out, tokens) => (isWebsite(tokens) ? `${out}</div>\n` : out));
  // The breadcrumb is filled in at render time: VS Code parses without the document and caches the tokens.
  md.renderer.rules.ekl_eyebrow = (_tokens, _idx, _options, env: RenderEnv) => {
    const crumb = locate(env);
    return crumb ? `<p class="ekl-eyebrow">${escape(crumb)}</p>\n` : "";
  };
  // Plain numbers instead of "[1]" for footnote references.
  md.renderer.rules.footnote_caption = (tokens, idx) => {
    const meta = tokens[idx].meta as { id: number; subId: number };
    return `${meta.id + 1}${meta.subId > 0 ? `:${meta.subId}` : ""}`;
  };
  return md;
}

type RenderRule = NonNullable<MarkdownIt["renderer"]["rules"]["fence"]>;
function wrap(md: MarkdownIt, name: string, around: (out: string, tokens: Token[], idx: number) => string) {
  const original: RenderRule =
    md.renderer.rules[name] ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules[name] = (tokens, idx, options, env, self) =>
    around(original(tokens, idx, options, env, self), tokens, idx);
}

function html(state: StateCore, content: string): Token {
  const token = new state.Token("html_block", "", 0);
  token.content = content;
  return token;
}

/** `> [!NOTE]` blockquotes become callouts with an icon and title, as on GitHub. */
function alerts(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== "blockquote_open" || tokens[i + 1]?.type !== "paragraph_open") continue;
    const inline = tokens[i + 2];
    const firstLine = inline?.content.split("\n", 1)[0] ?? "";
    const match = ALERT_MARKER.exec(firstLine);
    if (!match || !inline.children) continue;
    const type = match[1].toLowerCase() as AlertType;

    // Drop the marker: the inline children up to and including the first line break.
    const brk = inline.children.findIndex((c) => c.type === "softbreak" || c.type === "hardbreak");
    inline.children.splice(0, brk === -1 ? inline.children.length : brk + 1);
    inline.content = inline.content.slice(firstLine.length).replace(/^\n/, "");
    if (inline.children.length === 0) tokens.splice(i + 1, 3); // marker was the whole paragraph

    tokens[i].attrJoin("class", `ekl-callout ekl-callout-${type}`);
    tokens.splice(i + 1, 0, html(state, `<p class="ekl-callout-title">${ICONS[type]}<span>${ALERTS[type]}</span></p>\n`));
  }
}

/** `- [ ]` and `- [x]` list items become (read-only) checkboxes. */
function tasks(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 2; i < tokens.length; i++) {
    const inline = tokens[i];
    if (inline.type !== "inline" || tokens[i - 1].type !== "paragraph_open" || tokens[i - 2].type !== "list_item_open") continue;
    const first = inline.children?.[0];
    const match = first?.type === "text" ? TASK_MARKER.exec(first.content) : null;
    if (!match || !first) continue;

    first.content = first.content.slice(match[0].length);
    const box = new state.Token("html_inline", "", 0);
    box.content = `<input class="ekl-checkbox" type="checkbox" disabled${match[1] === " " ? "" : " checked"}> `;
    inline.children!.unshift(box);

    const item = tokens[i - 2];
    item.attrJoin("class", "ekl-task");
    for (let j = i - 3; j >= 0; j--) {
      const t = tokens[j];
      if ((t.type === "bullet_list_open" || t.type === "ordered_list_open") && t.level === item.level - 1) {
        if (!t.attrGet("class")?.includes("ekl-tasks")) t.attrJoin("class", "ekl-tasks");
        break;
      }
    }
  }
}

/** A leading `# Title` becomes the page title, with a breadcrumb above and reading stats below. */
function title(state: StateCore) {
  const tokens = state.tokens;
  if (tokens[0]?.type !== "heading_open" || tokens[0].tag !== "h1") return;
  let words = 0;
  let sections = 0;
  for (const t of tokens) {
    if (t.type === "inline") words += t.content.split(/\s+/).filter(Boolean).length;
    if (t.type === "heading_open" && t.tag === "h2") sections++;
  }
  const stats = [`${Math.max(1, Math.round(words / 230))} min read`, `${words.toLocaleString("en-US")} words`];
  if (sections) stats.push(`${sections} ${sections === 1 ? "section" : "sections"}`);

  tokens[0].attrJoin("class", "ekl-title");
  tokens.splice(3, 0, html(state, `<p class="ekl-meta">${stats.map((s) => `<span>${s}</span>`).join("")}</p>\n`));
  tokens.unshift(new state.Token("ekl_eyebrow", "", 0));
}
