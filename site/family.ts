/**
 * 詞群 on the entry page: the word in the middle, joined by lines to its kinds of kin (同形詞, 同義說法, 近義詞,
 * 相關詞, 組成部分, 含此詞), each kind joined to its words, every word a link; a kind that is a 詞群
 * (site/groups.ts) links to its page. Laid out
 * in HTML (the words wrap as the width allows); the lines are an SVG under it, drawn from where the
 * boxes are and again when they move (familyLines).
 */
import type { IndexWord } from "../src/site-data.ts";
import { certified, dialectName, dialectsOf, glossOf, hanziOfId, levelsIn, siteHomographs, wordsAlsoIn, wordsByConcept, wordsByHanzi, wordsById } from "./data.ts";
import { formGroup, groupHref, KIND_NAME, nearGroups, senseGroup, type WordGroup } from "./groups.ts";
import { esc, wordHref } from "./html.ts";
import { labelTip } from "./ui.ts";

/** The ⓘ of a label with a caveat (infoTip's, smaller). */
const INFO = `<svg class="fam-i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M12 11v6" /><circle cx="12" cy="7.6" r="0.6" /></svg>`;

/** A word of the family: `note` beside its hanzi (the meaning of a word written the same). */
export interface Kin {
  id: number;
  hanzi: string;
  note?: string;
  title: string;
}

export interface KinGroup {
  label: string;
  about: string;
  kin: Kin[];
  /** the page of its 詞群 (site/groups.ts), the label a link to it */
  href?: string;
  /** a caveat of the kind, as an ⓘ on its label (the label its button) */
  tip?: string;
}

/** What 組成部分 are, and that they are not checked. */
const PARTS_TIP =
  "依寫法自動找出：詞裡面剛好也是認證詞彙的那幾個字，例如「發燒」的「發」「燒」。沒有逐一確認，有些只是字面碰巧相同，不一定是這個詞真正的組成。";

/** What 含此詞 are: as 組成部分, by the hanzi; only those having it directly. */
const LONGER_TIP =
  "依寫法自動找出：包含這個詞的認證詞彙，只列直接包含的，例如「等」列「𠊎等」，不列「𠊎等大家」（它在「𠊎等」的含此詞裡）。沒有逐一確認，有些只是字面碰巧相同，不一定真的由這個詞組成。";

/** Words shown of a kind before the rest are behind 「+N」. */
const SHOWN = 8;

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ");
const levelOf = (w: IndexWord) => levelsIn(w, new Set())[0] ?? 99;
const kinOf = (w: IndexWord, note?: string): Kin => ({ id: w[0], hanzi: w[1], note, title: oneLine(glossOf(w)) });

/** The first of the words written `hanzi` that is on a list, the lowest level first (wordsByHanzi). */
const listedWord = (hanzi: string) => wordsByHanzi().get(hanzi)?.find(certified);

/**
 * The word's family. `cis`: its concepts and those where it is another wording; `related`: its 相關詞
 * (IDs, the site's related words among them).
 */
