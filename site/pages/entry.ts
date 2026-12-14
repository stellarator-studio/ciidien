/** The entry page of a word (/w/<id>). */
import { getOr, pushTo } from "../../src/collections.ts";
import { categoryName } from "../../src/model.ts";
import type { GlossNote } from "../../src/gloss.ts";
import type { DetailEntry, ExtraWord, IndexWord, SiteExample, SiteForm } from "../../src/site-data.ts";
import { addReadings, alsoReadings } from "../also.ts";
import {
  certified,
  conceptDetail,
  conceptsOf,
  conceptWord,
  dialectName,
  dialectsOf,
  extraWords,
  glossOf,
  hanziOfId,
  historyContext,
  idx,
  levelsIn,
  loadExamples,
  loadUses,
  listedIn,
  readingLabelsOf,
  loadHistory,
  oldHanzi,
  posOfWord,
  relatedByConcept,
  relatedOf,
  relatedWords,
  roleIn,
  synonymHeads,
  varietyHeads,
  variantsOf,
  varietyName,
  wordsByConcept,
  wordsByHanzi,
  wordsById,
  entriesFor,
  homographGloss,
  homographRows,
} from "../data.ts";
import { matchRanges } from "../example-search.ts";
import { examplesHtml, examplesUsing, type ExampleRow, type ExampleUse } from "../examples.ts";
import { expandSteps, historyHtml, versionOf, versionsHtml, type HistoryInput } from "../history.ts";
import { BASE, dialectChip, esc, linesHtml, wordHref } from "../html.ts";
import { noteKind } from "../../src/entry-notes.ts";
import { byMeaning, meaningAs, meaningKey, meaningOf, notesOf, quotedExamples, wordingsOf, wordsDiffer } from "../meanings.ts";
import { addRecent, selectedDialects } from "../prefs.ts";
import { annotationHtml, app, baseVariety, infoTip, levelBadge, levelChip, loadForPage, oldHanziItem, pinyinHtml, posBadge, relatedChip, selectTab, SEP, shownTags, showStatus, variantItem, varietyTag, wordLink } from "../ui.ts";
import { SUPPLEMENT, UNLEVELED } from "../search.ts";
import { timelineHtml } from "../timeline.ts";
import { showView } from "../views.ts";
import { hanziLength, pinyinAlternatives } from "../../src/notation.ts";
import { familyHtml, familyLines, wordFamily } from "../family.ts";
import { clipsOf, exampleReadings, playButton, recordingsOf, type Recordings } from "../audio.ts";
import { drawInBatches, exampleHitHtml } from "./search.ts";
import { charLinks } from "./sounds.ts";
import { here, navigate } from "../route.ts";
import { entryBar } from "../share.ts";

/**
 * A concept's entries and their earlier versions, and what was split off from those, for 資料來源
 * (site/history.ts).
 */
