/** The search page (/?q=…), and the search box and filters in the header that drive it. */
import { pushTo } from "../../src/collections.ts";
import type { ExtraWord, IndexWord, SiteExample } from "../../src/site-data.ts";
import {
  certified,
  dialectId,
  dialectName,
  extraWords,
  relatedOf,
  relatedWords,
  roleIn,
  wordsByConcept,
  glossOf,
  hanziChanges,
  headwordOf,
  idx,
  LEVEL_SHORT,
  levelShort,
  levelsIn,
  loadExamples,
  posOfWord,
  searchedAs,
  SUPPLEMENT_NAME,
  UNLEVELED_NAME,
  UNLEVELED_TITLE,
  variantsOf,
  wordsByHanzi,
  wordsById,
} from "../data.ts";
import { dialectsOfBits, searchExamples, type ExampleHit } from "../example-search.ts";
import { exampleBodyHtml, markedText, segmentedHtml, type Diff } from "../examples.ts";
import { readingsOf } from "../audio.ts";
import { clipReaders } from "../../src/audio.ts";
import type { DialectId } from "../../src/model.ts";
import { BASE, dialectChip, esc, exampleItem, ROUTE_CHANGE } from "../html.ts";
import { rewriteQuery } from "../old-hanzi.ts";
import { chosenPlaces, dialectScope, placePressed, selectedDialects, selectedVarieties, togglePlace } from "../prefs.ts";
import { here, navigate, parseRoute, render, searchHref, type Route } from "../route.ts";
import { SUPPLEMENT, UNLEVELED, type Hit } from "../search.ts";
import { searchWords } from "../search-client.ts";
import { $, app, chip, levelBadge, levelChip, levelGroup, loadFailed, placeButtons, placeOfButton, posBadge, readingsHtml, relatedChip, wordLink } from "../ui.ts";
import { comingBack, savedShown, saveView, showView, viewShown } from "../views.ts";
import { renderHome } from "./home.ts";
import { showCharCard } from "./sounds.ts";
import { groupCardHtml } from "./group.ts";
import { groupsFor } from "../groups.ts";
import { loadHomophones } from "../homophones.ts";

/** Results drawn per batch; the next batch is drawn when the list's end scrolls into view. */
const RESULT_BATCH = 50;
/** Most results listed for one query. */
const RESULT_LIMIT = 200;

let searchTimer: number | undefined;

/**
 * The search box in the header (bottom bar on phones) works on every page: typing on another
 * page opens the search page (one history entry), further typing updates it in place.
 */
export function setupSearchBox() {
  const form = $<HTMLFormElement>("form.searchbar");
  const input = $<HTMLInputElement>("#q");
  const go = () => {
    clearTimeout(searchTimer);
    const r = parseRoute();
    if (r.page === "search") {
      history.replaceState(null, "", searchHref(input.value, r.lv ?? new Set(), r.examples));
      void render();
    } else if (input.value.trim()) {
      saveView();
      navigate(searchHref(input.value, new Set()));
    }
  };
  const schedule = () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(go, 80);
  };
  // While an input method is composing (注音, 倉頡…) the text is not final: search once it is.
  input.addEventListener("input", (ev) => {
    if (!(ev as InputEvent).isComposing) schedule();
  });
  input.addEventListener("compositionend", schedule);
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    go();
    // Hide the phone keyboard so the results show.
    input.blur();
  });
}

/** Keep the search box in step with the page: the query on the search page, emptied on pages unrelated to it. */
export function syncSearchBox(r: Route) {
  const input = $<HTMLInputElement>("#q");
  if (r.page === "search") {
    if (input.value !== r.q) input.value = r.q ?? "";
  } else if (r.page !== "entry" && document.activeElement !== input) {
    input.value = "";
  }
}

/**
 * Dialect and level filters of the search page, inside the search box's form so they stay in
 * view: a dropdown under 篩選 beside the box on wide screens; on phones, in the sheet the round
 * button right of the floating box opens (data-open "opts"), with the 聲調 choices.
 */
