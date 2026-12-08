/**
 * 分享 on word and 單字 pages: the device's share sheet with the page's link where there is one
 * (phones), else the link copied. One listener for every page's button.
 */
import { BASE, esc } from "./html.ts";

/** The line above a word or 單字 page: back, and 分享 with the page's address (`path` within the site) and a line about it. */
export const entryBar = (path: string, text: string) =>
  `<div class="entry-bar"><a class="back" href="${BASE}" data-back>← 返回</a><button type="button" class="share" data-path="${esc(path)}" data-text="${esc(text)}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M6 11.5H5v9h14v-9h-1"/></svg><span aria-live="polite">分享</span></button></div>`;

/** How long the button says what happened (ms). */
const SAID = 2000;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function share(b: HTMLButtonElement) {
  const url = new URL(BASE + b.dataset.path!, location.origin).href;
  const data = { title: document.title, text: b.dataset.text!, url };
  if (navigator.share && (navigator.canShare?.(data) ?? true)) {
    try {
      await navigator.share(data);
      return;
    } catch (e) {
      // Closed without sharing; anything else (not allowed here): copy the link.
      if ((e as Error).name === "AbortError") return;
    }
  }
  if (!(await copy(url))) {
    window.prompt("複製連結：", url);
    return;
  }
  const label = b.querySelector("span")!;
  label.textContent = "已複製連結";
  setTimeout(() => (label.textContent = "分享"), SAID);
}

export function setupShare() {
  document.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button.share");
    if (b) void share(b);
  });
}