function historyInput(ci: number, { steps: packed, branches }: Awaited<ReturnType<typeof loadHistory>>, entries: DetailEntry[], word: HistoryInput["word"]): HistoryInput {
  const [level, code, cat] = idx.concepts[ci]!;
  return {
    level,
    code,
    word,
    branches: branches.map(([y, l, c, hanzi, id, text, category, steps]) => {
      const version = { ...versionOf(text), category };
      return { place: { year: y, level: l, code: c }, word: [hanzi, id], version, steps: expandSteps(steps, { level: l, code: c, raw: version.raw }) };
    }),
    entries: entries.map((e, j) => {
      const version = { ...versionOf(e), category: idx.categories[cat] ?? "" };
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
 * wording, those its gloss names, the headword where the word is only another wording), each once: linked to its own page,
 * or with its reading when it has none; tagged with the varieties using it unless the dialect's base
 * does. `mains`: whether the base's main forms count (not where they are the word's, under another
 * hanzi it folds in).
 */
function wordingGroups(cis: number[], d: number, forms: SiteForm[], wordHanzi: string, mains = true, recs?: Recordings, of?: number): WordingGroup[] {
  const base = baseVariety(d, forms);
  const ws = new Map<string, { f: SiteForm; tags: Set<string>; plain: boolean }>();
  for (const f of forms) {
    // Variant writings (異寫) are with the word they are written for (variantWordingsHtml).
    if (f[0] === wordHanzi || f[3] === 2 || (!mains && !f[2] && !f[3])) continue;
    const x = getOr(ws, f[0], () => ({ f, tags: new Set<string>(), plain: false }));
    // One only the gloss names (wordingsOf) is the dialect's, not its base variety's.
    const v = f[2] || (f[1] && base);
    if (v) x.tags.add(v);
    else x.plain = true;
  }
  // Wordings of the same varieties together, the tags once (饒平「[新竹][平鎮] 洩藥仔・打藥仔」).
  const groups = new Map<string, { tags: string[]; forms: SiteForm[] }>();
  for (const { f, tags, plain } of ws.values()) {
    const t = plain ? [] : shownTags(d, [...tags]);
    getOr(groups, t.join("\u0001"), () => ({ tags: t, forms: [] as SiteForm[] })).forms.push(f);
  }
  return [...groups.values()].map(({ tags, forms: fs }) => ({
    tagged: tags.length > 0,
    items: fs.map((f, i) => {
      const own = conceptWord(cis, f[0], of);
      const body = `${wordLink(own?.[0], f[0], "fh")}${own ? "" : ` ${readingHtml(f, d, recs)}`}`;
      // The tags stay on one line with the group's first wording.
      return `${i ? "" : tags.map(varietyTag).join("")}${body}`;
    }),
  }));
}

/** Wordings of the same varieties, each as HTML, the tags with the first. */
interface WordingGroup {
  tagged: boolean;
  items: string[];
}

/** Groups of wordings as one list: the whole dialect's first, as after a tag they would seem to be that variety's. */
function wordingsHtml(groups: WordingGroup[]): string {
  const items = [...groups.filter((g) => !g.tagged), ...groups.filter((g) => g.tagged)].flatMap((g) => g.items);
  // The separator inside the wording before it, so a line never starts with it.
  return items.map((x, i) => `<span class="form">${x}${i < items.length - 1 ? SEP : ""}</span>`).join("");
}

/** The variant writings (異寫) of word `x` in dialect `d`'s lists, among its other wordings: 「[異寫] 歹性地」. */
function variantWordingsHtml(x: IndexWord, d: number): string {
  const hanzi = [...new Set((variantsOf.get(x[0]) ?? []).filter(([, vd]) => vd === d).map(([, , , h]) => h))];
  return hanzi.map((h) => `<span class="form old variant">${variantItem(h)}</span>`).join("");
}

/**
 * The hanzi dialect `d` wrote word `x` with before (更改用字), among its other wordings: 「[舊用字] 濞水
 * 115 年度」, the year linked to the 歷年用字 of a hanzi that changed. Searching them finds the word.
 */
function oldWordingsHtml(x: IndexWord, d: number): string {
  const now = [...x[1]];
  return (oldHanzi.get(x[0]) ?? [])
    .filter(([, , ds]) => ds.includes(d))
    .map(([, hanzi, ds, years, another]) => {
      const c = now.find((y, i) => y !== [...hanzi][i])!;
      return `<span class="form old">${oldHanziItem(hanzi, years[ds.indexOf(d)]!, c, !!another)}</span>`;
    })
    .join("");
}

/** Most readings a form's 「/」 is split into (pienˋ/penˋ ngiˋ: two); more stay as written. */
const MAX_SPLIT = 4;

/**
 * A form's reading, after a ▶ playing it from the 客委會 recordings `recs` when they have it. One
 * with alternatives (便宜大碗 詔安 pienˋ/penˋ ngiˋ tai bban^) is each of them, the syllables of the
 * later ones the first has as well greyed (penˋ ngiˋ tai bban^).
 */
function readingHtml(f: SiteForm, d: number, recs?: Recordings, variety = f[2]): string {
  const one = (p: string, dim: number[] = []) => `${playButton(clipsOf(recs, f[0], p), `播放「${f[0]}」${p}`, "before")}${pinyinHtml(p, d, variety, dim)}`;
  const note = annotationHtml(d, f[2], f[0], f[1]);
  // What the lists' 備註 say of the readings, in grey: 本讀 or 口語 after each, and the readings the 標音 lacks after them.
  const said = readingLabelsOf(d, f[2], f[0], f[1]);
  const label = (k: number) => (said?.[4][k] ? `<span class="rd-label">${esc(said[4][k]!)}</span>` : "");
  const extra = (said?.[5] ?? []).map(([l, p]) => `<span class="rd-extra"><span class="rd-label">${esc(l)}</span>${pinyinHtml(p, d, variety)}</span>`).join("");
  const alts = f[1].includes("/") ? pinyinAlternatives(f[1], hanziLength(f[0])) : [];
  if (alts.length < 2 || alts.length > MAX_SPLIT) return one(f[1]) + label(0) + extra + note;
  const first = alts[0]!.split(" ");
  return (
    alts
      .map((p, k) => {
        const ss = p.split(" ");
        return `<span class="rd-alt">${one(p, k && ss.length === first.length ? ss.flatMap((x, i) => (x === first[i] ? [i] : [])) : [])}${label(k)}</span>`;
      })
      .join(SEP) +
    extra +
    note
  );
}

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
  const mainHtml = (f: SiteForm) => `${f[0] !== wordHanzi ? `${wordLink(conceptWord(cis, f[0], x[0])?.[0], f[0], "fh")} ` : ""}${readingHtml(f, d, recs, "")}`;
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
  return readingRow(
    d,
    lines.map((l) => `${shownTags(d, l.tags).map(varietyTag).join("")}${l.html}`),
    `${wordingsHtml([
      ...wordingGroups(cis, d, forms, wordHanzi, false, recs, x[0]),
      ...wordingGroups(cis, d, more.filter((f) => !forms.some((g) => g[0] === f[0])), wordHanzi, true, undefined, x[0]),
    ])}${variantWordingsHtml(x, d)}${oldWordingsHtml(x, d)}`,
  );
}

/**
 * A dialect that has the word only as another wording: its readings of the word, and the entries'
 * other wordings (the dialect's headword …), its earlier hanzi last. `entryForms`: every form of the
 * dialect's entries, to tag base forms.
 */
function alternateRow(cis: number[], d: number, forms: SiteForm[], entryForms: SiteForm[], x: IndexWord, recs?: Recordings): string {
  const base = baseVariety(d, entryForms);
  const tag = (v: string) => (v || base ? varietyTag(v || base) : "");
  const html = forms.map((f) => `<span class="form">${tag(f[2])}${readingHtml(f, d, recs)}</span>`).join(SEP);
  return readingRow(d, [html], wordingsHtml(wordingGroups(cis, d, entryForms, x[1], true, recs, x[0])) + variantWordingsHtml(x, d) + oldWordingsHtml(x, d));
}


/** Readings and wordings from other concepts where the word is another wording, shown with the word's own (see site/also.ts). */
interface Merged {
  /** those concepts */
  cis: number[];
  /** dialect → forms to add */
  forms: Map<number, SiteForm[]>;
  /** dialect → [variety, readings] to add to the word's reading as 又音 */
  readings: Map<number, [string, string[]][]>;
  /** dialect → every form of its entries there: its other wordings (屙痢肚: 四縣 屙瀉𣲩, 海陸 屙落𣲩) */
  wordings: Map<number, SiteForm[]>;
  /** dialects naming the word only in the gloss there */
  mentioned: number[];
}
const noneMerged = (): Merged => ({ cis: [], forms: new Map(), readings: new Map(), wordings: new Map(), mentioned: [] });

/** What the site says of a dialect naming the word only in its gloss, in 各腔對照 where its reading would be. */
const MENTIONED_NOTE = "詞義說明提到這個說法，原資料沒有標音。";

/**
 * Rows of one word over the concepts shown, one per dialect: headword dialects in full, other
 * wordings, gloss mentions; plus what is `merged` from other concepts. The dialects not having the
 * word there too, with only what they say instead (發閼: 四縣 發譴, 詔安 起性地), and the headwords of a
 * dialect's other entries beside the word.
 */
function wordRows(cis: number[], x: IndexWord, details: DetailEntry[][], merged: Merged): string {
  const rows: string[] = [];
  const linked = [...cis, ...merged.cis];
  const mentioned = new Set([...cis.flatMap((ci) => roleIn(x, ci).mentioned), ...merged.mentioned]);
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
        altEntries.push(wordingsOf(e));
      } else {
        rest.push(...wordingsOf(e));
        return;
      }
      recorded.push([ci, e]);
    });
    rest.push(...(merged.wordings.get(d) ?? []));
    const recs = recordingsOf(recorded);
    const extra = merged.forms.get(d) ?? [];
    const withExtra = (fs: SiteForm[][]) => addReadings(x[1], mergeForms([...fs, extra]), merged.readings.get(d) ?? []);
    if (heads.length) rows.push(dialectRows(linked, d, withExtra(heads.map((e) => e[1])), heads[0]![6][1], x, recs, [...heads.flatMap(wordingsOf), ...altEntries.flat(), ...rest]));
    else if (alts.length || extra.length) {
      rows.push(alternateRow(linked, d, withExtra(alts), [...altEntries.flat(), ...rest], x, recs));
    } else if (rest.length || mentioned.has(d)) {
      // Named only in the gloss: no reading, which the site says in red where it would be (as its notes on readings).
      const reading = mentioned.has(d) ? `<span class="annot">${MENTIONED_NOTE}</span>` : `<span class="fp none">—</span>`;
      rows.push(readingRow(d, [reading], wordingsHtml(wordingGroups(linked, d, rest, x[1], true, undefined, x[0]))));
    }
  });
  return rows.join("");
}

