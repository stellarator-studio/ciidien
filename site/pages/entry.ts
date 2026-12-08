/** The entry page of a word (/w/<id>). */
import { getOr, pushTo } from "../../src/collections.ts";
import { categoryName } from "../../src/model.ts";
import type { DetailEntry, ExtraWord, IndexWord, SiteExample, PackedHistoryStep, SiteForm } from "../../src/site-data.ts";
import { addReadings, splitAlso } from "../also.ts";
import {
  certified,
  conceptDetail,
  conceptsOf,
  conceptWord,
  dialectName,
  dialectsOf,
  extraWords,
  glossOf,
  headwordOf,
  historyContext,
  idx,
  latestLists,
  levelsIn,
  loadExamples,
  listedIn,
  listWordings,
  loadHistory,
  oldHanzi,
  posOfWord,
  roleIn,
  synonymHeads,
  varietyHeads,
  varietyName,
  wordsByConcept,
  wordsByHanzi,
  wordsById,
} from "../data.ts";
import { matchRanges } from "../example-search.ts";
import { examplesHtml, examplesUsing, type ExampleRow, type ExampleUse } from "../examples.ts";
import { expandSteps, historyHtml, placeLabel, versionOf, versionsHtml, type HistoryInput, type Version } from "../history.ts";
import { BASE, dialectChip, esc, linesHtml, wordHref } from "../html.ts";
import { byMeaning, wordsDiffer } from "../meanings.ts";
import { addRecent, selectedDialects } from "../prefs.ts";
import { app, baseVariety, levelBadge, levelChip, loadForPage, oldHanziItem, pinyinHtml, posBadge, selectTab, SEP, shownTags, showStatus, varietyTag, wordLink } from "../ui.ts";
import { SUPPLEMENT, UNLEVELED } from "../search.ts";
import { timelineHtml } from "../timeline.ts";
import { showView } from "../views.ts";
import { clipsOf, exampleClip, playButton, RECORDINGS_SHOWN, recordingsOf, type Recordings } from "../audio.ts";
import { drawInBatches, exampleHitHtml } from "./search.ts";
import { charLinks } from "./sounds.ts";
import { here, navigate } from "../route.ts";
import { entryBar } from "../share.ts";

/**
 * A concept's entries and their earlier versions for 異動紀錄 (site/history.ts), the same on the
 * entry page and the 異動紀錄 page. With the concept's details the record says what changed in each
 * field; without (`dialects` only, to sort the 異動紀錄 page) it names the fields.
 */
function historyInput(ci: number, packed: PackedHistoryStep[][], entries: DetailEntry[] | number[], word?: HistoryInput["word"]): HistoryInput {
  const [level, code, cat] = idx.concepts[ci]!;
  const detail = entries.length > 0 && typeof entries[0] !== "number";
  return {
    level,
    code,
    detail,
    word,
    entries: entries.map((e, j) => {
      const version: Version =
        typeof e === "number"
          ? { d: e, raw: [headwordOf(ci, e)?.[1] ?? "", ""], gloss: "", examples: [], pos: [], note: "" }
          : { ...versionOf(e), category: idx.categories[cat] ?? "" };
      return { version, steps: expandSteps(packed[j] ?? [], { level, code, raw: version.raw }) };
    }),
  };
}

/** 「詞」 linked to the word's page, in 「」. */
const quotedLink = (x: IndexWord) => `「<a href="${BASE}w/${x[0]}">${esc(x[1])}</a>」`;

/** Forms of several entries, each once, in first-seen order. */
function mergeForms(lists: SiteForm[][]): SiteForm[] {
  const seen = new Set<string>();
  return lists.flat().filter((f) => {
    const k = f.join("\u0001");
    return !seen.has(k) && !!seen.add(k);
  });
}

/**
 * The other wordings of a dialect's entries under 各腔對照 (synonyms, a local variety's own
 * wording, the headword where the word is only another wording), each once: linked to its own page,
 * or with its reading when it has none; tagged with the varieties using it unless the dialect's base
 * does. `mains`: whether the base's main forms count (not where they are the word's, under another
 * hanzi it folds in).
 */
function wordingsHtml(cis: number[], d: number, forms: SiteForm[], wordHanzi: string, mains = true, recs?: Recordings): string {
  const base = baseVariety(d, forms);
  const ws = new Map<string, { f: SiteForm; tags: Set<string>; plain: boolean }>();
  for (const f of forms) {
    if (f[0] === wordHanzi || (!mains && !f[2] && !f[3])) continue;
    const x = getOr(ws, f[0], () => ({ f, tags: new Set<string>(), plain: false }));
    const v = f[2] || base;
    if (v) x.tags.add(v);
    else x.plain = true;
  }
  // Wordings of the same varieties together, the tags once (饒平「[新竹][平鎮] 洩藥仔・打藥仔」).
  const groups = new Map<string, { tags: string[]; forms: SiteForm[] }>();
  for (const { f, tags, plain } of ws.values()) {
    const t = plain ? [] : shownTags(d, [...tags]);
    getOr(groups, t.join("\u0001"), () => ({ tags: t, forms: [] as SiteForm[] })).forms.push(f);
  }
  const items = [...groups.values()].flatMap(({ tags, forms: fs }) =>
    fs.map((f, i) => {
      const own = conceptWord(cis, f[0]);
      const body = `${wordLink(own?.[0], f[0], "fh")}${own ? "" : ` ${readingHtml(f, d, recs)}`}`;
      // The tags stay on one line with the group's first wording.
      return `${i ? "" : tags.map(varietyTag).join("")}${body}`;
    }),
  );
  // The separator inside the wording before it, so a line never starts with it.
  return items.map((x, i) => `<span class="form">${x}${i < items.length - 1 ? SEP : ""}</span>`).join("");
}

