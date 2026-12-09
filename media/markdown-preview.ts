// Website-mode behavior for VS Code's built-in Markdown preview: "On this page" sidebar with scroll
// tracking, reading progress, heading links, back-to-top, a Contents popover on narrow panes, code
// copy, image captions and click-to-zoom images.
//
// The preview rewrites the children of .markdown-body on every edit and then fires
// "vscode.markdown.updateContent". So our own controls live outside .markdown-body, and the few
// additions inside it (heading links, captions) are re-applied after each update.

const ICON_TOP =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7M12 19V5"/></svg>';
const ICON_LIST =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const content = () => document.querySelector<HTMLElement>(".markdown-body");
const isWebsite = () => !!document.querySelector(".ekl-style-website");

interface Ui {
  progress: HTMLDivElement;
  toc: HTMLElement;
  fab: HTMLDivElement;
  contents: HTMLButtonElement;
  top: HTMLButtonElement;
  popover: HTMLElement;
}
let ui: Ui | null = null;
let headings: HTMLElement[] = [];
let tops: number[] = [];
let active = -1;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, html = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = html;
  return node;
}

function createUi(): Ui {
  const progress = el("div", "ekl-progress");
  progress.setAttribute("aria-hidden", "true");
  const toc = el("nav", "ekl-toc");
  toc.setAttribute("aria-label", "On this page");
  const popover = el("nav", "ekl-popover");
  popover.setAttribute("aria-label", "Contents");
  popover.hidden = true;
  const fab = el("div", "ekl-fab");
  const contents = el("button", "ekl-contents", `${ICON_LIST}<span>Contents</span>`);
  contents.type = "button";
  contents.setAttribute("aria-expanded", "false");
  const top = el("button", "ekl-top ekl-hidden", ICON_TOP);
  top.type = "button";
  top.setAttribute("aria-label", "Back to top");
  fab.append(contents, top);
  for (const node of [progress, toc, popover, fab]) {
    // A double-click here must not make the preview jump the editor to a line.
    node.addEventListener("dblclick", (e) => e.stopPropagation());
    document.body.append(node);
  }
  return { progress, toc, fab, contents, top, popover };
}

function removeUi() {
  if (!ui) return;
  for (const node of [ui.progress, ui.toc, ui.popover, ui.fab]) node.remove();
  ui = null;
  document.body.classList.remove("ekl-has-toc");
}

/** Heading text without our "#" link. */
function headingText(h: HTMLElement): string {
  let text = "";
  for (const node of h.childNodes) {
    if (!(node instanceof Element && node.classList.contains("ekl-anchor"))) text += node.textContent ?? "";
  }
  return text.trim();
}

function tocList(): string {
  const items = headings
    .map((h, i) => {
      const text = headingText(h).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
      return `<li class="ekl-toc-${h.tagName.toLowerCase()}"><a href="#${encodeURIComponent(h.id)}" data-index="${i}">${text}</a></li>`;
    })
    .join("");
  return `<p class="ekl-toc-title">On this page</p><ol>${items}</ol>`;
}

function enhance(body: HTMLElement) {
  for (const h of body.querySelectorAll<HTMLElement>("h2[id], h3[id], h4[id]")) {
    if (h.querySelector(":scope > .ekl-anchor")) continue;
    const link = el("a", "ekl-anchor", "#");
    link.href = `#${encodeURIComponent(h.id)}`;
    link.setAttribute("aria-label", `Link to ${headingText(h)}`);
    h.prepend(link);
  }
  for (const img of body.querySelectorAll<HTMLImageElement>("p > img:only-child")) {
    img.parentElement!.classList.add("ekl-figure"); // the caption added below ends :only-child, so CSS keys on this
    if (!img.title) continue;
    const caption = el("span", "ekl-caption");
    caption.textContent = img.title;
    img.after(caption);
  }
}

function measure() {
  tops = headings.map((h) => h.getBoundingClientRect().top + scrollY);
  onScroll();
}

function refresh() {
  const body = content();
  if (!body || !isWebsite()) return removeUi();
  ui ??= createUi();
  enhance(body);
  headings = [...body.querySelectorAll<HTMLElement>("h2[id], h3[id]")];
  const hasToc = headings.length >= 3;
  document.body.classList.toggle("ekl-has-toc", hasToc);
  ui.toc.hidden = !hasToc;
  ui.contents.hidden = !hasToc;
  if (hasToc) ui.toc.innerHTML = ui.popover.innerHTML = tocList();
  active = -1;
  measure();
}

