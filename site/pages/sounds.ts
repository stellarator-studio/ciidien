/** 音韻 (/phonology), 單字 (/c/<hanzi>) and the 字卡 above the search results (site/sounds.ts). */
import type { IndexWord, SiteChars } from "../../src/site-data.ts";
import { cachedOnce, dialectName, fetchData, hanziChanges, hanziNotes, searchedAs } from "../data.ts";
import { esc } from "../html.ts";
import { presentHanzi } from "../old-hanzi.ts";
import { selectedDialects } from "../prefs.ts";
import { navigate, parseRoute } from "../route.ts";
import type { CorrespondenceData } from "../../src/sound-correspondence.ts";
import { charCardHtml, charHref, charPageHtml, PHONOLOGY_PARTS, phonologyHtml } from "../sounds.ts";
import { app, loadForPage, SEP } from "../ui.ts";
import { showView } from "../views.ts";

export const loadChars = cachedOnce(() => fetchData<SiteChars>("chars.json"));
/** chars.json with how its readings correspond (correspondence.json), to group them (site/char-groups.ts). */
const loadCharGroups = cachedOnce(() => Promise.all([loadChars(), fetchData<CorrespondenceData>("correspondence.json")]));

/** One hanzi (a Han character, or one the lists write for a syllable): the 字卡 shows for it. */
const ONE_HANZI = /^[\p{Script=Han}\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]$/u;

/** Most 字卡 shown for one query: its first hanzi the lists read, each once. */
const MAX_CARDS = 8;

/** Most present hanzi whose 字卡 show for one earlier hanzi (唂: 汩 and 淈). */
const MAX_NOW = 2;

/**
 * The 字卡 above the results: one for each hanzi of the query the lists read (「天光」: 天 and 光),
 * in order, each once; for an earlier hanzi they no longer read, those of what is written now
 * (濞: 鼻, 舊用字 濞). Several side by side, scrolled sideways on phones.
 */
export async function showCharCard(q: string, ds: Set<number>) {
  const box = document.querySelector<HTMLElement>("#charcard");
  if (!box) return;
  const cs = [...new Set([...q].filter((c) => ONE_HANZI.test(c)))];
  if (!cs.length) {
    box.innerHTML = "";
    return;
  }
  let chars: SiteChars;
  let corr: CorrespondenceData;
  try {
    [chars, corr] = await loadCharGroups();
  } catch {
    return;
  }
  // Still the query shown?
  const r = parseRoute();
  if (r.page !== "search" || searchedAs(r.q ?? "") !== q) return;
  const shown = new Map<string, string>();
  for (const c of cs) {
    if (chars[c]) shown.set(c, "");
    else for (const n of presentHanzi(hanziChanges(), c).slice(0, MAX_NOW)) if (!shown.has(n.hanzi)) shown.set(n.hanzi, c);
  }
  const cards = [...shown].map(([c, old]) => charCardHtml(chars, corr, c, ds, old)).filter(Boolean).slice(0, MAX_CARDS);
  box.innerHTML = cards.length > 1 ? `<div class="charcards">${cards.join("")}</div>` : (cards[0] ?? "");
}

/**
 * 「暫用字」 after a hanzi the lists' 備註 say is only for the time being in word `w`; whose lists, on
 * hover and on the hanzi's page.
 */
function provisionalBadge(c: string, w: IndexWord): string {
  const ds = hanziNotes.get(c)?.find(([, text]) => !text)?.[2].find(([id]) => id === w[0])?.[1];
  if (!ds) return "";
  return `<span class="badge prov" title="${esc(`${ds.map(dialectName).join("、")}詞表的備註：「${c}」是暫用字`)}">暫用字</span>`;
}

/** Links to the 單字 pages of a word's hanzi (each once), under its headword; `w`: the word, for what is said of them in it. */
export function charLinks(hanzi: string, w?: IndexWord): string {
  const cs = [...new Set([...hanzi].filter((c) => ONE_HANZI.test(c)))];
  return cs.map((c) => `<a href="${charHref(c)}">${esc(c)}</a>${w ? provisionalBadge(c, w) : ""}`).join(SEP);
}

/** The 音韻 page at its part (/phonology/<part>; 聲母 when none or unknown). */
export async function renderPhonology(key?: string) {
  const part = PHONOLOGY_PARTS.find((p) => p.id === key) ?? PHONOLOGY_PARTS[0];
  document.title = `${part.name}・音韻｜植碘 ciidien`;
  const chars = await loadForPage(loadChars);
  if (!chars) return;
  const { html, ready } = phonologyHtml(chars, part.id);
  app().innerHTML = html;
  ready(app());
  await showView();
}

/** `dialect`: the tab chosen there before (-1 = 全部), from the address. */
export async function renderChar(c: string, dialect?: number) {
  document.title = `${c}・單字｜植碘 ciidien`;
  const loaded = await loadForPage(loadCharGroups);
  if (!loaded) return;
  const [chars, corr] = loaded;
  // An earlier hanzi the lists no longer read has no page of its own: that of what is written now.
  const now = chars[c] ? undefined : presentHanzi(hanziChanges(), c).find((x) => chars[x.hanzi]);
  if (now) return navigate(charHref(now.hanzi), true);
  // The tab chosen before (coming back from a word); else with one dialect chosen in the search filter, its tab.
  const ds = selectedDialects();
  const { html, ready } = charPageHtml(chars, corr, c, dialect ?? (ds.size === 1 ? [...ds][0] : undefined));
  app().innerHTML = html;
  ready(app());
  await showView();
}
