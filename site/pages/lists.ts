/** The 詞表 pages: the overview of a year's lists (/lists) and one list (/list/…). */
import { getOr } from "../../src/collections.ts";
import { categoryName, type DialectId } from "../../src/model.ts";
import type { DetailEntry, IndexWord } from "../../src/site-data.ts";
import {
  certified,
  changeYears,
  chunkOf,
  dialectName,
  dialectsOf,
  entriesFor,
  homographsIn,
  posIn,
  homographGloss,
  homographRows,
  DOWNLOAD_PAGE,
  editionLabel,
  editionSnapshots,
  extraWords,
  headwordOf,
  idx,
  annotationOf,
  latestLists,
  LEVEL_SHORT,
  levelName,
  listBase,
  listSynonyms,
  listWordings,
  listYear,
  listYears,
  loadChunk,
  loadPastLists,
  publishedLevels,
  readingIn,
  SUPPLEMENT_NAME,
  UNLEVELED_NAME,
  UNLEVELED_TITLE,
  varietyName,
  wordsByConcept,
  wordsById,
  conceptNotes,
  hanziOfId,
  relatedByConcept,
  type ListRow,
  type YearListsData,
  dialectId,
} from "../data.ts";
import { clipsOf, exampleReadings, playButton, recordingsOf, type Clip } from "../audio.ts";
import { examplesHtml, placeReading, type ExampleRow } from "../examples.ts";
import { BASE, esc, wordHref } from "../html.ts";
import { quotedExamples } from "../meanings.ts";
import { changesHref, errataHref, learnHref, listHref, listsHref } from "../route.ts";
import { SUPPLEMENT, UNLEVELED } from "../search.ts";
import { annotationHtml, app, chip, foldCard, levelChip, infoTip, levelGroup, loadForPage, pinyinHtml, placeClass, placeColumns, placeChips, placeHeads, relatedChip, SEP, showStatus, wordLink } from "../ui.ts";
import { plainForPrint, rubySyllable } from "../pinyin.ts";
import { hanziLength, pinyinAlternatives } from "../../src/notation.ts";
import { showView } from "../views.ts";
import { paginate, unpaginate } from "../paginate.ts";
import contractionsTsv from "../../data/mapping/contractions.tsv?raw";

/**
 * Year chips, newest first, an edition named by its years (113・114): one group of joined
 * buttons, in one row, so the numbers only.
 */
const yearChips = (current: number, href: (y: number) => string, years: number[]) =>
  `<nav class="chips years" aria-label="年度"><div class="chip-group year-group"><div class="cg-btns">${[...years]
    .sort((a, b) => b - a)
    .map((y) => chip(href(y), editionLabel(y), y === current, `${editionLabel(y)} 年度`))
    .join("")}</div></div></nav>`;

/** The 詞表 pages of a year, one tab each: 總覽, 異動紀錄 and 勘誤表. */
type ListsTab = "lists" | "changes" | "errata";
const LISTS_TABS: [ListsTab, string, string][] = [
  ["lists", "總覽", "各級各腔詞表的詞條數"],
  ["changes", "異動紀錄", "和前一次公布的詞表相比，新增、刪除、改列和修改的詞條"],
  ["errata", "勘誤表", "整理原始檔時對錯字、缺漏、分類、詞性和造字所做的更正"],
];
const tabHref = (t: ListsTab, y: number) => (t === "lists" ? listsHref(y) : t === "changes" ? changesHref(y) : errataHref(y));
const tabYears = (t: ListsTab) => (t === "lists" ? listYears() : t === "errata" ? idx.errataYears : changeYears());

/**
 * Heading of the 詞表 pages: the tabs, a year's (one the year has not is greyed out), and the
 * years of the tab now shown, linking to `yearHref` (the same filters kept).
 */
export function listsHead(tab: ListsTab, y: number, yearHref: (y: number) => string = (x) => tabHref(tab, x)): string {
  const tabs = LISTS_TABS.map(([t, label, title]) =>
    t === tab || tabYears(t).includes(y)
      ? chip(tabHref(t, y), label, t === tab, title)
      : `<span aria-disabled="true" title="${editionLabel(y)} 年度沒有${esc(label)}">${esc(label)}</span>`,
  ).join("");
  return `<h1>各級各腔詞表</h1>
    <nav class="page-tabs" aria-label="詞表">${tabs}</nav>
    ${yearChips(y, yearHref, tabYears(tab))}`;
}

interface ListsMatrix {
  year: number;
  /** entries per level and column; undefined = the level's lists were not published that year */
  count: (number[] | undefined)[];
  /** concepts per level */
  concepts: number[];
  sources: [number, number, string, string][];
  /** words without a level per dialect, and in all (latest year only) */
  unleveled?: { perDialect: number[]; words: number };
}

/** A source file and its sheet; a list published only as PDF (110 初級) has none. */
const sourceName = (file: string, sheet: string) => (sheet ? `${file}（${sheet}）` : file);

/**
 * What an edition published, when not every level in one year: （110 年度公布初級、中級、中高級，111
 * 年度公布高級詞表） or （這一年只公布高級詞表）; with the lists some dialect has none of (107: 沒有詔安初級).
 */
function publishedNote(y: number, published: number[]): string {
  const names = (ls: number[]) => ls.map((l) => esc(idx.levels[l] ?? "")).join("、");
  const snaps = y === idx.year ? [] : editionSnapshots(y);
  if (snaps.length > 1) return `（${snaps.map(([x, ls]) => `${x} 年度公布${names(ls)}`).join("，")}詞表）`;
  const missing = snaps.flatMap(([, , ms]) => ms ?? []).map(([l, d]) => esc(`${idx.dialects[d]?.name ?? ""}${idx.levels[l] ?? ""}`));
  const without = missing.length ? `，沒有${missing.join("、")}` : "";
  return published.length < idx.levels.length || without ? `（這一年只公布${names(published)}詞表${without}）` : "";
}

/**
 * Overview of a year: entries of every (level, dialect) list, and the words without a level.
 * Dialects with local varieties (四縣, 饒平) get a column each: the base one counts the whole list,
 * the others the entries where the variety's wording differs from the base; each links to the
 * variety's whole list.
 */
