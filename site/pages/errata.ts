/** 勘誤表 (/errata/<year>): the fixes npm run extract made to a year's source files. */
import { pushTo } from "../../src/collections.ts";
import { ERRATUM_KINDS, type ErratumKind } from "../../src/errata.ts";
import type { SiteErratum } from "../../src/site-data.ts";
import { cached, dialectName, DOWNLOAD_PAGE, editionLabel, fetchData, idx } from "../data.ts";
import { esc } from "../html.ts";
import { app, foldCard, infoTip, loadForPage, subCard, wordLink } from "../ui.ts";
import { linesChange, readingChange, swapChange, textChange, wholeChange } from "../textdiff.ts";
import { showView } from "../views.ts";
import { unicodeHref } from "../route.ts";
import { codeHtml } from "./changes.ts";
import { listsHead } from "./lists.ts";

/** Each kind's heading, and what the section's fixes are. */
const ERRATUM_INFO: Record<ErratumKind, [string, string]> = {
  cell: ["個別更正", "原始檔個別儲存格的錯字、缺漏與誤植，逐筆判斷後更正（data/mapping/corrections.tsv）。"],
  category: ["分類", "分類欄的編號和詞目編號（分類-流水號）不一致時，以編號為準，改用同級別該編號的分類。"],
  pos: ["詞性", "詞性欄大量錯誤的詞表（不是整欄錯位），在其他四腔都收錄且詞性一致時，改用四腔的詞性。"],
  pua: ["造字", "原始檔中的造字（私用區字元）改為 Unicode 漢字；「刪除」是詞目或例句多出的造字。"],
  compat: ["相容漢字", "原始檔中的相容漢字改為同一個字的統一漢字，字形相同、碼位不同，不改會搜尋不到。"],
  remark: ["註記", "原始檔照原樣收錄、沒有更正，但有誤植或疑義的詞條（data/mapping/remarks.tsv）。"],
};
/** Display order of the kinds: remarks after the fixes of single cells, the long part-of-speech list last. */
const ERRATUM_ORDER: ErratumKind[] = ["cell", "remark", "category", "pua", "compat", "pos"];
/** Kinds whose fixes are mostly the same few swaps (詞性 動詞 → 形容詞, a 造字's code point), listed by swap. */
const ERRATUM_BY_SWAP = new Set<ErratumKind>(["pos", "pua", "compat"]);
/** Kinds whose description already gives every fix's reason. */
const REASON_SAID = new Set<ErratumKind>(["category", "pos", "remark"]);

const kindOf = (e: SiteErratum) => ERRATUM_KINDS[e[0]]!;

export const FIELD_NAME: Record<string, string> = {
  code: "編號",
  headword: "詞目",
  pinyin: "標音",
  gloss: "華語詞義",
  glossExamples: "華語詞義／例句",
  examples: "例句",
  translations: "翻譯",
  note: "備註",
  pos: "詞性",
  pos1: "詞性",
  pos2: "詞性",
  category: "分類",
};

/** 中高級 and 高級 sheets have one 華語詞義/例句 column, which corrections of `examples` also match. */
const fieldName = (e: SiteErratum) => (e[5] === "examples" && e[2] >= 3 ? FIELD_NAME.glossExamples! : (FIELD_NAME[e[5]] ?? e[5]));

/** How a fix is shown, as on the 異動紀錄 page: by syllable, by sentence, the changed places, or the two values. */
const FIELD_CHANGE: Record<string, (a: string, b: string) => string> = {
  headword: wholeChange,
  pinyin: readingChange,
  gloss: textChange,
  note: textChange,
  examples: linesChange,
  translations: linesChange,
};

/** A fix: 舊 → 新 with what was removed and what is new marked; an empty side said so. */
function fixHtml(e: SiteErratum): string {
  const [, , , , , field, from, to] = e;
  const empty = (s: string) => `<span class="empty">${s}</span>`;
  if (!from) return `${empty("（空白）")} → <span class="hl">${esc(to)}</span>`;
  if (!to) return `<span class="del">${esc(from)}</span> → ${empty("（空白）")}`;
  return (FIELD_CHANGE[field] ?? swapChange)(from, to).replace(/\n/g, "<br>");
}

const loadErrata = cached((y: number) => fetchData<SiteErratum[]>(`errata/${y}.json`));

/** The reason every fix gives, if they all give the same. */
const sharedReason = (es: SiteErratum[]) => (new Set(es.map((e) => e[8])).size === 1 ? es[0]![8] : "");

/**
 * One fix, in the dialects that have it (the same fix of the same entry in several dialects is one
 * row): where (level and code, headword, dialects, field), the fix unless the list's heading says
 * it, why unless said above.
 */