export function setupFilters() {
  const box = $("#filters");
  const sheet = $("#optsheet");
  const form = $<HTMLFormElement>("form.searchbar");
  const toggles = [...form.querySelectorAll<HTMLButtonElement>("[data-pick]")];
  const places = placeButtons("腔調篩選");
  box.innerHTML = `<div class="f-sec" data-sec="d"><p class="filter-label">腔調（不選＝各腔）</p>${places}</div>
    <div class="f-sec" data-sec="lv"><p class="filter-label">級別（不選＝全部）</p><nav class="levels lv-row" aria-label="級別篩選">${levelGroup(
      idx.levels.map((name, i) => `<button type="button" data-lv="${i}" title="${esc(name)}">${LEVEL_SHORT[i]}</button>`),
    )}<button type="button" data-lv="${UNLEVELED}" title="${esc(UNLEVELED_TITLE)}">${UNLEVELED_NAME}</button></nav></div>`;
  box.querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) =>
    b.addEventListener("click", () => {
      togglePlace(...placeOfButton(b));
      void render();
    }),
  );
  box.querySelectorAll<HTMLButtonElement>(".levels button").forEach((b) =>
    b.addEventListener("click", () => {
      const r = parseRoute();
      const set = new Set(r.lv);
      const n = Number(b.dataset.lv);
      set.has(n) ? set.delete(n) : set.add(n);
      history.replaceState(null, "", searchHref(r.q ?? "", set, r.examples));
      void render();
    }),
  );
  // The dropdown (form's data-open: "all", or the "d" or "lv" part) opens from its button,
  // closes from it again, on Escape or on a click outside the dropdown and its buttons.
  const setOpen = (pick: string | undefined) => {
    if (pick) form.dataset.open = pick;
    else delete form.dataset.open;
    for (const t of toggles) t.setAttribute("aria-expanded", String(t.dataset.pick === pick));
  };
  for (const t of toggles) t.addEventListener("click", () => setOpen(form.dataset.open === t.dataset.pick ? undefined : t.dataset.pick));
  document.addEventListener("click", (ev) => {
    const target = ev.target as Node;
    const inside = form.dataset.open === "opts" ? sheet : box;
    if (!inside.contains(target) && !toggles.some((t) => t.contains(target))) setOpen(undefined);
  });
  document.addEventListener("keydown", (ev) => {
    const open = toggles.find((t) => t.dataset.pick === form.dataset.open);
    if (ev.key === "Escape" && open) {
      setOpen(undefined);
      open.focus();
    }
  });
  window.addEventListener(ROUTE_CHANGE, () => setOpen(undefined));
}

/** 篩選 as a funnel, where the search box is narrow (style.css); filled when a filter is in force. */
const FUNNEL = `<svg class="fi" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3 5h18l-7 8.5V19l-4 2v-7.5z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>`;

/**
 * The buttons' labels: 篩選 (wide screens) names the filters in force; the phones' round button
 * is marked while any is.
 */
function filterLabel(ds: Set<number>, lv: Set<number>, vm: Map<number, Set<number>>) {
  // Short: a dialect's chosen varieties by name (六堆、美濃), the dialect when all or none apply.
  const places = [...ds]
    .sort((a, b) => a - b)
    .flatMap((d) => chosenPlaces(d, vm) ?? [dialectName(d)])
    .join("、");
  const levels = [...lv].sort((a, b) => a - b).map(levelShort).join("、");
  const label = (b: HTMLButtonElement, text: string, none: string, title: string, icon = "") => {
    b.innerHTML = `${icon}<span class="fl">${esc(text || none)}</span>`;
    b.title = text ? `${title}：${text}` : `依${title}篩選`;
    b.classList.toggle("active", text !== "");
  };
  const all = [places, levels].filter(Boolean).join("・");
  label($<HTMLButtonElement>(".filter-toggle"), all, "篩選", "腔調、級別", FUNNEL);
  const opts = $<HTMLButtonElement>(".opts-toggle");
  opts.classList.toggle("active", all !== "");
  opts.title = all ? `選項（篩選：${all}）` : "選項";
}

/** Whether `hanzi` is a variant writing (異寫) of word `id`. */
const isVariant = (id: number, hanzi: string | undefined) => (variantsOf.get(id) ?? []).some(([, , , h]) => h === hanzi);

/** A word as a result of the search (the 詞群 pages list theirs so too). */
export const wordItemHtml = (w: IndexWord, ds: Set<number>, vm: Map<number, Set<number>>) => resultHtml({ word: w, level: 0, score: 0, via: "headword" }, ds, vm);