function listsHtml(m: ListsMatrix): string {
  const columns = placeColumns();
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const source = (l: number, d: number) =>
    m.sources
      .filter(([sd, sl]) => sd === d && sl === l)
      .map(([, , f, sh]) => sourceName(f, sh))
      .join("\n");
  const cell = (n: number, href: string, title = "", cls = "") =>
    n
      ? `<td${cls ? ` class="${cls}"` : ""}><a href="${href}"${title ? ` title="${esc(title)}"` : ""}>${n}</a></td>`
      : `<td class="none${cls ? ` ${cls}` : ""}">—</td>`;
  /** Tooltip of a variety's cell: what the number counts, then the source file. */
  const varietyTitle = (d: number, v: number, l: number) => `${differsFrom(d, v)}的詞條數；點選列出這些詞條\n${source(l, d)}`;
  const levelRows = idx.levels.map((name, l) => {
    const row = m.count[l];
    return `<tr${row ? "" : ` class="unpublished"`}><th scope="row">${esc(name)}</th>${columns
      .map(([d, v], k) =>
        // A variety with none of its own (美濃 高級): 0, not 「—」 (no such list).
        row && v && !row[k]
          ? `<td class="${placeClass(v)}" title="${esc(varietyTitle(d, v, l))}">0</td>`
          : cell(row?.[k] ?? 0, listHref(l, d, v, m.year), v ? varietyTitle(d, v, l) : source(l, d), placeClass(v)),
      )
      .join("")}<td class="grp${row ? "" : " none"}">${row ? m.concepts[l] : "—"}</td></tr>`;
  });
  const totals = columns.map((_, k) => sum(m.count.map((r) => r?.[k] ?? 0)));
  const [head1, head2] = placeHeads((d, v) => `${differsFrom(d, v)}的詞條數`);
  const unleveledRow = m.unleveled
    ? `<tr class="unleveled"><th scope="row" title="${esc(UNLEVELED_TITLE)}">${UNLEVELED_NAME}</th>${idx.dialects
        .map((_, d) => {
          const span = idx.varieties[d]?.length ?? 1;
          const n = m.unleveled!.perDialect[d]!;
          const attrs = `${span > 1 ? ` colspan="${span}"` : ""} class="grp${n ? "" : " none"}"`;
          return n ? `<td${attrs}><a href="${listHref(UNLEVELED, d)}">${n}</a></td>` : `<td${attrs}>—</td>`;
        })
        .join("")}<td class="grp" title="未分級的詞數（各腔共有的詞算一個）">${m.unleveled.words}</td></tr>`
    : "";
  const varietyNote = Object.entries(idx.varieties)
    .map(([d, vs]) => `${esc(dialectName(Number(d)))}分${vs.map((x) => esc(x.name)).join("、")}`)
    .join("，");
  const latest = m.year === idx.year;
  const published = publishedLevels(m.year);
  return `
    <article class="lists">
      ${listsHead("lists", m.year)}
      <div class="matrix-wrap"><table class="matrix">
        <colgroup><col class="lv">${columns.map(([, v]) => `<col class="${placeClass(v)}">`).join("")}<col class="grp"></colgroup>
        <thead><tr><th rowspan="2"></th>${head1}<th scope="col" rowspan="2" class="grp" title="同級別同編號為一個詞義">詞義</th></tr>
          <tr>${head2}</tr></thead>
        <tbody>${levelRows.join("")}
          <tr class="total"><th scope="row">合計</th>${totals.map((n, k) => `<td class="${placeClass(columns[k]![1])}">${n}</td>`).join("")}<td class="grp">${sum(
            m.concepts,
          )}</td></tr>
          ${unleveledRow}
        </tbody>
      </table></div>
      <p class="status">${editionLabel(m.year)} 年度客語能力認證基本詞彙${publishedNote(m.year, published)}。數字是各腔詞表的詞條數，點選可列出整份詞表；「—」表示沒有這份詞表。「詞義」是同級別同編號的詞義數。${infoTip(
        `<p>${varietyNote}。第一欄是整份詞表的詞條數，其他地方的數字是用字和前面各地方都不同的詞條數（【】裡的地方說法，美濃沒有標示的沿用六堆；美濃和六堆、苗栗比，平鎮和卓蘭、新竹比，和其中一個相同的不算），點選列出這些詞條；各地方的完整詞表在<a href="${BASE}learn">學習</a>頁。</p>${
          m.unleveled
            ? `<p>${UNLEVELED_NAME}：${esc(UNLEVELED_TITLE)}。這些說法和主詞漢字不同，另立為詞，但不在認證詞彙表上，所以沒有級別。${esc(SUPPLEMENT_NAME)}的詞（例句用到、詞表沒有收）也算在內。各腔的數字是該腔有這個說法的詞數，同一個詞可能多腔共有。</p>`
            : ""
        }`,
        "詞表數字的說明",
      )}</p>
      ${latest ? "" : `<p class="status">舊年度詞表的詞連到 ${idx.year} 年度的詞條頁；${idx.year} 年度已不在詞表上的詞沒有連結。</p>`}
      <details class="sources">
        <summary>原始檔案（${m.sources.length} 份）</summary>
        <table>
          <thead><tr><th>級別</th><th>腔</th><th>檔案（工作表）</th></tr></thead>
          <tbody>${m.sources
            .map(([d, l, f, sh]) => `<tr><td>${esc(idx.levels[l] ?? "?")}</td><td>${esc(dialectName(d))}</td><td>${esc(sourceName(f, sh))}</td></tr>`)
            .join("")}</tbody>
        </table>
        <p>原始檔案下載：<a href="${DOWNLOAD_PAGE}">哈客網路學院</a></p>
      </details>
    </article>`;
}

/** A year's lists for the page now shown; undefined (with a message) when missing or the page has changed. */
async function listsFor(y: number): Promise<YearListsData | undefined> {
  if (y === idx.year) return latestLists();
  if (!publishedLevels(y).length) {
    showStatus(`沒有 ${editionLabel(y)} 年度的詞表。<a href="${BASE}lists">看 ${idx.year} 年度詞表</a>`);
    return undefined;
  }
  return loadForPage(() => loadPastLists(y), "詞表");
}

/** Words without a level per dialect, and in all. */
function unleveledCounts(): ListsMatrix["unleveled"] {
  const perDialect = new Array<number>(idx.dialects.length).fill(0);
  let words = 0;
  for (const w of idx.words) {
    if (certified(w)) continue;
    words++;
    for (const d of dialectsOf(w)) perDialect[d]!++;
  }
  // The site's own words (本站補充) count too: on no list either.
  for (const [, , ds] of extraWords.values()) {
    words++;
    for (const d of ds) perDialect[d]!++;
  }
  return { perDialect, words };
}

/**
 * Overview of a year. A variety's column counts the entries whose wordings (its fallback's included)
 * differ from the base headword's: 六堆「鴨胲仔」 for 苗栗「電球仔」. As on the 客委會 sheet, an entry
 * with only a local variety's wording (四縣「【賭拗蠻】」) counts in the base column.
 */
export async function renderLists(y: number) {
  const latest = y === idx.year;
  document.title = `${latest ? "" : `${editionLabel(y)} 年度`}各級各腔詞表｜植碘 ciidien`;
  const p = await listsFor(y);
  if (!p) return;
  const columns = placeColumns();
  const published = publishedLevels(y);
  const count = idx.levels.map((_, l) => (published.includes(l) ? new Array<number>(columns.length).fill(0) : undefined));
  const concepts = new Array<number>(idx.levels.length).fill(0);
  p.concepts.forEach(([l], ci) => {
    concepts[l]!++;
    columns.forEach(([d, v], k) => {
      if (!p.byEntry.has(`${ci}|${d}`)) return;
      if (!v || placeOwn(p, ci, d, v)) count[l]![k]!++;
    });
  });
  app().innerHTML = listsHtml({ year: y, count, concepts, sources: p.sources, unleveled: latest ? unleveledCounts() : undefined });
  await showView();
}