/**
 * The hanzi dialect `d` wrote word `x` with before (更改用字), among its other wordings: 「[舊用字] 濞水
 * 115 年度」, the year linked to the 歷年用字 of a hanzi that changed. Searching them finds the word.
 */
function oldWordingsHtml(x: IndexWord, d: number): string {
  const now = [...x[1]];
  return (oldHanzi.get(x[0]) ?? [])
    .filter(([, , ds]) => ds.includes(d))
    .map(([, hanzi, ds, years]) => {
      const c = now.find((y, i) => y !== [...hanzi][i])!;
      return `<span class="form old">${oldHanziItem(hanzi, years[ds.indexOf(d)]!, c)}</span>`;
    })
    .join("");
}

/** Two lists of wordings (wordingsHtml) as one. */
const joinWordings = (a: string, b: string) => (a && b ? `${a.replace(/<\/span>$/, `${SEP}</span>`)}${b}` : a || b);

/** A form's reading, with a ▶ playing it from the 客委會 recordings `recs` when they have it. */
function readingHtml(f: SiteForm, d: number, recs?: Recordings, variety = f[2]): string {
  return `${pinyinHtml(f[1], d, variety)}${playButton(clipsOf(recs, f[0], f[1]), `播放「${f[0]}」${f[1]}`)}`;
}

/** A line under the readings playing recordings that read several readings at once, not split. */
const wholeLine = (recs?: Recordings) =>
  RECORDINGS_SHOWN && recs?.whole.length ? `${playButton(recs.whole, "播放錄音（依序念全部讀音）", "whole")}<span class="whole-note">錄音依序念全部讀音</span>` : "";

/** One row of 各腔對照: the dialect, the word's readings (發音), the other wordings (其他說法). */
const readingRow = (d: number, lines: string[], wordings: string) =>
  `<li data-d="${d}"><span class="dn">${esc(dialectName(d))}</span><div class="rdcol">${lines
    .map((l, i) => `<div class="${i ? "sub" : "mainrd"}">${l}</div>`)
    .join("")}</div><div class="wdcol">${wordings}</div></li>`;

/**
 * Readings of the word in one dialect, one line per group of varieties reading it alike (the
 * dialect's base first: 饒平 新竹 tagged once varieties show), and the dialect's other wordings
 * beside them, its earlier hanzi last; `more`: forms of its other entries with the same meaning (咬:
 * 四縣 囓 too).
 */
function dialectRows(cis: number[], d: number, forms: SiteForm[], rawPinyin: string, x: IndexWord, recs?: Recordings, more: SiteForm[] = []): string {
  const wordHanzi = x[1];
  const base = baseVariety(d, forms);
  // The base's readings: its main forms (another hanzi only for a variant the word folds in) and
  // any synonym written as the word.
  const mains = forms.filter((f) => !f[2] && (!f[3] || f[0] === wordHanzi));
  const mainHtml = (f: SiteForm) => `${f[0] !== wordHanzi ? `${wordLink(conceptWord(cis, f[0])?.[0], f[0], "fh")} ` : ""}${readingHtml(f, d, recs, "")}`;
  const baseLine = mains.length ? [...new Set(mains.map(mainHtml))].join(SEP) : pinyinHtml(rawPinyin, d);
  const lines = [{ tags: base ? [base] : [], html: baseLine }];
  const varieties = new Map<string, SiteForm[]>();
  for (const f of forms) if (f[2] && f[0] === wordHanzi) pushTo(varieties, f[2], f);
  for (const [v, fs] of varieties) {
    const html = [...new Set(fs.map((f) => readingHtml(f, d, recs, v)))].join(SEP);
    // Varieties reading it alike share a line; an untagged base line stays apart.
    const same = lines.find((l) => l.html === html && l.tags.length);
    if (same) same.tags.push(v);
    else lines.push({ tags: [v], html });
  }
  const whole = wholeLine(recs);
  return readingRow(
    d,
    [...lines.map((l) => `${shownTags(d, l.tags).map(varietyTag).join("")}${l.html}`), ...(whole ? [whole] : [])],
    `${joinWordings(
      wordingsHtml(cis, d, forms, wordHanzi, false, recs),
      wordingsHtml(cis, d, more.filter((f) => !forms.some((g) => g[0] === f[0])), wordHanzi),
    )}${oldWordingsHtml(x, d)}`,
  );
}

/**
 * A dialect that has the word only as another wording: its readings of the word, and the entries'
 * other wordings (the dialect's headword …), its earlier hanzi last, unless `wordings` is false.
 * `entryForms`: every form of the dialect's entries, to tag base forms.
 */
