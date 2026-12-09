/**
 * 用字, a tab each: 歷年用字 (/hanzi, of one hanzi /hanzi?c=鼻), the hanzi the lists' words changed, every
 * year in one table; 暫用字 (/hanzi/provisional), those the lists write for the time being; Unicode 修正
 * (/hanzi/unicode), the characters of the source files replaced, in a table like the first; 異寫
 * (/hanzi/variants), the variant writings the lists give in （） beside their words, read the same.
 */
import { pushTo } from "../../src/collections.ts";
import { codePoint } from "../../src/errata.ts";
import type { HanziYear, SiteHanziNote, UnicodeEntry, UnicodeFix } from "../../src/site-data.ts";
import { charCount } from "../../src/unicode-fixes.ts";
import { cachedOnce, changeYears, dialectName, editionLabel, fetchData, glossOf, hanziChanges, hanziNotes, idx, levelsIn, readingIn, varietyName, wordsById } from "../data.ts";
import { hanziGroups, variantHanzi, type HanziPair } from "../hanzi-years.ts";
import { dialectChip, esc } from "../html.ts";
import { pinyinSpan } from "../pinyin.ts";
import { hanziHref, provisionalHref, unicodeHref, variantsHref } from "../route.ts";
import { charHref } from "../sounds.ts";
import { app, chip, levelBadge, loadForPage, wordLink } from "../ui.ts";
import { showView } from "../views.ts";
import { codeHtml } from "./changes.ts";
import { FIELD_NAME } from "./errata.ts";
import { loadChars } from "./sounds.ts";

const loadHanzi = cachedOnce(() => fetchData<HanziYear[]>("hanzi.json"));
const loadUnicode = cachedOnce(() => fetchData<UnicodeFix[]>("unicode.json"));

const TABS: [string, string, () => string, string][] = [
  ["years", "歷年用字", () => hanziHref(), "各年度的詞把哪個字換成哪個字，所有年度一起看"],
  ["provisional", "暫用字", provisionalHref, "詞表的備註說是暫用字的字，和用到它的詞"],
  ["variants", "異寫", variantsHref, "詞表在詞目後的（）裡並列、讀音相同的另一種寫法"],
  ["unicode", "Unicode 修正", unicodeHref, "原始檔的造字、相容漢字、注音符號和形近字改成哪個 Unicode 漢字"],
];
/** Heading of the 用字 pages, with their tabs. */
const hanziHead = (tab: "years" | "provisional" | "variants" | "unicode") => `<h1>用字</h1>
    <nav class="page-tabs" aria-label="用字">${TABS.map(([t, label, href, title]) => chip(href(), label, t === tab, title)).join("")}</nav>`;

/** A table with a column for an edition, oldest first, whose numbers show a card (setupCard). */
const yearsTable = (corner: string, years: number[], body: string, cls = "") =>
  `<table class="hanzi-years${cls}"><thead><tr><th scope="col">${corner}</th>${years.map((y) => `<th scope="col">${editionLabel(y).replace("・", "・<wbr>")}</th>`).join("")}</tr></thead>${body}</table>`;
const countButton = (i: number, n: number, label: string, before = "", cls = "") =>
  `<button type="button" class="cnt${cls}" data-i="${i}" aria-haspopup="dialog" aria-label="${esc(label)}" title="${esc(label)}">${before}${n}</button>`;
const cardHtml = (label: string) => `<div class="word-card hanzi-words" popover tabindex="-1" autofocus role="dialog" aria-label="${label}"></div>`;
const dialectsHtml = (ds: number[]) => (ds.length === idx.dialects.length ? "各腔" : ds.map((d) => esc(dialectName(d))).join("、"));

/** Space between a number and its card, and the card and the window's edges (px). */
const GAP = 6;

/** A hanzi, linked to its 單字 page when the latest lists write it. */
const hanziLink = (c: string) => (hanziChanges().inUse.has(c) ? `<a href="${charHref(c)}">${esc(c)}</a>` : esc(c));

