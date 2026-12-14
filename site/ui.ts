/** HTML pieces and DOM helpers the pages share. */
import { getOr } from "../src/collections.ts";
import type { IndexWord, SiteForm } from "../src/site-data.ts";
import {
  annotationOf,
  dialectId,
  dialectName,
  extraWords,
  headwordOf,
  idx,
  latestLists,
  levelName,
  levelShort,
  listWordings,
  mainReadings,
  readingPlaces,
  RELATED_NAME,
  RELATED_TITLE,
  relatedHeads,
  relatedWords,
  SUPPLEMENT_TITLE,
  UNLEVELED_TITLE,
  varietyName,
} from "./data.ts";
import { esc, wordHref } from "./html.ts";
import { pinyinSpan } from "./pinyin.ts";
import { SUPPLEMENT, UNLEVELED } from "./search.ts";
import { hanziHref, here } from "./route.ts";

export const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
export const app = () => $("#app");

/** A message in place of the page. */
export const showStatus = (html: string) => void (app().innerHTML = `<p class="status">${html}</p>`);

/** Why `what` could not be loaded, and what to do. */
export const loadFailed = (what = "資料") =>
  navigator.onLine ? `${what}載入失敗，請重新整理。` : `目前沒有網路，這台裝置也還沒有存這裡要用的${what}。連上網路後，可以在「設定」頁下載全部資料供離線使用。`;

/**
 * What a page needs, loaded with 「載入中…」 in the page's place meanwhile (not over a page file's
 * summary, `#app[data-ssg]`, scripts/build-pages.ts); undefined when it
 * failed (said in the page's place) or another page is shown by then.
 */
export async function loadForPage<T>(load: () => Promise<T>, what = "資料"): Promise<T | undefined> {
  const at = here();
  if (!app().hasAttribute("data-ssg")) showStatus("載入中…");
  try {
    const v = await load();
    return here() === at ? v : undefined;
  } catch {
    if (here() === at) showStatus(loadFailed(what));
    return undefined;
  }
}

export const SEP = `<span class="sep">・</span>`;

export const levelBadge = (l: number) => `<span class="badge lv${l}" title="${esc(idx.levels[l] ?? "")}">${levelShort(l)}</span>`;
export const posBadge = (p: string) => `<span class="badge pos">${esc(p)}</span>`;
/** CSS class of a level: lv0…lv4, lvn for words without a level, lvx for the site's own words. */
export const levelClass = (l: number) => (l === UNLEVELED ? "lvn" : l === SUPPLEMENT ? "lvx" : `lv${l}`);
/** A level's badge, 未分級 and 本站補充 included. */
export const levelChip = (l: number) =>
  l === UNLEVELED
    ? `<span class="badge lvn" title="${esc(UNLEVELED_TITLE)}">${levelName(l)}</span>`
    : l === SUPPLEMENT
      ? `<span class="badge lvx" title="${esc(SUPPLEMENT_TITLE)}">${levelName(l)}</span>`
      : levelBadge(l);

/** The 相關詞 chip of related words of no list. */
export const relatedChip = () => `<span class="badge lvn" title="${esc(RELATED_TITLE)}">${RELATED_NAME}</span>`;

/**
 * Chip and note of a word of no list (本站補充, or a related word 「上想」的相關詞) for the cards of
 * 分析 and of examples; undefined for the lists' words.
 */
export function ownWordTags(id: number): string | undefined {
  if (extraWords.has(id)) return `${levelChip(SUPPLEMENT)}<span class="gl">${esc(SUPPLEMENT_TITLE)}</span>`;
  if (!relatedWords.has(id)) return undefined;
  const heads = relatedHeads(id).map((w) => `「${esc(w[1])}」`);
  return `${relatedChip()}<span class="gl">${heads.length ? `${heads.join("")}的相關詞：` : ""}${esc(RELATED_TITLE)}</span>`;
}

/** A link among chips (year, level, dialect …), marked when it is the page shown. */
export const chip = (href: string, label: string, current: boolean, tip = "") =>
  `<a href="${href}"${current ? ` aria-current="page"` : ""}${tip ? ` title="${esc(tip)}"` : ""}>${esc(label)}</a>`;