/** What place v of dialect d says for entry `ci`: its wordings (its fallback's: 美濃 without its own has 六堆's), else the base headword. */
function placeSays(p: YearListsData, ci: number, d: number, v: number): Set<string> {
  const rows = v ? listWordings(p, ci, d, v) : undefined;
  return new Set(rows ? rows.map((r) => r[3]) : [listBase(p, ci, d)?.[3] ?? ""]);
}

/**
 * Whether local variety v (> 0) of dialect d words entry `ci` otherwise than every place before it
 * (美濃: 六堆 and 苗栗; 平鎮: 卓蘭 and 新竹): 六堆「鴨胲仔」 for 苗栗「電球仔」; not 美濃 saying as
 * 六堆, nor 平鎮 as 卓蘭 (「卓蘭、平鎮」).
 */
function placeOwn(p: YearListsData, ci: number, d: number, v: number): boolean {
  const mine = placeSays(p, ci, d, v);
  for (let k = 0; k < v; k++) {
    const theirs = placeSays(p, ci, d, k);
    if (theirs.size === mine.size && [...mine].every((h) => theirs.has(h))) return false;
  }
  return true;
}

/** The places before local variety v, the nearest first: 「六堆、苗栗」 for 美濃. */
const placesBefore = (d: number, v: number) =>
  Array.from({ length: v }, (_, k) => varietyName(d, v - 1 - k)).join("、");

/** What a local variety's list counts: 「用字和苗栗不同」, 「用字和六堆、苗栗都不同」. */
const differsFrom = (d: number, v: number) => `用字和${placesBefore(d, v)}${v > 1 ? "都" : ""}不同`;

/**
 * The headwords of entry `ci` on the list of (d, v): the variety's wordings, else the base headword;
 * none when it is not on that list. An entry with only a variety's wording (四縣「【賭拗蠻】」) is on
 * that variety's list alone.
 */
export function listHeads(p: YearListsData, ci: number, d: number, v: number): ListRow[] {
  const base = listBase(p, ci, d);
  return (v ? listWordings(p, ci, d, v) : undefined) ?? (base ? [base] : []);
}

/** An entry's key among the learning records (site/learn-log.ts): 「115:0:5-1」, year, level and code. */
export const entryKey = (year: number, level: number, code: string) => `${year}:${level}:${code}`;

/** Chips and heading of a list page; `sections` are its category groups. */
function listPageHtml(year: number, level: number, d: number, v: number, n: number, sections: string[]): string {
  const title = `${levelName(level)}・${dialectName(d)}${v ? `（${varietyName(d, v)}）` : ""}`;
  document.title = `${year === idx.year ? "" : `${listYear(year, level)} 年度`}${title}詞表｜植碘 ciidien`;
  const latest = year === idx.year;
  // Another year: the same list when that year published it, else that year's overview.
  const sameList = (y: number) => (level !== UNLEVELED && publishedLevels(y).includes(level) ? listHref(level, d, v, y) : y === idx.year ? listHref(level, d, v) : listsHref(y));
  // One row: a dialect with local varieties is a group of their buttons, named under it
  // (四縣：苗栗 六堆 美濃); the unleveled words have no variety lists.
  const places =
    level === UNLEVELED
      ? `<nav class="chips" aria-label="腔">${idx.dialects.map((x, i) => chip(listHref(level, i, 0, year), x.name, i === d)).join("")}</nav>`
      : placeChips(
          (i, k) => listHref(level, i, k, year),
          (i, k) => i === d && k === v,
        );
  return `
    <article class="lists">
      <a class="back" href="${listsHref(year)}">← ${latest ? "" : `${editionLabel(year)} 年度`}各級各腔詞表</a>
      <h1>${esc(title)}</h1>
      ${yearChips(year, sameList, listYears())}
      ${places}
      <div class="lv-bar">
        <nav class="chips small lv-row" aria-label="級別">${levelGroup(publishedLevels(year).map((l) => chip(listHref(l, d, v, year), LEVEL_SHORT[l]!, l === level, idx.levels[l])))}${latest ? chip(listHref(UNLEVELED, d), UNLEVELED_NAME, level === UNLEVELED, UNLEVELED_TITLE) : ""}</nav>
        ${sections.length ? `<div class="bar-tools">${printButton(d, level === UNLEVELED ? `${title}（非認證詞彙）` : `${listYear(year, level)} 年度 ${title}詞表`, level)}</div>` : ""}
      </div>
      <p class="status">${level === UNLEVELED ? `${n} 個詞，不是客語能力認證詞彙（出自 ${year} 年度詞表的詞義說明、地方說法和例句）` : `${listYear(year, level)} 年度・${n} ${v ? `個${esc(differsFrom(d, v))}的詞條` : "個詞條"}`}${
        v && latest ? `；${esc(varietyName(d, v))}的完整詞表在<a href="${learnHref(d, v, level, "words")}">學習</a>頁` : ""
      }${latest ? "" : `。詞連到 ${idx.year} 年度的詞條頁；沒有連結的詞 ${idx.year} 年度已不在詞表上`}</p>
      ${printNote(level === UNLEVELED)}
      ${sections.join("") || `<p class="status">${v && level !== UNLEVELED ? `沒有${esc(differsFrom(d, v))}的詞條。` : "沒有這份詞表。"}</p>`}
    </article>`;
}

/** Groups list rows by category heading, in order: each a folded card with its count. */
function categorySections() {
  const sections: string[] = [];
  let heading = "";
  let rows: string[] = [];
  const flush = () => {
    if (rows.length) sections.push(foldCard(heading, rows.length, `<ol class="wordlist">${rows.join("")}</ol>`));
    rows = [];
  };
  return {
    add(h: string, row: string) {
      if (h !== heading || !rows.length) {
        flush();
        heading = h;
      }
      rows.push(row);
    },
    done: () => (flush(), sections),
  };
}

/**
 * A dialect's words without a level, grouped by the level of the concept they come from; the site's own words the
 * dialect's examples use (本站補充) last, with the others of the same meaning it uses; what they are only in the chip's
 * title, not on every row.
 */