function onScroll() {
  if (!ui) return;
  const body = content();
  if (body) {
    // Progress through the document itself, not the preview's extra space below it.
    const end = body.offsetTop + body.offsetHeight - innerHeight;
    ui.progress.style.transform = `scaleX(${end > 0 ? Math.min(1, Math.max(0, scrollY / end)) : 1})`;
  }
  ui.top.classList.toggle("ekl-hidden", scrollY < 480);

  // The current section is the last heading above the top fifth of the window.
  const line = scrollY + innerHeight * 0.2;
  let lo = 0;
  let hi = tops.length - 1;
  let next = tops.length ? 0 : -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tops[mid] <= line) (next = mid), (lo = mid + 1);
    else hi = mid - 1;
  }
  if (next === active) return;
  active = next;
  for (const nav of [ui.toc, ui.popover]) {
    nav.querySelector('[aria-current="true"]')?.removeAttribute("aria-current");
    const link = nav.querySelector<HTMLElement>(`a[data-index="${active}"]`);
    link?.setAttribute("aria-current", "true");
    if (nav === ui.toc && link && !nav.hidden) {
      const { top, bottom } = link.getBoundingClientRect();
      const box = nav.getBoundingClientRect();
      if (top < box.top || bottom > box.bottom) link.scrollIntoView({ block: "nearest" });
    }
  }
}

function setPopover(open: boolean) {
  if (!ui) return;
  ui.popover.hidden = !open;
  ui.contents.setAttribute("aria-expanded", String(open));
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
}

async function copyCode(button: HTMLButtonElement) {
  const code = button.closest(".ekl-code")?.querySelector("pre code, pre");
  const text = code?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code!);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    document.execCommand("copy");
    getSelection()?.removeAllRanges();
  }
  const label = button.querySelector("span");
  button.classList.add("ekl-copied");
  if (label) label.textContent = "Copied";
  setTimeout(() => {
    button.classList.remove("ekl-copied");
    if (label) label.textContent = "Copy";
  }, 1600);
}

function zoom(img: HTMLImageElement) {
  const overlay = el("div", "ekl-lightbox");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", img.alt || "Image");
  overlay.tabIndex = -1;
  const big = img.cloneNode() as HTMLImageElement;
  big.removeAttribute("width");
  big.removeAttribute("height");
  overlay.append(big);
  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
  overlay.addEventListener("click", close);
  overlay.addEventListener("dblclick", (e) => e.stopPropagation());
  document.addEventListener("keydown", onKey, true);
  document.body.append(overlay);
  overlay.focus();
}

document.addEventListener("click", (e) => {
  if (!ui) return;
  const target = e.target as Element;
  const link = target.closest<HTMLAnchorElement>("a.ekl-anchor, .ekl-toc a, .ekl-popover a, .footnote-ref a, .footnote-backref");
  if (link?.hash) {
    e.preventDefault();
    scrollToId(decodeURIComponent(link.hash.slice(1)));
    setPopover(false);
    return;
  }
  const copy = target.closest<HTMLButtonElement>(".ekl-copy");
  if (copy) return void copyCode(copy);
  if (target.closest(".ekl-top")) return scrollTo({ top: 0, behavior: reducedMotion.matches ? "auto" : "smooth" });
  if (target.closest(".ekl-contents")) return setPopover(ui.popover.hidden !== false);
  if (!target.closest(".ekl-popover")) setPopover(false);
  if (target instanceof HTMLImageElement && target.matches(".ekl-figure > img") && !target.closest("a")) zoom(target);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ui && !ui.popover.hidden) setPopover(false);
});

let frame = 0;
addEventListener("scroll", () => (frame ||= requestAnimationFrame(() => ((frame = 0), onScroll()))), { passive: true });
addEventListener("resize", () => ui && measure());
addEventListener("vscode.markdown.updateContent", refresh);

// Images loading or details opening move headings; keep the scroll tracking positions current.
const resized = new ResizeObserver(() => ui && measure());
function start() {
  const body = content();
  if (!body) return false;
  resized.observe(body);
  refresh();
  return true;
}
// The preview adds .markdown-body after the page loads, and this script loads asynchronously.
if (!start()) {
  const waiting = new MutationObserver(() => start() && waiting.disconnect());
  waiting.observe(document.documentElement, { childList: true, subtree: true });
}