/** Dialects of a concept that name `hanzi` only in the gloss (亦可說「…」). */
const mentionedIn = (detail: DetailEntry[], hanzi: string) =>
  detail.filter((e) => !e[1].some((f) => f[0] === hanzi) && e[2].includes(`「${hanzi}`)).map((e) => e[0]);

/** What the lists' 備註 of an entry say of the word's use (src/entry-notes.ts), if that is what it says: under the meaning. */
const useNote = (e: DetailEntry) => (e[5] && noteKind(e[5], e[1].map((f) => f[0])) === "use" ? e[5] : undefined);

/** A note on use as HTML, the words of dialect `d` it quotes linked (「異…」: the word 異, written without the …), not `self`. */
function useLinked(text: string, d: number, self: IndexWord): string {
  const wordOf = (h: string) => (wordsByHanzi().get(h) ?? []).find((y) => y !== self && dialectsOf(y).includes(d));
  return linesHtml(text).replace(/「([^「」<>]+)」/g, (all, h: string) => {
    const x = wordOf(h) ?? wordOf(h.replaceAll("…", ""));
    return x ? `「${wordLink(x[0], h, "", "", d)}」` : all;
  });
}

/**
 * Gloss of the word's concepts, without the examples and other wordings quoted in it (they are among the examples and 其他說法)
 * and with its notes on other wordings under it (notesOf), so dialects quoting their own wordings there share the meaning;
 * glosses (and notes) that differ in punctuation only are one. The glosses of the dialects listing the word come first (in （）
 * beside the headword too), with a chip for each of those dialects when not all the word's dialects
 * share it (a dialect listing it only in a local variety's 【】 named with the variety). The glosses
 * only other words have (the dialect's headword is another word: 詔安「快活」 for 鬆爽) follow, marked as
 * that word's: 「快活」的詞義, or 「浴堂」的其他說法 where the word is another wording there, in the other
 * concepts with it (`also`) too. A word not on the word list counts the dialects using it as its own (the page says whose
 * wording it is).
 */