function renderUnleveledList(d: number) {
  const out = categorySections();
  let n = 0;
  // Words are in concept order already.
  for (const w of idx.words) {
    if (certified(w) || !dialectsOf(w).includes(d)) continue;
    const ci = w[2];
    const [, code, , gloss] = idx.concepts[ci]!;
    const p = readingIn(w, d);
    const head = headwordOf(ci, d) ?? (wordsByConcept.get(ci) ?? []).find(certified);
    const ofText = head ? `「${esc(head[1])}」的其他說法` : "";
    const of = head ? `<span class="of">「<a href="${wordHref(head[0], d)}">${esc(head[1])}</a>」的其他說法</span>` : "";
    const mentioned = !p && w[6]?.includes(d);
    const rd = p ? pinyinHtml(p, d) : mentioned ? `<span class="fp none hw-note">見於詞義說明</span>` : pinyinHtml("", d);
    // Where it is from: after the word on the screen, under the gloss on paper (paperNotes).
    const from = [mentioned ? "見於詞義說明" : "", ofText].filter(Boolean).join("，");
    out.add(
      `出自${idx.levels[idx.concepts[ci]![0]] ?? "?"}詞義`,
      `<li><span class="code">${esc(code)}</span><div class="hwline"><a class="hw" href="${wordHref(w[0], d)}">${esc(w[1])}</a>${rd}<span class="hw-note">${of}</span></div><span class="gl">${esc(gloss)}</span>${paperNotes([], from ? [from] : [])}</li>`,
    );
    n++;
  }
  for (const [id, hanzi, ds, same = []] of extraWords.values()) {
    if (!ds.includes(d)) continue;
    // Its other wordings (extra-words.tsv `same`, those the dialect's examples use too): in （） beside it, as a list's
    // entry has its own (屁（屁卵）), on paper too, as the word page's 各腔對照 has them under 其他說法.
    const others = same.flatMap((x) => {
      const o = extraWords.get(x);
      return o?.[2].includes(d) ? [`<a class="hw syn" href="${wordHref(x, d)}">${esc(o[1])}</a>`] : [];
    });
    out.add(
      SUPPLEMENT_NAME,
      `<li><span class="code"></span><div class="hwline"><a class="hw" href="${wordHref(id, d)}">${esc(hanzi)}</a>${
        others.length ? `<span class="syns" title="${esc(SAME_TITLE)}">（${others.join(SEP)}）</span>` : ""
      }${levelChip(SUPPLEMENT)}</div></li>`,
    );
    n++;
  }
  app().innerHTML = listPageHtml(idx.year, UNLEVELED, d, 0, n, out.done());
  void showView();
}

/**
 * Chip of a wording on local variety v's list that is not the base headword (六堆「鴨胲仔」): the
 * varieties it is marked for (bits as in VarietyRow), said when v has it from its fallback (美濃
 * without a wording of its own has 六堆's).
 */
function localChip(d: number, v: number, bits: number): string {
  const vs = idx.varieties[d] ?? [];
  const names = vs.filter((_, k) => k && bits & (1 << k)).map((x) => x.name);
  const own = Boolean(bits & (1 << v));
  const title = own ? `${names.join("、")}的說法，和${varietyName(d, 0)}不同` : `${varietyName(d, v)}沒有標示，沿用${names.join("、")}的說法`;
  return `<span class="variety" title="${esc(title)}">${esc(names.join("・"))}</span>`;
}

/**
 * One (level, dialect) word list of a year in code order, by category; or a dialect's words
 * without a level (latest year). A local variety's list (`v` > 0) has its own wordings and readings
 * where 【】 gives them. Words of an earlier year link to the latest word they continue as.
 */
export async function renderList(year: number, level: number, d: number, v: number) {
  const latest = year === idx.year;
  if (level === UNLEVELED || v >= (idx.varieties[d] ?? []).length) v = 0;
  if (d >= idx.dialects.length || !((latest && level === UNLEVELED) || publishedLevels(year).includes(level))) {
    showStatus(latest ? `找不到這份詞表。<a href="${BASE}lists">看全部詞表</a>` : `沒有這份詞表。<a href="${listsHref(year)}">看 ${editionLabel(year)} 年度詞表</a>`);
    return;
  }
  if (level === UNLEVELED) return renderUnleveledList(d);
  const p = await listsFor(year);
  if (!p) return;
  // A local variety's list: what it words otherwise only (its whole list is on the 學習 page).
  const { sections, n } = listItems(p, level, d, v, { only: v > 0 });
  app().innerHTML = listPageHtml(year, level, d, v, n, sections);
  if (!latest) return showView();
  await showListView(d);
}

/** Options of listItems. */
interface ListOptions {
  /** a local variety's own entries only (placeOwn) */
  only?: boolean;
  /** HTML under an entry's ▶ (the 學習 page's), by its key (entryKey) */
  extra?: (key: string) => string;
  /** how often an entry was listened to, shown in its ▶ (the 學習 page) */
  heard?: (key: string) => number;
  /**
   * how many of the dialect's examples use each word (data.ts loadUses): the entries by that, most
   * first, in bands (USE_BANDS) instead of categories; the counts not shown (the 學習 page)
   */
  uses?: Map<number, number>;
  /** the categories (categoryName) in this order, those not in it after; code order within each (the 學習 page) */
  categoryOrder?: readonly string[];
  /** only these entries (entryKey), as rows (`items`) rather than folded categories (the 學習 page's 今日詞彙) */
  pick?: Set<string>;
}

/** The bands of the entries by examples using them: [fewest examples, heading]. */
const USE_BANDS: [number, string][] = [
  [20, "例句用到 20 句以上"],
  [10, "例句用到 10–19 句"],
  [5, "例句用到 5–9 句"],
  [3, "例句用到 3–4 句"],
  [2, "例句用到 2 句"],
  [1, "例句用到 1 句"],
  [0, "例句沒有用到"],
];
const useBand = (n: number) => USE_BANDS.find(([min]) => n >= min)![1];

/**
 * The entries of a (level, dialect, variety) list of `p`'s year in code order, folded by category:
 * a local variety's (`v` > 0) with its own wordings and readings where 【】 gives them. Each row
 * carries its key (data-k: entryKey).
 */