/** A result: the word, its levels and parts of speech or how it was found, its readings and gloss. */
function resultHtml({ word: w, via, old, rewritten }: Hit, ds: Set<number>, vm: Map<number, Set<number>>): string {
  const levels = levelsIn(w, new Set());
  const tag = rewritten
    ? `<span class="via" title="詞表現在不用查詢裡的舊用字，改用現在的字查">今作「${esc(rewritten)}」</span>`
    : via === "old"
      ? `<span class="via" title="${esc(`「${w[1]}」以前的寫法`)}">舊用字「${esc(old ?? "")}」</span>`
      : via === "variant"
        ? isVariant(w[0], old)
          ? `<span class="via" title="${esc(`「${w[1]}」的另一種寫法`)}">異寫「${esc(old ?? "")}」</span>`
          : `<span class="via">其他說法符合</span>`
        : certified(w)
          ? ""
          : `<span class="via">${w[3].length ? "其他說法" : "見於詞義說明"}</span>`;
  return `<li><a href="${BASE}w/${w[0]}">
        <span class="hw">${esc(w[1])}</span>${certified(w) ? levels.map(levelBadge).join("") + posOfWord(w).map(posBadge).join("") : ""}${tag}
        <span class="rds">${readingsHtml(w, ds, vm)}</span>
        <span class="gl">${esc(glossOf(w))}</span></a></li>`;
}

/**
 * The words this site adds (data/mapping/extra-words.tsv) having the query in their hanzi: in the
 * dialects chosen, with no level chosen or 未分級 (they are not on the lists either). The word
 * itself first, then those it starts, then the others.
 */
function extraHits(q: string, lv: Set<number>, ds: Set<number>): ExtraWord[] {
  if (lv.size && !lv.has(UNLEVELED)) return [];
  const rank = (hz: string) => (hz === q ? 0 : hz.startsWith(q) ? 1 : 2);
  return [...extraWords.values()]
    .filter(([, hz, dd]) => hz.includes(q) && (!ds.size || dd.some((d) => ds.has(d))))
    .sort((a, b) => rank(a[1]) - rank(b[1]));
}

const extraHtml = ([id, hz]: ExtraWord) => `<li><a href="${BASE}w/${id}">
        <span class="hw">${esc(hz)}</span>${levelChip(SUPPLEMENT)}
        <span class="gl">${esc(SUPPLEMENT_NAME)}：例句用到、詞表沒有收的詞</span></a></li>`;

/**
 * The related words that are no word of the lists (src/related.ts) having the query in their hanzi, as extraHits: the
 * dialects naming them chosen, with no level chosen or 未分級. As an ExtraWord, the dialects those naming it.
 */
function relatedHits(q: string, lv: Set<number>, ds: Set<number>): ExtraWord[] {
  if (lv.size && !lv.has(UNLEVELED)) return [];
  return [...relatedWords]
    .map(([id, hz]): ExtraWord => [id, hz, [...new Set((relatedOf.get(id) ?? []).map(([, d]) => d))]])
    .filter(([, hz, dd]) => hz.includes(q) && (!ds.size || dd.some((d) => ds.has(d))));
}

/** A related word found: whose related word it is (「上想」的相關詞). */
function relatedHtml([id, hz]: ExtraWord): string {
  const heads = [
    ...new Set(
      (relatedOf.get(id) ?? []).flatMap(([ci, d]) => (wordsByConcept.get(ci) ?? []).filter((x) => roleIn(x, ci).heads.includes(d)).map((x) => x[1])),
    ),
  ];
  return `<li><a href="${BASE}w/${id}">
        <span class="hw">${esc(hz)}</span>${relatedChip()}
        <span class="gl">${heads.map((h) => `「${esc(h)}」`).join("")}的相關詞</span></a></li>`;
}

/** A word of the site's own or a related one found, drawn as its kind. */
const ownHtml = (x: ExtraWord) => (relatedWords.has(x[0]) ? relatedHtml(x) : extraHtml(x));

/**
 * An example found: its text split into words with the query marked, its translation, and where it
 * is from: the concept's level and code, and each dialect's headword there (dialects with the same
 * one together).
 */
