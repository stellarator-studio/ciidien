/**
 * 詞群 pages (site/groups.ts): /g lists the groups, /g/<f|s|n|h>/<key> one of them, its words as the
 * search results show them (a 近義詞群 a part per meaning; a 同音詞群 then the readings alike but for the
 * tones). And the card of groups above the search results.
 */
import { dialectName, glossOf, idx, levelName, wordsById } from "../data.ts";
import { formGroups, groupAt, groupHref, groupKindOfPath, KIND_ABOUT, KIND_NAME, linkedGroups, nearGroups, soundGroup, soundHref, type WordGroup } from "../groups.ts";
import { loadHomophones, type SoundIndex } from "../homophones.ts";
import { BASE, esc, wordHref } from "../html.ts";
import { selectedDialects, selectedVarieties } from "../prefs.ts";
import { app, loadForPage } from "../ui.ts";
import { showView } from "../views.ts";
import { wordItemHtml } from "./search.ts";

/** Words of a group, or meanings of a 近義詞群. */
const countOf = (g: WordGroup) =>
  g.kind === "sense" && g.parts.length < 2 ? `${g.parts[0]!.words.length} 種說法` : g.kind === "near" || g.kind === "sense" ? `${g.parts.length} 個詞義` : `${g.parts.length} 個詞`;

const firstLine = (s: string) => s.split("\n")[0]!.replace(/[。．]$/, "");

/** A link to a group: its name, its kind and size small beside it. */
export const groupLink = (g: WordGroup, cls = "wg") =>
  `<a class="${cls}" href="${groupHref(g)}" title="${esc(KIND_ABOUT[g.kind])}">${esc(g.name)}<small>${KIND_NAME[g.kind]}・${countOf(g)}</small></a>`;

/** The card above the search results: the groups found for the query, at most `max`. */
export function groupCardHtml(groups: WordGroup[], max = 6): string {
  if (!groups.length) return "";
  const more = groups.length - max;
  return `<nav class="groupcard" aria-label="詞群"><span class="gc-head">詞群</span>${groups.slice(0, max).map((g) => groupLink(g)).join("")}${
    more > 0 ? `<span class="gc-more">另有 ${more} 群</span>` : ""
  }</nav>`;
}

/** A 同音詞群's readings alike but for the tones: each its words, linked to its own group when it has one. */
function toneMatesHtml(g: WordGroup, sounds: SoundIndex): string {
  const at = g.key.indexOf("/");
  const d = Number(g.key.slice(0, at));
  const mates = sounds.toneMates(d, g.key.slice(at + 1));
  if (!mates.length) return "";
  const rows = mates.map((r) => {
    const own = soundGroup(sounds, d, r);
    const ws = sounds.readers(d, r).flatMap((id) => (wordsById.has(id) ? [wordsById.get(id)!] : []));
    const head = own ? `<a class="wg" href="${soundHref(d, r)}">${esc(r)}<small>${KIND_NAME.sound}・${own.parts.length} 個詞</small></a>` : `<span class="wg-rd">${esc(r)}</span>`;
    return `<p class="wg-list">${head}${ws.map((w) => `<a class="wg-hz" href="${wordHref(w[0], d)}" title="${esc(firstLine(glossOf(w)))}">${esc(w[1])}</a>`).join("")}</p>`;
  });
  return `<section class="wg-part"><h2>只差聲調<span class="wg-code">${esc(dialectName(d))}</span></h2>${rows.join("")}</section>`;
}

function groupHtml(g: WordGroup, sounds?: SoundIndex): string {
  const ds = selectedDialects();
  const vm = selectedVarieties(ds);
  const words = (ws: WordGroup["parts"][number]["words"]) => `<ol class="results">${ws.map((w) => wordItemHtml(w, ds, vm)).join("")}</ol>`;
  const body =
    g.kind === "near" || (g.kind === "sense" && g.parts.length > 1)
      ? g.parts
          .map(({ ci, words: ws }) => {
            const [lv, code, , gloss] = idx.concepts[ci]!;
            return `<section class="wg-part"><h2>${esc(firstLine(gloss))}<span class="wg-code">${esc(levelName(lv))} ${esc(code)}</span></h2>${words(ws)}</section>`;
          })
          .join("")
      : words(g.parts.flatMap((p) => p.words)) + (g.kind === "sound" && sounds ? toneMatesHtml(g, sounds) : "");
  const sub = g.kind === "sense" && g.parts.length < 2 ? `同一個詞義在各腔、各地的說法：${firstLine(glossOf(g.parts[0]!.words[0]!))}` : KIND_ABOUT[g.kind];
  return `<article class="group-page">
    <p class="crumb"><a href="${BASE}g">詞群</a></p>
    <h1>${esc(g.name)}</h1>
    <p class="wg-sub">${KIND_NAME[g.kind]}・${countOf(g)}・${esc(sub)}</p>
    ${g.note ? `<p class="wg-note">${esc(g.note)}</p>` : ""}
    ${body}
  </article>`;
}