export function wordFamily(w: IndexWord, cis: number[], related: number[]): KinGroup[] {
  const groups: KinGroup[] = [];
  const add = (label: string, about: string, kin: Kin[], group?: Pick<WordGroup, "kind" | "key" | "name">, tip?: string) => {
    const seen = new Set<string>();
    const once = kin.filter((k) => k.id !== w[0] && !seen.has(`${k.hanzi}|${k.note ?? ""}`) && Boolean(seen.add(`${k.hanzi}|${k.note ?? ""}`)));
    if (once.length) groups.push({ label, about: group ? `${about}（${KIND_NAME[group.kind]}：${group.name}）` : about, kin: once, href: group && groupHref(group), tip });
  };

  add(
    "同形詞",
    "寫法相同、意思不同的詞",
    (wordsByHanzi().get(w[1]) ?? []).filter((x) => x !== w).map((x) => kinOf(x, oneLine(glossOf(x)).replace(/[。．]$/, ""))),
    formGroup(w[1]),
  );

  // Other words of its meanings: other dialects' headwords, wordings in （）, local wordings.
  const sameMeaning = [...new Set(cis.flatMap((ci) => [...(wordsByConcept.get(ci) ?? []), ...(wordsAlsoIn.get(ci) ?? [])]))].filter((x) => x[1] !== w[1]);
  sameMeaning.sort((a, b) => levelOf(a) - levelOf(b) || a[0] - b[0]);
  const sense = siteHomographs.has(w[0]) ? undefined : cis.map(senseGroup).find(Boolean);
  add(
    "同義說法",
    "同一個詞義，各腔或各地的其他說法",
    sameMeaning.map((x) => ({ ...kinOf(x), title: `${dialectsOf(x).map(dialectName).join("、")}：${oneLine(glossOf(x))}` })),
    sense,
  );

  // The meanings close to its own: those sharing a wording with them (its 近義詞群 by the wordings), then those
  // judged by hand; their wordings not said of its own meanings, a row each group.
  const said = new Set([w[1], ...sameMeaning.map((x) => x[1])]);
  for (const g of [...(sense && sense.parts.length > 1 ? [sense] : []), ...nearGroups().filter((g) => g.parts.some((p) => cis.includes(p.ci)))])
    add(
      "近義詞",
      "意思相近的詞",
      g.parts.filter((p) => !cis.includes(p.ci)).flatMap((p) => p.words.filter((x) => !said.has(x[1])).map((x) => kinOf(x))),
      g,
    );

  add(
    "相關詞",
    "詞義說明裡提到的相關說法",
    related.map((id) => {
      const x = wordsById.get(id);
      return x ? kinOf(x) : { id, hanzi: hanziOfId(id) ?? String(id), title: "相關詞" };
    }),
  );

  // The listed words it is made of: each shorter run of its hanzi that is one (發燒: 發, 燒), in order.
  const chars = [...w[1]];
  const parts: IndexWord[] = [];
  for (let len = chars.length - 1; len >= 1; len--)
    for (let at = 0; at + len <= chars.length; at++) {
      const x = listedWord(chars.slice(at, at + len).join(""));
      if (x && !parts.includes(x)) parts.push(x);
    }
  parts.sort((a, b) => w[1].indexOf(a[1]) - w[1].indexOf(b[1]) || b[1].length - a[1].length);
  // Found by the hanzi alone, not checked word by word: 發 and 燒 are 發燒's, but a run of hanzi may be a word by chance.
  add("組成部分", "詞裡面也是認證詞彙的部分", parts.map((x) => kinOf(x)), undefined, PARTS_TIP);

  // The listed words it is part of, directly: not those having one of them (等: 𠊎等, not 𠊎等大家, which is 𠊎等's).
  // The lower levels and the shorter first. By the hanzi alone, as 組成部分.
  if (!w[1].includes("…")) {
    const longer = [...wordsByHanzi()]
      .filter(([h]) => h.length > w[1].length && h.includes(w[1]))
      .map(([h]) => listedWord(h))
      .filter((x): x is IndexWord => x !== undefined);
    const direct = longer.filter((x) => !longer.some((y) => y[1] !== x[1] && x[1].includes(y[1])));
    direct.sort((a, b) => levelOf(a) - levelOf(b) || [...a[1]].length - [...b[1]].length || a[0] - b[0]);
    add("含此詞", "直接包含這個詞的認證詞彙", direct.map((x) => kinOf(x)), undefined, LONGER_TIP);
  }

  return groups;
}

const kinHtml = (k: Kin, hidden: boolean) =>
  `<a class="fam-kin" href="${wordHref(k.id)}" title="${esc(k.title)}"${hidden ? " hidden" : ""}>${esc(k.hanzi)}${
    k.note ? `<span class="fam-note">${esc(k.note.length > 12 ? `${k.note.slice(0, 11)}…` : k.note)}</span>` : ""
  }</a>`;