function alternateRow(cis: number[], d: number, forms: SiteForm[], entryForms: SiteForm[], x: IndexWord, wordings = true, recs?: Recordings): string {
  const base = baseVariety(d, entryForms);
  const tag = (v: string) => (v || base ? varietyTag(v || base) : "");
  const html = forms.map((f) => `<span class="form">${tag(f[2])}${readingHtml(f, d, recs)}</span>`).join(SEP);
  return readingRow(d, [html], wordings ? wordingsHtml(cis, d, entryForms, x[1], true, recs) + oldWordingsHtml(x, d) : "");
}

const mentionedRow = (ds: number[]) => `<li class="mentioned">${ds.map(dialectName).join("、")}的詞義說明提到這個說法，原資料沒有標音。</li>`;

/** Readings from other concepts where the word is another wording, shown with the word's own (see site/also.ts). */
interface Merged {
  /** dialect → forms to add */
  forms: Map<number, SiteForm[]>;
  /** dialect → [variety, readings] to add to the word's reading as 又音 */
  readings: Map<number, [string, string[]][]>;
  /** dialect → every form of the entries they come from, to tag base forms */
  entryForms: Map<number, SiteForm[]>;
  /** dialects naming the word only in the gloss there */
  mentioned: number[];
}

/**
 * Rows of one word over the concepts shown, one per dialect: headword dialects in full, other
 * wordings, gloss mentions; plus the readings `merged` from other concepts. `others`: the dialects
 * not having the word there too, with only what they say instead (發閼: 四縣 發譴, 詔安 起性地), and
 * the headwords of a dialect's other entries beside the word.
 */
function wordRows(cis: number[], x: IndexWord, details: DetailEntry[][], merged?: Merged, others = false): string {
  const rows: string[] = [];
  idx.dialects.forEach((_, d) => {
    const heads: DetailEntry[] = [];
    const alts: SiteForm[][] = [];
    const altEntries: SiteForm[][] = [];
    /** forms of the entries without the word */
    const rest: SiteForm[] = [];
    const recorded: [number, DetailEntry][] = [];
    cis.forEach((ci, k) => {
      const e = details[k]!.find((y) => y[0] === d);
      if (!e) return;
      if (roleIn(x, ci).heads.includes(d)) heads.push(e);
      else if (e[1].some((f) => f[0] === x[1])) {
        alts.push(e[1].filter((f) => f[0] === x[1]));
        altEntries.push(e[1]);
      } else {
        if (others) rest.push(...e[1]);
        return;
      }
      recorded.push([ci, e]);
    });
    const recs = recordingsOf(recorded);
    const extra = merged?.forms.get(d) ?? [];
    const withExtra = (fs: SiteForm[][]) => addReadings(x[1], mergeForms([...fs, extra]), merged?.readings.get(d) ?? []);
    if (heads.length) rows.push(dialectRows(cis, d, withExtra(heads.map((e) => e[1])), heads[0]![6][1], x, recs, others ? [...altEntries.flat(), ...rest] : []));
    else if (alts.length || extra.length) {
      rows.push(alternateRow(cis, d, withExtra(alts), [...altEntries.flat(), ...rest, ...(merged?.entryForms.get(d) ?? [])], x, true, recs));
    } else if (rest.length) rows.push(readingRow(d, [`<span class="fp none">—</span>`], wordingsHtml(cis, d, rest, x[1])));
  });
  const mentioned = [...new Set([...cis.flatMap((ci) => roleIn(x, ci).mentioned), ...(merged?.mentioned ?? [])])].sort((a, b) => a - b);
  if (mentioned.length) rows.push(mentionedRow(mentioned));
  return rows.join("");
}

/** Dialects of a concept that name `hanzi` only in the gloss (亦可說「…」). */
const mentionedIn = (detail: DetailEntry[], hanzi: string) =>
  detail.filter((e) => !e[1].some((f) => f[0] === hanzi) && e[2].includes(`「${hanzi}`)).map((e) => e[0]);

/** Dialects of a concept having `hanzi` as another wording or naming it in the gloss. */
const usersIn = (detail: DetailEntry[], hanzi: string) =>
  detail.filter((e) => e[1].some((f) => f[0] === hanzi) || mentionedIn([e], hanzi).length).map((e) => e[0]);

/** Headwords of a concept, in the dialects having `hanzi` as another wording there. */
const headsUsing = (ci: number, hanzi: string, detail: DetailEntry[]) => {
  const users = usersIn(detail, hanzi);
  return (wordsByConcept.get(ci) ?? []).filter((x) => x[1] !== hanzi && roleIn(x, ci).heads.some((d) => users.includes(d)));
};

/**
 * Another concept where `w` is a synonym, local wording or gloss mention with the same
 * meaning, shown with the gloss: its headwords, a chip for each dialect that has the wording
 * there, its gloss, and the rows of the dialects whose reading differs from the word's own
 * (`kept`); the other readings are in the word's rows under 各腔對照.
 */
function alsoInGroup(ci: number, w: IndexWord, detail: DetailEntry[], kept: Map<number, SiteForm[]>): string {
  const hanzi = w[1];
  const rows = detail.filter((e) => kept.has(e[0])).map((e) => alternateRow([ci], e[0], kept.get(e[0])!, e[1], w, false));
  const heads = headsUsing(ci, hanzi, detail);
  const chips = [...new Set(usersIn(detail, hanzi))].sort((a, b) => a - b).map((d) => dialectChip(dialectName(d))).join("");
  const gloss = idx.concepts[ci]![3];
  return `<li><p class="also-title">${heads.map(quotedLink).join("")}的其他說法${chips}</p>
    <p class="also-gloss">${esc(gloss)}</p>${rows.length ? `<ul class="readings">${rows.join("")}</ul>` : ""}</li>`;
}