const foldCount = (n: number) => `<span class="fold-count">${n}</span>`;
/** A folded card with its heading and count (詞表 categories, 異動紀錄 and 勘誤表 kinds). */
export const foldCard = (title: string, n: number, body: string) =>
  `<details class="fold-card"><summary><h2>${esc(title)}</h2>${foldCount(n)}</summary>${body}</details>`;
/** A folded group inside a card, its label given as HTML. */
export const subCard = (labelHtml: string, n: number, body: string) =>
  `<details class="change-sub"><summary><span class="cs-title">${labelHtml}</span>${foldCount(n)}</summary>${body}</details>`;

/** 「詞」 linked to its page (opening at dialect `d`), or plain when there is no word to link to. */
export const wordLink = (id: number | undefined, hanzi: string, cls = "hw", attrs = "", d?: number, html = esc(hanzi)) =>
  id ? `<a class="${cls}" href="${wordHref(id, d)}"${attrs}>${html}</a>` : `<span class="${cls}"${attrs}>${html}</span>`;

/** The year the lists changed a hanzi, linked to the 歷年用字 of `c`, one that changed. */
export const changedYear = (year: number, c: string) => `<a href="${hanziHref(c)}" title="${year} 年度改；看「${esc(c)}」歷年的用字更改">${year} 年度</a>`;
/**
 * An earlier writing of a word (更改用字), after its chip, and the year it changed: 「[舊用字] 濞水 115 年度」; or
 * (`another`) a wording once listed beside it, 「[舊說法] 無一多時 109 年度」, not in 歷年用字.
 */
export const oldHanziItem = (hanzi: string, year: number, c: string, another = false) =>
  `${
    another
      ? `<span class="badge old" title="以前的詞表另列這個說法，後來只列現在的寫法；不另立詞條">舊說法</span>`
      : `<span class="badge old" title="以前的詞表寫法不同、讀音相同（更改用字）；不另立詞條">舊用字</span>`
  }<span class="old-hz">${esc(hanzi)}</span> <span class="old-note">${another ? `${year} 年度` : changedYear(year, c)}</span>`;

/** A variant writing of a word (異寫), after its chip: 「[異寫] 歹性地」. */
export const variantItem = (hanzi: string) =>
  `<span class="badge old" title="詞表在（）裡並列的另一種寫法，讀音相同；不另立詞條">異寫</span><span class="old-hz">${esc(hanzi)}</span>`;

/** Buttons or links of a dialect's places joined, the dialect's name under them. */
export const chipGroup = (name: string, items: string[]) =>
  `<div class="chip-group" role="group" aria-label="${esc(name)}"><div class="cg-btns">${items.join("")}</div><span class="cg-name">${esc(name)}</span></div>`;

/**
 * The levels' buttons or links (基礎 to 高級) joined as one group, not stretched to the row's width;
 * 未分級 and 全部級別 stay apart, beside it.
 */
export const levelGroup = (items: string[]) => `<div class="chip-group lv-group" role="group" aria-label="級別"><div class="cg-btns">${items.join("")}</div></div>`;

/**
 * Buttons or links for every dialect, where a dialect with local varieties is a group of theirs
 * named under it (苗栗 六堆 美濃 / 四縣); `item(d)` for a dialect without, `item(d, v)` for each
 * variety.
 */
function placeGroups(cls: string, label: string, item: (d: number, v?: number) => string): string {
  return `<nav class="${cls} places" aria-label="${esc(label)}">${idx.dialects
    .map((x, d) => {
      const vs = idx.varieties[d];
      return vs ? chipGroup(x.name, vs.map((_, v) => item(d, v))) : item(d);
    })
    .join("")}</nav>`;
}

/** A place's name on its button, and its tooltip: 「六堆」, 「四縣・六堆」; a dialect without varieties by its name alone. */
const placeLabel = (d: number, v?: number): [string, string] =>
  v === undefined ? [dialectName(d), ""] : [varietyName(d, v), `${dialectName(d)}・${varietyName(d, v)}`];