/** The family as a diagram: the word, its kinds, their words; past SHOWN a 「+N」 button shows the rest. */
export function familyHtml(hanzi: string, groups: KinGroup[]): string {
  if (!groups.length) return "";
  const rows = groups
    .map((g) => {
      const more = g.kin.length - SHOWN;
      const label = g.href
        ? `<a class="fam-label" href="${g.href}" title="${esc(g.about)}">${esc(g.label)}</a>`
        : g.tip
          ? `<span class="fam-label fam-tip">${labelTip(`${esc(g.label)}${INFO}`, esc(g.tip), `${g.label}的說明`)}</span>`
          : `<span class="fam-label" title="${esc(g.about)}">${esc(g.label)}</span>`;
      return `<div class="fam-group">${label}<div class="fam-kins">${g.kin.map((k, i) => kinHtml(k, i >= SHOWN)).join("")}${
        more > 0 ? `<button type="button" class="fam-more" aria-label="${esc(`再列出 ${more} 個${g.label}`)}">+${more}</button>` : ""
      }</div></div>`;
    })
    .join("");
  return `<details class="family" open><summary><h2>詞群</h2></summary><div class="fam"><svg class="fam-lines" aria-hidden="true"></svg><div class="fam-root"><span>${esc(hanzi)}</span></div><div class="fam-groups">${rows}</div></div></details>`;
}

/** A curve from (x1, y1) to (x2, y2), level at both ends. */
const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const mid = (x1 + x2) / 2;
  return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
};

/**
 * The lines of the diagram in `box` (.fam): a curve from the word to each kind, and from each kind to each
 * row of its words. The labels are as wide as each other and the rows as high (style.css), so the lines
 * start and end on four upright lines: the word's right side, the labels' left and right sides, the rows' left.
 * Drawn by a ResizeObserver, so first when the page is laid out (measuring before that would lay the whole
 * page out once more), then when the boxes change size.
 */
export function familyLines(box: HTMLElement) {
  const svg = box.querySelector<SVGSVGElement>(".fam-lines");
  const root = box.querySelector<HTMLElement>(".fam-root span");
  if (!svg || !root) return;
  const draw = () => {
    if (!box.isConnected || !box.offsetWidth) return;
    const at = box.getBoundingClientRect();
    const rel = (r: DOMRect) => ({ l: r.left - at.left, r: r.right - at.left, t: r.top - at.top, m: (r.top + r.bottom) / 2 - at.top });
    const from = rel(root.getBoundingClientRect());
    const paths: string[] = [];
    for (const g of box.querySelectorAll<HTMLElement>(".fam-group")) {
      const label = rel(g.querySelector(".fam-label")!.getBoundingClientRect());
      paths.push(`<path class="fam-trunk" d="${curve(from.r, from.m, label.l, label.m)}"/>`);
      // One line a row of words (by where the first of each row is), to the left of the rows.
      const rows = new Map<number, number>();
      for (const k of g.querySelectorAll<HTMLElement>(".fam-kin:not([hidden]), .fam-more")) {
        const r = rel(k.getBoundingClientRect());
        if (!rows.has(Math.round(r.t))) rows.set(Math.round(r.t), r.m);
      }
      const x = rel(g.querySelector(".fam-kins")!.getBoundingClientRect()).l;
      paths.push(`<path class="fam-branch" d="${[...rows.values()].map((y) => curve(label.r, label.m, x, y)).join(" ")}"/>`);
    }
    svg.setAttribute("viewBox", `0 0 ${at.width} ${at.height}`);
    svg.setAttribute("width", String(at.width));
    svg.setAttribute("height", String(at.height));
    svg.innerHTML = paths.join("");
  };
  new ResizeObserver(draw).observe(box);
  box.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>(".fam-more");
    if (!b) return;
    b.parentElement!.querySelectorAll<HTMLElement>(".fam-kin[hidden]").forEach((k) => (k.hidden = false));
    b.remove();
    draw();
  });
  box.closest("details")?.addEventListener("toggle", draw);
}