function itemHtml([e, ...more]: [SiteErratum, ...SiteErratum[]], fix: boolean, why: boolean): string {
  const dialects = [e, ...more].map((x) => dialectName(x[1])).join("、");
  const where = `${wordLink(e[9], e[4])}<span class="of">${esc(dialects)}${kindOf(e) === "remark" ? "" : `・${esc(fieldName(e))}`}</span>`;
  return `<li>${codeHtml(e[2], e[3])}<div>${where}${fix ? `<span class="fix">${fixHtml(e)}</span>` : ""}${
    why && e[8] ? `<span class="why">${esc(e[8])}</span>` : ""
  }</div></li>`;
}

/** Fixes in a list, those of the same entry and fix in several dialects as one. */
function listHtml(es: SiteErratum[], fix: boolean, why: boolean): string {
  const rows = new Map<string, SiteErratum[]>();
  for (const e of es) pushTo(rows, JSON.stringify([e[2], e[3], e[4], fieldName(e), e[6], e[7], e[8], e[9]]), e);
  return `<ol class="wordlist changes errata">${[...rows.values()].map((g) => itemHtml(g as [SiteErratum, ...SiteErratum[]], fix, why)).join("")}</ol>`;
}

/** A kind's card: the fixes (詞性 and 造字 by swap, the most frequent first), a reason they all give said once above them. */
function kindHtml(kind: ErratumKind, es: SiteErratum[]): string {
  const [title, what] = ERRATUM_INFO[kind];
  const reason = REASON_SAID.has(kind) ? "" : sharedReason(es);
  let body: string;
  if (ERRATUM_BY_SWAP.has(kind)) {
    const swaps = new Map<string, SiteErratum[]>();
    for (const e of es) pushTo(swaps, `${e[6]}\u0001${e[7]}`, e);
    const subs = [...swaps.values()].sort((a, b) => b.length - a.length || a[0]![6].localeCompare(b[0]![6]));
    body = `<div class="cg-subs">${subs
      .map((g) => {
        const [, , , , , , from, to] = g[0]!;
        const label = kind !== "pos" ? `<code>${esc(from)}</code> → ${to ? esc(to) : "（刪除）"}` : `${esc(from)} → ${esc(to)}`;
        const why = reason ? "" : sharedReason(g);
        return subCard(label, g.length, `${why ? `<p class="what">${esc(why)}</p>` : ""}${listHtml(g, false, !reason && !why)}`);
      })
      .join("")}</div>`;
  } else body = listHtml(es, kind !== "remark", !reason);
  return foldCard(title, es.length, `<p class="what">${esc(what)}${reason ? `<br>${esc(reason)}` : ""}</p>${body}`);
}

/**
 * Fixes npm run extract made to one year's source files: a card per kind, as on the 異動紀錄 page;
 * 詞性 and 造字 by swap, the most frequent first. A reason every fix of a list gives is said once,
 * above it.
 */
export async function renderErrata(year?: number) {
  const y = year ?? idx.year;
  document.title = `${y === idx.year ? "" : `${editionLabel(y)} 年度`}勘誤表｜植碘 ciidien`;
  if (!idx.errataYears.includes(y)) {
    app().innerHTML = `<article class="lists errata-page">${listsHead("errata", y)}<p class="status">${editionLabel(y)} 年度沒有勘誤表。</p></article>`;
    return;
  }
  const rows = await loadForPage(() => loadErrata(y), "勘誤表");
  if (!rows) return;
  const sections = ERRATUM_ORDER.map((k) => {
    const es = rows.filter((e) => kindOf(e) === k);
    return es.length ? kindHtml(k, es) : "";
  }).join("");
  const fixes = rows.filter((e) => kindOf(e) !== "remark");
  const remarks = rows.length - fixes.length;
  app().innerHTML = `
    <article class="lists errata-page">
      ${listsHead("errata", y)}
      <p class="status">本站整理 ${editionLabel(y)} 年度原始檔時所做的更正，共 ${fixes.length} 筆${remarks ? `；另有註記 ${remarks} 筆（照原樣收錄）` : ""}。詞目是原始檔的寫法${y === idx.year ? "，點選看詞條" : ""}。${infoTip(`以下不逐筆列出的一般整理：全形與半形標點、多餘的空白與換行、零寬字元、歇後語破折號統一為「——」、例句和翻譯其中一句以句號結尾時兩句都補上句號、詞性1 和詞性2 相同時只留一個。原始資料仍以<a href="${DOWNLOAD_PAGE}" rel="noopener">客家委員會公布的檔案</a>為準。造字和相容漢字各年度的對照在<a href="${unicodeHref()}">用字的 Unicode 修正</a>。`, "一般整理的說明")}</p>
      ${sections}
    </article>`;
  await showView();
}