export function listItems(p: YearListsData, level: number, d: number, v: number, { only = false, extra, heard, uses, categoryOrder, pick }: ListOptions = {},
): { sections: string[]; n: number; items: { key: string; html: string }[] } {
  const year = p.year;
  const latest = year === idx.year;
  const out = categorySections();
  /** [heading, row, examples using it, key] of each entry, in code order */
  const rows: [string, string, number, string][] = [];
  let n = 0;
  p.concepts.forEach(([l, code, cat, conceptGloss], ci) => {
    if (l !== level || (only && !placeOwn(p, ci, d, v)) || (pick && !pick.has(entryKey(year, l, code)))) return;
    const base = listBase(p, ci, d);
    const local = v ? listWordings(p, ci, d, v) : undefined;
    const heads = listHeads(p, ci, d, v);
    if (!heads.length) return;
    /** `html`: what it shows, other than its hanzi (the ruby). */
    const word = (h: string, id: number, cls = "hw", html?: string) => {
      const now = wordsById.get(id);
      // The latest list's 「否性地（歹性地）」: the variant writing (異寫) links to the word.
      const tip = now && now[1] !== h ? ` title="${latest ? `「${esc(now[1])}」的異寫` : `${idx.year} 年度寫作「${esc(now[1])}」`}"` : "";
      return now ? wordLink(id, h, cls, tip, d, html) : wordLink(undefined, h, `${cls} gone`, ` title="${idx.year} 年度已不在詞表上"`, undefined, html);
    };
    // Wordings in （） beside the headword (屁（屁卵）) or the local variety's wordings (【跌撇（毋見撇）】),
    // as the list writes them.
    const syns = listSynonyms(p, ci, d, v);
    // A variant writing (異寫) is the word of a headword beside it, read the same: no reading of its own, as the list has it.
    const headIds = new Set(heads.map((r) => r[5]));
    const place = local ? varietyName(d, v) : "";
    /** The site's notes on the readings of the headword line, each after its wording; on paper under the gloss instead (paperNotes). */
    const annotated: string[] = [];
    /** A wording with its reading after it; on paper, the reading over each hanzi where it has a syllable for each. */
    const read = (h: string, id: number, pinyin: string, cls = "hw", chip = "") => {
      // The site's note on the reading (the latest lists' only): after the reading on the screen.
      const note = latest ? annotationHtml(d, place, h, pinyin) : "";
      const said = latest ? annotationOf(d, place, h, pinyin) : undefined;
      if (said) annotated.push(`<span class="annot">${esc(h)}：${esc(said)}</span>`);
      const plain = `${word(h, id, cls)}${chip}${pinyinHtml(pinyin, d, place)}`;
      const ruby = rubyHtml(h, pinyin, d, place);
      return ruby ? `<span class="hw-plain">${plain}${note}</span><span class="hw-ruby">${word(h, id, cls, ruby)}${chip}${note}</span>` : plain + note;
    };
    const synHtml = syns.length
      ? `<span class="syns">（${syns.map(([, , , h, pinyin, id]) => (headIds.has(id) ? word(h, id, "hw syn variant") : read(h, id, pinyin, "hw syn"))).join(SEP)}）</span>`
      : "";
    const hw =
      heads
        .map(([, , bits, h, pinyin, id]) =>
          // A wording of the local varieties, not the base list's headword: whose it is.
          read(h, id, pinyin, "hw", local && h !== base?.[3] ? localChip(d, v, bits) : ""),
        )
        .join(SEP) + synHtml;
    const listed = [...heads, ...syns];
    const others = otherPlacesHtml(p, ci, d, v, new Set(listed.map((r) => r[3])));
    // The latest year's examples, and a button reading the entry through, filled in when the category
    // is unfolded (fillExamples).
    const reads = heads.map((r) => `${r[3]}\u0001${r[4]}`).join("\u0002");
    const ex = latest
      ? `<div class="lex" data-ci="${ci}" data-hw="${esc(listed.map((r) => r[3]).join("|"))}" data-ids="${listed.map((r) => r[5]).join(",")}" data-reads="${esc(reads)}"${
          v ? ` data-place="${esc(varietyName(d, v))}"` : ""
        }${varietyName(d, v) ? ` data-at="${esc(varietyName(d, v))}"` : ""}></div>`
      : "";
    const key = entryKey(year, l, code);
    // Examples using the entry: those using the word of it most of them do (for the order only, not shown).
    const used = uses ? Math.max(0, ...listed.map((r) => uses.get(r[5]) ?? 0)) : 0;
    // The latest list's related words (相關詞) the dialect's gloss names, after the gloss.
    const related = latest ? (relatedByConcept.get(ci) ?? []).filter(([x]) => x === d).map(([, id]) => id) : [];
    const relatedHtml = related.length
      ? `<span class="rel-words">${relatedChip()}${related.map((id) => `<a href="${BASE}w/${id}">${esc(hanziOfId(id) ?? "")}</a>`).join("、")}</span>`
      : "";
    // The latest list's notes under the dialect's meaning (歇後語, 相反詞為「…」), small and grey.
    const notes = latest ? (conceptNotes.get(`${ci}|${d}`) ?? []) : [];
    const notesHtml = paperNotes(notes.map(esc), annotated);
    // A dialect whose headword is a site's homograph (槓 of 詔安, only 「兩槓𣛮」's; 詔安 無成 沒有成功): its meaning.
    const own = latest && heads.length === 1 && homographRows(heads[0]![5], ci) ? wordsById.get(heads[0]![5]) : undefined;
    const gloss = own ? homographGloss(own, ci) : conceptGloss;
    // The latest list's parts of speech of a meaning, at the right end of its line: on paper only.
    const posHtml = (w?: IndexWord) => {
      const ps = latest ? posIn(ci, d, w) : [];
      return ps.length ? `<span class="ps">${ps.map((x) => `<span>${esc(x)}</span>`).join("")}</span>` : "";
    };
    const glHtml = `<span class="gl"><span class="gt">${esc(gloss)}</span>${relatedHtml}${posHtml(own)}</span>`;
    // The site's homographs split from the entry (打胎 稻麥含苞): the entry's row lists its meanings, numbered, each with its
    // examples (data-w: whose, entriesFor); a meaning's number links to its word, with the reading where it is another (材 caiˇ).
    // ▶ reads the whole entry through, as the source has it.
    const splits = latest ? homographsIn(ci, d, heads.map((r) => ({ hanzi: r[3], id: r[5] }))) : [];
    const main = splits.length ? heads.find((r) => r[3] === splits[0]![1]) : undefined;
    let body = `${glHtml}${notesHtml}${ex}`;
    if (main) {
      const at = `${v ? ` data-place="${esc(varietyName(d, v))}"` : ""}${varietyName(d, v) ? ` data-at="${esc(varietyName(d, v))}"` : ""}`;
      // A homograph keeps only the dialect's base reading: one read as the base headword is, in a local variety's
      // list, read as that variety reads the headword (平鎮 條 tiauˋ, not 四縣-style tiau); one of its own (材 caiˇ) as it is.
      const mainBase = base?.[3] === main[3] ? base[4] : readingIn(wordsById.get(main[5])!, d);
      const readingHere = (w: IndexWord) => {
        const r = readingIn(w, d);
        return v && r === mainBase ? main[4] : r;
      };
      const senses: [IndexWord, string, string][] = [[wordsById.get(main[5])!, main[4], gloss], ...splits.map((w): [IndexWord, string, string] => [w, readingHere(w), homographGloss(w, ci)])];
      const allReads = [...new Set([...heads, ...syns].map((r) => `${r[3]}\u0001${r[4]}`).concat(splits.map((w) => `${w[1]}\u0001${readingHere(w)}`)))].join("\u0002");
      const html = senses
        .map(([w, pinyin, g], i) => {
          const n = `<a class="sn" href="${wordHref(w[0], d)}" title="${esc(`${w[1]}（${g}）的詞條`)}">${i + 1}</a>`;
          const rd = pinyin === main[4] ? "" : pinyinHtml(pinyin, d, place);
          const reads = i ? "" : ` data-reads="${esc(allReads)}" data-all="1"`;
          return `<div class="sense"><span class="gl">${n}${rd}<span class="gt">${esc(g)}</span>${i ? "" : relatedHtml}${posHtml(i ? w : undefined)}</span><div class="lex" data-ci="${ci}" data-hw="${esc(w[1])}" data-ids="${w[0]}" data-w="${w[0]}"${reads}${at}></div></div>`;
        })
        .join("");
      body = `<div class="senses">${html}</div>${notesHtml}`;
    }
    rows.push([
      uses ? "" : categoryName(p.categories[cat] ?? "") || "未分類",
      `<li data-k="${esc(key)}"${heard ? ` data-heard="${heard(key)}"` : ""}><span class="code">${esc(code)}${latest ? `<span class="lplay"></span>` : ""}${extra?.(key) ?? ""}</span><div class="hwline">${hw}${others}</div>${body}</li>`,
      used,
      key,
    ]);
    n++;
  });
  if (pick) return { sections: [], n, items: rows.map(([, html, , key]) => ({ key, html })) };
  // By examples using them, most first (code order among the same), in bands.
  if (uses) rows.sort((a, b) => b[2] - a[2]);
  else if (categoryOrder) {
    const at = (h: string) => (categoryOrder.includes(h) ? categoryOrder.indexOf(h) : categoryOrder.length);
    rows.sort((a, b) => at(a[0]) - at(b[0]));
  }
  for (const [heading, row, used] of rows) out.add(uses ? useBand(used) : heading, row);
  return { sections: out.done(), n, items: [] };
}

