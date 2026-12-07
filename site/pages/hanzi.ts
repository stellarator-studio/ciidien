/** 歷年用字 (/hanzi, of one hanzi /hanzi?c=鼻): the hanzi the lists' words changed, every year in one table. */
import type { HanziYear } from "../../src/site-data.ts";
import { cachedOnce, changeYears, dialectName, editionLabel, fetchData, hanziChanges, idx } from "../data.ts";
import { hanziGroups, type HanziPair } from "../hanzi-years.ts";
import { esc } from "../html.ts";
import { hanziHref } from "../route.ts";
import { charHref } from "../sounds.ts";
import { app, loadForPage, wordLink } from "../ui.ts";
import { showView } from "../views.ts";
import { listsHead } from "./lists.ts";

const loadHanzi = cachedOnce(() => fetchData<HanziYear[]>("hanzi.json"));

/** Space between a number and its card, and the card and the window's edges (px). */
const GAP = 6;

/** A hanzi, linked to its 單字 page when the latest lists write it. */
const hanziLink = (c: string) => (hanziChanges().inUse.has(c) ? `<a href="${charHref(c)}">${esc(c)}</a>` : esc(c));

/** The card of one number: the words of a change, as written before and by that year, with their dialects. */
function wordsCard([y, old, now, words]: HanziYear): string {
  const word = ([id, was, is, ds]: HanziYear[3][number]) =>
    `<li>${esc(was)}<span class="arrow">→</span>${wordLink(id, is)}<span class="ds">${ds.length === idx.dialects.length ? "各腔" : ds.map((d) => esc(dialectName(d))).join("、")}</span></li>`;
  return `<p class="nt">${editionLabel(y)} 年度　${esc(old)}<span class="arrow">→</span>${esc(now)}　${words.length} 詞</p><ul>${words.map(word).join("")}</ul>`;
}

/**
 * The table: a row for two hanzi, a column for an edition, oldest first, in it how many words
 * changed; for hanzi changed both ways, with the one they changed to. Related hanzi are together. A number
 * shows its words on a card.
 */
export async function renderHanzi(c?: string) {
  document.title = `${c ? `${c}・` : ""}歷年用字｜植碘 ciidien`;
  const rows = await loadForPage(loadHanzi, "歷年用字");
  if (!rows) return;
  const years = changeYears();
  /** the changes of the numbers, by their data-i */
  const shown: HanziYear[] = [];
  const number = (p: HanziPair, r: HanziYear) => {
    const [y, old, now, words] = r;
    const label = `${editionLabel(y)} 年度 ${old} → ${now}，${words.length} 詞`;
    return `<button type="button" class="cnt" data-i="${shown.push(r) - 1}" aria-haspopup="dialog" aria-label="${esc(label)}" title="${esc(label)}">${p.both ? `<span class="to">${esc(now)}</span>` : ""}${words.length}</button>`;
  };
  const pairRow = (p: HanziPair) =>
    `<tr><th scope="row">${hanziLink(p.from)}<span class="arrow">${p.both ? "⇄" : "→"}</span>${hanziLink(p.to)}</th>${years
      .map((y) => `<td>${(p.years.get(y) ?? []).map((r) => number(p, r)).join("")}</td>`)
      .join("")}</tr>`;
  const groups = hanziGroups(rows, c);
  const body = groups.map((g) => `<tbody>${g.map(pairRow).join("")}</tbody>`).join("");
  const only = c ? `<p class="status">只列和「${esc(c)}」相關的字。<a href="${hanziHref()}">看全部</a></p>` : "";
  app().innerHTML = `
    <article class="lists hanzi-page">
      ${listsHead("hanzi", idx.year)}
      ${only}
      ${
        body
          ? `<p class="status">數字是那一年度改字的詞數，點選列出。⇄ 是兩個方向都改過，數字前是改成的字。</p>
      <table class="hanzi-years"><thead><tr><th scope="col">用字</th>${years.map((y) => `<th scope="col">${editionLabel(y).replace("・", "・<wbr>")}</th>`).join("")}</tr></thead>${body}</table>`
          : `<p class="status">沒有更改用字。</p>`
      }
      <div class="word-card hanzi-words" popover tabindex="-1" autofocus role="dialog" aria-label="改字的詞"></div>
    </article>`;
  setupCard(shown);
  await showView();
}

/** A number pressed shows its words under it, or over it when there is more room; pressed again, or anything else, closes them. */
function setupCard(shown: HanziYear[]) {
  const card = app().querySelector<HTMLElement>(".hanzi-words")!;
  const table = app().querySelector<HTMLElement>(".hanzi-years");
  let at: HTMLElement | undefined;
  /** The number whose card the press itself closed: the click after it does not open it again. */
  let closed: HTMLElement | undefined;
  table?.addEventListener("pointerdown", () => (closed = card.matches(":popover-open") ? at : undefined), true);
  table?.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLElement>("button[data-i]");
    if (!b) return;
    const again = b === closed || (b === at && card.matches(":popover-open"));
    closed = undefined;
    if (card.matches(":popover-open")) card.hidePopover();
    if (again) return;
    at = b;
    card.innerHTML = wordsCard(shown[Number(b.dataset.i)]!);
    card.style.maxHeight = "";
    card.showPopover();
    card.scrollTop = 0;
    const r = b.getBoundingClientRect();
    // Not behind the header, nor the search bar at the bottom on phones.
    const css = getComputedStyle(document.documentElement);
    const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
    const above = r.top - 2 * GAP - px("--header-h");
    const below = window.innerHeight - px("--bottom-bar") - r.bottom - 2 * GAP;
    const under = card.offsetHeight <= below || below >= above;
    card.style.maxHeight = `${Math.min(card.offsetHeight, under ? below : above)}px`;
    card.style.top = `${under ? r.bottom + GAP : r.top - GAP - card.offsetHeight}px`;
    card.style.left = `${Math.max(GAP, Math.min(r.left, document.documentElement.clientWidth - card.offsetWidth - GAP))}px`;
  });
  card.addEventListener("toggle", (ev) => {
    const open = (ev as ToggleEvent).newState === "open";
    table?.querySelector(".cnt.open")?.classList.remove("open");
    if (open) at?.classList.add("open");
    // The card stays where it opened: it goes when the page moves under it.
    if (open) window.addEventListener("scroll", hide, { once: true });
    else window.removeEventListener("scroll", hide);
  });
  const hide = () => card.isConnected && card.matches(":popover-open") && card.hidePopover();
}