/**
 * Gloss of the word's concepts. The glosses of the dialects listing the word come first (in （）
 * beside the headword too), with a chip for each of those dialects when not all the word's dialects
 * share it (a dialect listing it only in a local variety's 【】 named with the variety). The glosses only other words have (the
 * dialect's headword is another word: 詔安「快活」 for 鬆爽) follow, marked as that word's, as under
 * 也是其他詞目的說法: 「快活」的詞義, or 「浴堂」的其他說法 where the word is another wording there.
 * A word not on the word list counts the dialects using it as its own (the page says whose
 * wording it is).
 */
function glossHtml(w: IndexWord, cis: number[], details: DetailEntry[][]): string {
  const varietyLabels = (ci: number, d: number) =>
    (varietyHeads.get(w[0]) ?? []).filter(([c, x]) => c === ci && x === d).map(([, , v]) => `${dialectName(d)}${varietyName(d, v)}`);
  const own: { g: string; d: number; labels: string[] }[] = [];
  const borrowed: { g: string; d: number; heads: string; alt: boolean }[] = [];
  cis.forEach((ci, k) => {
    const r = roleIn(w, ci);
    for (const e of details[k]!) {
      const d = e[0];
      if (r.heads.includes(d)) own.push({ g: e[2], d, labels: [dialectName(d)] });
      else if (r.varieties.includes(d)) own.push({ g: e[2], d, labels: varietyLabels(ci, d) });
      else if (r.synonyms.includes(d)) own.push({ g: e[2], d, labels: [dialectName(d)] });
      else {
        const alt = r.mentioned.includes(d) || e[1].some((f) => f[0] === w[1]);
        if (alt && !certified(w)) {
          own.push({ g: e[2], d, labels: [dialectName(d)] });
          continue;
        }
        const hs = (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && roleIn(x, ci).heads.includes(d));
        const heads = hs.length ? hs.map(quotedLink).join("") : `「${esc(e[1][0]?.[0] ?? e[6][0])}」`;
        borrowed.push({ g: e[2], d, heads, alt });
      }
    }
  });
  const ownGlosses = [...new Set(own.map((x) => x.g))];
  const ownDialects = new Set(own.map((x) => x.d));
  const otherGlosses = [...new Set(borrowed.map((x) => x.g))].filter((g) => !ownGlosses.includes(g));
  const chips = (ds: { d: number; labels: string[] }[]) =>
    [...new Set([...ds].sort((a, b) => a.d - b.d).flatMap((x) => x.labels))].map(dialectChip).join("");
  const ownItem = (g: string) => {
    const mine = own.filter((x) => x.g === g);
    const all = [...ownDialects].every((d) => mine.some((x) => x.d === d));
    return `<li><p class="gloss">${linesHtml(g)}${all ? "" : chips(mine)}</p></li>`;
  };
  const otherItem = (g: string) => {
    const parts = new Map<string, { d: number; labels: string[] }[]>();
    for (const x of borrowed.filter((y) => y.g === g)) pushTo(parts, `${x.heads}的${x.alt ? "其他說法" : "詞義"}`, { d: x.d, labels: [dialectName(x.d)] });
    const title = [...parts].map(([key, ds]) => `${key}${chips(ds)}`).join("　");
    return `<li class="borrowed"><p class="also-title">${title}</p><p class="also-gloss">${linesHtml(g)}</p></li>`;
  };
  if (ownGlosses.length === 1 && !otherGlosses.length) return `<p class="gloss">${linesHtml(ownGlosses[0]!)}</p>`;
  return `<ul class="glosses">${[...ownGlosses.map(ownItem), ...otherGlosses.map(otherItem)].join("")}</ul>`;
}

/** 同形詞: the other words written the same, each with its level and meaning (鼻 鼻子, 聞、嗅, 鼻涕). */
function sameFormHtml(w: IndexWord): string {
  const others = (wordsByHanzi().get(w[1]) ?? []).filter((x) => x !== w);
  const item = (x: IndexWord) => {
    const levels = levelsIn(x, new Set());
    return `<a href="${BASE}w/${x[0]}">${(levels.length ? levels : [UNLEVELED]).map(levelChip).join("")}${esc(glossOf(x).replace(/\s*\n\s*/g, " "))}</a>`;
  };
  return others.length ? `<p class="chars same-form"><span title="寫法相同的其他詞">同形詞</span>${others.map(item).join("")}</p>` : "";
}

/** A link looking the word up in 哈客網路學院's 客語辭典. */
const dictionaryLink = (hz: string) =>
  `<p class="ext-links"><a href="https://elearning.hakka.gov.tw/hakka/dictionary?keyword=${encodeURIComponent(hz)}" target="_blank" rel="noopener">在哈客網辭典查「${esc(hz)}」↗</a></p>`;

/**
 * Where the word is on a list in （） beside another headword, how the list writes it: 詞表寫作
 * 「屁（屁卵）」〔四縣・海陸・饒平〕, 「跌撇（毋見撇）」〔饒平卓蘭〕.
 */