/** The card of one number: the words of a change, as written before and by that year, with their dialects. */
function wordsCard([y, old, now, words]: HanziYear): string {
  const word = ([id, was, is, ds]: HanziYear[3][number]) =>
    `<li>${esc(was)}<span class="arrow">→</span>${wordLink(id, is)}<span class="ds">${dialectsHtml(ds)}</span></li>`;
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
    return countButton(shown.push(r) - 1, words.length, label, p.both ? `<span class="to">${esc(now)}</span>` : "");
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
      ${hanziHead("years")}
      ${only}
      ${
        body
          ? `<p class="status">數字是那一年度改字的詞數，點選列出。⇄ 是兩個方向都改過，數字前是改成的字。</p>
      ${yearsTable("用字", years, body)}`
          : `<p class="status">沒有更改用字。</p>`
      }
      ${cardHtml("改字的詞")}
    </article>`;
  setupCard((i) => wordsCard(shown[i]!));
  await showView();
}

/** UnicodeFix's kinds shown with the character itself: 注音符號 for hanzi, and hanzi that look the same, which this site leaves as the files have them. */
const BOPOMOFO = 2;
const LOOKALIKE = 3;
const charOf = (code: string) => String.fromCodePoint(parseInt(code.slice(2), 16));
const fixName = (kind: number, bySource: boolean) => (bySource ? "原檔改正" : kind === LOOKALIKE ? "原檔未改" : "本站修正");

/** The card of one number: the entries of an edition that have the character in its files, or (`bySource`) its files have it right by now. */
function fixCard([kind, code, to, reason]: UnicodeFix, y: number, entries: UnicodeEntry[], bySource: boolean): string {
  const entry = ([id, headword, level, code, fields, ds, n]: UnicodeEntry) =>
    `<li>${codeHtml(level, code)}${wordLink(id, headword)}<span class="ds">${[...new Set(fields.map((f) => esc(FIELD_NAME[f] ?? f)))].join("、")}・${dialectsHtml(ds)}${n > 1 ? `・${n} 字` : ""}</span></li>`;
  const from = kind >= BOPOMOFO ? `${charOf(code)} ${code}` : code;
  const why = bySource ? `前一版的原檔是 ${from}，這一版的原檔${to ? `自己改成「${esc(to)}」` : "自己刪掉了"}。` : esc(reason);
  return `<p class="nt">${editionLabel(y)} 年度　${fixName(kind, bySource)}　${from}<span class="arrow">→</span>${to ? `${esc(to)} ${codePoint(to)}` : "刪除"}　${charCount(entries)} 字，${entries.length} 詞條</p>${
    why ? `<p class="why">${why}</p>` : ""
  }<ul>${entries.map(entry).join("")}</ul>`;
}

/**
 * Unicode 修正: a row for a character of the source files, those now the same hanzi together; 造字,
 * compatibility ideographs, 注音符號, then hanzi that look the same. A filled number: characters the edition's own files put right; one in a
 * dashed frame: those still in its files, which this site put right, but for the last.
 */
export async function renderUnicode() {
  document.title = "Unicode 修正｜植碘 ciidien";
  const rows = await loadForPage(loadUnicode, "Unicode 修正");
  if (!rows) return;
  const years = idx.editions.map((e) => e.at(-1)!);
  const shown: Parameters<typeof fixCard>[] = [];
  const number = (r: UnicodeFix, y: number, entries: UnicodeEntry[], bySource: boolean) => {
    if (!entries.length) return "";
    const n = charCount(entries);
    const label = `${editionLabel(y)} 年度 ${r[1]} → ${r[2] || "刪除"}，${fixName(r[0], bySource)} ${n} 字`;
    return countButton(shown.push([r, y, entries, bySource]) - 1, n, label, "", bySource ? "" : " by-site");
  };
  const row = (r: UnicodeFix) => {
    const [kind, from, to, , ys] = r;
    const cell = (y: number) => {
      const [, ours = [], theirs = []] = ys.find((x) => x[0] === y) ?? [];
      return number(r, y, ours, false) + number(r, y, theirs, true);
    };
    return `<tr><th scope="row">${kind >= BOPOMOFO ? charOf(from) : ""}<code>${from}</code><span class="arrow">→</span>${to ? hanziLink(to) : `<span class="gone">刪除</span>`}</th>${years.map((y) => `<td>${cell(y)}</td>`).join("")}</tr>`;
  };
  const table = (kind: number, corner: string) => {
    const groups = new Map<string, UnicodeFix[]>();
    for (const r of rows) if (r[0] === kind) pushTo(groups, r[2], r);
    return yearsTable(corner, years, [...groups.values()].map((g) => `<tbody>${g.map(row).join("")}</tbody>`).join(""), " unicode");
  };
  app().innerHTML = `
    <article class="lists hanzi-page">
      ${hanziHead("unicode")}
      <p class="status">原始檔裡不是一般 Unicode 漢字的字元，或是選錯碼位的字，改成了哪個字。數字是字數，同一個字元在原始檔裡出現幾次就算幾字（各腔的詞表分開算），點選列出詞條。</p>
      <ul class="fix-legend">
        <li><span class="cnt by-site">12</span><span><b>本站修正</b>：那一年度的原檔還是這個字元，本站換成漢字</span></li>
        <li><span class="cnt">12</span><span><b>原檔改正</b>：前一版還是這個字元，那一年度的原檔自己改好了</span></li>
      </ul>
      <h2>造字</h2>
      <p class="note">造字用的是 Unicode 的私用區，碼位代表什麼字由各人電腦裡的字型決定，沒有那套字型就顯示成空白或別的字。本站對照其他年度、其他腔的同一詞條，改成 Unicode 已經收錄的漢字；「刪除」是詞目或例句多出的造字。</p>
      ${table(0, "造字")}
      <h2>相容漢字</h2>
      <p class="note">相容漢字是為了和舊編碼互相轉換而重複收錄的字，字形和一般的漢字相同，碼位不同，不改會搜尋不到。</p>
      ${table(1, "相容漢字")}
      <h2>注音符號</h2>
      <p class="note">該寫漢字的地方，原始檔用了字形相近的注音符號，本站改成漢字。</p>
      ${table(BOPOMOFO, "注音符號")}
      <h2>形近字</h2>
      <p class="note">字形幾乎相同、其實是兩個字，原始檔選錯了碼位。除了勘誤表列出的，這一類本站照原檔保留：虛線框是那一年度的原檔還沒改的字數。</p>
      ${table(LOOKALIKE, "形近字")}
      ${cardHtml("修正的詞條")}
    </article>`;
  setupCard((i) => fixCard(...shown[i]!));
  await showView();
}

/**
 * 暫用字: the hanzi the latest lists' 備註 say are only for the time being, each with the words it is said
 * of, and how those dialects read it there.
 */
export async function renderProvisional() {
  document.title = "暫用字｜植碘 ciidien";
  const chars = await loadForPage(loadChars, "暫用字");
  if (!chars) return;
  const rows = [...hanziNotes.values()].flat().filter(([, text]) => !text);
  /** 「四縣 hiuˊ」 for each dialect, all it reads in the word; of a local variety's word, with the variety (饒平 卓蘭・平鎮 panˇ). */
  const readings = (c: string, id: number, ds: number[]) =>
    ds
      .map((d) => {
        const mine = (chars[c] ?? []).filter(([x, , , ids]) => x === d && ids.includes(id));
        const base = mine.filter(([, v]) => !v);
        const rs = new Set((base.length ? base : mine).map(([, , r]) => r));
        const places = base.length ? [] : [...new Set(mine.map(([, v]) => varietyName(d, v)))];
        return `<span class="pr">${dialectChip(dialectName(d) + places.join("・"))}${[...rs].map((r) => pinyinSpan(r, idx.dialects[d]!.id, places[0])).join("、")}</span>`;
      })
      .join("");
  const word = (c: string, [id, ds]: SiteHanziNote[2][number]) => {
    const w = wordsById.get(id);
    if (!w) return "";
    return `<li><p>${wordLink(id, w[1])}${levelsIn(w, new Set()).map(levelBadge).join("")}<span class="gl">${esc(glossOf(w))}</span></p><p class="prs">${readings(c, id, ds)}</p></li>`;
  };
  const words = new Set(rows.flatMap(([, , ws]) => ws.map(([id]) => id)));
  app().innerHTML = `
    <article class="lists hanzi-page">
      ${hanziHead("provisional")}
      <p class="status">${idx.year} 年度詞表的備註標為「暫用字」的字，共 ${rows.length} 字、${words.size} 詞。只有在列出的詞裡是暫用字，拼音是那個字在詞裡的讀音，腔是備註這樣說的詞表。</p>
      <ul class="prov-list">${rows.map(([c, , ws]) => `<li><span class="bc">${hanziLink(c)}</span><ul>${ws.map((x) => word(c, x)).join("")}</ul></li>`).join("")}</ul>
    </article>`;
  await showView();
}

/**
 * 異寫: the variant writings of the latest lists (SiteIndex.variants), by the hanzi they have instead
 * (否（歹）: 否勢（歹勢）, 否性地（歹性地）…), the most words first; each word with its level, gloss and the
 * dialects writing it so, read as the word.
 */
export async function renderVariants() {
  document.title = "異寫｜植碘 ciidien";
  /** "word ID|variant" → dialects */
  const byWord = new Map<string, number[]>();
  for (const [, d, , id, hanzi] of idx.variants ?? []) {
    const ds = byWord.get(`${id}|${hanzi}`) ?? [];
    if (!ds.includes(d)) ds.push(d);
    byWord.set(`${id}|${hanzi}`, ds);
  }
  /** "from|to" → [word, variant, dialects] */
  const groups = new Map<string, [number, string, number[]][]>();
  for (const [key, ds] of byWord) {
    const [id, hanzi] = [Number(key.slice(0, key.indexOf("|"))), key.slice(key.indexOf("|") + 1)];
    const w = wordsById.get(id);
    if (w) pushTo(groups, variantHanzi(w[1], hanzi).join("|"), [id, hanzi, ds.sort((a, b) => a - b)]);
  }
  const sorted = [...groups].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));
  const readings = (id: number, ds: number[]) =>
    ds.map((d) => `<span class="pr">${dialectChip(dialectName(d))}${pinyinSpan(readingIn(wordsById.get(id)!, d), idx.dialects[d]!.id)}</span>`).join("");
  const word = ([id, hanzi, ds]: [number, string, number[]]) => {
    const w = wordsById.get(id)!;
    return `<li><p>${wordLink(id, w[1])}<span class="var-hz">（${esc(hanzi)}）</span>${levelsIn(w, new Set()).map(levelBadge).join("")}<span class="gl">${esc(glossOf(w))}</span></p><p class="prs">${readings(id, ds)}</p></li>`;
  };
  const head = (key: string) => {
    const [from, to] = key.split("|") as [string, string];
    const link = (cs: string) => [...cs].map(hanziLink).join("");
    return `<span class="bc">${link(from)}<span class="var-of">（${link(to)}）</span></span>`;
  };
  const words = [...groups.values()].reduce((n, g) => n + g.length, 0);
  app().innerHTML = `
    <article class="lists hanzi-page">
      ${hanziHead("variants")}
      <p class="status">${idx.year} 年度詞表在詞目後的（）裡並列、原表沒有另外標音的寫法，讀音和詞目相同，例如「否性地（歹性地）」。本站算同一個詞的另一種寫法（異寫），不另立詞條；搜尋異寫找得到那個詞，文章分析也認得。共 ${groups.size} 組字、${words} 詞，依換的字分組。</p>
      <ul class="prov-list variant-list">${sorted.map(([key, ws]) => `<li>${head(key)}<ul>${ws.map(word).join("")}</ul></li>`).join("")}</ul>
    </article>`;
  await showView();
}

/** A number pressed shows its card (`html` of its data-i) under it, or over it when there is more room; pressed again, or anything else, closes it. */
function setupCard(html: (i: number) => string) {
  const card = app().querySelector<HTMLElement>(".hanzi-words")!;
  const page = app().querySelector<HTMLElement>(".hanzi-page")!;
  let at: HTMLElement | undefined;
  /** The number whose card the press itself closed: the click after it does not open it again. */
  let closed: HTMLElement | undefined;
  page.addEventListener("pointerdown", () => (closed = card.matches(":popover-open") ? at : undefined), true);
  page.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLElement>("button[data-i]");
    if (!b) return;
    const again = b === closed || (b === at && card.matches(":popover-open"));
    closed = undefined;
    if (card.matches(":popover-open")) card.hidePopover();
    if (again) return;
    at = b;
    card.innerHTML = html(Number(b.dataset.i));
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
    page.querySelector(".cnt.open")?.classList.remove("open");
    if (open) at?.classList.add("open");
    // The card stays where it opened: it goes when the page moves under it.
    if (open) window.addEventListener("scroll", hide, { once: true });
    else window.removeEventListener("scroll", hide);
  });
  const hide = () => card.isConnected && card.matches(":popover-open") && card.hidePopover();
}