/** /g: the 近義詞群 judged by hand, those by the wordings of two meanings or more, then every 同形詞群; the latter two by size. */
function groupsIndexHtml(): string {
  const near = nearGroups();
  const linked = linkedGroups();
  const linkedBySize = new Map<number, WordGroup[]>();
  for (const g of linked) linkedBySize.set(g.parts.length, [...(linkedBySize.get(g.parts.length) ?? []), g]);
  const forms = formGroups();
  const bySize = new Map<number, WordGroup[]>();
  for (const g of forms) bySize.set(g.parts.length, [...(bySize.get(g.parts.length) ?? []), g]);
  return `<article class="group-page groups-index">
    <h1>詞群</h1>
    <p>意思相近、寫法相同，或讀音相同的詞，集成一群一起看。在搜尋框輸入詞，結果上方會列出它所在的詞群；詞條頁的詞群圖也連到這些詞群。</p>
    <h2>近義詞群</h2>
    <p class="wg-sub">意思相近的幾個詞義和它們的各種說法。先依詞條的其他說法自動分群：兩個詞義有一個共同的說法（同一個詞）就併成一群。跨詞義的共 ${linked.length} 群；只有一個詞義的（它在各腔、各地的說法）也各成一群，從詞條頁或搜尋進入。</p>
    ${near.length ? `<h3>本站整理</h3><p class="wg-list">${near.map((g) => groupLink(g)).join("")}</p>` : ""}
    ${[...linkedBySize].map(([n, gs]) => `<h3>${n} 個詞義</h3><p class="wg-list">${gs.map((g) => `<a class="wg-hz" href="${groupHref(g)}">${esc(g.parts[0]!.words[0]![1])}</a>`).join("")}</p>`).join("")}
    <h2>同形詞群</h2>
    <p class="wg-sub">寫法相同、意思不同的詞，共 ${forms.length} 群。</p>
    ${[...bySize].map(([n, gs]) => `<h3>${n} 個詞</h3><p class="wg-list">${gs.map((g) => `<a class="wg-hz" href="${groupHref(g)}">${esc(g.key)}</a>`).join("")}</p>`).join("")}
    <h2>同音詞群</h2>
    <p class="wg-sub">同一腔讀音完全相同的詞（照各地的詞表），一個讀音一群，頁上也列出只差聲調的讀音。從搜尋拼音（可不打聲調）進入。</p>
  </article>`;
}

/** The page at /g (key undefined) or /g/<path>/<key> (key "<path>/<key>"). */
export async function renderGroup(key?: string) {
  if (!key) {
    document.title = "詞群｜植碘 ciidien";
    app().innerHTML = groupsIndexHtml();
    return showView();
  }
  const at = key.indexOf("/");
  const kind = groupKindOfPath(key.slice(0, at));
  // A 同音詞群 is known from homophones.json.
  const sounds = kind === "sound" ? await loadForPage(loadHomophones, "同音詞") : undefined;
  if (kind === "sound" && !sounds) return;
  const g = kind && groupAt(kind, key.slice(at + 1), sounds);
  if (!g) {
    document.title = "找不到詞群｜植碘 ciidien";
    app().innerHTML = `<article class="group-page"><p class="crumb"><a href="${BASE}g">詞群</a></p><h1>找不到這個詞群</h1></article>`;
    return showView();
  }
  document.title = `${g.name}・${KIND_NAME[g.kind]}｜植碘 ciidien`;
  app().innerHTML = groupHtml(g, sounds);
  return showView();
}