/** Where the site's own words' synonyms are from (extra-words.tsv `same`). */
const SAME_TITLE = "其他說法：原資料沒有，本站整理，例句裡這幾個本站補充的詞意思相同（例如附近仔、附近）";

/**
 * The small grey line under a list row's gloss: the list's notes (歇後語, 相反詞為「…」), then what is said beside the
 * headword on the screen (`paper`: the site's notes on readings, where an unleveled word is from), on paper only: the
 * headword's tinted band has the words alone.
 */
function paperNotes(notes: string[], paper: string[]): string {
  if (!notes.length && !paper.length) return "";
  const html = [...notes, ...paper.map((x) => `<span class="pn">${x}</span>`)].join("　");
  return `<span class="gn${notes.length ? "" : " paper-only"}">${html}</span>`;
}

const PRINTER = `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M7 9V3.5h10V9M7 17.5H4.5V9h15v8.5H17M7 14h10v6.5H7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" /></svg>`;

/**
 * The words read as a contraction (合音, data/mapping/contractions.tsv) → the hanzi read as one syllable: those its note quotes
 * (「合滑」合音為 guad), else the whole word (幾下 gia).
 */
const CONTRACTED = new Map(
  contractionsTsv
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => {
      const [hanzi, note = ""] = l.split("\t") as [string, string?];
      return [hanzi, /^「([^」]+)」合音/.exec(note)?.[1] ?? hanzi] as const;
    }),
);

/**
 * The ruby of a wording read `pinyin` (its first form), a syllable over each hanzi; 「…」 (「…兜」 …deuˊ, 「緊…緊…」)
 * as it is, over nothing. Undefined where the syllables are not one for each hanzi.
 */
function rubyHtml(hanzi: string, pinyin: string, d: number, place: string): string | undefined {
  if (!pinyin) return undefined;
  const chars = [...hanzi];
  const first = pinyinAlternatives(pinyin.replace(/\s*…\s*/g, " … ").trim(), chars.length)[0] ?? "";
  const syllables = first.split(/\s+/).filter(Boolean);
  const han = chars.filter((c) => c !== "…");
  // A contraction (合音): its syllable over the hanzi read as one (「幾下」 gia, 「第一」 of 「第一尾」 tid).
  const merged = CONTRACTED.get(hanzi);
  if (merged && syllables.length === chars.length - [...merged].length + 1) {
    const at = hanzi.indexOf(merged);
    const before = [...hanzi.slice(0, at)].length;
    const rt = (i: number) => rubySyllable(syllables[i]!, dialectId(d) as DialectId, place);
    return [...[...hanzi.slice(0, at)].map((c, i) => `<ruby>${esc(c)}<rt>${rt(i)}</rt></ruby>`), `<ruby class="merged">${esc(merged)}<rt>${rt(before)}</rt></ruby>`, ...[...hanzi.slice(at + merged.length)].map((c, i) => `<ruby>${esc(c)}<rt>${rt(before + 1 + i)}</rt></ruby>`)].join("");
  }
  if (syllables.length !== chars.length || hanziLength(han.join("")) !== han.length || chars.some((c, i) => (c === "…") !== (syllables[i] === "…"))) return undefined;
  return chars.map((c, i) => (c === "…" ? "…" : `<ruby>${esc(c)}<rt>${rubySyllable(syllables[i]!, dialectId(d) as DialectId, place)}</rt></ruby>`)).join("");
}

/** 列印: an icon button printing the list on the page, of dialect `d`, whole (setupPrint), `title` atop each sheet, in level `lv`'s colour. */
export const printButton = (d: number, title: string, lv?: number) =>
  `<button type="button" class="print-list" data-d="${d}"${lv === undefined ? "" : ` data-lv="${lv}"`} data-print-title="${esc(title)}" title="列印這份詞表（或存成 PDF）：按下後才載入例句、排成列印的版面，請稍候" aria-label="列印這份詞表">${PRINTER}</button>`;

/**
 * On paper only, under a list page's count: where it is from, the site's version, when it was printed, the address.
 * 未分級 (`unleveled`) is not certified vocabulary: what it is instead.
 */
export const printNote = (unleveled = false) =>
  `<p class="print-note">${
    unleveled ? `不是客語能力認證詞彙：${esc(UNLEVELED_TITLE)}，和本站補充的詞` : "客家委員會客語能力認證基本詞彙"
  }，植碘 ciidien 整理 v${esc(__APP_VERSION__)}・${new Date().toLocaleDateString("zh-TW")} 列印・${esc(location.host + BASE)}</p>`;

/** The page's title on paper: its 列印 button's (year, level, place: 「115 年度 基礎級・四縣（苗栗）詞表」), else the document's. */
const printTitle = () => app().querySelector<HTMLElement>("[data-print-title]")?.dataset.printTitle ?? document.title.replace(/｜植碘 ciidien$/, "");

/**
 * A level's sheets in its colour, as its badge (.badge.lv0…4 in site/style.css): the ink (headings,
 * bands, the title and number in the margins), its soft ground, a word's band, the lines in the
 * margins and by the examples, the dashes between examples; 未分級 (UNLEVELED) in greys, as its dashed grey badge. Others in
 * the site's green (site/style.css @media print).
 */
const PAPER: Record<string, [ink: string, soft: string, band: string, rule: string, dash: string]> = {
  "0": ["#1b4f72", "#e6f2fb", "#eef5fb", "#9dbfd9", "#c9dbe8"],
  "1": ["#1e5e2a", "#e8f5e9", "#eef6ef", "#9fc9a6", "#c9dfcc"],
  "2": ["#6b4e00", "#fff6dc", "#fdf7e6", "#d9c27f", "#e8dcb5"],
  "3": ["#7a3a0c", "#fdebdc", "#fdf1e8", "#ddb08e", "#ecd2bf"],
  "4": ["#6d1f4d", "#f6e3ef", "#f9eef5", "#d3a3c1", "#e8cddd"],
  [UNLEVELED]: ["#474c52", "#eceef0", "#f2f3f5", "#b3b8be", "#d5d9dd"],
};

/** The style giving each printed sheet the page's title, and a level's list its colour (site/style.css @page has the rest). */
function sheetTitle() {
  let style = document.getElementById("print-title");
  if (!style) document.head.append((style = Object.assign(document.createElement("style"), { id: "print-title" })));
  const paper = PAPER[app().querySelector<HTMLElement>(".print-list")?.dataset.lv ?? ""];
  const colour = paper
    ? `@media print { :root { --accent: ${paper[0]}; --accent-soft: ${paper[1]}; --p-band: ${paper[2]}; --p-rule: ${paper[3]}; --p-dash: ${paper[4]}; } }
      @page { @top-left { color: ${paper[0]}; border-bottom-color: ${paper[3]}; } @top-center { border-bottom-color: ${paper[3]}; } @top-right { border-bottom-color: ${paper[3]}; } @bottom-center { color: ${paper[0]}; } }`
    : "";
  style.textContent = `@page { @top-left { content: ${JSON.stringify(printTitle())}; } }${colour}`;
}