function glossHtml(w: IndexWord, cis: number[], details: DetailEntry[][], also: number[], alsoDetails: DetailEntry[][]): string {
  const varietyLabels = (ci: number, d: number) =>
    (varietyHeads.get(w[0]) ?? []).filter(([c, x]) => c === ci && x === d).map(([, , v]) => `${dialectName(d)}${varietyName(d, v)}`);
  /** the headword of a dialect's entry, linked */
  const headsIn = (ci: number, e: DetailEntry) => {
    const hs = (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && roleIn(x, ci).heads.includes(e[0]));
    return hs.length ? hs.map(quotedLink).join("") : `「${esc(e[1][0]?.[0] ?? e[6][0])}」`;
  };
  const own: { g: string; d: number; ci: number; labels: string[]; notes: GlossNote[]; use?: string }[] = [];
  const borrowed: { g: string; d: number; ci: number; heads: string; alt: boolean; notes: GlossNote[]; use?: string }[] = [];
  cis.forEach((ci, k) => {
    const r = roleIn(w, ci);
    for (const e of details[k]!) {
      const d = e[0];
      if (r.heads.includes(d)) own.push({ g: meaningOf(e), d, ci, labels: [dialectName(d)], notes: notesOf(e), use: useNote(e) });
      else if (r.varieties.includes(d)) own.push({ g: meaningOf(e), d, ci, labels: varietyLabels(ci, d), notes: notesOf(e), use: useNote(e) });
      else if (r.synonyms.includes(d)) own.push({ g: meaningOf(e), d, ci, labels: [dialectName(d)], notes: notesOf(e), use: useNote(e) });
      else {
        const alt = r.mentioned.includes(d) || e[1].some((f) => f[0] === w[1]);
        if (alt && !certified(w)) {
          own.push({ g: meaningAs(e, w[1]), d, ci, labels: [dialectName(d)], notes: [] });
          continue;
        }
        borrowed.push({ g: meaningOf(e), d, ci, heads: headsIn(ci, e), alt, notes: notesOf(e), use: useNote(e) });
      }
    }
  });
  also.forEach((ci, i) => {
    for (const e of alsoDetails[i]!)
      if (e[1].some((f) => f[0] === w[1]) || mentionedIn([e], w[1]).length) borrowed.push({ g: meaningAs(e, w[1]), d: e[0], ci, heads: headsIn(ci, e), alt: true, notes: [] });
  });
  const eachOnce = (gs: string[]) => gs.filter((g, i) => gs.findIndex((x) => meaningKey(x) === meaningKey(g)) === i);
  const ownGlosses = eachOnce(own.map((x) => x.g));
  const ownDialects = new Set(own.map((x) => x.d));
  const said = new Set(ownGlosses.map(meaningKey));
  const otherGlosses = eachOnce(borrowed.map((x) => x.g)).filter((g) => !said.has(meaningKey(g)));
  const chips = (ds: { d: number; labels: string[] }[]) =>
    [...new Set([...ds].sort((a, b) => a.d - b.d).flatMap((x) => x.labels))].map(dialectChip).join("");
  // 「來自「甘」詞條，…」 (meaningAs): the headword linked.
  const ownText = (g: string) =>
    linesHtml(g).replace(/^來自「([^」]+)」詞條/, (all, h: string) => {
      const x = conceptWord(cis, h, w[0]);
      return x ? `來自${quotedLink(x)}詞條` : all;
    });
  const ownItem = (g: string) => {
    const mine = own.filter((x) => meaningKey(x.g) === meaningKey(g));
    const all = [...ownDialects].every((d) => mine.some((x) => x.d === d));
    return `<li><p class="gloss">${ownText(g)}${all ? "" : chips(mine)}</p></li>`;
  };
  const otherItem = (g: string) => {
    const parts = new Map<string, { d: number; labels: string[] }[]>();
    for (const x of borrowed.filter((y) => meaningKey(y.g) === meaningKey(g))) pushTo(parts, `${x.heads}的${x.alt ? "其他說法" : "詞義"}`, { d: x.d, labels: [dialectName(x.d)] });
    const title = [...parts].map(([key, ds]) => `${key}${chips(ds)}`).join("　");
    return `<li class="borrowed"><p class="also-title">${title}</p><p class="also-gloss">${linesHtml(g)}</p></li>`;
  };
  // The notes (「赴毋著」即為來不及…, and asides) under the meanings, the other words' too, each once, with the dialects
  // saying it where not all do; the related words they name linked.
  // What the lists' 備註 say of the word's use (src/entry-notes.ts) last of an entry's, the words it quotes linked.
  const notes = [...own, ...borrowed.map((x) => ({ ...x, labels: [dialectName(x.d)] }))].flatMap((x) => [
    ...x.notes.map((n) => ({ n: n.text, html: notesLinked(n, x.ci, x.d), d: x.d, labels: x.labels })),
    ...(x.use ? [{ n: x.use, html: useLinked(x.use, x.d, w), d: x.d, labels: x.labels }] : []),
  ]);
  const glossDialects = new Set([...own, ...borrowed].map((x) => x.d));
  const noteTexts = eachOnce(notes.map((x) => x.n));
  const noteItem = (n: string) => {
    const mine = notes.filter((x) => meaningKey(x.n) === meaningKey(n));
    const all = [...glossDialects].every((d) => mine.some((x) => x.d === d));
    return `<li>${mine[0]!.html}${all ? "" : chips(mine)}</li>`;
  };
  const notesHtml = noteTexts.length ? `<ul class="gloss-notes">${noteTexts.map(noteItem).join("")}</ul>` : "";
  if (ownGlosses.length === 1 && !otherGlosses.length) return `<p class="gloss">${ownText(ownGlosses[0]!)}</p>${notesHtml}`;
  return `<ul class="glosses">${[...ownGlosses.map(ownItem), ...otherGlosses.map(otherItem)].join("")}</ul>${notesHtml}`;
}

/** The word ID of related word `hanzi` of a concept's dialect. */
const relatedId = (ci: number, d: number, hanzi: string) => relatedByConcept.get(ci)?.find(([x, id]) => x === d && hanziOfId(id) === hanzi)?.[1];

/** A note's text, the related words it names linked to their pages (「<a>下想</a>」則為「下截」; 插事嫲（<a>葉煠嫲</a>）), but word `self`. */
function notesLinked(n: GlossNote, ci: number, d: number, self?: number): string {
  let html = linesHtml(n.text);
  for (const h of n.related) {
    const id = relatedId(ci, d, h);
    if (id === undefined || id === self) continue;
    const at = new RegExp(`(?<=[「（／])${esc(h).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[」（）／])`);
    html = html.replace(at, `<a href="${BASE}w/${id}">${esc(h)}</a>`);
  }
  return html;
}

/**
 * 相關詞: the related words the glosses of the word's concepts name in its dialects (上想: 下想), and the words whose glosses
 * name it (好: 毋好), each once (relatedHtml: linked).
 */
function relatedIds(w: IndexWord, cis: number[]): number[] {
  const ids: number[] = [];
  for (const ci of cis) {
    const mine = new Set(dialectsOf(w).filter((d) => roleIn(w, ci).heads.includes(d) || !certified(w)));
    for (const [d, id] of relatedByConcept.get(ci) ?? []) if (mine.has(d) || !mine.size) ids.push(id);
  }
  for (const [ci, d] of relatedOf.get(w[0]) ?? []) ids.push(...(wordsByConcept.get(ci) ?? []).filter((x) => roleIn(x, ci).heads.includes(d)).map((x) => x[0]));
  return [...new Set(ids)].filter((id) => id !== w[0]);
}

const relatedHtml = (w: IndexWord, cis: number[]) => relatedIds(w, cis).map((id) => `<a href="${BASE}w/${id}">${esc(hanziOfId(id) ?? String(id))}</a>`).join("、");

/** 同形詞: the other words written the same, each with its level and meaning (鼻 鼻子, 聞、嗅, 鼻涕). */
function sameFormHtml(w: IndexWord): string {
  const others = (wordsByHanzi().get(w[1]) ?? []).filter((x) => x !== w);
  const item = (x: IndexWord) => {
    const levels = levelsIn(x, new Set());
    return `<a href="${BASE}w/${x[0]}">${(levels.length ? levels : [UNLEVELED]).map(levelChip).join("")}${esc(glossOf(x).replace(/\s*\n\s*/g, " "))}</a>`;
  };
  return others.map(item).join("");
}

/**
 * Links looking the word up in 哈客網路學院's 客語辭典 and in 教育部臺灣客語辭典. The latter searches
 * by POST only (its search_list/?keyword= fills the box, no results): a form opening its result page
 * in a new tab, every dialect, 詞目音讀 (mode 1); category is its dialects' digits, 1 四縣 to 6 南四縣.
 */