export function exampleHitHtml({ example: [ci, bits, text, translation, tag, audio], inText, inTranslation }: ExampleHit, self: number[] = [], at?: number): string {
  const ds = dialectsOfBits(bits);
  const heads = new Map<number, number[]>();
  for (const d of ds) pushTo(heads, headwordOf(ci, d)?.[0] ?? 0, d);
  const [level, code] = idx.concepts[ci]!;
  const from = [...heads]
    .map(([id, dd]) => `<span class="ex-of">${dd.map((d) => dialectChip(dialectName(d))).join("")}${id ? wordLink(id, wordsById.get(id)![1]) : ""}</span>`)
    .join("");
  const src = `<p class="ex-src">${levelBadge(level)}<span class="code">${esc(code)}</span>${from}</p>`;
  // Its words open at dialect `at`, else at a dialect of the example, one chosen in the filter first.
  const chosen = selectedDialects();
  const open = at ?? ds.find((d) => chosen.has(d)) ?? ds[0];
  // In one dialect (其他例句), read as there: its recordings, a line per place (exampleBodyHtml).
  const a = at === undefined ? undefined : audio?.find((x) => x[0] === at);
  const d = a && (dialectId(a[0]) as DialectId);
  const readings = a && d ? readingsOf(ci, d, a[1], a[2], [...clipReaders(d, []), ...(a[4] ? a[4].split("|") : [])]) : [];
  // In one dialect, split and its words' cards as a word's own examples have them (examplesHtml): that dialect's only.
  const shown = (x: string, diffs: Diff[] = []) =>
    segmentedHtml(x, new Set(at === undefined ? ds : [at]), { marks: x === text ? inText : [], self, at: open, ci, translation, diffs });
  const [body, cls] = at === undefined ? [shown(text), ""] : exampleBodyHtml(text, at, a?.[3] || undefined, readings, shown);
  return exampleItem(body, tag ?? "", translation ? markedText(translation, inTranslation) : "", src, cls);
}

/**
 * The search page: words (/?q=…), or example sentences (/?q=…&in=ex), as tabs above the results.
 * The dialect and level filters apply to both.
 */
export function renderSearch(typed: string, lv: Set<number>, examples: boolean) {
  const q = searchedAs(typed);
  const asFixed = q === typed.trim() ? "" : `，以「${q}」查`;
  // Coming to the search page, not typing or filtering on it: shown as it was left (showView).
  const arriving = !document.querySelector("#results");
  if (arriving) {
    app().innerHTML = `
      <p id="status" class="status" aria-live="polite"></p>
      <nav id="search-tabs" class="page-tabs search-tabs" aria-label="搜尋範圍"></nav>
      <div id="groupcard"></div>
      <div id="charcard"></div>
      <div id="home" class="home"></div>
      <ol id="results" class="results"></ol>`;
  }
  const ds = selectedDialects();
  const vm = selectedVarieties(ds);
  const box = $("#filters");
  box.querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) => {
    b.setAttribute("aria-pressed", String(placePressed(...placeOfButton(b), ds, vm)));
  });
  box.querySelectorAll<HTMLButtonElement>(".levels button").forEach((b) => b.setAttribute("aria-pressed", String(lv.has(Number(b.dataset.lv)))));
  filterLabel(ds, lv, vm);

  const status = $("#status");
  const list = $("#results");
  const tabs = $("#search-tabs");
  const scope = ds.size ? [...ds].sort().map((d) => dialectScope(d, vm)).join("、") : "各腔";
  const shown = () => {
    if (arriving) void showView();
    viewShown();
  };
  tabs.hidden = !q.trim();
  tabs.innerHTML = q.trim() ? `${chip(searchHref(typed, lv), "詞條", !examples)}${chip(searchHref(typed, lv, true), "例句", examples, "在例句和翻譯中搜尋")}` : "";
  list.classList.toggle("ex-results", examples && !!q.trim());
  if (!q.trim()) {
    status.textContent = `${idx.year} 年度客語能力認證詞彙・${idx.concepts.length} 個詞義、${idx.words.length} 個詞・目前範圍：${scope}`;
    $("#charcard").innerHTML = "";
    $("#groupcard").innerHTML = "";
    renderHome($("#home"), ds, lv, scope, (w) => resultHtml({ word: w, level: 0, score: 0, via: "headword" }, ds, vm));
    drawInBatches(list, [], arriving);
    return shown();
  }
  $("#home").innerHTML = "";
  $("#groupcard").innerHTML = examples ? "" : groupCardHtml(groupsFor(q.trim()));
  if (!examples) void showSoundGroups(q.trim());
  if (examples) {
    $("#charcard").innerHTML = "";
    return void renderExampleResults(q, lv, ds, scope, asFixed, arriving, shown);
  }
  const card = showCharCard(q.trim(), ds);
  const addr = here();
  void searchWords(q, lv, ds, RESULT_LIMIT).then(({ hits, total: found }) => {
    // Typed on, or filtered, meanwhile: that search draws the results.
    if (here() !== addr) return;
    // The site's own words and the related ones: the one typed in full before the list's words, others after them.
    const rank = (hz: string) => (hz === q.trim() ? 0 : hz.startsWith(q.trim()) ? 1 : 2);
    const extras = [...extraHits(q.trim(), lv, ds), ...relatedHits(q.trim(), lv, ds)].sort((a, b) => rank(a[1]) - rank(b[1]));
    const exact = extras.filter((x) => x[1] === q.trim());
    const rest = extras.filter((x) => x[1] !== q.trim());
    const total = found + extras.length;
    const shownCount = hits.length + extras.length;
    status.textContent = `${total ? `${total} 筆（${scope}）${total > shownCount ? `，顯示前 ${shownCount} 筆` : ""}` : `查無結果（${scope}）`}${asFixed}`;
    drawInBatches(
      list,
      [...exact.map((x) => () => ownHtml(x)), ...hits.map((h) => () => resultHtml(h, ds, vm)), ...rest.map((x) => () => ownHtml(x))],
      arriving,
    );
    // Coming back, the 字卡 above the results first, so the scroll lands right.
    if (!arriving || !comingBack()) return shown();
    void card.then(() => here() === addr && shown());
  });
}