/**
 * Printing: each sheet with the page's title atop it (and its number below, site/style.css). A list
 * page (the 詞表 and 學習 pages) with every category unfolded while it prints, as it was after;
 * 列印 (printButton) loads the latest year's examples of them all first. Once, at start-up.
 */
export function setupPrint() {
  let folded: HTMLDetailsElement[] = [];
  const unfold = () => {
    folded = [...app().querySelectorAll<HTMLDetailsElement>("details.fold-card:not([open])")];
    folded.forEach((x) => (x.open = true));
  };
  // Phones may fire afterprint while their print preview is still being made from the page:
  // the categories stay unfolded there.
  const refold = matchMedia("(pointer: fine)").matches;
  // While it prints the document is titled as the sheets, the name a PDF is saved under by default
  // (the 學習 page's own title has no level).
  let shownTitle: string | undefined;
  let paperTitle = "";
  // (not where another page has titled it meanwhile)
  const titleBack = () => {
    if (shownTitle !== undefined && document.title === paperTitle) document.title = shownTitle;
    shownTitle = undefined;
  };
  window.addEventListener("beforeprint", () => {
    sheetTitle();
    printToc();
    if (app().querySelector(".print-list")) {
      shownTitle ??= document.title;
      document.title = paperTitle = printTitle();
    }
    plainForPrint(true);
    if (!folded.length && app().querySelector(".print-list")) unfold();
  });
  window.addEventListener("afterprint", () => {
    if (refold) folded.forEach((x) => (x.open = false));
    folded = [];
    // The 連讀變調 and the title back as they were; on phones at the next touch, once the preview is surely made.
    if (!refold) {
      document.addEventListener(
        "pointerdown",
        () => {
          plainForPrint(false);
          titleBack();
        },
        { once: true },
      );
      return;
    }
    plainForPrint(false);
    titleBack();
    app().querySelectorAll(".wordlist.print-prep").forEach((x) => x.classList.remove("print-prep"));
    unpaginate(app());
    // The examples filled for paper (no links): filled again as the page has them at the next unfolding.
    app().querySelectorAll<HTMLElement>(".lex[data-plain]").forEach((x) => {
      delete x.dataset.plain;
      delete x.dataset.done;
      x.textContent = "";
    });
  });
  document.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button.print-list");
    if (!b) return;
    // The iPhone's and iPad's apps from the home screen cannot print, nor in-app browsers: the page
    // opened in Safari with ?print, ready to print (printReady). A new window (window.open) of a home
    // screen app's page stays in the app.
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone;
    if (standalone || IN_APP.test(navigator.userAgent)) {
      const url = new URL(location.href);
      url.searchParams.set("print", "1");
      void navigator.clipboard?.writeText(url.href).catch(() => undefined);
      const help = standalone
        ? "主畫面的 App 不能列印。這頁的網址已複製，請到 Safari 貼上網址開啟，再按列印。"
        : "這個 App 內建的瀏覽器不能列印。請先「用瀏覽器開啟」這一頁（Safari、Chrome 等），再按列印。";
      if (!isIos()) {
        alert(help);
        return;
      }
      // iOS 17 and later open x-safari-https: links in Safari; where Safari has not come up (the page
      // still in view a moment later), how to go on.
      location.href = `x-safari-${url.href}`;
      setTimeout(() => document.visibilityState === "visible" && alert(help), 1500);
      return;
    }
    // Ready (the examples loaded on an earlier tap): print now, within this tap.
    if (b.classList.contains("ready")) {
      b.classList.remove("ready");
      b.title = b.dataset.title ?? "";
      window.print();
      return;
    }
    prepare(b, false);
  });
  // Loading the examples a moment: the button says so. The rows out of view are not laid out on
  // the screen meanwhile (.print-prep, style.css): the thousands of them unfolded and filled took
  // seconds of layout before the print's own. Then printing, or (opened to print, or after a long
  // load on a phone) the button asking for a tap.
  const prepare = (b: HTMLButtonElement, opened: boolean) => {
    b.disabled = true;
    b.classList.add("busy");
    app().querySelectorAll(".wordlist").forEach((x) => x.classList.add("print-prep"));
    unfold();
    const started = performance.now();
    void fillExamples(app(), Number(b.dataset.d), true)
      .then(() => {
        printToc();
        return paginate(app(), printTitle());
      })
      .catch(() => unpaginate(app()))
      .finally(() => {
        b.disabled = false;
        b.classList.remove("busy");
        // Phone browsers print only from a tap, and a tap counts for a moment only.
        if (opened || (!refold && performance.now() - started > TAP_LASTS)) {
          b.dataset.title = b.title;
          b.title = "例句載入好了，再按一次列印";
          b.classList.add("ready");
        } else {
          window.print();
        }
      });
  };
  printReady = () => {
    const b = app().querySelector<HTMLButtonElement>("button.print-list");
    if (b) prepare(b, true);
  };
}

/**
 * 目錄 on paper, above the categories of a list page: each category linked to it (a link in the PDF too), its sheet
 * where 列印 laid the sheets out (site/paginate.ts). Once a page.
 */
function printToc() {
  const cards = [...app().querySelectorAll<HTMLDetailsElement>("details.fold-card:has(> ol.wordlist)")];
  if (cards.length < 2 || app().querySelector(".print-toc")) return;
  const items = cards.map((card, k) => {
    card.id ||= `cat-${k + 1}`;
    const name = card.querySelector("summary h2")?.textContent ?? "";
    return `<li><a href="#${card.id}" data-card="${k}"><span class="toc-name">${esc(name)}</span><span class="toc-page"></span></a></li>`;
  });
  cards[0]!.insertAdjacentHTML("beforebegin", `<div class="print-toc"><h2>目錄</h2><ol>${items.join("")}</ol></div>`);
}

/** A list page opened with ?print (from an app on the home screen): its examples loaded, 列印 asking for a tap. */
let printReady: (() => void) | undefined;

/** In-app browsers (LINE, Facebook, Instagram, WeChat, Android WebViews), which cannot print. */
const IN_APP = /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger|; wv\)/;
/** iPhones and iPads (an iPad as a Mac with a touch screen). */
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** How long a tap lets a page print afterwards, a little under the shortest browser's (ms). */
const TAP_LASTS = 800;

/**
 * A list page of the latest year drawn: the examples and ▶ of a category filled in when it is
 * unfolded; coming back, those of the categories unfolded again first, so the scroll lands right.
 */
export async function showListView(d: number) {
  app()
    .querySelectorAll<HTMLDetailsElement>("details.fold-card")
    .forEach((det) => det.addEventListener("toggle", () => det.open && void fillExamples(det, d)));
  await showView((opened) => Promise.all(opened.map((det) => fillExamples(det, d))));
  const u = new URL(location.href);
  if (u.searchParams.has("print")) {
    u.searchParams.delete("print");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    printReady?.();
  }
}

