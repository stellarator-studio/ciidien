/**
 * The card of a word of an example sentence (site/examples.ts: `a.w[data-w]`): the word the link
 * opens, with its levels, its readings in the example's dialects (as the 聲調 menu shows readings)
 * and its gloss. With a mouse it shows while the pointer is on the word, with the keyboard while
 * the word has the focus; on a touch screen a tap shows it (and a link to the word's page), a
 * second tap on the word opens the page, a tap elsewhere closes it. Where places read the example
 * otherwise (`.pd[data-said]`), the card says what each reads there, also for text no word covers.
 * A word with a recording has a ▶ before each reading on its card (filled in once the word's entries
 * are loaded); with a mouse the card stays while the pointer moves onto it, to press it. A note's button (`button[data-note]`, the ⓘ of the tone table) shows its note on the same card; a
 * second tap closes it. On phones the card is a sheet up from the bottom of the screen, under the
 * floating search box.
 */
import { playButton, wordClips } from "./audio.ts";
import { dialectName, extraWords, glossOf, levelsIn, SUPPLEMENT_TITLE, wordsById } from "./data.ts";
import { esc, ROUTE_CHANGE } from "./html.ts";
import { SUPPLEMENT, UNLEVELED } from "./search.ts";
import { levelBadge, levelChip, readingsHtml } from "./ui.ts";

/** Wait before the card shows, so passing over words on the way does not flash cards. */
const SHOW_DELAY = 120;
/** Space between the word and the card, and the card and the window's edges (px). */
const GAP = 6;
/** A focus this soon after a touch comes from the tap: the tap shows the card. */
const TAP_FOCUS = 800;
/** Wait before the card hides once the pointer leaves the word, so it can cross the gap onto the card. */
const HIDE_DELAY = 200;

/** The card's content for word `id` read in the dialects `ds` (empty: every dialect); `href`: a link to its page. */
function tipHtml(id: number, ds: Set<number>, href?: string): string {
  const go = href ? `<a class="go" href="${esc(href)}">看詞條 →</a>` : "";
  const w = wordsById.get(id);
  const x = extraWords.get(id);
  if (!w && x) return `<div class="cand"><span class="hw">${esc(x[1])}</span>${levelChip(SUPPLEMENT)}<span class="gl">${esc(SUPPLEMENT_TITLE)}</span>${go}</div>`;
  if (!w) return "";
  const levels = levelsIn(w, ds);
  const tags = levels.length ? levels.map(levelBadge).join("") : levelChip(UNLEVELED);
  // A word those dialects do not read (one of another dialect the lexicon has too): every reading.
  const rd = readingsHtml(w, ds) || readingsHtml(w, new Set());
  return `<div class="cand"><span class="hw">${esc(w[1])}</span>${tags}${rd ? `<span class="rds">${rd}</span>` : ""}<span class="gl">${esc(glossOf(w))}</span>${go}</div>`;
}

/**
 * The ▶ of word `id` read in each of the dialects `ds` the card shows a reading of (none reading it:
 * every dialect, as tipHtml), by dialect; none without recordings.
 */
async function playButtons(id: number, ds: Set<number>): Promise<Map<number, string>> {
  const w = wordsById.get(id);
  if (!w) return new Map();
  const reading = [...new Set(w[3].map(([d]) => d))];
  const mine = reading.filter((d) => ds.has(d));
  const which = mine.length ? mine : reading;
  const clips = await Promise.all(which.map((d) => wordClips(w, d).catch(() => [])));
  return new Map(which.flatMap((d, k) => (clips[k]!.length ? [[d, playButton(clips[k]!, `播放${dialectName(d)}「${w[1]}」`)] as const] : [])));
}

/** What each place reads where `el` is (data-said, site/examples.ts: 「苗栗：兩儕\n六堆・美濃：兩個人」). */
function saidHtml(el: HTMLElement): string {
  const pd = el.matches(".pd[data-said]") ? el : (el.querySelector<HTMLElement>(".pd[data-said]") ?? el.closest<HTMLElement>(".pd[data-said]"));
  const lines = pd?.dataset.said?.split("\n") ?? [];
  if (!lines.length) return "";
  return `<div class="said">${lines
    .map((l) => {
      const [places, text] = [l.slice(0, l.indexOf("：")), l.slice(l.indexOf("：") + 1)];
      return `<span><span class="variety">${esc(places)}</span>${esc(text)}</span>`;
    })
    .join("")}</div>`;
}

/** The card's content for a note's button. */
const noteHtml = (b: HTMLElement) => `<div class="cand"><span class="nt">${esc(b.dataset.title ?? "")}</span><p>${esc(b.dataset.note!)}</p></div>`;

/** Phones: the card is a sheet up from the bottom of the screen (style.css). */
const PHONE = matchMedia("(max-width: 40rem)");

/** Where in the window the card can be (px from its top, the gaps left): under the page header. */
function room(): { top: number; bottom: number } {
  const top = Math.max(0, document.querySelector("header.site")?.getBoundingClientRect().bottom ?? 0);
  return { top: top + GAP, bottom: window.innerHeight - GAP };
}