/**
 * The card of groups again with the 同音詞群 (homophones.json loaded first): of the words written as the
 * query, or of the reading it is. Only when there are some, and the query still shown.
 */
async function showSoundGroups(q: string) {
  if (!wordsByHanzi().has(q) && !/^[a-z][a-z ˊˇˋ^+]*$/i.test(q)) return;
  const addr = here();
  const sounds = await loadHomophones().catch(() => undefined);
  if (!sounds || here() !== addr) return;
  const groups = groupsFor(q, sounds);
  if (groups.some((g) => g.kind === "sound")) $("#groupcard").innerHTML = groupCardHtml(groups);
}

/** The example sentences having the query (site/example-search.ts), examples.json loaded first. */
async function renderExampleResults(q: string, lv: Set<number>, ds: Set<number>, scope: string, asFixed: string, arriving: boolean, shown: () => void) {
  const status = $("#status");
  const list = $("#results");
  if (/[a-z]/i.test(q)) {
    status.textContent = `例句沒有標音，請用漢字或華語搜尋（${scope}）`;
    drawInBatches(list, [], arriving);
    return shown();
  }
  const addr = here();
  let examples: SiteExample[];
  try {
    const loading = loadExamples();
    status.textContent = "例句載入中…";
    examples = await loading;
  } catch {
    if (here() === addr) status.textContent = loadFailed("例句");
    return;
  }
  // Typed on, or filtered, meanwhile: that search draws the results.
  if (here() !== addr) return;
  const rewritten = rewriteQuery(hanziChanges(), q);
  const hits = searchExamples(examples, q, { levelOf: (ci) => idx.concepts[ci]![0], levels: lv, dialects: ds }, rewritten);
  const inTranslation = hits.filter((h) => !h.inText.length).length;
  status.textContent = hits.length
    ? `例句 ${hits.length} 句（${scope}）${asFixed}${rewritten.length ? `，舊用字也以今作${rewritten.map((r) => `「${r}」`).join("")}查` : ""}${inTranslation ? `，其中 ${inTranslation} 句是華語翻譯符合` : ""}`
    : `例句中查無「${q.trim()}」（${scope}）`;
  drawInBatches(list, hits.map((h) => () => exampleHitHtml(h)), arriving);
  shown();
}

/**
 * Draws the items into the list: only the first batch now, so typing stays quick; the rest as the
 * list's end scrolls near. Coming back to the page, as many as were drawn when it was left.
 */
export function drawInBatches(list: HTMLElement, items: (() => string)[], arriving: boolean) {
  let shown = 0;
  const drawMore = () => {
    const next = items.slice(shown, shown + RESULT_BATCH);
    list.insertAdjacentHTML("beforeend", next.map((f) => f()).join(""));
    shown += next.length;
    return shown < items.length;
  };
  list.innerHTML = "";
  let more = drawMore();
  const wanted = arriving ? savedShown() : 0;
  while (more && shown < wanted) more = drawMore();
  watchListEnd(list, more ? drawMore : undefined);
}

let listEnd: IntersectionObserver | undefined;
/** Call `more` whenever the end of `list` comes near the screen, until it returns false. */
function watchListEnd(list: HTMLElement, more: (() => boolean) | undefined) {
  listEnd?.disconnect();
  listEnd = undefined;
  if (!more) return;
  const sentinel = document.querySelector("#results-end") ?? list.insertAdjacentElement("afterend", Object.assign(document.createElement("div"), { id: "results-end" }))!;
  listEnd = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting) && !more()) {
        listEnd?.disconnect();
        listEnd = undefined;
      }
    },
    { rootMargin: "800px 0px" },
  );
  listEnd.observe(sentinel);
}
