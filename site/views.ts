/**
 * Coming back: where a page was left — its scroll position, its unfolded sections (by order among
 * the page's <details>) and, on the search page, how many results were drawn. Kept in the page's
 * history entry, so going back (or forward, or reloading) shows it as it was; a new visit starts at
 * the top.
 */
import { $, app } from "./ui.ts";
import { ROUTE_CHANGE } from "./html.ts";
import { here } from "./route.ts";

interface View {
  y: number;
  open: number[];
  shown?: number;
  /** where y alone would miss (KEPT_ITEMS): an item in view, and its place */
  at?: [number, number];
}

/**
 * Items whose y is not the same on coming back: those of 異動紀錄, whose heights are estimates until
 * seen (content-visibility in style.css), and 今日詞彙, below 最近看過, which has the word just opened.
 */
const KEPT_ITEMS = ".wordlist.changes > li, .home-daily .results > li";
const keptItems = () => [...app().querySelectorAll(KEPT_ITEMS)];

/** The kept item under the header, or the first 今日詞彙 in view, if there is one. */
function itemAtTop(): [number, number] | undefined {
  const top = $("header.site").offsetHeight;
  const el =
    document.elementFromPoint(window.innerWidth / 2, top + 60)?.closest(KEPT_ITEMS) ??
    (window.scrollY > 0 ? [...app().querySelectorAll(".home-daily .results > li")] : []).find((li) => {
      const r = li.getBoundingClientRect();
      return r.top >= top && r.top < window.innerHeight;
    });
  return el ? [keptItems().indexOf(el), Math.round(el.getBoundingClientRect().top)] : undefined;
}

/** Bring the item back to its place, again once those around it have their heights. */
function backToItem([i, top]: [number, number], times = 3) {
  const el = keptItems()[i];
  if (!el) return;
  const move = () => window.scrollBy(0, el.getBoundingClientRect().top - top);
  move();
  if (times > 1) requestAnimationFrame(() => el.isConnected && backToItem([i, top], times - 1));
}

/** The address whose page is drawn and whose view may be saved; undefined while the next is drawn. */
let viewOf: string | undefined;
let viewTimer: number | undefined;

export function saveView() {
  clearTimeout(viewTimer);
  if (viewOf === undefined || viewOf !== here()) return;
  const open = [...app().querySelectorAll("details")].flatMap((d, i) => (d.open ? [i] : []));
  const shown = app().querySelectorAll("#results > li").length;
  const view: View = { y: Math.round(window.scrollY), open, ...(shown ? { shown } : {}) };
  const at = itemAtTop();
  if (at) view.at = at;
  try {
    history.replaceState({ ...(history.state as object | null), view }, "");
  } catch {
    // Too many calls (Safari): the next save keeps it.
  }
}

const scheduleSaveView = () => {
  clearTimeout(viewTimer);
  viewTimer = window.setTimeout(saveView, 150);
};

/** How many results were drawn when the page was left, if it was. */
export const savedShown = (): number => (history.state as { view?: View } | null)?.view?.shown ?? 0;

/** Whether the page was left and is come back to: showView shows it as it was. */
export const comingBack = (): boolean => (history.state as { view?: View } | null)?.view !== undefined;

/** The page of the address is drawn as it stays (the search page updated in place): its view may be saved. */
export const viewShown = () => void (viewOf = here());

/**
 * Show the page just drawn as it was left, or from the top: its sections unfolded again, `ready`
 * filling in what unfolding them loads, then its scroll position.
 */
export async function showView(ready?: (opened: HTMLDetailsElement[]) => unknown) {
  const addr = here();
  const v = (history.state as { view?: View } | null)?.view;
  if (v) {
    const ds = [...app().querySelectorAll("details")];
    ds.forEach((d, i) => (d.open = v.open.includes(i)));
    const opened = ds.filter((d) => d.open);
    if (opened.length && ready) await ready(opened);
    if (here() !== addr) return;
  }
  window.scrollTo(0, v?.y ?? 0);
  // At the page's end on phones: the bottom bar, and the room left for it, has this page's height only a frame later.
  if (v && window.scrollY < v.y - 1) requestAnimationFrame(() => requestAnimationFrame(() => here() === addr && !v.at && window.scrollTo(0, v.y)));
  if (v?.at) backToItem(v.at);
  viewShown();
}

export function setupViews() {
  history.scrollRestoration = "manual";
  window.addEventListener("scroll", scheduleSaveView, { passive: true });
  // toggle does not bubble.
  document.addEventListener("toggle", scheduleSaveView, true);
  document.addEventListener("toggle", backToFoldedCard, true);
  document.addEventListener(
    "click",
    (ev) => {
      const a = (ev.target as Element).closest?.("a[href]");
      if (!a) return;
      // Before a link leaves the page, so its last scroll is not lost.
      saveView();
      // 「← 返回」 goes back where the page was opened from, when it was opened from this site.
      if (a.hasAttribute("data-back") && history.length > 1) {
        ev.preventDefault();
        history.back();
      }
    },
    true,
  );
  window.addEventListener("pagehide", saveView);
  window.addEventListener(ROUTE_CHANGE, () => {
    clearTimeout(viewTimer);
    viewOf = undefined;
  });
}

/**
 * A card folded from its pinned heading (.fold-card summary, sticky under the header) would leave
 * the page deep in what follows it: back to where the card starts.
 */
function backToFoldedCard(ev: Event) {
  const d = ev.target;
  if (!(d instanceof HTMLDetailsElement) || d.open || !d.classList.contains("fold-card")) return;
  const header = $("header.site").offsetHeight;
  const top = d.getBoundingClientRect().top;
  if (top < header) window.scrollBy(0, top - header - 8);
}