export function setupWordTips() {
  const tip = Object.assign(document.createElement("div"), { id: "wordtip", className: "word-card wordtip", hidden: true });
  tip.setAttribute("role", "tooltip");
  document.body.append(tip);
  let at: HTMLElement | undefined;
  let timer: number | undefined;
  let hideTimer: number | undefined;
  let touchAt = -Infinity;

  const hide = () => {
    clearTimeout(timer);
    clearTimeout(hideTimer);
    at?.removeAttribute("aria-describedby");
    at = undefined;
    tip.hidden = true;
  };
  const show = (a: HTMLElement, touch = false) => {
    const ds = new Set(a.dataset.ds ? a.dataset.ds.split(",").map(Number) : []);
    tip.innerHTML = a.dataset.note
      ? noteHtml(a)
      : a.dataset.w
        ? tipHtml(Number(a.dataset.w), ds, touch ? (a.getAttribute("href") ?? undefined) : undefined) + saidHtml(a)
        : saidHtml(a);
    if (!tip.innerHTML) return;
    tip.classList.toggle("touch", touch);
    tip.hidden = false;
    a.setAttribute("aria-describedby", tip.id);
    at = a;
    if (a.dataset.w) void addPlayButtons(a, ds);
    // Phones: a sheet up from the bottom of the screen (style.css), not by the word.
    tip.removeAttribute("style");
    if (PHONE.matches) return;
    // Under the word, or over it when there is room only there; between the header and the search
    // box. Room on neither side: the side with more, the card scrolling.
    const { top: lo, bottom: hi } = room();
    const r = a.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const roomBelow = Math.max(0, hi - r.bottom - GAP);
    const roomAbove = Math.max(0, r.top - GAP - lo);
    const below = height <= roomBelow || (height > roomAbove && roomBelow >= roomAbove);
    tip.style.maxHeight = `${below ? roomBelow : roomAbove}px`;
    tip.style.top = `${below ? r.bottom + GAP : r.top - GAP - Math.min(height, roomAbove)}px`;
    tip.style.left = `${Math.max(GAP, Math.min(r.left, window.innerWidth - width - GAP))}px`;
  };
  // Each reading's ▶ before it, once the word's entries are loaded.
  const addPlayButtons = async (a: HTMLElement, ds: Set<number>) => {
    const buttons = await playButtons(Number(a.dataset.w), ds);
    if (at !== a) return;
    for (const [d, html] of buttons) tip.querySelector(`.rd[data-d="${d}"]`)?.insertAdjacentHTML("afterbegin", html);
  };
  const hideSoon = () => {
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hide, HIDE_DELAY);
  };
  // A word, else a part places read otherwise that no word covers.
  const wordOf = (t: EventTarget | null) =>
    t instanceof Element ? (t.closest<HTMLElement>("a.w[data-w], button[data-note]") ?? t.closest<HTMLElement>(".pd[data-said]")) : null;
  const showSoon = (a: HTMLElement) => {
    if (a === at) return;
    hide();
    timer = window.setTimeout(() => show(a), SHOW_DELAY);
  };

  // Mouse: over the word or the note's button.
  document.addEventListener("pointerover", (ev) => {
    const a = wordOf(ev.target);
    if (a && ev.pointerType === "mouse") showSoon(a);
  });
  document.addEventListener("pointerout", (ev) => {
    const a = wordOf(ev.target);
    if (!a || ev.pointerType !== "mouse" || wordOf(ev.relatedTarget) === a) return;
    // Onto the card shown, or on the way to it: kept a moment.
    if (a === at) hideSoon();
    else hide();
  });
  // The card under the pointer stays; off it, back on the word or not, as for the word.
  tip.addEventListener("pointerenter", (ev) => {
    if (ev.pointerType === "mouse") clearTimeout(hideTimer);
  });
  tip.addEventListener("pointerleave", (ev) => {
    if (ev.pointerType === "mouse" && at && wordOf(ev.relatedTarget) !== at) hideSoon();
  });
  // Touch: the first tap on a word shows its card, the next one opens it; a tap elsewhere closes it.
  document.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "mouse") touchAt = performance.now();
  });
  document.addEventListener("click", (ev) => {
    const a = wordOf(ev.target);
    if (performance.now() - touchAt > TAP_FOCUS) {
      // A click on a note's button (mouse, Enter) shows it at once.
      if (a?.dataset.note && a !== at) {
        hide();
        show(a);
      }
      return;
    }
    if (a && a !== at) {
      ev.preventDefault();
      hide();
      show(a, true);
    } else if (a?.dataset.note || (!a && !tip.contains(ev.target as Node))) hide();
  });
  // Keyboard: while the word has the focus (not the focus a tap gives).
  document.addEventListener("focusin", (ev) => {
    const a = wordOf(ev.target);
    if (a && performance.now() - touchAt > TAP_FOCUS) showSoon(a);
  });
  document.addEventListener("focusout", (ev) => {
    if (wordOf(ev.target) && !tip.classList.contains("touch")) hide();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") hide();
  });
  // The page scrolling, not the card's own content.
  window.addEventListener("scroll", (ev) => ev.target !== tip && hide(), { passive: true, capture: true });
  window.addEventListener(ROUTE_CHANGE, hide);
}