function synonymNoteHtml(w: IndexWord): string {
  const written = new Map<string, string[]>();
  const lists = latestLists();
  for (const [ci, d, bits] of synonymHeads.get(w[0]) ?? []) {
    for (let v = 0; 1 << v <= bits; v++) {
      if (!(bits & (1 << v))) continue;
      const head = v ? listWordings(lists, ci, d, v)?.[0]?.[3] : roleIn(w, ci).heads.includes(d) ? undefined : headwordOf(ci, d)?.[1];
      if (head) pushTo(written, `${head}（${w[1]}）`, `${dialectName(d)}${v ? varietyName(d, v) : ""}`);
    }
  }
  if (!written.size) return "";
  const items = [...written].map(([text, places]) => `「${esc(text)}」${[...new Set(places)].map(dialectChip).join("")}`);
  return `<p class="meta-note">詞表寫作${items.join("　")}</p>`;
}

/** Level, local list, category and part of speech of a certified word; whose other wording it is otherwise. */
function metaHtml(w: IndexWord, cis: number[]): string {
  if (!certified(w)) {
    const ci = w[2];
    const parents = (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && dialectsOf(w).some((d) => roleIn(x, ci).heads.includes(d)));
    return `<p class="meta other">${parents.map(quotedLink).join("")}的${w[3].length ? "其他說法" : "詞義說明提到的說法"}，不是認證詞彙表上的詞目。</p>`;
  }
  const levels = new Set<number>();
  const cats = new Set<string>();
  for (const ci of cis) {
    const [level, , cat] = idx.concepts[ci]!;
    levels.add(level);
    if (cat >= 0) cats.add(categoryName(idx.categories[cat] ?? ""));
  }
  const vs = [...new Set((varietyHeads.get(w[0]) ?? []).map(([, d, v]) => `${dialectName(d)}${varietyName(d, v)}`))];
  for (const [ci] of synonymHeads.get(w[0]) ?? []) levels.add(idx.concepts[ci]![0]);
  return `<p class="meta">${[...levels].sort((a, b) => a - b).map(levelBadge).join("")}
      ${vs.map((v) => `<span class="badge variety-head" title="地方說法，列在${esc(v)}詞表">${esc(v)}</span>`).join("")}
      ${[...cats].map((c) => `<span class="badge">${esc(c)}</span>`).join("")}
      ${posOfWord(w).map(posBadge).join("")}</p>${synonymNoteHtml(w)}`;
}

/** Whether an entry's example has the word `hanzi`, not only inside a longer wording of the entry (仰 in 仰脣). */
function usesWording(text: string, hanzi: string, forms: SiteForm[]): boolean {
  const longer = forms.filter((f) => f[0] !== hanzi && f[0].includes(hanzi)).flatMap((f) => matchRanges(text, f[0]));
  return matchRanges(text, hanzi).some(([a, b]) => !longer.some(([s, e]) => s <= a && b <= e));
}

/**
 * Examples: one tab per dialect of the word's concepts, every source merged, only those that use
 * the word: an entry's examples are often in one of its wordings only (屋簷 and not 屋簷頭, or
 * 必線縫 in 詔安 and 暴線縫 elsewhere). A dialect with none left has its tab disabled. The tab
 * open first: dialect `at` (the page reached from its example), else one chosen in the filter.
 */
function entryExamplesHtml(w: IndexWord, cis: number[], details: DetailEntry[][], at?: number): string {
  const examples = new Map<number, ExampleRow[]>();
  details.forEach((detail, k) => {
    for (const e of detail) {
      const list = getOr(examples, e[0], () => []);
      e[3].forEach((x, i) => {
        if (usesWording(x[0], w[1], e[1]) && !list.some((y) => y[0] === x[0])) list.push([...x, exampleClip(cis[k]!, e[0], e[3].length, i)]);
      });
    }
  });
  const tabDialects = [...examples.keys()].sort((a, b) => a - b);
  const exDialects = tabDialects.filter((d) => examples.get(d)!.length);
  const ds = selectedDialects();
  const mine = [...cis.flatMap((ci) => listedIn(w, ci)), ...dialectsOf(w)];
  const firstTab =
    (at !== undefined && exDialects.includes(at) ? at : undefined) ??
    exDialects.find((d) => ds.has(d) && mine.includes(d)) ?? exDialects.find((d) => mine.includes(d)) ?? exDialects[0];
  const tabs = tabDialects.map((d) => exampleTab(d, exDialects.includes(d), d === firstTab)).join("");
  const panels = exDialects
    .map((d) => examplesHtml(examples.get(d)!, d, [w[1]], [w[0]], "examples", ` data-panel="${d}"${d === firstTab ? "" : " hidden"}`))
    .join("");
  // 其他例句 (showOtherExamples): the tab's dialect's, under its examples. With no examples of its
  // own the section shows only when the word has some there.
  const other = `<details class="other-ex" hidden><summary><h3>其他例句</h3><span class="count"></span></summary>
    <p class="note">其他詞的例句裡用到「${esc(w[1])}」、連結到本詞條的句子，依級別排列。</p><ul class="examples other-list"></ul></details>`;
  return `<section class="ex-sec"${firstTab === undefined ? " hidden" : ` data-cur="${firstTab}"`}><h2>例句</h2><div class="tabs" role="tablist">${tabs}</div>${panels}${other}</section>`;
}