const dictionaryLinks = (hz: string) =>
  `<a href="https://elearning.hakka.gov.tw/hakka/dictionary?keyword=${encodeURIComponent(hz)}" target="_blank" rel="noopener" title="${esc(`在哈客網路學院的客語辭典查「${hz}」`)}">哈客網 ↗</a>` +
  `<form method="post" action="https://hakkadict.moe.edu.tw/search_list/" target="_blank"><input type="hidden" name="keyword" value="${esc(hz)}" /><input type="hidden" name="mode" value="1" /><input type="hidden" name="category" value="123456" /><input type="hidden" name="condition" value="0" />` +
  `<button type="submit" class="link" title="${esc(`在教育部臺灣客語辭典查「${hz}」`)}">教育部 ↗</button></form>`;

/**
 * The headword with, at its right, its tags (`tags`: level, category, part of speech) over the
 * links to the dictionaries; under it when there is no room.
 */
const titleHtml = (hanzi: string, tags: string) =>
  `<div class="title-row"><h1>${esc(hanzi)}</h1><div class="title-side">${tags}<div class="dicts">${dictionaryLinks(hanzi)}</div></div></div>`;

/**
 * What a word's page says about it between its headword and its gloss, one row each with its label
 * on the left: 單字, 同形詞, 分類; rows with nothing left out.
 */
function factsHtml(rows: [label: string, html: string, title?: string][]): string {
  const shown = rows.filter(([, html]) => html);
  return `<dl class="facts">${shown
    .map(([label, html, title]) => `<div><dt${title ? ` title="${esc(title)}"` : ""}>${esc(label)}</dt><dd>${html}</dd></div>`)
    .join("")}</dl>`;
}

/** Level and part of speech of a certified word; whose other wording it is otherwise. */
function metaHtml(w: IndexWord, cis: number[]): string {
  if (!certified(w)) {
    const ci = w[2];
    const parents = (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && dialectsOf(w).some((d) => roleIn(x, ci).heads.includes(d)));
    return `<p class="meta other">${parents.map(quotedLink).join("")}的${w[3].length ? "其他說法" : "詞義說明提到的說法"}，不是認證詞彙表上的詞目。</p>`;
  }
  const levels = new Set(cis.map((ci) => idx.concepts[ci]![0]));
  for (const [ci] of synonymHeads.get(w[0]) ?? []) levels.add(idx.concepts[ci]![0]);
  return `<p class="meta">${[...levels].sort((a, b) => a - b).map(levelBadge).join("")}${posOfWord(w).map(posBadge).join("")}</p>`;
}

/**
 * 分類 (under 同形詞): the categories of a certified word's concepts, and the local lists it is a
 * wording of (四縣六堆).
 */
function categoriesHtml(w: IndexWord, cis: number[]): string {
  if (!certified(w)) return "";
  const vs = [...new Set((varietyHeads.get(w[0]) ?? []).map(([, d, v]) => `${dialectName(d)}${varietyName(d, v)}`))];
  const places = vs.map((v) => `<span class="badge variety-head" title="地方說法，列在${esc(v)}詞表">${esc(v)}</span>`).join("");
  const cats = new Set(cis.flatMap((ci) => {
    const cat = idx.concepts[ci]![2];
    return cat >= 0 ? [categoryName(idx.categories[cat] ?? "")] : [];
  }));
  return [...cats].map((c) => `<span>${esc(c)}</span>`).join("") + places;
}

/** Whether an entry's example has the word `hanzi`, not only inside a longer wording of the entry (仰 in 仰脣). */
function usesWording(text: string, hanzi: string, forms: SiteForm[]): boolean {
  const longer = forms.filter((f) => f[0] !== hanzi && f[0].includes(hanzi)).flatMap((f) => matchRanges(text, f[0]));
  return matchRanges(text, hanzi).some(([a, b]) => !longer.some(([s, e]) => s <= a && b <= e));
}

/**
 * Examples: one tab per dialect of the word's concepts, every source merged, only those that use
 * the word: an entry's examples are often in one of its wordings only (屋簷 and not 屋簷頭, or
 * 必線縫 in 詔安 and 暴線縫 elsewhere). Those quoted in the gloss follow the entry's own, also where
 * they use none of its wordings as such (竵竵: 面竵過去). A dialect with none left has its tab disabled. The tab
 * open first: dialect `at` (the page reached from its example), else one chosen in the filter.
 */
/** The example panels of the entry page entryExamplesHtml left empty, by dialect: drawn when their tab is first shown. */
let pendingPanels = new Map<number, () => string>();

/** The entry page's example tabs: switched on a click, a panel left empty drawn when its tab is first shown. */
function wireExampleTabs(sec: HTMLElement) {
  const pending = pendingPanels;
  sec.addEventListener("tab", () => {
    const d = Number(sec.dataset.cur);
    const html = pending.get(d);
    const empty = sec.querySelector(`ul.examples[data-panel="${d}"]`);
    if (!html || !empty) return;
    pending.delete(d);
    empty.insertAdjacentHTML("afterend", html());
    empty.remove();
  });
  sec.querySelector(".tabs")!.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button[data-tab]");
    if (b) selectExampleTab(sec, Number(b.dataset.tab));
  });
}