/**
 * What the dialect's other places write for an entry of place v's list, right of its headword (on
 * 苗栗's, 六堆「鴨胲仔」): each other variety's wordings (its fallback's, else the base headword)
 * whose hanzi are not shown already, the same ones together; no readings.
 */
function otherPlacesHtml(p: YearListsData, ci: number, d: number, v: number, shown: Set<string>): string {
  const vs = idx.varieties[d];
  if (!vs) return "";
  const base = listBase(p, ci, d);
  const said = new Map<string, { tags: string[]; id: number }>();
  vs.forEach((x, k) => {
    if (k === v) return;
    for (const [, , , h, , id] of (k ? listWordings(p, ci, d, k) : undefined) ?? (base ? [base] : [])) {
      if (shown.has(h)) continue;
      const g = getOr(said, h, () => ({ tags: [] as string[], id }));
      if (!g.tags.includes(x.name)) g.tags.push(x.name);
    }
  });
  if (!said.size) return "";
  return `<span class="others">${[...said]
    .map(([h, { tags, id }]) => {
      const word = wordsById.has(id) ? `<a href="${wordHref(id, d)}">${esc(h)}</a>` : esc(h);
      return `<span class="other"><span class="variety">${esc(tags.join("・"))}</span>${word}</span>`;
    })
    .join("")}</span>`;
}

/**
 * A list entry read through: the readings of its wordings on the list (`wordings` [hanzi, pinyin]),
 * then each example as read for `place` (a local variety's name; none = the dialect's first place:
 * 四縣 苗栗, 饒平 新竹; examples.ts placeReading). [clips, name of its ▶], undefined without clips.
 */
function entryPlay(ci: number, e: DetailEntry, wordings: [string, string][], place?: string): [Clip[], string] | undefined {
  const recs = recordingsOf([[ci, e]]);
  const words = [...new Set(wordings.flatMap(([h, p]) => clipsOf(recs, h, p)))];
  const examples = e[3].flatMap(([text, , , splits], i) => (e[9] && !e[9].includes(i) ? [] : placeReading(text, e[0], splits, exampleReadings(ci, e, i), place)?.[1] ?? []));
  const clips = [...words, ...examples];
  if (!clips.length) return undefined;
  const what = words.length && examples.length ? "詞彙和例句" : words.length ? "詞彙" : "例句";
  return [clips, `播放${what}${place ? `（${place}）` : ""}`];
}

/**
 * The examples (with translations) of dialect d's entries in an unfolded category of a list, split into words;
 * `plain`, for paper, without links (examplesHtml), the slots marked data-plain.
 */
export async function fillExamples(root: HTMLElement, d: number, plain = false) {
  const slots = [...root.querySelectorAll<HTMLElement>(".lex[data-ci]:not([data-done])")];
  if (!slots.length) return;
  slots.forEach((x) => {
    x.dataset.done = "1";
    if (plain) x.dataset.plain = "1";
  });
  let chunks: Map<number, Awaited<ReturnType<typeof loadChunk>>>;
  try {
    const ns = [...new Set(slots.map((x) => chunkOf(Number(x.dataset.ci))))];
    chunks = new Map(await Promise.all(ns.map(async (n) => [n, await loadChunk(n)] as const)));
  } catch {
    // Tried again on the next unfolding.
    slots.forEach((x) => {
      delete x.dataset.done;
      delete x.dataset.plain;
    });
    return;
  }
  for (const x of slots) {
    const ci = Number(x.dataset.ci);
    const found = chunks.get(chunkOf(ci))?.[ci % idx.chunkSize]?.find((e) => e[0] === d);
    // As the list's place reads them (the others' wordings on the words' cards), without a ▶ each:
    // the entry's own reads them through.
    // A row of an entry the site splits a homograph from (data-w): that word's examples only (entriesFor).
    const w = x.dataset.w ? wordsById.get(Number(x.dataset.w)) : undefined;
    const entry = w && found ? entriesFor(w, ci, [found])[0] : found;
    const shown = (entry?.[3] ?? []).flatMap((_, i) => (entry![9] && !entry![9].includes(i) ? [] : [i]));
    const own = shown.map((i): ExampleRow => {
      const y = entry![3][i]!;
      return [y[0], y[1], y[2], undefined, y[3]];
    });
    // Where its first example is in the entry, for the order of the meanings (orderSenses).
    if (w) x.dataset.first = shown.length ? String(shown[0]) : "";
    const examples: ExampleRow[] = entry ? [...own, ...quotedExamples(entry)] : [];
    // Split into words, the entry's headwords marked.
    const hanzi = (x.dataset.hw ?? "").split("|").filter(Boolean);
    const ids = (x.dataset.ids ?? "").split(",").map(Number).filter(Boolean);
    x.innerHTML = examples.length ? examplesHtml(examples, d, hanzi, ids, "list-ex", "", x.dataset.at, plain) : "";
    // The entry read through: its wordings on this list, then its examples.
    // A meaning of an entry split into homographs: the first reads the whole entry (data-all), the others none.
    const slot = x.dataset.reads === undefined ? null : x.closest("li")?.querySelector<HTMLElement>(".lplay");
    if (slot && entry) {
      const reads = (x.dataset.reads ?? "").split("\u0002").filter(Boolean).map((r) => r.split("\u0001") as [string, string]);
      const play = entryPlay(ci, x.dataset.all ? found! : entry, reads, x.dataset.place);
      // On the 學習 page, how often it was listened to in it.
      const heard = Number(x.closest<HTMLElement>("li")?.dataset.heard ?? 0);
      slot.innerHTML = play ? playButton(...play, "", heard ? String(heard) : "") : "";
    }
  }
  for (const box of new Set(slots.flatMap((x) => x.closest<HTMLElement>(".senses") ?? []))) orderSenses(box);
}

/**
 * The meanings of an entry split into homographs in the order of their examples in the entry, as ▶ reads them (見人: 不管什麼人
 * first, its example the entry's first); those without examples stay where they are. Numbered again.
 */
function orderSenses(box: HTMLElement) {
  const senses = [...box.querySelectorAll<HTMLElement>(":scope > .sense")];
  const firstOf = (x: HTMLElement) => x.querySelector<HTMLElement>(".lex")?.dataset.first ?? "";
  const withExamples = senses.filter((x) => firstOf(x) !== "").sort((a, b) => Number(firstOf(a)) - Number(firstOf(b)));
  let k = 0;
  const order = senses.map((x) => (firstOf(x) === "" ? x : withExamples[k++]!));
  if (order.every((x, i) => x === senses[i])) return;
  // The related words: on the first line.
  const related = box.querySelector(".gl .rel-words");
  order.forEach((x, i) => {
    box.append(x);
    const n = x.querySelector(".sn");
    if (n) n.textContent = String(i + 1);
  });
  const gl = order[0]!.querySelector(".gl");
  if (related) gl?.insertBefore(related, gl.querySelector(":scope > .ps"));
}