/** A dialect's tab of the examples: `on` when it has examples, the word's or 其他例句. */
const exampleTab = (d: number, on: boolean, selected: boolean) =>
  on
    ? `<button type="button" role="tab" data-d="${d}" data-tab="${d}" aria-selected="${selected}">${esc(dialectName(d))}</button>`
    : `<button type="button" role="tab" data-d="${d}" aria-selected="false" disabled title="${esc(dialectName(d))}的例句沒有用到這個詞">${esc(dialectName(d))}</button>`;

/** Dialect `d`'s tab of the examples shown: its examples, and its 其他例句 (the "tab" event). */
function selectExampleTab(sec: HTMLElement, d: number) {
  sec.dataset.cur = String(d);
  selectTab(sec, String(d));
  sec.dispatchEvent(new CustomEvent("tab"));
}

/** 備註 of each dialect, each once. */
function notesHtml(details: DetailEntry[][]): string {
  const notes = new Map<number, string[]>();
  for (const detail of details) {
    for (const e of detail) {
      if (!e[5]) continue;
      const list = getOr(notes, e[0], () => []);
      if (!list.includes(e[5])) list.push(e[5]);
    }
  }
  if (!notes.size) return "";
  return `<section><h2>備註</h2><ul class="per-dialect">${[...notes]
    .sort((a, b) => a[0] - b[0])
    .map(([d, l]) => `<li><span class="dn">${esc(dialectName(d))}</span><span>${l.map(esc).join("<br>")}</span></li>`)
    .join("")}</ul></section>`;
}

/**
 * The page of a word this site adds (data/mapping/extra-words.tsv): its hanzi, dialects and the
 * examples where the 分析 segmentation finds it, the word marked in them. No readings or gloss: the
 * word lists have none for it.
 */
async function renderExtraEntry([id, hanzi, ds]: ExtraWord) {
  const examples = await loadForPage(loadExamples, "例句");
  if (!examples) return;
  const levelOf = (ci: number) => idx.concepts[ci]![0];
  const addr = here();
  const found = await examplesUsing(examples, id, [hanzi], levelOf, undefined, () => here() === addr);
  if (!found) return;
  const hits = found.filter((h) => ds.some((d) => h.example[1] & (1 << d)));

  document.title = `${hanzi}｜植碘 ciidien`;
  app().innerHTML = `
    <article class="entry">
      ${entryBar(`w/${id}`, `客語「${hanzi}」`)}
      <header>
        <h1>${esc(hanzi)}</h1>
        <p class="meta">${levelChip(SUPPLEMENT)}${ds.map((d) => dialectChip(dialectName(d))).join("")}</p>
        <p class="meta-note">不在認證詞彙表上，是本站依例句補充的詞：例句用到它，詞表沒有收。原資料沒有它的讀音和詞義。</p>
        ${charLinks(hanzi)}
        ${dictionaryLink(hanzi)}
      </header>
      <section><h2>例句</h2>
        <p class="status">${hits.length ? `用到「${esc(hanzi)}」的例句 ${hits.length} 句` : "沒有例句"}</p>
        <ul id="extra-examples" class="results ex-results"></ul>
      </section>
      <p class="id">ID：${id}</p>
    </article>`;
  drawInBatches(app().querySelector<HTMLElement>("#extra-examples")!, hits.map((h) => () => exampleHitHtml(h, [id])), true);
  await showView();
}