function entryExamplesHtml(w: IndexWord, cis: number[], details: DetailEntry[][], at?: number): string {
  const examples = new Map<number, ExampleRow[]>();
  details.forEach((detail, k) => {
    for (const e of detail) {
      const list = getOr(examples, e[0], () => []);
      e[3].forEach((x, i) => {
        if (e[9] && !e[9].includes(i)) return;
        if (usesWording(x[0], w[1], e[1]) && !list.some((y) => y[0] === x[0])) list.push([x[0], x[1], x[2], exampleReadings(cis[k]!, e, i), x[3]]);
      });
      for (const x of quotedExamples(e)) {
        const mine = usesWording(x[0], w[1], e[1]) || !e[1].some((f) => matchRanges(x[0], f[0]).length);
        if (mine && !list.some((y) => y[0] === x[0])) list.push(x);
      }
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
  // Only the tab shown first is segmented now; the others when first shown (wireExampleTabs): each dialect has a lexicon of its own.
  pendingPanels = new Map();
  const panels = exDialects
    .map((d) => {
      const panel = (hidden: boolean) => examplesHtml(examples.get(d)!, d, [w[1]], [w[0]], "examples", ` data-panel="${d}"${hidden ? " hidden" : ""}`);
      if (d === firstTab) return panel(false);
      pendingPanels.set(d, () => panel(false));
      return `<ul class="examples" data-panel="${d}" hidden></ul>`;
    })
    .join("");
  // 其他例句 (showOtherExamples): the tab's dialect's, under its examples. With no examples of its
  // own the section shows only when the word has some there.
  const other = `<details class="other-ex" hidden><summary><h3>其他例句${infoTip(`其他詞的例句裡用到「${esc(w[1])}」、連結到本詞條的句子，依級別排列。`, "其他例句的說明")}</h3><span class="count"></span></summary>
    <ul class="examples other-list"></ul></details>`;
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

/**
 * The examples using a word of no list (本站補充, 相關詞): other words' examples, so as a word's 其他例句 are
 * (showOtherExamples), folded under a tab for each dialect of `ds` having some, their count beside the heading,
 * drawn when open (wireUsesSection). The tab first shown as a word's (entryExamplesHtml): dialect `at`, else one
 * chosen in the filter. Empty without any.
 */
function usesSection(hits: ExampleUse[], ds: number[], hanzi: string, at?: number): string {
  const has = (d: number) => hits.some((h) => h.dialects.includes(d));
  const shown = ds.filter(has);
  if (!shown.length) return "";
  const chosen = selectedDialects();
  const first = (at !== undefined && shown.includes(at) ? at : undefined) ?? shown.find((d) => chosen.has(d)) ?? shown[0]!;
  const tabs = ds.map((d) => exampleTab(d, has(d), d === first)).join("");
  return `<section class="ex-sec" data-cur="${first}"><h2>例句</h2><div class="tabs" role="tablist">${tabs}</div>
    <p class="note">「${esc(hanzi)}」不是詞表上的詞，沒有自己的例句。</p>
    <details class="other-ex"${at !== undefined ? " open" : ""}><summary><h3>其他例句${infoTip(`其他詞的例句裡用到「${esc(hanzi)}」的句子，依級別排列。`, "其他例句的說明")}</h3><span class="count"></span></summary>
    <ul class="examples other-list"></ul></details></section>`;
}

/** usesSection's tabs: the shown dialect's examples, drawn when the fold is open. */
function wireUsesSection(hits: ExampleUse[], id: number) {
  const sec = app().querySelector<HTMLElement>(".ex-sec");
  if (!sec) return;
  const box = sec.querySelector<HTMLDetailsElement>(".other-ex")!;
  const list = box.querySelector<HTMLElement>("ul")!;
  const draw = () => {
    const d = Number(sec.dataset.cur);
    const hs = hits.filter((h) => h.dialects.includes(d));
    box.querySelector(".count")!.textContent = `${hs.length} 句`;
    if (box.open) drawInBatches(list, hs.map((h) => () => exampleHitHtml(h, [id], d)), false);
  };
  sec.querySelector(".tabs")!.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button[data-tab]");
    if (b) selectExampleTab(sec, Number(b.dataset.tab));
  });
  sec.addEventListener("tab", draw);
  box.addEventListener("toggle", () => box.open && draw());
  draw();
}

/**
 * 各腔對照 of a word of no list (本站補充, 相關詞), as a word's (renderEntry): a row for each dialect `rows` names, whether it
 * says this word (no reading: the lists have none) and its other wordings; the 其他說法 column only where a dialect has some.
 */
function unlistedComparisonHtml(rows: [d: number, own: boolean, wordings: string][]): string {
  if (!rows.length) return "";
  const two = rows.some(([, , w]) => w);
  const cols = two ? `<li class="cols"><span class="dn"></span><span class="rdcol">發音</span><span class="wdcol">其他說法</span></li>` : "";
  const lis = rows.map(([d, own, w]) => readingRow(d, [`<span class="fp none">${own ? "原資料未標音" : "—"}</span>`], w)).join("");
  return `<section><h2>各腔對照</h2><div class="word-group"><ul class="readings${two ? " two" : ""}">${cols}${lis}</ul></div></section>`;
}

/**
 * 各腔對照 rows of a word this site adds: each dialect whose examples use it or the others of the same meaning (extra-words.tsv
 * `same`: 夜市, 夜市仔; uses.json; offline without it, the dialects the file names), whether it uses this one and the
 * others it uses.
 */
async function extraComparison(id: number, others: number[]): Promise<[number, boolean, string][]> {
  const uses = await loadUses().catch(() => undefined);
  const usedIn = (w: number, d: number) => (uses ? (uses[d]?.get(w) ?? 0) > 0 : !!extraWords.get(w)?.[2].includes(d));
  return idx.dialects.flatMap((_, d): [number, boolean, string][] => {
    const own = usedIn(id, d);
    const said = others.filter((w) => usedIn(w, d));
    if (!own && !said.length) return [];
    return [[d, own, said.map((w, i) => `<span class="form">${wordLink(w, extraWords.get(w)![1], "fh")}${i < said.length - 1 ? SEP : ""}</span>`).join("")]];
  });
}

/**
 * The page of a word this site adds (data/mapping/extra-words.tsv), laid out as a word's (renderEntry): what it is, what the
 * site says of it (in red, as the site's notes on readings), the examples where the 分析 segmentation finds it, the word
 * marked in them, and the dialects using it with the words of the same meaning. No readings or gloss: the word lists have
 * none for it.
 */
async function renderExtraEntry([id, hanzi, ds, others = [], note]: ExtraWord, at?: number) {
  const examples = await loadForPage(loadExamples, "例句");
  if (!examples) return;
  const comparison = unlistedComparisonHtml(await extraComparison(id, others));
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
        ${titleHtml(hanzi, `<p class="meta">${levelChip(SUPPLEMENT)}</p>`)}
        <p class="meta other">本站依例句補充的詞，不是認證詞彙表上的詞目：例句用到它，詞表沒有收。原資料沒有它的讀音和詞義。</p>
        ${note ? `<p class="annot">${esc(note)}</p>` : ""}
        ${factsHtml([["單字", charLinks(hanzi)]])}
      </header>
      ${usesSection(hits, ds, hanzi, at) || `<section><h2>例句</h2><p class="status">沒有例句</p></section>`}
      ${comparison}
      <section class="source"><h2>資料來源</h2><p class="status">本站補充，客委會的詞表沒有這個詞。例句的出處標在各句下方。</p></section>
      <p class="id">ID：${id}</p>
    </article>`;
  wireUsesSection(hits, id);
  markReachedFrom(at);
  await showView();
}

/**
 * The page of a related word that is no word of the lists (src/related.ts), laid out as a word's (renderEntry): whose related
 * word it is (「上想」的相關詞), for each concept whose gloss names it what the notes say of it, the dialects saying it where
 * not all do; the examples using it; the dialects naming it; the list entries naming it as 資料來源. No reading: the lists
 * give none.
 */
async function renderRelatedEntry(id: number, hanzi: string, at?: number) {
  const places = relatedOf.get(id) ?? [];
  const cis = [...new Set(places.map(([ci]) => ci))];
  const details = await loadForPage(() => Promise.all(cis.map(conceptDetail)));
  if (!details) return;
  const examples = await loadForPage(loadExamples, "例句");
  if (!examples) return;
  const addr = here();
  const found = await examplesUsing(examples, id, [hanzi], (ci) => idx.concepts[ci]![0], undefined, () => here() === addr);
  if (!found) return;
  const ds = [...new Set(places.map(([, d]) => d))].sort((a, b) => a - b);
  const naming = (ci: number) => places.filter(([c]) => c === ci).map(([, d]) => d);
  const heads = new Set<number>();
  const items = cis.map((ci, k) => {
    const mine = naming(ci);
    const headWords = (wordsByConcept.get(ci) ?? []).filter((x) => mine.some((d) => roleIn(x, ci).heads.includes(d)));
    for (const x of headWords) heads.add(x[0]);
    const notes = details[k]!.filter((e) => mine.includes(e[0])).flatMap((e) =>
      notesOf(e)
        .filter((n) => n.related.includes(hanzi))
        .map((n) => ({ text: n.text, html: notesLinked(n, ci, e[0], id), d: e[0] })),
    );
    const texts = [...new Set(notes.map((n) => meaningKey(n.text)))];
    const lines = texts.map((key) => {
      const same = notes.filter((n) => meaningKey(n.text) === key);
      const all = mine.every((d) => same.some((n) => n.d === d));
      return `<li>${same[0]!.html}${all ? "" : same.map((n) => dialectChip(dialectName(n.d))).join("")}</li>`;
    });
    return `<li class="borrowed"><p class="also-title">${headWords.map(quotedLink).join("")}的相關詞${mine.map((d) => dialectChip(dialectName(d))).join("")}</p><ul class="gloss-notes">${lines.join("")}</ul></li>`;
  });
  const headLinks = [...heads].map((x) => wordsById.get(x)!);
  // 資料來源: the list entries whose glosses name it, of the dialects naming it, as a word's other-wording concepts.
  const hctx = historyContext();
  const sources = cis
    .map((ci, k) => {
      const [level, code] = idx.concepts[ci]!;
      const mine = naming(ci);
      return versionsHtml(hctx, { year: idx.year, level, code }, "（相關詞）", details[k]!.filter((e) => mine.includes(e[0])).map(versionOf));
    })
    .join("");
  document.title = `${hanzi}｜植碘 ciidien`;
  app().innerHTML = `
    <article class="entry">
      ${entryBar(`w/${id}`, `客語「${hanzi}」`)}
      <header>
        ${titleHtml(hanzi, `<p class="meta">${relatedChip()}</p>`)}
        <p class="meta other">${headLinks.map(quotedLink).join("")}詞義說明提到的相關說法，不是認證詞彙表上的詞目。原資料沒有它的讀音。</p>
        ${factsHtml([
          ["單字", charLinks(hanzi)],
          ["相關詞", headLinks.map((x) => `<a href="${BASE}w/${x[0]}">${esc(x[1])}</a>`).join("、"), "詞義說明裡提到的相關說法"],
        ])}
      </header>
      <section><h2>華語詞義</h2><ul class="glosses">${items.join("")}</ul></section>
      ${usesSection(found, ds, hanzi, at)}
      ${unlistedComparisonHtml(ds.map((d) => [d, true, ""]))}
      <section class="source"><h2>資料來源</h2>${sources}</section>
      <p class="id">ID：${id}</p>
    </article>`;
  wireUsesSection(found, id);
  markReachedFrom(at);
  await showView();
}

/** The dialect a word's page was reached from (an example's): its rows in 各腔對照 marked. */
function markReachedFrom(at?: number) {
  if (at !== undefined) app().querySelectorAll(`.word-group .readings > li[data-d="${at}"]`).forEach((li) => li.classList.add("at"));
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
    return renderExtraEntry(extra, at);
  }
  const related = relatedWords.get(id);
  if (related !== undefined) {
    addRecent(id);
    return renderRelatedEntry(id, related, at);
  }
  const w = wordsById.get(id);
  if (!w) {
    showStatus(`找不到詞條 ${esc(String(id))}。<a href="${BASE}">回到搜尋</a>`);
    return;
  }
  addRecent(id);
  const cis = conceptsOf(w);
  const also = w[7] ?? [];

  // Readings: the word's, its rows naming in 其他說法 what the dialects say besides or instead (the other
  // headwords and wordings of its concepts, those only named in their glosses too, linked, their
  // readings on their own pages). What is said in the other concepts where the word is another
  // wording is in 其他說法 too.
  const loaded = await loadForPage(async () => {
    const [details, alsoDetails, histories] = await Promise.all([
      Promise.all(cis.map(conceptDetail)),
      Promise.all(also.map(conceptDetail)),
      Promise.all(cis.map(loadHistory)),
    ]);
    return { details, alsoDetails, histories };
  });
  if (!loaded) return;
  const { alsoDetails, histories } = loaded;
  // As the word has them (a homograph of the site's: its own, entriesFor); 資料來源 the source's.
  const sourceDetails = loaded.details;
  const details = sourceDetails.map((d, k) => entriesFor(w, cis[k]!, d));

  // Where the word is also another wording of other concepts, the readings there join its rows.
  const own = new Map<number, SiteForm[]>();
  for (const detail of details) {
    for (const e of detail) {
      const fs = e[1].filter((f) => f[0] === w[1]);
      if (fs.length) getOr(own, e[0], () => []).push(...fs);
    }
  }
  const merged: Merged = { ...noneMerged(), cis: also };
  for (const detail of alsoDetails) {
    const { forms, readings } = alsoReadings(w[1], own, detail);
    for (const [d, rs] of readings) getOr(merged.readings, d, () => []).push(...rs);
    for (const [d, fs] of forms) getOr(merged.forms, d, () => []).push(...fs);
    for (const e of detail) getOr(merged.wordings, e[0], () => []).push(...wordingsOf(e));
    merged.mentioned.push(...mentionedIn(detail, w[1]));
  }
  const ownMentioned = new Set(cis.flatMap((ci) => roleIn(w, ci).mentioned));
  merged.mentioned = merged.mentioned.filter((d) => !own.has(d) && !ownMentioned.has(d));

  const group = (head: string, rows: string) => {
    // The 其他說法 column only where some dialect has other wordings.
    const two = /class="wdcol">(?!<\/div>)/.test(rows);
    const cols = two ? `<li class="cols"><span class="dn"></span><span class="rdcol">發音</span><span class="wdcol">其他說法</span></li>` : "";
    return `<div class="word-group">${head}<ul class="readings${two ? " two" : ""}">${cols}${rows}</ul></div>`;
  };
  // By meaning where a dialect says its concepts with different words (site/meanings.ts), the
  // concepts where the word is another wording among them.
  // A homograph of the site's there (its own, or one folded into the word): its meaning.
  const conceptGloss = (ci: number) => (homographRows(w[0], ci) ? homographGloss(w, ci) : idx.concepts[ci]![3]);
  const detailsOf = new Map([...cis.map((ci, k) => [ci, details[k]!] as const), ...also.map((ci, i) => [ci, alsoDetails[i]!] as const)]);
  const split = wordsDiffer(byMeaning(cis, conceptGloss).map((g) => g.flatMap((ci) => detailsOf.get(ci)!)));
  const meaningGroup = (g: number[]) => {
    const levels = [...new Set(g.map((ci) => idx.concepts[ci]![0]))].sort((a, b) => a - b);
    const mentioned = g.filter((ci) => also.includes(ci)).flatMap((ci) => mentionedIn(detailsOf.get(ci)!, w[1]));
    const rows = wordRows(g, w, g.map((ci) => detailsOf.get(ci)!), { ...noneMerged(), mentioned });
    return group(`<h3 class="meaning">${linesHtml(conceptGloss(g[0]!))}${levels.map(levelBadge).join("")}</h3>`, rows);
  };
  const groups = split
    ? byMeaning([...cis, ...also], conceptGloss).map(meaningGroup).join("")
    : group("", wordRows(cis, w, details, merged));

  // 資料來源: the source text of each list entry, this year's first, then the earlier years' (the
  // word's own concepts, not the ones it is only another wording in), the other-wording ones last.
  // Each list entry with what changed there against the lists before it (none for the other
  // wordings' concepts: their records are on their own entry pages), the timeline at the left.
  const hctx = historyContext();
  const forms = [w[1], ...(oldHanzi.get(id) ?? []).map((r) => r[1])];
  const past = historyHtml(
    cis.map((ci, k) => historyInput(ci, histories[k]!, sourceDetails[k]!, { forms, idOf: (h) => conceptWord([ci], h)?.[0] })),
    hctx,
  );
  const sourceItem = (ci: number, detail: DetailEntry[], note: string, withRecord: boolean) => {
    const [level, code] = idx.concepts[ci]!;
    const place = { year: idx.year, level, code };
    return versionsHtml(hctx, place, note, detail.map(versionOf), withRecord ? past.recordAt(place) : undefined);
  };
  const sources = timelineHtml(
    [
      ...cis.map((ci, k) => {
        const [level, code] = idx.concepts[ci]!;
        return { key: past.keyAt(k, { year: idx.year, level, code }), html: sourceItem(ci, sourceDetails[k]!, "", true) };
      }),
      ...past.sources,
      ...also.map((ci, i) => ({ html: sourceItem(ci, alsoDetails[i]!, "（其他說法）", false) })),
    ],
    past.links,
  );

  document.title = `${w[1]}｜植碘 ciidien`;
  app().innerHTML = `
    <article class="entry">
      ${entryBar(`w/${id}`, `客語「${w[1]}」：${glossOf(w).replace(/\s*\n\s*/g, " ")}`)}
      <header>
        ${titleHtml(w[1], certified(w) ? metaHtml(w, cis) : "")}
        ${certified(w) ? "" : metaHtml(w, cis)}
        ${factsHtml([
          ["單字", charLinks(w[1], w)],
          ["同形詞", sameFormHtml(w), "寫法相同的其他詞"],
          ["相關詞", relatedHtml(w, cis), "詞義說明裡提到的相關說法"],
          ["分類", categoriesHtml(w, cis)],
        ])}
      </header>
      <section><h2>華語詞義</h2>${glossHtml(w, cis, details, also, alsoDetails)}</section>
      ${entryExamplesHtml(w, cis, details, at)}
      <section><h2>各腔對照</h2>${groups}</section>
      ${familyHtml(w[1], wordFamily(w, [...cis, ...also], relatedIds(w, cis)))}
      <section class="source"><h2>資料來源</h2>${sources}${past.scope ? `<p class="hist-scope">${esc(past.scope)}</p>` : ""}</section>
      <p class="id">ID：${id}</p>
    </article>`;

  markReachedFrom(at);
  const sec = app().querySelector<HTMLElement>(".ex-sec");
  if (sec) wireExampleTabs(sec);
  const fam = app().querySelector<HTMLElement>(".family .fam");
  if (fam) familyLines(fam);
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
