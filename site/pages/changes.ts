/** 異動紀錄 (/changes/<year>): what each edition changed against the lists before it. */
import { getOr, pushTo } from "../../src/collections.ts";
import type { YearChanges } from "../../src/site-data.ts";
import { cached, changeYears, dialectName, editionLabel, fetchData, historyContext, idx, levelShort, listYear, publishedLevels } from "../data.ts";
import { CHANGE_KINDS, CHANGE_SUBS, conceptHistory, expandSteps, recordItemsHtml, scopeNote, type ChangeClass, type HistoryContext, type HistoryInput, type RecordItem } from "../history.ts";
import { esc } from "../html.ts";
import { changesHref } from "../route.ts";
import { app, chip, foldCard, levelGroup, loadForPage, SEP, subCard, wordLink } from "../ui.ts";
import { showView } from "../views.ts";
import { listsHead } from "./lists.ts";

/** Section of each change class on the 異動紀錄 page: heading and what it lists. */
const CHANGE_SECTIONS: Record<ChangeClass, [string, string]> = {
  hanzi: [
    "用字",
    "詞目或例句把某個字換成同音的另一個字，例如 濞 → 鼻：詞目的讀音不變；例句沒有標音，兩個字要在詞表的讀音裡同音（不計聲調）。依換了哪個字分群，多的在前。",
  ],
  attr: ["詞目屬性", "新增、刪除、合併（幾個詞條併成一條，含同一個詞在各腔的編號不同、後來統一的）、分割（一條分成幾條，含各腔原本同一條、後來分到不同編號的；分到原有的另一條也算分割，不算合併），換了級別或編號，詞性或分類有更動。"],
  headword: ["詞目・讀音", "詞目改寫（換成別的字詞、增減字或調換次序）、詞目括號裡的其他寫法，或讀音有更動。"],
  content: ["其他內容", "詞義說明、例句、翻譯或備註有更動；各欄只改了空格或標點符號的，都列在「格式」（␣ 是增減的空格，⏎ 是換行）。"],
};

const loadChanges = cached((y: number) => fetchData<YearChanges>(`changes/${y}.json`));

/** Level and code of a list entry, as in the 詞表 lists. */
export const codeHtml = (l: number, code: string) => `<span class="code">${esc(levelShort(l))} ${esc(code)}</span>`;

/**
 * 異動紀錄 of one year: every concept that differs from the lists published before it, under each
 * kind of change it has (new, removed, moved or merged, headword written anew, 更改用字, reading,
 * meaning, the rest) with only the changes of that kind, as on the entry page; kinds with
 * subgroups (CHANGE_SUBS, 更改用字 by swap) split into them. Filters: level and dialect.
 */