/** A word's page; `at`: the dialect it was reached from (an example's), its tab and row shown. */
export async function renderEntry(id: number, at?: number) {
  const replacedBy = idx.aliases?.find(([old]) => old === id)?.[1];
  if (replacedBy !== undefined) {
    navigate(wordHref(replacedBy, at), true);
    return;
  }
  const extra = extraWords.get(id);
  if (extra) {
    addRecent(id);
    return renderExtraEntry(extra);
  }
  const w = wordsById.get(id);
  if (!w) {
    showStatus(`找不到詞條 ${esc(String(id))}。<a href="${BASE}">回到搜尋</a>`);
    return;
  }
  addRecent(id);
  const cis = conceptsOf(w);
  const also = w[7] ?? [];

  // Readings: the word first, its rows naming in 其他說法 what the other dialects say instead (the
  // other headwords of its concepts, linked, their readings on their own pages); then the wordings
  // only named in their glosses (no reading, so not in any row), and the headwords of the other
  // concepts where the word is another wording. Each word shows the readings of all its own
  // concepts, the same as on its own page.
  const loaded = await loadForPage(async () => {
    const [details, alsoDetails, histories] = await Promise.all([
      Promise.all(cis.map(conceptDetail)),
      Promise.all(also.map(conceptDetail)),
      Promise.all(cis.map(loadHistory)),
    ]);
    const inConcepts = (keep: (x: IndexWord, ci: number) => boolean) =>
      cis.flatMap((ci) => (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && keep(x, ci)));
    const glossOnly = (x: IndexWord, ci: number) =>
      !roleIn(x, ci).heads.length && roleIn(x, ci).mentioned.length > 0 && !details[cis.indexOf(ci)]!.some((e) => e[1].some((f) => f[0] === x[1]));
    const alsoHeads = also.flatMap((ci, i) => headsUsing(ci, w[1], alsoDetails[i]!));
    const words = [w, ...new Set([...inConcepts(glossOnly), ...alsoHeads])];
    const detailOf = new Map(cis.map((ci, k) => [ci, details[k]!]));
    const more = [...new Set(words.flatMap(conceptsOf))].filter((ci) => !detailOf.has(ci));
    (await Promise.all(more.map(conceptDetail))).forEach((d, i) => detailOf.set(more[i]!, d));
    return { details, alsoDetails, histories, words, alsoHeads, detailOf };
  });
  if (!loaded) return;
  const { details, alsoDetails, histories, words, alsoHeads, detailOf } = loaded;

  // Where the word is also another wording of other concepts, readings that agree with its own join its rows.
  const own = new Map<number, SiteForm[]>();
  for (const detail of details) {
    for (const e of detail) {
      const fs = e[1].filter((f) => f[0] === w[1]);
      if (fs.length) getOr(own, e[0], () => []).push(...fs);
    }
  }
  const merged: Merged = { forms: new Map(), readings: new Map(), entryForms: new Map(), mentioned: [] };
  const alsoKept = also.map((_, i) => {
    const detail = alsoDetails[i]!;
    const { merged: m, extraReadings, kept } = splitAlso(w[1], own, detail);
    for (const [d, rs] of extraReadings) getOr(merged.readings, d, () => []).push(...rs);
    for (const [d, fs] of m) {
      if (!fs.length) continue;
      getOr(merged.forms, d, () => []).push(...fs);
      getOr(merged.entryForms, d, () => []).push(...detail.find((e) => e[0] === d)![1]);
    }
    merged.mentioned.push(...mentionedIn(detail, w[1]));
    return kept;
  });
  const ownMentioned = new Set(cis.flatMap((ci) => roleIn(w, ci).mentioned));
  merged.mentioned = merged.mentioned.filter((d) => !own.has(d) && !ownMentioned.has(d));

  const group = (head: string, rows: string, current: boolean) => {
    // The 其他說法 column only where some dialect has other wordings.
    const two = /class="wdcol">(?!<\/div>)/.test(rows);
    const cols = two ? `<li class="cols"><span class="dn"></span><span class="rdcol">發音</span><span class="wdcol">其他說法</span></li>` : "";
    return `<div class="word-group${current ? " current" : ""}">${head}<ul class="readings${two ? " two" : ""}">${cols}${rows}</ul></div>`;
  };
  const wordGroup = (x: IndexWord, i: number) => {
    const xs = conceptsOf(x);
    const head = words.length > 1 ? `<h3>${i > 0 ? `<a href="${BASE}w/${x[0]}">${esc(x[1])}</a>` : esc(x[1])}</h3>` : "";
    return group(head, wordRows(xs, x, xs.map((c) => detailOf.get(c)!), i === 0 ? merged : undefined, i === 0), i === 0);
  };
  // By meaning where a dialect says its concepts with different words (site/meanings.ts), the
  // concepts where the word is another wording among them (so not their headwords' own tables).
  const glossOf = (ci: number) => idx.concepts[ci]![3];
  const detailsOf = new Map([...cis.map((ci, k) => [ci, details[k]!] as const), ...also.map((ci, i) => [ci, alsoDetails[i]!] as const)]);
  const split = wordsDiffer(byMeaning(cis, glossOf).map((g) => g.flatMap((ci) => detailsOf.get(ci)!)));
  const meaningGroup = (g: number[]) => {
    const levels = [...new Set(g.map((ci) => idx.concepts[ci]![0]))].sort((a, b) => a - b);
    const mentioned = g.filter((ci) => also.includes(ci)).flatMap((ci) => mentionedIn(detailsOf.get(ci)!, w[1]));
    const rows = wordRows(g, w, g.map((ci) => detailsOf.get(ci)!), { forms: new Map(), readings: new Map(), entryForms: new Map(), mentioned }, true);
    return group(`<h3 class="meaning">${linesHtml(glossOf(g[0]!))}${levels.map(levelBadge).join("")}</h3>`, rows, true);
  };
  const groups = split
    ? [...byMeaning([...cis, ...also], glossOf).map(meaningGroup), ...words.map((x, i) => (i && !alsoHeads.includes(x) ? wordGroup(x, i) : ""))].join("")
    : words.map(wordGroup).join("");
  const alsoHtml = also.length
    ? `<h3 class="also-head">也是其他詞目的說法</h3><ul class="also-list">${also.map((c, i) => alsoInGroup(c, w, alsoDetails[i]!, alsoKept[i]!)).join("")}</ul>`
    : "";

  // 資料來源: the source text of each list entry, this year's first, then the earlier years' (the
  // word's own concepts, not the ones it is only another wording in), the other-wording ones last.
  // Each list entry with what changed there against the lists before it (none for the other
  // wordings' concepts: their records are on their own entry pages), the timeline at the left.
  const hctx = historyContext();
  const forms = [w[1], ...(oldHanzi.get(id) ?? []).map((r) => r[1])];
  const past = historyHtml(
    cis.map((ci, k) => historyInput(ci, histories[k]!, details[k]!, { forms, idOf: (h) => conceptWord([ci], h)?.[0] })),
    hctx,
  );
  const sourceItem = (ci: number, detail: DetailEntry[], note: string, withRecord: boolean) => {
    const [level, code] = idx.concepts[ci]!;
    const place = { year: idx.year, level, code };
    return versionsHtml(hctx, `${esc(placeLabel(hctx, place))}${note}`, detail.map(versionOf), withRecord ? past.recordAt(place) : undefined);
  };
  const sources = timelineHtml(
    [
      ...cis.map((ci, k) => {
        const [level, code] = idx.concepts[ci]!;
        return { key: past.keyAt(k, { year: idx.year, level, code }), html: sourceItem(ci, details[k]!, "", true) };
      }),
      ...past.sources,
      ...also.map((ci, i) => ({ html: sourceItem(ci, alsoDetails[i]!, "（其他說法）", false) })),
    ],
    past.links,
  );

  document.title = `${w[1]}｜植碘 ciidien`;
  app().innerHTML = `
    <article class="entry">
      ${entryBar(`w/${id}`, `客語「${w[1]}」：${idx.concepts[w[2]]![3].replace(/\s*\n\s*/g, " ")}`)}
      <header>
        <h1>${esc(w[1])}</h1>
        ${metaHtml(w, cis)}${charLinks(w[1])}${sameFormHtml(w)}
        ${dictionaryLink(w[1])}
      </header>
      <section><h2>華語詞義</h2>${glossHtml(w, cis, details)}${alsoHtml}</section>
      ${entryExamplesHtml(w, cis, details, at)}
      <section><h2>各腔對照</h2>${groups}</section>
      ${notesHtml(details)}
      <section class="source"><h2>資料來源</h2>${sources}${past.scope ? `<p class="hist-scope">${esc(past.scope)}</p>` : ""}</section>
      <p class="id">ID：${id}</p>
    </article>`;

  // The dialect reached from: its rows in 各腔對照 marked.
  if (at !== undefined) app().querySelectorAll(`.word-group.current .readings > li[data-d="${at}"]`).forEach((li) => li.classList.add("at"));
  const sec = app().querySelector<HTMLElement>(".ex-sec");
  sec?.querySelector(".tabs")!.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button[data-tab]");
    if (b) selectExampleTab(sec, Number(b.dataset.tab));
  });
  await showView();
  void showOtherExamples(w, cis, at);
}