/** placeGroups of links: place (d, v) to `href(d, v)` (v 0 for a dialect without varieties), `current` marked. */
export const placeChips = (href: (d: number, v: number) => string, current: (d: number, v: number) => boolean) =>
  placeGroups("chips", "腔與地方", (d, v) => {
    const [name, tip] = placeLabel(d, v);
    return chip(href(d, v ?? 0), name, current(d, v ?? 0), tip);
  });

/** placeGroups of buttons choosing places (data-d, data-v): the search filter's and the 設定 page's. */
export const placeButtons = (label: string, pressed?: (d: number, v?: number) => boolean) =>
  placeGroups("dialects", label, (d, v) => {
    const [name, tip] = placeLabel(d, v);
    const attrs = `${v === undefined ? "" : ` data-v="${v}"`}${pressed ? ` aria-pressed="${pressed(d, v)}"` : ""}${tip ? ` title="${esc(tip)}"` : ""}`;
    return `<button type="button" data-d="${d}"${attrs}>${esc(name)}</button>`;
  });

/** The place of a button of placeButtons. */
export const placeOfButton = (b: HTMLElement): [number, number | undefined] => [Number(b.dataset.d), b.dataset.v === undefined ? undefined : Number(b.dataset.v)];

/** Columns of the 詞表 overview and the 音韻 tables: [dialect, variety] (variety 0 = the dialect's base). */
export const placeColumns = (): [number, number][] =>
  idx.dialects.flatMap((_, d) => (idx.varieties[d] ?? [undefined]).map((__, v) => [d, v] as [number, number]));

/** Class of a place's column: a dialect's first starts a group (divider line), the others are its local varieties. */
export const placeClass = (v: number) => (v ? "var" : "grp");

/** The two head rows over placeColumns: a dialect with places over its places' heads; `tip`: a variety's tooltip. */
export function placeHeads(tip?: (d: number, v: number) => string): [string, string] {
  const dialects = idx.dialects.map((x, d) => {
    const vs = idx.varieties[d];
    return vs ? `<th scope="colgroup" colspan="${vs.length}" class="grp">${esc(x.name)}</th>` : `<th scope="col" rowspan="2" class="grp">${esc(x.name)}</th>`;
  });
  const places = placeColumns()
    .filter(([d]) => idx.varieties[d])
    .map(([d, v]) => `<th scope="col" class="${placeClass(v)}"${v && tip ? ` title="${esc(tip(d, v))}"` : ""}>${esc(varietyName(d, v))}</th>`);
  return [dialects.join(""), places.join("")];
}