export async function renderChanges(year: number | undefined, level: number, d: number) {
  const y = year ?? idx.year;
  const label = editionLabel(y);
  document.title = `${label} 年度異動紀錄｜植碘 ciidien`;
  if (!changeYears().includes(y)) {
    app().innerHTML = `<article class="lists errata-page">${listsHead("changes", y)}<p class="status">${label} 年度沒有更早的詞表可以比較。</p></article>`;
    return;
  }
  const data = await loadForPage(() => loadChanges(y), "異動紀錄");
  if (!data) return;

  // As if the year were the latest: what came after it is not compared.
  const ctx: HistoryContext = { ...historyContext(), year: y, snapshots: idx.snapshots.filter(([z]) => z <= y) };
  const levels = publishedLevels(y);
  /** per class: subgroup → its list items (a concept once in each subgroup it has) */
  const groups = new Map<ChangeClass, Map<string, string[]>>(CHANGE_KINDS.map((k) => [k, new Map()]));
  const counts = new Map<ChangeClass, number>(CHANGE_KINDS.map((k) => [k, 0]));
  const push = (c: ChangeClass, sub: string, li: string) => pushTo(getOr(groups, c, () => new Map()), sub, li);
  /** A concept's record of the year, as on its entry page. */
  const recordOf = (k: number) => {
    const [cy, l, code, category, entries] = data.concepts[k]!;
    const input: HistoryInput = {
      year: cy,
      level: l,
      code,
      entries: entries.map(([dd, , , raw, gloss, examples, pos, note, packed]) => ({
        version: { d: dd, raw, gloss, examples, pos, note, category },
        steps: expandSteps(packed, { level: l, code, raw }),
      })),
    };
    return conceptHistory(input, ctx).records.find((x) => x.place.year === cy);
  };
  let listed = 0;
  let removed = 0;
  data.concepts.forEach(([, l, code, , entries], k) => {
    if (level >= 0 && l !== level) return;
    const rec = recordOf(k);
    if (!rec || !rec.classes.size) return;
    const heads = [...new Map(entries.map(([, h, id]) => [`${h}|${id}`, [h, id] as const])).values()];
    const hw = heads.map(([h, id]) => wordLink(id, h)).join(SEP);
    let any = false;
    // In each class only what is of that class, in each of its subgroups.
    for (const c of CHANGE_KINDS) {
      const items = rec.items.filter((x) => x.cls === c && (d < 0 || x.of?.includes(d)));
      if (!items.length) continue;
      any = true;
      counts.set(c, counts.get(c)! + 1);
      // In a subgroup only its own items too.
      const subsOf = (x: RecordItem) => (x.subs?.length ? x.subs : [""]);
      for (const sub of new Set(items.flatMap(subsOf))) {
        const mine = items.filter((x) => subsOf(x).includes(sub));
        push(c, sub, `<li>${codeHtml(l, code)}<div>${hw}<div class="rec">${recordItemsHtml({ ...rec, items: mine }, ctx)}</div></div></li>`);
      }
    }
    if (any) listed++;
  });
  for (const [ry, l, code, gloss, gone, all] of data.removed) {
    if ((level >= 0 && l !== level) || (d >= 0 && !gone.some(([x]) => x === d))) continue;
    const hs = [...new Set(gone.map(([, h]) => h))];
    const who = gone.length < all.length ? `（${gone.map(([x]) => dialectName(x)).join("、")}）` : "";
    removed++;
    push(
      "attr",
      "刪除",
      `<li>${codeHtml(l, code)}<div>${hs.map((h) => `<span class="hw gone">${esc(h)}</span>`).join(SEP)}<span class="what">${ry} 年度${esc(idx.levels[l] ?? "")} ${esc(code)}${esc(who)}，${listYear(y, l)} 年度沒有。${esc(gloss)}</span></div></li>`,
    );
  }

  // An entry only removed is counted with the attributes too, as a concept would be.
  counts.set("attr", counts.get("attr")! + removed);
  const total = listed + removed;
  // A list goes in the page when its fold opens: laying out every record of a year (112: about
  // 5,000 concepts, 140,000 elements) at once takes seconds.
  const lazy: string[] = [];
  const list = (lis: string[]) => `<ol class="wordlist changes" data-lazy="${lazy.push(lis.join("")) - 1}"></ol>`;
  const sections = CHANGE_KINDS.map((c) => {
    const n = counts.get(c)!;
    if (!n) return "";
    const g = groups.get(c)!;
    // Subgroups in their order; 更改用字 by swap, the most frequent first.
    const order = CHANGE_SUBS[c] ?? [];
    const keys = [...g.keys()].sort((a, b) =>
      c === "hanzi" ? g.get(b)!.length - g.get(a)!.length || a.localeCompare(b) : (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99),
    );
    const [title, what] = CHANGE_SECTIONS[c];
    const body =
      keys.length > 1 || c === "hanzi" || order.length
        ? `<div class="cg-subs">${keys.map((k) => subCard(esc(k || "其他"), g.get(k)!.length, list(g.get(k)!))).join("")}</div>`
        : list(g.get(keys[0]!)!);
    return foldCard(title, n, `<p class="what">${esc(what)}</p>${body}`);
  }).join("");
  app().innerHTML = `
    <article class="lists errata-page">
      ${listsHead("changes", y, (x) => changesHref(x, level, d))}
      <p class="status">${esc(scopeNote(ctx))}一個詞義有幾類異動就列在幾類，每類只列那一類的更動。${
        y === idx.year ? "" : `詞目連到 ${idx.year} 年度的詞條頁，${idx.year} 年度已不在詞表上的沒有連結。`
      }</p>
      ${
        levels.length > 1
          ? `<nav class="chips small lv-row" aria-label="級別">${chip(changesHref(y, -1, d), "全部級別", level < 0)}${levelGroup(
              levels.map((l) => chip(changesHref(y, l, d), levelShort(l), l === level)),
            )}</nav>`
          : ""
      }
      <nav class="chips small" aria-label="腔">${chip(changesHref(y, level, -1), "全部腔", d < 0)}${idx.dialects
        .map((x, i) => chip(changesHref(y, level, i), x.name, i === d))
        .join("")}</nav>
      <p class="status">共 ${total} 筆。</p>
      ${sections || `<p class="status">沒有異動。</p>`}
    </article>`;
  const fill = (det: HTMLDetailsElement) => {
    if (!det.open) return;
    for (const ol of det.querySelectorAll<HTMLElement>("ol[data-lazy]")) {
      if (ol.closest("details") !== det) continue;
      ol.innerHTML = lazy[Number(ol.dataset.lazy)]!;
      delete ol.dataset.lazy;
    }
  };
  for (const det of app().querySelectorAll<HTMLDetailsElement>("details")) det.addEventListener("toggle", () => fill(det));
  await showView((opened) => opened.forEach(fill));
}
