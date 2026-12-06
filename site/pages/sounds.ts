/** 音韻 (#/phonology), 單字 (#/c/<hanzi>) and the 字卡 above the search results (site/sounds.ts). */
import type { SiteChars } from "../../src/site-data.ts";
import { cached, fetchData, idx, wordsById } from "../data.ts";
import { esc } from "../html.ts";
import { selectedDialects } from "../prefs.ts";
import { parseRoute } from "../route.ts";
import { charCardHtml, charHash, charPageHtml, PHONOLOGY_PARTS, phonologyHtml, type SoundsContext } from "../sounds.ts";
import { app, loadForPage } from "../ui.ts";
import { showView } from "../views.ts";

const loadChars = cached((_: 0) => fetchData<SiteChars>("chars.json"));

async function soundsContext(): Promise<SoundsContext> {
  return { dialects: idx.dialects, varieties: idx.varieties, chars: await loadChars(0), wordHanzi: (id) => wordsById.get(id)?.[1] };
}

/** One hanzi (a Han character, or one the lists write for a syllable): the 字卡 shows for it. */
const ONE_HANZI = /^[\p{Script=Han}\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]$/u;

/** Most 字卡 shown for one query: its first hanzi the lists read, each once. */
const MAX_CARDS = 8;

/**
 * The 字卡 above the results: one for each hanzi of the query the lists read (「天光」: 天 and 光),
 * in order, each once. Several side by side, scrolled sideways on phones.
 */
export async function showCharCard(q: string, ds: Set<number>) {
  const box = document.querySelector<HTMLElement>("#charcard");
  if (!box) return;
  const cs = [...new Set([...q].filter((c) => ONE_HANZI.test(c)))];
  if (!cs.length) {
    box.innerHTML = "";
    return;
  }
  let ctx: SoundsContext;
  try {
    ctx = await soundsContext();
  } catch {
    return;
  }
  // Still the query shown?
  const r = parseRoute();
  if (r.page !== "search" || (r.q ?? "").trim() !== q) return;
  const cards = cs.map((c) => charCardHtml(ctx, c, ds)).filter(Boolean).slice(0, MAX_CARDS);
  box.innerHTML = cards.length > 1 ? `<div class="charcards">${cards.join("")}</div>` : (cards[0] ?? "");
}

/** Links to the 單字 pages of a word's hanzi (each once), under its headword. */
export function charLinks(hanzi: string): string {
  const cs = [...new Set([...hanzi].filter((c) => ONE_HANZI.test(c)))];
  return cs.length ? `<p class="chars">單字${cs.map((c) => `<a href="${charHash(c)}">${esc(c)}</a>`).join("")}</p>` : "";
}

/** The 音韻 page at its part (#/phonology/<part>; 聲母 when none or unknown). */
export async function renderPhonology(key?: string) {
  const part = PHONOLOGY_PARTS.find((p) => p.id === key) ?? PHONOLOGY_PARTS[0];
  document.title = `${part.name}・音韻・植碘 ciidien`;
  const ctx = await loadForPage(soundsContext);
  if (!ctx) return;
  const { html, ready } = phonologyHtml(ctx, part.id);
  app().innerHTML = html;
  ready(app());
  await showView();
}

export async function renderChar(c: string) {
  document.title = `${c}・單字・植碘 ciidien`;
  const ctx = await loadForPage(soundsContext);
  if (!ctx) return;
  // With one dialect chosen in the search filter, its tab opens first.
  const ds = selectedDialects();
  const { html, ready } = charPageHtml(ctx, c, ds.size === 1 ? [...ds][0] : undefined);
  app().innerHTML = html;
  ready(app());
  await showView();
}