/** Show the panel of tab `id` in `root` ([data-tab] buttons, [data-panel] panels). */
export function selectTab(root: HTMLElement, id: string) {
  root.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
  root.querySelectorAll<HTMLElement>("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== id));
}

/** Each dialect's button, pressed when selected, the five joined as one group (the 分析 page; the search page has placeGroups). */
export const dialectButtons = () =>
  `<nav class="dialects" aria-label="腔調篩選"><div class="chip-group" role="group" aria-label="腔調"><div class="cg-btns">${idx.dialects
    .map((x, i) => `<button type="button" data-d="${i}">${esc(x.name)}</button>`)
    .join("")}</div></div></nav>`;

/**
 * A form's variety (Form.variety: 南四縣, 卓蘭、平鎮 …, or the base variety's name from baseVariety),
 * named by the local varieties that read it (model.ts VARIETIES), with where they are spoken.
 */
export function varietyTag(tag: string) {
  for (const [d, list] of Object.entries(idx.varieties)) {
    const vs = list.filter((x) => x.forms.includes(tag) || x.name === tag);
    if (!vs.length) continue;
    const label = vs.map((x) => x.name).join("・");
    const title = `${vs.length === 1 && vs[0]!.name !== tag ? `${tag}：` : ""}${dialectName(Number(d))}腔${vs.map((x) => x.region).join("、")}地區`;
    return `<span class="variety" title="${esc(title)}">${esc(label)}</span>`;
  }
  return `<span class="variety" title="${esc(tag)}">${esc(tag)}</span>`;
}

/**
 * Variety tags of a dialect's wording or reading, none when together they name every local variety
 * of the dialect (饒平 新竹 + 卓蘭、平鎮: the whole dialect says it).
 */
export function shownTags(d: number, tags: string[]): string[] {
  const vs = idx.varieties[d];
  if (!vs?.length || !tags.length) return tags;
  return vs.every((x) => tags.some((t) => x.name === t || x.forms.includes(t))) ? [] : tags;
}

/**
 * Label for a dialect's base forms when local-variety forms are shown beside them: 饒平's base
 * is 新竹, so once 卓蘭 or 平鎮 appear the base forms are tagged 「新竹」 too.
 */
export function baseVariety(d: number, forms: SiteForm[]): string {
  return idx.dialects[d]?.id === "raoping" && forms.some((f) => f[2]) ? "新竹" : "";
}

/**
 * The site's note on a reading of the latest lists (data/mapping/annotations.tsv), in small red after it: what the
 * recording says otherwise, where the reading comes from. Not an erratum, so not on 勘誤表.
 */
export function annotationHtml(d: number, variety: string, hanzi: string, pinyin: string): string {
  const note = annotationOf(d, variety, hanzi, pinyin);
  return note ? `<span class="annot" title="本站註解：原資料照原樣收錄">${esc(note)}</span>` : "";
}

/** A reading of dialect `d` (variety as Form.variety, "" = the base); a wording may have none in the source. */
export const pinyinHtml = (p: string, d: number, variety = "", dim: number[] = []) =>
  p ? pinyinSpan(p, dialectId(d), variety, "fp", dim) : `<span class="fp none">原資料未標音</span>`;

/**
 * The main readings of a word in the dialects `ds` (empty = all), each after the dialect's name,
 * and the local varieties' when only they read it so (饒平 [平鎮] 倒大雨).
 * With local varieties chosen (`vm`, the search page) a dialect's headword gives what those
 * varieties say instead, tagged where it differs from the base: 四縣 [六堆] 鴨胲仔 for 電球仔.
 */
export const readingsHtml = (w: IndexWord, ds: Set<number>, vm?: Map<number, Set<number>>) =>
  mainReadings(w)
    .filter(([d]) => ds.size === 0 || ds.has(d))
    .map(([d, p]) => {
      const local = readingPlaces(w, d, p);
      const plain = `<span class="rd" data-d="${d}"><span class="dn">${esc(dialectName(d))}</span>${local ? varietyTag(local) : ""}${pinyinSpan(p, dialectId(d), local, "rp")}</span>`;
      const vs = vm?.get(d);
      if (!vs || headwordOf(w[2], d)?.[0] !== w[0]) return plain;
      // Each chosen variety's wordings (its fallback's, else the base headword), the same ones together.
      const said = new Map<string, { tags: string[]; hanzi: string; pinyin: string; places: string[] }>();
      for (const v of [...vs].sort((a, b) => a - b)) {
        const rows = v ? listWordings(latestLists(), w[2], d, v) : undefined;
        for (const [hanzi, pinyin] of rows?.map((r) => [r[3], r[4]] as const) ?? [[w[1], p] as const]) {
          const x = getOr(said, `${hanzi}|${pinyin}`, () => ({ tags: [] as string[], hanzi, pinyin, places: [] as string[] }));
          x.tags.push(varietyName(d, v));
          // Whose tones it is read with: the base's where the variety has no wording of its own.
          const place = varietyName(d, rows ? v : 0);
          if (!x.places.includes(place)) x.places.push(place);
        }
      }
      const only = [...said.values()];
      if (only.length === 1 && only[0]!.hanzi === w[1] && only[0]!.pinyin === p) return plain;
      return only
        .map(
          ({ tags, hanzi, pinyin, places }) =>
            `<span class="rd" data-d="${d}"><span class="dn">${esc(dialectName(d))}</span><span class="variety">${esc(tags.join("・"))}</span>${
              hanzi === w[1] ? "" : `<span class="fh">${esc(hanzi)}</span> `
            }${pinyinSpan(pinyin, dialectId(d), places.join("、"), "rp")}</span>`,
        )
        .join("");
    })
    .join("");

/**
 * A note as an ⓘ button: its text in a bubble on hover (devices that hover), or on a tap or Enter
 * until tapped again, a tap elsewhere or Escape. `html` is markup. setupTips places the bubble.
 */
export const infoTip = (html: string, label = "說明") =>
  `<span class="tip"><button type="button" class="tip-btn" aria-label="${esc(label)}" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M12 11v6" /><circle cx="12" cy="7.6" r="0.6" /></svg></button><span class="tip-body" role="tooltip">${html}</span></span>`;

/**
 * A label that is itself the tip's button (a legend's item, a heatmap's day): `labelHtml` shown, `html`
 * in the bubble; `fit`: the bubble as narrow as its text (a line or two), not a note's width.
 */
export const labelTip = (labelHtml: string, html: string, label: string, fit = false) =>
  `<span class="tip tip-lab${fit ? " tip-fit" : ""}"><button type="button" class="tip-btn" aria-label="${esc(label)}" aria-expanded="false">${labelHtml}</button><span class="tip-body" role="tooltip">${html}</span></span>`;

/** A note with nothing to sit by (no heading or status line): 「說明」 and its ⓘ, on a line of their own. */
export const tipLine = (html: string, label = "說明") => `<p class="tip-line">說明${infoTip(html, label)}</p>`;

/** Phones: the bubble is a sheet up from the bottom of the screen (site/style.css), as the word card. Asked when placing one (not when loaded: tests load this file with no window). */
let phone: MediaQueryList | undefined;

/** The bubble of tip `t` under its button (over it near the bottom), kept inside the window; on phones, a sheet. */
function placeTip(t: HTMLElement) {
  const b = t.querySelector<HTMLElement>(".tip-btn")!.getBoundingClientRect();
  const body = t.querySelector<HTMLElement>(".tip-body")!;
  if ((phone ??= matchMedia("(max-width: 40rem)")).matches) return body.removeAttribute("style");
  let w = Math.min(352, window.innerWidth - 16);
  if (t.classList.contains("tip-fit")) {
    body.style.width = "max-content";
    const fit = Math.ceil(body.getBoundingClientRect().width);
    if (fit) w = Math.min(w, fit);
  }
  body.style.width = `${w}px`;
  body.style.left = `${Math.min(Math.max(8, b.left + b.width / 2 - w / 2), window.innerWidth - w - 8)}px`;
  const h = body.offsetHeight;
  body.style.top = `${b.bottom + 6 + h > window.innerHeight && b.top - 6 - h > 0 ? b.top - 6 - h : b.bottom + 6}px`;
}

/** infoTip's bubbles: placed when shown, opened and closed by taps. Once, at start-up. */
export function setupTips() {
  const close = (except?: Element) =>
    document.querySelectorAll<HTMLElement>(".tip.open").forEach((t) => {
      if (t === except) return;
      t.classList.remove("open");
      t.querySelector(".tip-btn")?.setAttribute("aria-expanded", "false");
    });
  document.addEventListener("pointerover", (ev) => {
    const t = (ev.target as Element).closest?.<HTMLElement>(".tip");
    if (t && !t.classList.contains("open")) placeTip(t);
  });
  document.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest?.<HTMLElement>(".tip-btn");
    const t = b?.closest<HTMLElement>(".tip");
    if ((ev.target as Element).closest?.(".tip-body")) return;
    close(t ?? undefined);
    if (!b || !t) return;
    // not a <summary>'s toggle too
    ev.preventDefault();
    const open = !t.classList.contains("open");
    t.classList.toggle("open", open);
    b.setAttribute("aria-expanded", String(open));
    if (open) placeTip(t);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") close();
  });
  window.addEventListener("scroll", () => close(), { passive: true });
}