/**
 * 其他例句: the examples of other concepts with a word that links here (not another written the same), under the examples of the dialect
 * whose tab is shown (an example of several dialects under each), folded, their count beside the
 * heading. A dialect with only these gets a tab too. examples.json is loaded after the page is
 * drawn, the list drawn when open.
 */
async function showOtherExamples(w: IndexWord, cis: number[], at?: number) {
  const sec = app().querySelector<HTMLElement>(".ex-sec");
  if (!sec) return;
  let examples: SiteExample[];
  try {
    examples = await loadExamples();
  } catch {
    return;
  }
  if (!sec.isConnected) return;
  const forms = [w[1], ...(oldHanzi.get(w[0]) ?? []).map((r) => r[1])];
  const hits = await examplesUsing(examples, w[0], forms, (ci) => idx.concepts[ci]![0], new Set(cis), () => sec.isConnected);
  if (!hits?.length) return;
  const byDialect = new Map<number, ExampleUse[]>();
  for (const h of hits) for (const d of h.dialects) pushTo(byDialect, d, h);

  const tabs = sec.querySelector<HTMLElement>(".tabs")!;
  const box = sec.querySelector<HTMLDetailsElement>(".other-ex")!;
  const list = box.querySelector<HTMLElement>("ul")!;
  const own = new Set([...tabs.querySelectorAll<HTMLElement>("button[data-tab]")].map((b) => Number(b.dataset.tab)));
  const all = [...new Set([...[...tabs.querySelectorAll<HTMLElement>("button")].map((b) => Number(b.dataset.d)), ...byDialect.keys()])].sort((a, b) => a - b);
  const chosen = selectedDialects();
  const only = [...byDialect.keys()].sort((a, b) => a - b);
  const cur =
    sec.dataset.cur !== undefined
      ? Number(sec.dataset.cur)
      : ((at !== undefined && byDialect.has(at) ? at : undefined) ?? only.find((d) => chosen.has(d)) ?? only[0]!);
  tabs.innerHTML = all.map((d) => exampleTab(d, own.has(d) || byDialect.has(d), d === cur)).join("");
  for (const d of only.filter((d) => !own.has(d)))
    box.insertAdjacentHTML("beforebegin", `<p class="note" data-panel="${d}" hidden>${esc(dialectName(d))}在這個詞義的例句沒有用到「${esc(w[1])}」。</p>`);

  const draw = () => {
    const d = Number(sec.dataset.cur);
    const hs = byDialect.get(d) ?? [];
    box.hidden = !hs.length;
    box.querySelector(".count")!.textContent = `${hs.length} 句`;
    if (box.open) drawInBatches(list, hs.map((h) => () => exampleHitHtml(h, [w[0]], d)), false);
  };
  sec.addEventListener("tab", draw);
  box.addEventListener("toggle", () => box.open && draw());
  sec.hidden = false;
  selectExampleTab(sec, cur);
}
