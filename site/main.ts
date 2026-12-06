import "./style.css";
import type {
  DetailChunk,
  DetailEntry,
  HistoryChunk,
  IndexWord,
  OldHanzi,
  PackedHistoryStep,
  SiteChars,
  SiteErratum,
  SiteForm,
  SiteIndex,
  YearChanges,
  YearLists,
} from "../src/site-data.ts";
import { ERRATUM_KINDS } from "../src/errata.ts";
import { addReadings, splitAlso } from "./also.ts";
import { esc } from "./html.ts";
import { analyze, makeLexicon, tokenAt, type LexWord, type Lexicon, type Token } from "./analyze.ts";
import {
  CHANGE_KINDS,
  CHANGE_SUBS,
  conceptHistory,
  expandSteps,
  historyHtml,
  placeLabel,
  recordItemsHtml,
  scopeNote,
  versionOf,
  versionsHtml,
  type ChangeClass,
  type HistoryContext,
  type HistoryInput,
  type RecordItem,
  type Version,
} from "./history.ts";
import { pinyinSpan, setupToneControls } from "./pinyin.ts";
import { indexBatches, Searcher, UNLEVELED, type Hit, type Indexed } from "./search.ts";
import { charCardHtml, charHash, charPageHtml, phonologyHtml, type SoundsContext } from "./sounds.ts";
import { linesChange, readingChange, swapChange, textChange, wholeChange } from "./textdiff.ts";

// ------------------------------------------------------------ data

const LEVEL_SHORT = ["基礎", "初級", "中級", "中高", "高級"];
const UNLEVELED_NAME = "未分級";
const UNLEVELED_TITLE = "不在認證詞彙表上的其他說法：同義說法、地方說法的同義說法、詞義說明提到的說法";
const DIALECT_STORE = "ciidien.dialects";
const VARIETY_STORE = "ciidien.varieties";
const ANALYZE_STORE = "ciidien.analyze";
const DOWNLOAD_PAGE = "https://elearning.hakka.gov.tw/hakka/mooc/download.php";

let idx: SiteIndex;
/**
 * The search index is built in small batches while the browser is idle after start-up (all at once
 * it takes about half a second on a phone); a search before it is done builds the rest at once.
 */
let searcher: Searcher | undefined;
let indexing: { batches: Generator<Indexed[]>; items: Indexed[] } | undefined;
function getSearcher(): Searcher {
  if (!searcher) {
    indexing ??= { batches: indexBatches(idx), items: [] };
    for (const batch of indexing.batches) indexing.items.push(...batch);
    searcher = new Searcher(indexing.items);
  }
  return searcher;
}

function buildIndexWhenIdle() {
  indexing = { batches: indexBatches(idx), items: [] };
  const step = (deadline?: IdleDeadline) => {
    if (searcher || !indexing) return;
    const until = performance.now() + 8;
    do {
      const r = indexing.batches.next();
      if (r.done) return void getSearcher();
      indexing.items.push(...r.value);
    } while ((deadline ? deadline.timeRemaining() > 1 : false) || performance.now() < until);
    later(step);
  };
  later(step);
}

/** requestIdleCallback, or a short timeout where there is none (Safari). */
function later(f: (deadline?: IdleDeadline) => void) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(f);
  else setTimeout(f, 50);
}
/** Results drawn per batch; the next batch is drawn when the list's end scrolls into view. */
const RESULT_BATCH = 50;
/** Most results listed for one query. */
const RESULT_LIMIT = 200;
const wordsById = new Map<number, IndexWord>();
const wordsByConcept = new Map<number, IndexWord[]>();
/** "concept index|hanzi" → certified word of another concept that an other wording was folded into */
const foldedInto = new Map<string, IndexWord>();
/** word ID → its headwords' earlier hanzi (SiteIndex.oldHanzi) */
const oldHanzi = new Map<number, OldHanzi[]>();
/** word ID → [concept, dialect, variety] where it is a local variety's headword but not the dialect's */
const varietyHeads = new Map<number, [number, number, number][]>();

/** A data file's URL, with the build so a new build never reads files of an older one from the cache. */
const dataUrl = (path: string) => `data/${path}?v=${__APP_BUILD__}`;

/** data/<path>: `missing` when the file is not there, else an error. */
async function fetchData<T>(path: string, missing?: T): Promise<T> {
  const r = await fetch(dataUrl(path));
  if (r.ok) return (await r.json()) as T;
  if (missing !== undefined) return missing;
  throw new Error(`${r.status} ${path}`);
}

/** `load` with its results kept: each key is loaded once. */
function cached<K, V>(load: (k: K) => Promise<V>): (k: K) => Promise<V> {
  const m = new Map<K, Promise<V>>();
  return (k) => m.get(k) ?? m.set(k, load(k)).get(k)!;
}

const loadChunk = cached((n: number) => fetchData<DetailChunk>(`concepts/${n}.json`));

async function conceptDetail(ci: number): Promise<DetailEntry[]> {
  const chunk = await loadChunk(Math.floor(ci / idx.chunkSize));
  return chunk[ci % idx.chunkSize] ?? [];
}

/** history/<n>.json; empty when the file is missing. */
const historyChunk = cached((n: number) => fetchData<HistoryChunk>(`history/${n}.json`, []));

/** Earlier versions of a concept's entries, in entry order. */
async function loadHistory(ci: number): Promise<PackedHistoryStep[][]> {
  return (await historyChunk(Math.floor(ci / idx.chunkSize)))[ci % idx.chunkSize]?.[1] ?? [];
}

/**
 * A concept's entries and their earlier versions for 異動紀錄 (site/history.ts), the same on the
 * entry page and the 異動紀錄 page. With the concept's details the record says what changed in each
 * field; without (`dialects` only, to sort the 異動紀錄 page) it names the fields.
 */
function historyInput(ci: number, packed: PackedHistoryStep[][], entries: DetailEntry[] | number[]): HistoryInput {
  const [level, code, cat] = idx.concepts[ci]!;
  const detail = entries.length > 0 && typeof entries[0] !== "number";
  return {
    level,
    code,
    detail,
    entries: entries.map((e, j) => {
      const version: Version =
        typeof e === "number"
          ? { d: e, raw: [headwordOf(ci, e)?.[1] ?? "", ""], gloss: "", examples: [], pos: [], note: "" }
          : { ...versionOf(e), category: idx.categories[cat] ?? "" };
      return { version, steps: expandSteps(packed[j] ?? [], { level, code, raw: version.raw }) };
    }),
  };
}

const dialectName = (d: number) => idx.dialects[d]?.name ?? "?";
const dialectId = (d: number) => idx.dialects[d]!.id;

const historyContext = (): HistoryContext => ({
  year: idx.year,
  levelName: (l) => idx.levels[l] ?? "?",
  dialectName,
  snapshots: idx.snapshots,
  editions: idx.editions,
});

/** Selected dialect filter (indices); empty = all dialects. */
function selectedDialects(): Set<number> {
  try {
    const v = JSON.parse(localStorage.getItem(DIALECT_STORE) ?? "[]") as number[];
    return new Set(v.filter((d) => d >= 0 && d < idx.dialects.length));
  } catch {
    return new Set();
  }
}

function saveDialects(s: Set<number>) {
  localStorage.setItem(DIALECT_STORE, JSON.stringify([...s].sort()));
}

/**
 * Local varieties chosen on the search page, per selected dialect that has them (苗栗・六堆・美濃):
 * the search still filters by dialect, the results show these varieties' wordings and readings.
 * A dialect selected with none stored (chosen on the 分析 page) has its base variety.
 */
function selectedVarieties(ds = selectedDialects()): Map<number, Set<number>> {
  let stored: Record<string, number[]> = {};
  try {
    stored = JSON.parse(localStorage.getItem(VARIETY_STORE) ?? "{}") as Record<string, number[]>;
  } catch {
    // Unreadable: the base varieties.
  }
  const out = new Map<number, Set<number>>();
  for (const d of ds) {
    const n = idx.varieties[d]?.length ?? 0;
    if (!n) continue;
    const vs = new Set((stored[d] ?? []).filter((v) => v >= 0 && v < n));
    out.set(d, vs.size ? vs : new Set([0]));
  }
  return out;
}

function saveVarieties(m: Map<number, Set<number>>) {
  localStorage.setItem(VARIETY_STORE, JSON.stringify(Object.fromEntries([...m].map(([d, vs]) => [d, [...vs].sort()]))));
}

/** A selected dialect with its chosen varieties unless all: 「四縣（六堆）」. */
function dialectScope(d: number, vm: Map<number, Set<number>>): string {
  const vs = vm.get(d);
  const all = idx.varieties[d]?.length ?? 0;
  return vs && vs.size < all ? `${dialectName(d)}（${[...vs].sort((a, b) => a - b).map((v) => varietyName(d, v)).join("、")}）` : dialectName(d);
}

// ------------------------------------------------------------ html helpers

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const app = () => $("#app");

const levelBadge = (l: number) => `<span class="badge lv${l}" title="${esc(idx.levels[l] ?? "")}">${LEVEL_SHORT[l]}</span>`;
const posBadge = (p: string) => `<span class="badge pos">${esc(p)}</span>`;
/** "1人體與醫療" → "人體與醫療" */
const categoryName = (k: string) => k.replace(/^\d+/, "");

/**
 * A form's variety (Form.variety: 南四縣, 卓蘭、平鎮 …, or the base variety's name from baseVariety),
 * named by the local varieties that read it (model.ts VARIETIES), with where they are spoken.
 */
function varietyTag(tag: string) {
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
function shownTags(d: number, tags: string[]): string[] {
  const vs = idx.varieties[d];
  if (!vs?.length || !tags.length) return tags;
  return vs.every((x) => tags.some((t) => x.name === t || x.forms.includes(t))) ? [] : tags;
}

/**
 * Label for a dialect's base forms when local-variety forms are shown beside them: 饒平's base
 * is 新竹, so once 卓蘭 or 平鎮 appear the base forms are tagged 「新竹」 too.
 */
function baseVariety(d: number, forms: SiteForm[]): string {
  return idx.dialects[d]?.id === "raoping" && forms.some((f) => f[2]) ? "新竹" : "";
}

/** Main reading of each dialect of a word (readingIn), in the order of its readings. */
const mainReadings = (w: IndexWord): [number, string][] => [...new Set(w[3].map(([d]) => d))].map((d) => [d, readingIn(w, d)]);

/**
 * The main readings of a word in the dialects `ds` (empty = all), each after the dialect's name.
 * With local varieties chosen (`vm`, the search page) a dialect's headword gives what those
 * varieties say instead, tagged where it differs from the base: 四縣 [六堆] 鴨胲仔 for 電球仔.
 */
const readingsHtml = (w: IndexWord, ds: Set<number>, vm?: Map<number, Set<number>>) =>
  mainReadings(w)
    .filter(([d]) => ds.size === 0 || ds.has(d))
    .map(([d, p]) => {
      const plain = `<span class="rd"><span class="dn">${esc(dialectName(d))}</span>${pinyinSpan(p, dialectId(d), "", "rp")}</span>`;
      const vs = vm?.get(d);
      if (!vs || headwordOf(w[2], d)?.[0] !== w[0]) return plain;
      // Each chosen variety's wordings (its fallback's, else the base headword), the same ones together.
      const said = new Map<string, { tags: string[]; hanzi: string; pinyin: string; variety: string }>();
      for (const v of [...vs].sort((a, b) => a - b)) {
        const rows = v ? listWordings(latestLists(), w[2], d, v) : undefined;
        for (const [hanzi, pinyin] of rows?.map((r) => [r[3], r[4]] as const) ?? [[w[1], p] as const]) {
          const k = `${hanzi}|${pinyin}`;
          (said.get(k) ?? said.set(k, { tags: [], hanzi, pinyin, variety: rows ? varietyName(d, v) : "" }).get(k)!).tags.push(varietyName(d, v));
        }
      }
      const only = [...said.values()];
      if (only.length === 1 && only[0]!.hanzi === w[1] && only[0]!.pinyin === p) return plain;
      return only
        .map(
          ({ tags, hanzi, pinyin, variety }) =>
            `<span class="rd"><span class="dn">${esc(dialectName(d))}</span><span class="variety">${esc(tags.join("・"))}</span>${
              hanzi === w[1] ? "" : `<span class="fh">${esc(hanzi)}</span> `
            }${pinyinSpan(pinyin, dialectId(d), variety, "rp")}</span>`,
        )
        .join("");
    })
    .join("");

// ------------------------------------------------------------ routing

interface Route {
  page: "search" | "entry" | "about" | "lists" | "list" | "analyze" | "errata" | "changes" | "phonology" | "char";
  id?: number;
  /** char page: the hanzi */
  key?: string;
  /** errata page: year (undefined = the latest with errata); lists and changes pages: year (undefined = the latest) */
  year?: number;
  q?: string;
  lv?: Set<number>;
  /** list page: level (or UNLEVELED), dialect and local variety (0 = base); changes page: level and dialect filter (-1 = all) */
  level?: number;
  dialect?: number;
  variety?: number;
}

/** Level in URLs: the digit, or "n" for UNLEVELED. */
const lvParam = (l: number) => (l === UNLEVELED ? "n" : String(l));
const parseLv = (s: string) => (s === "n" ? UNLEVELED : Number(s));

function parseRoute(): Route {
  const r = parseHash();
  // The 詞表 pages are by edition: a year of one (113 of 113・114) is the edition's page.
  if (r.year !== undefined && idx) r.year = editionOf(r.year);
  return r;
}

function parseHash(): Route {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path, qs = ""] = h.split("?");
  const params = new URLSearchParams(qs);
  if (path!.startsWith("/w/")) return { page: "entry", id: Number(path!.slice(3)) };
  if (path === "/about") return { page: "about" };
  if (/^\/phonology(\/\w*)?$/.test(path!)) return { page: "phonology" };
  if (path!.startsWith("/c/")) {
    let c = path!.slice(3);
    try {
      c = decodeURIComponent(c);
    } catch {
      // as typed
    }
    return { page: "char", key: c };
  }
  const ls = path!.match(/^\/lists(?:\/(\d{3}))?$/);
  if (ls) return { page: "lists", year: ls[1] ? Number(ls[1]) : undefined };
  if (path === "/analyze") return { page: "analyze" };
  const ch = path!.match(/^\/changes(?:\/(\d{3}))?$/);
  if (ch) {
    const num = (k: string) => (params.has(k) && /^\d$/.test(params.get(k)!) ? Number(params.get(k)) : -1);
    return { page: "changes", year: ch[1] ? Number(ch[1]) : undefined, level: num("lv"), dialect: num("d") };
  }
  const e = path!.match(/^\/errata(?:\/(\d{3}))?$/);
  if (e) return { page: "errata", year: e[1] ? Number(e[1]) : undefined };
  const m = path!.match(/^\/list(?:\/(\d{3}))?\/(\d|n)\/(\d)(?:\/(\d))?$/);
  if (m) return { page: "list", year: m[1] ? Number(m[1]) : undefined, level: parseLv(m[2]!), dialect: Number(m[3]), variety: Number(m[4] ?? 0) };
  const lv = new Set((params.get("lv") ?? "").split(",").filter(Boolean).map(parseLv).filter((l) => !Number.isNaN(l)));
  return { page: "search", q: params.get("q") ?? "", lv };
}

function searchHash(q: string, lv: Set<number>) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (lv.size) p.set("lv", [...lv].sort((a, b) => a - b).map(lvParam).join(","));
  const s = p.toString();
  return `#/${s ? `?${s}` : ""}`;
}

// ------------------------------------------------------------ coming back

/**
 * Where a page was left: its scroll position, its unfolded sections (by order among the page's
 * <details>) and, on the search page, how many results were drawn. Kept in the page's history
 * entry, so going back (or forward, or reloading) shows it as it was; a new visit starts at the top.
 */
interface View {
  y: number;
  open: number[];
  shown?: number;
}

/** The address whose page is drawn and whose view may be saved; undefined while the next is drawn. */
let viewOf: string | undefined;
let viewTimer: number | undefined;

function saveView() {
  clearTimeout(viewTimer);
  if (viewOf === undefined || viewOf !== location.hash) return;
  const open = [...app().querySelectorAll("details")].flatMap((d, i) => (d.open ? [i] : []));
  const shown = app().querySelectorAll("#results > li").length;
  const view: View = { y: Math.round(window.scrollY), open, ...(shown ? { shown } : {}) };
  try {
    history.replaceState({ ...(history.state as object | null), view }, "");
  } catch {
    // Too many calls (Safari): the next save keeps it.
  }
}

const scheduleSaveView = () => {
  clearTimeout(viewTimer);
  viewTimer = window.setTimeout(saveView, 150);
};

/** The view saved in this history entry, if any. */
const savedView = (): View | undefined => (history.state as { view?: View } | null)?.view ?? undefined;

/**
 * Show the page just drawn as it was left (savedView), or from the top: its sections unfolded
 * again, `ready` filling in what unfolding them loads, then its scroll position.
 */
async function showView(ready?: (opened: HTMLDetailsElement[]) => unknown) {
  const hash = location.hash;
  const v = savedView();
  if (v) {
    const ds = [...app().querySelectorAll("details")];
    ds.forEach((d, i) => (d.open = v.open.includes(i)));
    const opened = ds.filter((d) => d.open);
    if (opened.length && ready) await ready(opened);
    if (location.hash !== hash) return;
  }
  window.scrollTo(0, v?.y ?? 0);
  viewOf = hash;
}

function setupViews() {
  history.scrollRestoration = "manual";
  window.addEventListener("scroll", scheduleSaveView, { passive: true });
  // toggle does not bubble.
  document.addEventListener("toggle", scheduleSaveView, true);
  document.addEventListener("toggle", backToFoldedCard, true);
  // Before a link leaves the page, so its last scroll is not lost.
  document.addEventListener("click", (ev) => (ev.target as Element).closest?.("a[href]") && saveView(), true);
  window.addEventListener("pagehide", saveView);
  window.addEventListener("hashchange", () => {
    clearTimeout(viewTimer);
    viewOf = undefined;
  });
}

/**
 * A card folded from its pinned heading (.fold-card summary, sticky under the header) would leave
 * the page deep in what follows it: back to where the card starts.
 */
function backToFoldedCard(ev: Event) {
  const d = ev.target;
  if (!(d instanceof HTMLDetailsElement) || d.open || !d.classList.contains("fold-card")) return;
  const header = $("header.site").offsetHeight;
  const top = d.getBoundingClientRect().top;
  if (top < header) window.scrollBy(0, top - header - 8);
}

async function render() {
  const r = parseRoute();
  document.body.dataset.page = r.page;
  syncSearchBox(r);
  if (r.page === "entry") return renderEntry(r.id!);
  if (r.page === "about") return renderAbout();
  if (r.page === "lists") return renderLists(r.year ?? idx.year);
  if (r.page === "list") return renderList(r.year ?? idx.year, r.level!, r.dialect!, r.variety ?? 0);
  if (r.page === "analyze") return renderAnalyze();
  if (r.page === "errata") return renderErrata(r.year);
  if (r.page === "changes") return renderChanges(r.year, r.level ?? -1, r.dialect ?? -1);
  if (r.page === "phonology") return renderPhonology();
  if (r.page === "char") return renderChar(r.key ?? "");
  document.title = "植碘 ciidien・客語認證詞彙查詢";
  return renderSearch(r.q ?? "", r.lv ?? new Set());
}

// ------------------------------------------------------------ search page

let searchTimer: number | undefined;

/**
 * The search box in the header (bottom bar on phones) works on every page: typing on another
 * page opens the search page (one history entry), further typing updates it in place.
 */
function setupSearchBox() {
  const form = $<HTMLFormElement>("form.searchbar");
  const input = $<HTMLInputElement>("#q");
  const go = () => {
    clearTimeout(searchTimer);
    const r = parseRoute();
    if (r.page === "search") {
      history.replaceState(null, "", searchHash(input.value, r.lv ?? new Set()));
      void render();
    } else if (input.value.trim()) {
      saveView();
      location.hash = searchHash(input.value, new Set());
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
function syncSearchBox(r: Route) {
  const input = $<HTMLInputElement>("#q");
  if (r.page === "search") {
    if (input.value !== r.q) input.value = r.q ?? "";
  } else if (r.page !== "entry" && document.activeElement !== input) {
    input.value = "";
  }
}

/**
 * Dialect and level filters of the search page, inside the search box's form so they stay in
 * view: a dropdown under 篩選 beside the box on wide screens; on phones, in the bottom bar, a 腔調
 * and a 級別 button above the box, each opening its part over the bar.
 */
function setupFilters() {
  const box = $("#filters");
  const form = $<HTMLFormElement>("form.searchbar");
  const toggles = [...form.querySelectorAll<HTMLButtonElement>("[data-pick]")];
  box.innerHTML = `<div class="f-sec" data-sec="d"><p class="filter-label">腔調（不選＝各腔）</p>${placeButtons()}</div>
    <div class="f-sec" data-sec="lv"><p class="filter-label">級別（不選＝全部）</p><nav class="levels" aria-label="級別篩選">${idx.levels
      .map((name, i) => `<button type="button" data-lv="${i}" title="${esc(name)}">${LEVEL_SHORT[i]}</button>`)
      .join("")}<button type="button" data-lv="${UNLEVELED}" title="${esc(UNLEVELED_TITLE)}">${UNLEVELED_NAME}</button></nav></div>`;
  box.querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) =>
    b.addEventListener("click", () => {
      const s = selectedDialects();
      const vm = selectedVarieties(s);
      const d = Number(b.dataset.d);
      if (b.dataset.v === undefined) s.has(d) ? s.delete(d) : s.add(d);
      else {
        // A variety button: the dialect stays selected while one of its varieties is.
        const v = Number(b.dataset.v);
        const vs = s.has(d) ? vm.get(d)! : new Set<number>();
        vs.has(v) ? vs.delete(v) : vs.add(v);
        if (vs.size) {
          s.add(d);
          vm.set(d, vs);
        } else {
          s.delete(d);
          vm.delete(d);
        }
      }
      saveDialects(s);
      saveVarieties(vm);
      void render();
    }),
  );
  box.querySelectorAll<HTMLButtonElement>(".levels button").forEach((b) =>
    b.addEventListener("click", () => {
      const r = parseRoute();
      const set = new Set(r.lv);
      const n = Number(b.dataset.lv);
      set.has(n) ? set.delete(n) : set.add(n);
      history.replaceState(null, "", searchHash(r.q ?? "", set));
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
    if (!box.contains(target) && !toggles.some((t) => t.contains(target))) setOpen(undefined);
  });
  document.addEventListener("keydown", (ev) => {
    const open = toggles.find((t) => t.dataset.pick === form.dataset.open);
    if (ev.key === "Escape" && open) {
      setOpen(undefined);
      open.focus();
    }
  });
  window.addEventListener("hashchange", () => setOpen(undefined));
}

/**
 * The dropdown buttons' labels: the filters in force; 篩選 (wide screens) both, 腔調 and 級別
 * (phones) each its own, or 「各腔」「全部級別」 when none.
 */
function filterLabel(ds: Set<number>, lv: Set<number>, vm: Map<number, Set<number>>) {
  const levelLabel = (l: number) => (l === UNLEVELED ? UNLEVELED_NAME : LEVEL_SHORT[l]!);
  // Short: a dialect's chosen varieties by name (六堆、美濃), the dialect when all or none apply.
  const places = [...ds]
    .sort((a, b) => a - b)
    .flatMap((d) => {
      const vs = vm.get(d);
      return vs && vs.size < (idx.varieties[d]?.length ?? 0) ? [...vs].sort((a, b) => a - b).map((v) => varietyName(d, v)) : [dialectName(d)];
    })
    .join("、");
  const levels = [...lv].sort((a, b) => a - b).map(levelLabel).join("、");
  const label = (b: HTMLButtonElement, text: string, none: string, title: string) => {
    b.innerHTML = `<span class="fl">${esc(text || none)}</span>`;
    b.title = text ? `${title}：${text}` : `依${title}篩選`;
    b.classList.toggle("active", text !== "");
  };
  const all = [places, levels].filter(Boolean).join("・");
  label($<HTMLButtonElement>('.filter-toggle'), all, "篩選", "腔調、級別");
  label($<HTMLButtonElement>('.pick[data-pick="d"]'), places, "各腔", "腔調");
  label($<HTMLButtonElement>('.pick[data-pick="lv"]'), levels, "全部級別", "級別");
}

function renderSearch(q: string, lv: Set<number>) {
  // Coming to the search page, not typing or filtering on it: shown as it was left (showView).
  const arriving = !document.querySelector("#results");
  if (arriving) {
    app().innerHTML = `
      <p id="status" class="status" aria-live="polite"></p>
      <div id="charcard"></div>
      <ol id="results" class="results"></ol>`;
  }
  const ds = selectedDialects();
  const vm = selectedVarieties(ds);
  const box = $("#filters");
  box.querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) => {
    const d = Number(b.dataset.d);
    b.setAttribute("aria-pressed", String(ds.has(d) && (b.dataset.v === undefined || vm.get(d)!.has(Number(b.dataset.v)))));
  });
  box.querySelectorAll<HTMLButtonElement>(".levels button").forEach((b) => b.setAttribute("aria-pressed", String(lv.has(Number(b.dataset.lv)))));
  filterLabel(ds, lv, vm);

  const status = $("#status");
  const list = $("#results");
  const scope = ds.size ? [...ds].sort().map((d) => dialectScope(d, vm)).join("、") : "各腔";
  if (!q.trim()) {
    status.textContent = `${idx.year} 年度客語能力認證詞彙・${idx.concepts.length} 個詞義、${idx.words.length} 個詞・目前範圍：${scope}`;
    list.innerHTML = "";
    $("#charcard").innerHTML = "";
    watchListEnd(list, undefined);
    if (arriving) void showView();
    viewOf = location.hash;
    return;
  }
  void showCharCard(q.trim(), ds);
  const { hits: all, total } = getSearcher().search(q, lv, ds);
  const hits = all.slice(0, RESULT_LIMIT);
  status.textContent = total ? `${total} 筆（${scope}）${total > hits.length ? `，顯示前 ${hits.length} 筆` : ""}` : `查無結果（${scope}）`;
  const row = ({ word: w, via, old }: Hit) => {
      const gloss = idx.concepts[w[2]]![3];
      const levels = [...new Set(conceptsOf(w).map((c) => idx.concepts[c]![0]))];
      const rd = readingsHtml(w, ds, vm);
      const tag =
        via === "old"
          ? `<span class="via" title="${esc(`「${w[1]}」以前的寫法`)}">舊用字「${esc(old ?? "")}」</span>`
          : via === "variant"
            ? `<span class="via">其他說法符合</span>`
            : certified(w) ? "" : `<span class="via">${w[3].length ? "其他說法" : "見於詞義說明"}</span>`;
      return `<li><a href="#/w/${w[0]}">
        <span class="hw">${esc(w[1])}</span>${certified(w) ? levels.map(levelBadge).join("") + posOfWord(w).map(posBadge).join("") : ""}${tag}
        <span class="rds">${rd}</span>
        <span class="gl">${esc(gloss)}</span></a></li>`;
  };
  // Only the first batch is drawn now, so typing stays quick; the rest follow on scrolling.
  let shown = 0;
  const drawMore = () => {
    const next = hits.slice(shown, shown + RESULT_BATCH);
    list.insertAdjacentHTML("beforeend", next.map(row).join(""));
    shown += next.length;
    return shown < hits.length;
  };
  list.innerHTML = "";
  let more = drawMore();
  // As many as were drawn when the page was left, to come back to the same place.
  const view = arriving ? savedView() : undefined;
  while (more && shown < (view?.shown ?? 0)) more = drawMore();
  watchListEnd(list, more ? drawMore : undefined);
  if (arriving) void showView();
  viewOf = location.hash;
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

// ------------------------------------------------------------ entry page

/** On the certified word list: some dialect, or local variety, uses it as main headword. */
const certified = (w: IndexWord) => w[5].length > 0 || varietyHeads.has(w[0]);

/** Concepts where the word is a headword (or, when not certified, its one concept). */
const conceptsOf = (w: IndexWord) => [w[2], ...(w[8] ?? []).map(([c]) => c)];

/**
 * The word's place in one concept: dialects using it as headword, dialects naming it in the gloss,
 * dialects where only a local variety uses it as headword (六堆「鴨胲仔」).
 */
function roleIn(x: IndexWord, ci: number): { heads: number[]; mentioned: number[]; varieties: number[] } {
  const varieties = [...new Set((varietyHeads.get(x[0]) ?? []).filter(([c]) => c === ci).map(([, d]) => d))];
  if (x[2] === ci) return { heads: x[5], mentioned: x[6] ?? [], varieties };
  const r = x[8]?.find(([c]) => c === ci);
  return r ? { heads: r[1], mentioned: r[2], varieties } : { heads: [], mentioned: [], varieties };
}

/** Dialects whose word list has the word in the concept, as headword of the dialect or of a local variety. */
const listedIn = (x: IndexWord, ci: number) => {
  const r = roleIn(x, ci);
  return [...new Set([...r.heads, ...r.varieties])];
};

/** Parts of speech of the word: those of the dialects listing it, in each of its concepts. */
function posOfWord(w: IndexWord): string[] {
  const out = new Set<string>();
  for (const ci of conceptsOf(w)) {
    const pos = idx.concepts[ci]![4];
    const perDialect = Array.isArray(pos[0]);
    for (const d of listedIn(w, ci)) for (const p of (perDialect ? (pos as number[][])[d] : (pos as number[])) ?? []) out.add(idx.pos[p]!);
  }
  return [...out];
}

const varietyName = (d: number, v: number) => idx.varieties[d]?.[v]?.name ?? "";

/** Every dialect that has the word: as headword, other wording, or gloss mention. */
const dialectsOf = (w: IndexWord) => [...new Set([...w[5], ...w[3].map(([d]) => d), ...(w[6] ?? [])])].sort((a, b) => a - b);

/** Word of one of the concepts written with `hanzi`, or the certified word it was folded into. */
function conceptWord(cis: number[], hanzi: string): IndexWord | undefined {
  for (const ci of cis) {
    const x = (wordsByConcept.get(ci) ?? []).find((y) => y[1] === hanzi) ?? foldedInto.get(`${ci}|${hanzi}`);
    if (x) return x;
  }
  return undefined;
}

/** Hanzi of a form, linked to its own word page when it differs from the word being shown. */
function formHanzi(cis: number[], hanzi: string, shownHanzi: string): string {
  const w = hanzi !== shownHanzi ? conceptWord(cis, hanzi) : undefined;
  return w ? `<a class="fh" href="#/w/${w[0]}">${esc(hanzi)}</a>` : `<span class="fh">${esc(hanzi)}</span>`;
}

/** Forms of several entries, each once, in first-seen order. */
function mergeForms(lists: SiteForm[][]): SiteForm[] {
  const seen = new Set<string>();
  return lists.flat().filter((f) => {
    const k = f.join("\u0001");
    return !seen.has(k) && !!seen.add(k);
  });
}

const SEP = `<span class="sep">・</span>`;

/** A reading of dialect `d` (variety as Form.variety, "" = the base); a wording may have none in the source. */
const pinyinHtml = (p: string, d: number, variety = "") => (p ? pinyinSpan(p, dialectId(d), variety) : `<span class="fp none">原資料未標音</span>`);

/**
 * The other wordings of a dialect's entries under 各腔對照 (synonyms, a local variety's own
 * wording, the headword where the word is only another wording), each once: linked to its own page,
 * or with its reading when it has none; tagged with the varieties using it unless the dialect's base
 * does. `mains`: whether the base's main forms count (not where they are the word's, under another
 * hanzi it folds in).
 */
function wordingsHtml(cis: number[], d: number, forms: SiteForm[], wordHanzi: string, mains = true): string {
  const base = baseVariety(d, forms);
  const ws = new Map<string, { f: SiteForm; tags: Set<string>; plain: boolean }>();
  for (const f of forms) {
    if (f[0] === wordHanzi || (!mains && !f[2] && !f[3])) continue;
    const x = ws.get(f[0]) ?? ws.set(f[0], { f, tags: new Set(), plain: false }).get(f[0])!;
    const v = f[2] || base;
    if (v) x.tags.add(v);
    else x.plain = true;
  }
  // Wordings of the same varieties together, the tags once (饒平「[新竹][平鎮] 洩藥仔・打藥仔」).
  const groups = new Map<string, { tags: string[]; forms: SiteForm[] }>();
  for (const { f, tags, plain } of ws.values()) {
    const t = plain ? [] : shownTags(d, [...tags]);
    const key = t.join("\u0001");
    (groups.get(key) ?? groups.set(key, { tags: t, forms: [] }).get(key)!).forms.push(f);
  }
  const items = [...groups.values()].flatMap(({ tags, forms: fs }) =>
    fs.map((f, i) => {
      const own = conceptWord(cis, f[0]);
      const body = own ? `<a class="fh" href="#/w/${own[0]}">${esc(f[0])}</a>` : `<span class="fh">${esc(f[0])}</span> ${pinyinHtml(f[1], d, f[2])}`;
      // The tags stay on one line with the group's first wording.
      return `${i ? "" : tags.map(varietyTag).join("")}${body}`;
    }),
  );
  // The separator inside the wording before it, so a line never starts with it.
  return items.map((x, i) => `<span class="form">${x}${i < items.length - 1 ? SEP : ""}</span>`).join("");
}

/** One row of 各腔對照: the dialect, the word's readings (發音), the other wordings (其他說法). */
const readingRow = (d: number, lines: string[], wordings: string) =>
  `<li><span class="dn">${esc(dialectName(d))}</span><div class="rdcol">${lines
    .map((l, i) => `<div class="${i ? "sub" : "mainrd"}">${l}</div>`)
    .join("")}</div><div class="wdcol">${wordings}</div></li>`;

/**
 * Readings of the word in one dialect, one line per group of varieties reading it alike (the
 * dialect's base first: 饒平 新竹 tagged once varieties show), and the dialect's other wordings
 * beside them.
 */
function dialectRows(cis: number[], d: number, forms: SiteForm[], rawPinyin: string, wordHanzi: string): string {
  const base = baseVariety(d, forms);
  // The base's readings: its main forms (another hanzi only for a variant the word folds in) and
  // any synonym written as the word.
  const mains = forms.filter((f) => !f[2] && (!f[3] || f[0] === wordHanzi));
  const mainHtml = (f: SiteForm) => `${f[0] !== wordHanzi ? `${formHanzi(cis, f[0], wordHanzi)} ` : ""}${pinyinHtml(f[1], d)}`;
  const baseLine = mains.length ? [...new Set(mains.map(mainHtml))].join(SEP) : pinyinHtml(rawPinyin, d);
  const lines = [{ tags: base ? [base] : [], html: baseLine }];
  const varieties = new Map<string, SiteForm[]>();
  for (const f of forms) if (f[2] && f[0] === wordHanzi) (varieties.get(f[2]) ?? varieties.set(f[2], []).get(f[2])!).push(f);
  for (const [v, fs] of varieties) {
    const html = [...new Set(fs.map((f) => pinyinHtml(f[1], d, v)))].join(SEP);
    // Varieties reading it alike share a line; an untagged base line stays apart.
    const same = lines.find((l) => l.html === html && l.tags.length);
    if (same) same.tags.push(v);
    else lines.push({ tags: [v], html });
  }
  return readingRow(
    d,
    lines.map((l) => `${shownTags(d, l.tags).map(varietyTag).join("")}${l.html}`),
    wordingsHtml(cis, d, forms, wordHanzi, false),
  );
}

/**
 * A dialect that has the word only as another wording: its readings of the word, and the entries'
 * other wordings (the dialect's headword …) unless `wordings` is false. `entryForms`: every form of
 * the dialect's entries, to tag base forms.
 */
function alternateRow(cis: number[], d: number, forms: SiteForm[], entryForms: SiteForm[], wordHanzi: string, wordings = true): string {
  const base = baseVariety(d, entryForms);
  const tag = (v: string) => (v || base ? varietyTag(v || base) : "");
  const html = forms.map((f) => `<span class="form">${tag(f[2])}${pinyinHtml(f[1], d, f[2])}</span>`).join(SEP);
  return readingRow(d, [html], wordings ? wordingsHtml(cis, d, entryForms, wordHanzi) : "");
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
 * not having the word there too, with only what they say instead (發閼: 四縣 發譴, 詔安 起性地).
 */
function wordRows(cis: number[], x: IndexWord, details: DetailEntry[][], merged?: Merged, others = false): string {
  const rows: string[] = [];
  idx.dialects.forEach((_, d) => {
    const heads: DetailEntry[] = [];
    const alts: SiteForm[][] = [];
    const altEntries: SiteForm[][] = [];
    cis.forEach((ci, k) => {
      const e = details[k]!.find((y) => y[0] === d);
      if (!e) return;
      if (roleIn(x, ci).heads.includes(d)) heads.push(e);
      else if (e[1].some((f) => f[0] === x[1])) {
        alts.push(e[1].filter((f) => f[0] === x[1]));
        altEntries.push(e[1]);
      }
    });
    const extra = merged?.forms.get(d) ?? [];
    const withExtra = (fs: SiteForm[][]) => addReadings(x[1], mergeForms([...fs, extra]), merged?.readings.get(d) ?? []);
    if (heads.length) rows.push(dialectRows(cis, d, withExtra(heads.map((e) => e[1])), heads[0]![6][1], x[1]));
    else if (alts.length || extra.length) {
      rows.push(alternateRow(cis, d, withExtra(alts), [...altEntries.flat(), ...(merged?.entryForms.get(d) ?? [])], x[1]));
    } else if (others) {
      const forms = cis.flatMap((_, k) => details[k]!.find((y) => y[0] === d)?.[1] ?? []);
      if (forms.length) rows.push(readingRow(d, [`<span class="fp none">—</span>`], wordingsHtml(cis, d, forms, x[1])));
    }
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

const dialectChip = (label: string) => `<span class="badge dc">${esc(label)}</span>`;
const glossText = (g: string) => esc(g).replace(/\n/g, "<br>");

/**
 * Another concept where `hanzi` is a synonym, local wording or gloss mention with the same
 * meaning, shown with the gloss: its headwords, a chip for each dialect that has the wording
 * there, its gloss, and the rows of the dialects whose reading differs from the word's own
 * (`kept`); the other readings are in the word's rows under 各腔對照.
 */
function alsoInGroup(ci: number, hanzi: string, detail: DetailEntry[], kept: Map<number, SiteForm[]>): string {
  const rows = detail.filter((e) => kept.has(e[0])).map((e) => alternateRow([ci], e[0], kept.get(e[0])!, e[1], hanzi, false));
  const heads = headsUsing(ci, hanzi, detail);
  const chips = [...new Set(usersIn(detail, hanzi))].sort((a, b) => a - b).map((d) => dialectChip(dialectName(d))).join("");
  const gloss = idx.concepts[ci]![3];
  return `<li><p class="also-title">${heads.map((x) => `「<a href="#/w/${x[0]}">${esc(x[1])}</a>」`).join("")}的其他說法${chips}</p>
    <p class="also-gloss">${esc(gloss)}</p>${rows.length ? `<ul class="readings">${rows.join("")}</ul>` : ""}</li>`;
}

/**
 * Gloss of the word's concepts. The glosses of the dialects listing the word come first, with a
 * chip for each of those dialects when not all the word's dialects share it (a dialect listing it
 * only in a local variety's 【】 named with the variety). The glosses only other words have (the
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
      else {
        const alt = r.mentioned.includes(d) || e[1].some((f) => f[0] === w[1]);
        if (alt && !certified(w)) {
          own.push({ g: e[2], d, labels: [dialectName(d)] });
          continue;
        }
        const hs = (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && roleIn(x, ci).heads.includes(d));
        const heads = hs.length ? hs.map((x) => `「<a href="#/w/${x[0]}">${esc(x[1])}</a>」`).join("") : `「${esc(e[1][0]?.[0] ?? e[6][0])}」`;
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
    return `<li><p class="gloss">${glossText(g)}${all ? "" : chips(mine)}</p></li>`;
  };
  const otherItem = (g: string) => {
    const parts = new Map<string, { d: number; labels: string[] }[]>();
    for (const x of borrowed.filter((y) => y.g === g)) {
      const key = `${x.heads}的${x.alt ? "其他說法" : "詞義"}`;
      (parts.get(key) ?? parts.set(key, []).get(key)!).push({ d: x.d, labels: [dialectName(x.d)] });
    }
    const title = [...parts].map(([key, ds]) => `${key}${chips(ds)}`).join("　");
    return `<li class="borrowed"><p class="also-title">${title}</p><p class="also-gloss">${glossText(g)}</p></li>`;
  };
  if (ownGlosses.length === 1 && !otherGlosses.length) return `<p class="gloss">${glossText(ownGlosses[0]!)}</p>`;
  return `<ul class="glosses">${[...ownGlosses.map(ownItem), ...otherGlosses.map(otherItem)].join("")}</ul>`;
}

/**
 * The headword's earlier hanzi (詞目更改用字), with the dialects and the years that wrote it so:
 * 「舊用字：濞（四縣、海陸，112、114 年度）」. Searching them finds this word.
 */
function oldHanziHtml(id: number): string {
  const rows = oldHanzi.get(id);
  if (!rows?.length) return "";
  const items = rows.map(
    ([, hanzi, ds, ys]) => `<span class="old-hz">${esc(hanzi)}</span>（${ds.map((d) => esc(dialectName(d))).join("、")}，${ys.join("、")} 年度）`,
  );
  return `<p class="old-hanzi" title="以前的詞表寫法不同、讀音相同（詞目更改用字）；不另立詞條">舊用字：${items.join("；")}</p>`;
}

async function renderEntry(id: number) {
  const replacedBy = idx.aliases?.find(([old]) => old === id)?.[1];
  if (replacedBy !== undefined) {
    location.replace(`#/w/${replacedBy}`);
    return;
  }
  const w = wordsById.get(id);
  if (!w) {
    app().innerHTML = `<p class="status">找不到詞條 ${esc(String(id))}。<a href="#/">回到搜尋</a></p>`;
    return;
  }
  const cis = conceptsOf(w);
  const also = w[7] ?? [];
  app().innerHTML = `<p class="status">載入中…</p>`;
  const [details, alsoDetails, histories] = await Promise.all([
    Promise.all(cis.map(conceptDetail)),
    Promise.all(also.map(conceptDetail)),
    Promise.all(cis.map(loadHistory)),
  ]);
  if (parseRoute().id !== id) return;

  // Tags (level, category, part of speech) only for words on the certified list.
  let meta: string;
  if (certified(w)) {
    const levels = new Set<number>();
    const cats = new Set<string>();
    for (const ci of cis) {
      const [level, , cat] = idx.concepts[ci]!;
      levels.add(level);
      if (cat >= 0) cats.add(categoryName(idx.categories[cat] ?? ""));
    }
    const vs = [...new Set((varietyHeads.get(id) ?? []).map(([, d, v]) => `${dialectName(d)}${varietyName(d, v)}`))];
    meta = `<p class="meta">${[...levels].map(levelBadge).join("")}
      ${vs.map((v) => `<span class="badge variety-head" title="地方說法，列在${esc(v)}詞表">${esc(v)}</span>`).join("")}
      ${[...cats].map((c) => `<span class="badge">${esc(c)}</span>`).join("")}
      ${posOfWord(w).map(posBadge).join("")}</p>`;
  } else {
    const ci = w[2];
    const parents = (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && dialectsOf(w).some((d) => roleIn(x, ci).heads.includes(d)));
    meta = `<p class="meta other">${parents.map((x) => `「<a href="#/w/${x[0]}">${esc(x[1])}</a>」`).join("")}的${w[3].length ? "其他說法" : "詞義說明提到的說法"}，不是認證詞彙表上的詞目。</p>`;
  }

  // Readings: the word first, its rows naming in 其他說法 what the other dialects say instead (the
  // other headwords of its concepts, linked, their readings on their own pages); then the wordings
  // only named in their glosses (no reading, so not in any row), and the headwords of the other
  // concepts where the word is another wording. Each word shows the readings of all its own
  // concepts, the same as on its own page.
  const inConcepts = (keep: (x: IndexWord, ci: number) => boolean) =>
    cis.flatMap((ci) => (wordsByConcept.get(ci) ?? []).filter((x) => x !== w && keep(x, ci)));
  const glossOnly = (x: IndexWord, ci: number) =>
    !roleIn(x, ci).heads.length && roleIn(x, ci).mentioned.length > 0 && !details[cis.indexOf(ci)]!.some((e) => e[1].some((f) => f[0] === x[1]));
  const alsoHeads = also.flatMap((ci, i) => headsUsing(ci, w[1], alsoDetails[i]!));
  const words = [w, ...new Set([...inConcepts(glossOnly), ...alsoHeads])];
  const detailOf = new Map(cis.map((ci, k) => [ci, details[k]!]));
  const more = [...new Set(words.flatMap(conceptsOf))].filter((ci) => !detailOf.has(ci));
  (await Promise.all(more.map(conceptDetail))).forEach((d, i) => detailOf.set(more[i]!, d));
  if (parseRoute().id !== id) return;

  // Where the word is also another wording of other concepts, readings that agree with its own join its rows.
  const own = new Map<number, SiteForm[]>();
  for (const detail of details) {
    for (const e of detail) {
      const fs = e[1].filter((f) => f[0] === w[1]);
      if (fs.length) own.set(e[0], [...(own.get(e[0]) ?? []), ...fs]);
    }
  }
  const merged: Merged = { forms: new Map(), readings: new Map(), entryForms: new Map(), mentioned: [] };
  const alsoSplits = also.map((_, i) => {
    const detail = alsoDetails[i]!;
    const { merged: m, extraReadings, kept } = splitAlso(w[1], own, detail);
    for (const [d, rs] of extraReadings) merged.readings.set(d, [...(merged.readings.get(d) ?? []), ...rs]);
    for (const [d, fs] of m) {
      if (!fs.length) continue;
      merged.forms.set(d, [...(merged.forms.get(d) ?? []), ...fs]);
      merged.entryForms.set(d, [...(merged.entryForms.get(d) ?? []), ...detail.find((e) => e[0] === d)![1]]);
    }
    const mentioned = mentionedIn(detail, w[1]);
    merged.mentioned.push(...mentioned);
    return { kept };
  });
  const ownMentioned = new Set(cis.flatMap((ci) => roleIn(w, ci).mentioned));
  merged.mentioned = merged.mentioned.filter((d) => !own.has(d) && !ownMentioned.has(d));

  const groups = words
    .map((x, i) => {
      const xs = conceptsOf(x);
      const head = words.length > 1 ? `<h3>${i > 0 ? `<a href="#/w/${x[0]}">${esc(x[1])}</a>` : esc(x[1])}</h3>` : "";
      const rows = wordRows(xs, x, xs.map((c) => detailOf.get(c)!), i === 0 ? merged : undefined, i === 0);
      // The 其他說法 column only where some dialect has other wordings.
      const two = /class="wdcol">(?!<\/div>)/.test(rows);
      const cols = two ? `<li class="cols"><span class="dn"></span><span class="rdcol">發音</span><span class="wdcol">其他說法</span></li>` : "";
      return `<div class="word-group${i === 0 ? " current" : ""}">${head}<ul class="readings${two ? " two" : ""}">${cols}${rows}</ul></div>`;
    })
    .join("");
  const alsoHtml = also.length
    ? `<h3 class="also-head">也是其他詞目的說法</h3><ul class="also-list">${also
        .map((c, i) => alsoInGroup(c, w[1], alsoDetails[i]!, alsoSplits[i]!.kept))
        .join("")}</ul>`
    : "";

  // Examples: one tab per dialect of the word's concepts, every source merged, only those that use
  // the word: an entry's examples are often in one of its wordings only (屋簷 and not 屋簷頭, or
  // 必線縫 in 詔安 and 暴線縫 elsewhere). A dialect with none left has its tab disabled.
  const examples = new Map<number, [string, string, string][]>();
  details.forEach((detail) =>
    detail.forEach((e) => {
      const list = examples.get(e[0]) ?? examples.set(e[0], []).get(e[0])!;
      for (const x of e[3]) if (usesWord(x[0], w[1]) && !list.some((y) => y[0] === x[0])) list.push(x);
    }),
  );
  const tabDialects = [...examples.keys()].sort((a, b) => a - b);
  const exDialects = tabDialects.filter((d) => examples.get(d)!.length);
  const ds = selectedDialects();
  const mine = [...cis.flatMap((ci) => listedIn(w, ci)), ...dialectsOf(w)];
  const firstTab = exDialects.find((d) => ds.has(d) && mine.includes(d)) ?? exDialects.find((d) => mine.includes(d)) ?? exDialects[0];
  const examplesHtml = exDialects.length
    ? `<section><h2>例句</h2>
        <div class="tabs" role="tablist">${tabDialects
          .map((d) =>
            exDialects.includes(d)
              ? `<button type="button" role="tab" data-tab="${d}" aria-selected="${d === firstTab}">${esc(dialectName(d))}</button>`
              : `<button type="button" role="tab" aria-selected="false" disabled title="${esc(dialectName(d))}的例句沒有用到這個詞">${esc(dialectName(d))}</button>`,
          )
          .join("")}</div>
        ${exDialects
          .map(
            (d) => `<ol class="examples" data-panel="${d}"${d === firstTab ? "" : " hidden"}>${examples
              .get(d)!
              .map(([t, tr, tag]) => `<li><p class="ex">${esc(t)}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</p>${tr && tr !== t ? `<p class="tr">${esc(tr)}</p>` : ""}</li>`)
              .join("")}</ol>`,
          )
          .join("")}
      </section>`
    : "";

  const notes = new Map<number, string[]>();
  details.forEach((detail) =>
    detail.forEach((e) => {
      if (!e[5]) return;
      const list = notes.get(e[0]) ?? notes.set(e[0], []).get(e[0])!;
      if (!list.includes(e[5])) list.push(e[5]);
    }),
  );
  const notesHtml = notes.size
    ? `<section><h2>備註</h2><ul class="per-dialect">${[...notes]
        .sort((a, b) => a[0] - b[0])
        .map(([d, l]) => `<li><span class="dn">${esc(dialectName(d))}</span><span>${l.map(esc).join("<br>")}</span></li>`)
        .join("")}</ul></section>`
    : "";

  // 資料來源: the source text of each list entry, this year's first, then the earlier years' (the
  // word's own concepts, not the ones it is only another wording in), the other-wording ones last.
  // Each list entry with what changed there against the lists before it (none for the other
  // wordings' concepts: their records are on their own entry pages).
  const hctx = historyContext();
  const past = historyHtml(
    cis.map((ci, k) => historyInput(ci, histories[k]!, details[k]!)),
    hctx,
  );
  const sourceItem = (ci: number, detail: DetailEntry[], note: string, withRecord: boolean) => {
    const [level, code] = idx.concepts[ci]!;
    const place = { year: idx.year, level, code };
    return versionsHtml(hctx, `${esc(placeLabel(hctx, place))}${note}`, detail.map(versionOf), withRecord ? past.recordAt(place) : undefined);
  };
  const sources = [
    ...cis.map((ci, k) => sourceItem(ci, details[k]!, "", true)),
    past.sources,
    ...also.map((ci, i) => sourceItem(ci, alsoDetails[i]!, "（其他說法）", false)),
  ].join("");

  document.title = `${w[1]}・植碘 ciidien`;
  app().innerHTML = `
    <article class="entry">
      <a class="back" href="#/" data-back>← 返回</a>
      <header>
        <h1>${esc(w[1])}</h1>
        ${meta}${oldHanziHtml(id)}${charLinks(w[1])}
        <p class="ext-links"><a href="${hakkaDictionaryUrl(w[1])}" target="_blank" rel="noopener">在哈客網辭典查「${esc(w[1])}」↗</a></p>
      </header>
      <section><h2>華語詞義</h2>${glossHtml(w, cis, details)}${alsoHtml}</section>
      ${examplesHtml}
      <section><h2>各腔對照</h2>${groups}</section>
      ${notesHtml}
      <section class="source"><h2>資料來源</h2>${sources}${past.scope ? `<p class="hist-scope">${esc(past.scope)}</p>` : ""}</section>
      <p class="id">ID：${id}</p>
    </article>`;

  app().querySelector<HTMLAnchorElement>("[data-back]")!.addEventListener("click", (ev) => {
    if (history.length > 1) {
      ev.preventDefault();
      history.back();
    }
  });
  app().querySelectorAll<HTMLButtonElement>(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      app().querySelectorAll<HTMLButtonElement>(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      app().querySelectorAll<HTMLElement>("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
    }),
  );
  await showView();
}

// ------------------------------------------------------------ word lists

/** The certified word of concept `ci` that dialect `d` uses as headword. */
const headwordOf = (ci: number, d: number) => (wordsByConcept.get(ci) ?? []).find((x) => roleIn(x, ci).heads.includes(d));

/** First reading of the word in dialect `d` (the main one for headword dialects). */
const readingIn = (w: IndexWord, d: number) => w[3].find(([x]) => x === d)?.[1] ?? "";

/**
 * Main reading of the word in dialect `d` in concept `ci`: for a concept merged in from elsewhere
 * (field 8) that concept's own, not the first one of the merged word (中高級「攪」gauˋ, 初級 giauˊ).
 */
function mainReadingIn(w: IndexWord, ci: number, d: number): string {
  const r = w[2] === ci ? undefined : w[8]?.find(([c]) => c === ci)?.[3]?.find(([x]) => x === d);
  return r ? r[1] : readingIn(w, d);
}

/** A list page; `year` only for an earlier year. */
const listHash = (l: number, d: number, v = 0, year = idx.year) =>
  `#/list/${year === idx.year ? "" : `${year}/`}${lvParam(l)}/${d}${v ? `/${v}` : ""}`;
const levelName = (l: number) => (l === UNLEVELED ? UNLEVELED_NAME : (idx.levels[l] ?? "?"));

/**
 * The 詞表 pages' years: editions (years shown and compared as one, 110・111 and 113・114), each by
 * its last year, newest first.
 */
const listYears = () => [...new Set([idx.year, ...idx.editions.map((e) => e.at(-1)!)])].sort((a, b) => b - a);
/** The years of the edition under year `y` (its last). */
const editionYearsOf = (y: number) => idx.editions.find((e) => e.at(-1) === y) ?? [y];
/** The edition year `y` is in, by its last year. */
const editionOf = (y: number) => idx.editions.find((e) => e.includes(y))?.at(-1) ?? y;
/** 113・114 */
const editionLabel = (y: number) => editionYearsOf(y).join("・");
/** Snapshots of the edition under year `y`. */
const editionSnapshots = (y: number) => idx.snapshots.filter(([x]) => editionYearsOf(y).includes(x));
/** Levels whose lists the edition under year `y` published. */
const publishedLevels = (y: number) =>
  y === idx.year ? idx.levels.map((_, l) => l) : [...new Set(editionSnapshots(y).flatMap(([, ls]) => ls))].sort((a, b) => a - b);
/** The year of the edition under `y` that published level `l`'s lists (110 for 110・111's 初級). */
const listYear = (y: number, l: number) => editionSnapshots(y).find(([, ls]) => ls.includes(l))?.[0] ?? y;
const listsHash = (y: number) => (y === idx.year ? "#/lists" : `#/lists/${y}`);

/** Columns of the overview: [dialect, variety] (variety 0 = the dialect's base list). */
const listColumns = (): [number, number][] =>
  idx.dialects.flatMap((_, d) => (idx.varieties[d] ?? [undefined]).map((__, v) => [d, v] as [number, number]));

/** Year chips, newest first (the editions unless given), an edition named by its years (113・114). */
const yearChips = (current: number, href: (y: number) => string, years = listYears(), label: (y: number) => string = editionLabel) =>
  `<nav class="chips" aria-label="年度">${[...years]
    .sort((a, b) => b - a)
    // Phones show the number only (the unit hidden by style.css).
    .map((y) => `<a href="${href(y)}"${y === current ? ` aria-current="page"` : ""} title="${label(y)} 年度">${label(y)}<span class="yr-unit"> 年度</span></a>`)
    .join("")}</nav>`;

/** The 詞表 pages, one tab each: 總覽, 異動紀錄 and 勘誤表 of a year. */
type ListsTab = "lists" | "changes" | "errata";
const LISTS_TABS: [ListsTab, string, string][] = [
  ["lists", "總覽", "各級各腔詞表的詞條數"],
  ["changes", "異動紀錄", "和前一次公布的詞表相比，新增、刪除、改列和修改的詞條"],
  ["errata", "勘誤表", "整理原始檔時對錯字、缺漏、分類、詞性和造字所做的更正"],
];
const errataHash = (y: number) => (y === idx.year ? "#/errata" : `#/errata/${y}`);
const tabHash = (t: ListsTab, y: number) => (t === "lists" ? listsHash(y) : t === "changes" ? changesHash(y) : errataHash(y));
const tabYears = (t: ListsTab) => (t === "lists" ? listYears() : t === "changes" ? changeYears() : idx.errataYears);

/**
 * Heading of the 詞表 pages: the tabs, a year's (one the year has not is greyed out), and the
 * years of the tab now shown, linking to `yearHref` (the same filters kept).
 */
function listsHead(tab: ListsTab, y: number, yearHref: (y: number) => string = (x) => tabHash(tab, x)): string {
  const tabs = LISTS_TABS.map(([t, label, title]) =>
    t === tab
      ? `<a href="${tabHash(t, y)}" aria-current="page" title="${esc(title)}">${esc(label)}</a>`
      : tabYears(t).includes(y)
        ? `<a href="${tabHash(t, y)}" title="${esc(title)}">${esc(label)}</a>`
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
 * 年度公布高級詞表） or （這一年只公布高級詞表）.
 */
function publishedNote(y: number, published: number[]): string {
  const names = (ls: number[]) => ls.map((l) => esc(idx.levels[l] ?? "")).join("、");
  const snaps = y === idx.year ? [] : editionSnapshots(y);
  if (snaps.length > 1) return `（${snaps.map(([x, ls]) => `${x} 年度公布${names(ls)}`).join("，")}詞表）`;
  return published.length < idx.levels.length ? `（這一年只公布${names(published)}詞表）` : "";
}

/**
 * Overview of a year: entries of every (level, dialect) list, and the words without a level.
 * Dialects with local varieties (四縣, 饒平) get a column each: the base one counts the whole list,
 * the others the entries where the variety's wording differs from the base; each links to the
 * variety's whole list.
 */
function listsHtml(m: ListsMatrix): string {
  const columns = listColumns();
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
  const varietyTitle = (d: number, v: number, l: number) =>
    `用字和${varietyName(d, 0)}不同的詞條數；點選列出${varietyName(d, v)}的完整詞表\n${source(l, d)}`;
  /** a dialect's first column starts a group (divider line); the others are its local varieties */
  const sub = (k: number) => (columns[k]![1] ? "var" : "grp");
  const levelRows = idx.levels.map((name, l) => {
    const row = m.count[l];
    return `<tr${row ? "" : ` class="unpublished"`}><th scope="row">${esc(name)}</th>${columns
      .map(([d, v], k) => cell(row?.[k] ?? 0, listHash(l, d, v, m.year), v ? varietyTitle(d, v, l) : source(l, d), sub(k)))
      .join("")}<td class="grp${row ? "" : " none"}">${row ? m.concepts[l] : "—"}</td></tr>`;
  });
  const totals = columns.map((_, k) => sum(m.count.map((r) => r?.[k] ?? 0)));
  const head1 = idx.dialects
    .map((x, d) => {
      const vs = idx.varieties[d];
      return vs ? `<th scope="colgroup" colspan="${vs.length}" class="grp">${esc(x.name)}</th>` : `<th scope="col" rowspan="2" class="grp">${esc(x.name)}</th>`;
    })
    .join("");
  const head2 = columns
    .filter(([d]) => idx.varieties[d])
    .map(([d, v]) => `<th scope="col" class="${v ? "var" : "grp"}"${v ? ` title="用字和${esc(varietyName(d, 0))}不同的詞條數"` : ""}>${esc(varietyName(d, v))}</th>`)
    .join("");
  const unleveledRow = m.unleveled
    ? `<tr class="unleveled"><th scope="row" title="${esc(UNLEVELED_TITLE)}">${UNLEVELED_NAME}</th>${idx.dialects
        .map((_, d) => {
          const span = idx.varieties[d]?.length ?? 1;
          const n = m.unleveled!.perDialect[d]!;
          const attrs = `${span > 1 ? ` colspan="${span}"` : ""} class="grp${n ? "" : " none"}"`;
          return n ? `<td${attrs}><a href="${listHash(UNLEVELED, d)}">${n}</a></td>` : `<td${attrs}>—</td>`;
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
        <colgroup><col class="lv">${columns.map(([, v]) => `<col class="${v ? "var" : "grp"}">`).join("")}<col class="grp"></colgroup>
        <thead><tr><th rowspan="2"></th>${head1}<th scope="col" rowspan="2" class="grp" title="同級別同編號為一個詞義">詞義</th></tr>
          <tr>${head2}</tr></thead>
        <tbody>${levelRows.join("")}
          <tr class="total"><th scope="row">合計</th>${totals.map((n, k) => `<td class="${sub(k)}">${n}</td>`).join("")}<td class="grp">${sum(
            m.concepts,
          )}</td></tr>
          ${unleveledRow}
        </tbody>
      </table></div>
      <p class="status">${editionLabel(m.year)} 年度客語能力認證基本詞彙${publishedNote(m.year, published)}。數字是各腔詞表的詞條數，點選可列出整份詞表；「—」表示沒有這份詞表。「詞義」是同級別同編號的詞義數。</p>
      ${latest ? "" : `<p class="status">舊年度詞表的詞連到 ${idx.year} 年度的詞條頁；${idx.year} 年度已不在詞表上的詞沒有連結。</p>`}
      <p class="note">${varietyNote}。第一欄是整份詞表的詞條數，其他地方的數字是用字和第一欄不同的詞條數（【】裡的地方說法，美濃沒有標示的沿用六堆），點選仍列出該地方的完整詞表。</p>
      ${
        m.unleveled
          ? `<p class="note">${UNLEVELED_NAME}：${esc(UNLEVELED_TITLE)}。這些說法和主詞漢字不同，另立為詞，但不在認證詞彙表上，所以沒有級別。各腔的數字是該腔有這個說法的詞數，同一個詞可能多腔共有。</p>`
          : ""
      }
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

/** A row of a year's list: [concept index, dialect, lists (bits, as in VarietyRow), hanzi, pinyin, latest word ID (0 = none)] */
type ListRow = [number, number, number, string, string, number];

/**
 * A year's word lists, the latest (from index.json) or an earlier one (years/<year>.json, unpacked),
 * with each entry's rows by "concept|dialect": bit 0 the dialect's base list, bit v the wordings of
 * local variety v in 【】.
 */
interface YearListsData {
  year: number;
  sources: YearLists["sources"];
  categories: string[];
  /** [level, code, category index, gloss] */
  concepts: [number, string, number, string][];
  byEntry: Map<string, ListRow[]>;
}

const addListRow = (byEntry: Map<string, ListRow[]>, row: ListRow) => {
  const k = `${row[0]}|${row[1]}`;
  (byEntry.get(k) ?? byEntry.set(k, []).get(k)!).push(row);
};

let latestListsData: YearListsData | undefined;

/** The latest year's lists: each dialect's headword and the local varieties' wordings (VarietyRow). */
function latestLists(): YearListsData {
  if (latestListsData) return latestListsData;
  const byEntry = new Map<string, ListRow[]>();
  idx.concepts.forEach((_, ci) =>
    idx.dialects.forEach((__, d) => {
      const w = headwordOf(ci, d);
      if (w) addListRow(byEntry, [ci, d, 1, w[1], mainReadingIn(w, ci, d), w[0]]);
    }),
  );
  for (const [ci, d, bits, id, pinyin] of idx.varietyRows) {
    const w = wordsById.get(id);
    if (w) addListRow(byEntry, [ci, d, bits, w[1], pinyin, id]);
  }
  const concepts = idx.concepts.map(([l, code, cat, gloss]): [number, string, number, string] => [l, code, cat, gloss]);
  latestListsData = { year: idx.year, sources: idx.sources, categories: idx.categories, concepts, byEntry };
  return latestListsData;
}

/** An earlier year's lists, with what years/<year>.json leaves out (PackedYearRow) filled in. */
const loadPastLists = cached(async (y: number): Promise<YearListsData> => {
  const data = await fetchData<YearLists>(`years/${y}.json`);
  const byEntry = new Map<string, ListRow[]>();
  const concepts = data.concepts.map(([level, code, cat, gloss, latest, rows], ci): [number, string, number, string] => {
    let prevId = 0;
    for (const packed of rows) {
      const [d, id = prevId, bits = 1, hanzi = null, pinyin = null] = typeof packed === "number" ? [packed] : packed;
      prevId = id;
      const w = wordsById.get(id);
      addListRow(byEntry, [ci, d, bits, hanzi ?? w?.[1] ?? "", pinyin ?? (w ? readingIn(w, d) : ""), id]);
    }
    return [level, code, cat, gloss ?? idx.concepts[latest]?.[3] ?? ""];
  });
  return { year: data.year, sources: data.sources, categories: data.categories, concepts, byEntry };
});

/** Wordings of local variety `v` (> 0), its fallback included; undefined = the base headword. */
function listWordings(p: YearListsData, ci: number, d: number, v: number): ListRow[] | undefined {
  const rows = p.byEntry.get(`${ci}|${d}`) ?? [];
  for (let k = v, n = 0; k && n < 5; k = idx.varieties[d]?.[k]?.fallback ?? 0, n++) {
    const mine = rows.filter((r) => r[2] & (1 << k));
    if (mine.length) return mine;
  }
  return undefined;
}
const listBase = (p: YearListsData, ci: number, d: number) => p.byEntry.get(`${ci}|${d}`)?.find((r) => r[2] & 1);

/** A year's lists for the page now shown; undefined (with a message) when missing or the page has changed. */
async function listsFor(y: number, page: Route["page"]): Promise<YearListsData | undefined> {
  if (y === idx.year) return latestLists();
  if (!publishedLevels(y).length) {
    app().innerHTML = `<p class="status">沒有 ${editionLabel(y)} 年度的詞表。<a href="#/lists">看 ${idx.year} 年度詞表</a></p>`;
    return undefined;
  }
  app().innerHTML = `<p class="status">載入中…</p>`;
  const p = await loadPastLists(y);
  const r = parseRoute();
  return r.page === page && r.year === y ? p : undefined;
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
  return { perDialect, words };
}

/**
 * Overview of a year. A variety's column counts the entries whose wordings (its fallback's included)
 * differ from the base headword's: 六堆「鴨胲仔」 for 苗栗「電球仔」. As on the 客委會 sheet, an entry
 * with only a local variety's wording (四縣「【賭拗蠻】」) counts in the base column.
 */
async function renderLists(y: number) {
  const latest = y === idx.year;
  document.title = `${latest ? "" : `${editionLabel(y)} 年度`}各級各腔詞表・植碘 ciidien`;
  const p = await listsFor(y, "lists");
  if (!p) return;
  const columns = listColumns();
  const published = publishedLevels(y);
  const count = idx.levels.map((_, l) => (published.includes(l) ? new Array<number>(columns.length).fill(0) : undefined));
  const concepts = new Array<number>(idx.levels.length).fill(0);
  p.concepts.forEach(([l], ci) => {
    concepts[l]!++;
    columns.forEach(([d, v], k) => {
      if (!p.byEntry.has(`${ci}|${d}`)) return;
      if (!v) return void count[l]![k]!++;
      const local = listWordings(p, ci, d, v);
      const mine = new Set(local?.map((r) => r[3]));
      if (local && (mine.size !== 1 || !mine.has(listBase(p, ci, d)?.[3] ?? ""))) count[l]![k]!++;
    });
  });
  app().innerHTML = listsHtml({ year: y, count, concepts, sources: p.sources, unleveled: latest ? unleveledCounts() : undefined });
  await showView();
}

/** Chips and heading of a list page; `sections` are its category groups. */
function listPageHtml(year: number, level: number, d: number, v: number, n: number, sections: string[]): string {
  const title = `${levelName(level)}・${dialectName(d)}${v ? `（${varietyName(d, v)}）` : ""}`;
  document.title = `${year === idx.year ? "" : `${listYear(year, level)} 年度`}${title}詞表・植碘 ciidien`;
  const chip = (href: string, label: string, current: boolean, tip = "") =>
    `<a href="${href}"${current ? ` aria-current="page"` : ""}${tip ? ` title="${esc(tip)}"` : ""}>${esc(label)}</a>`;
  const latest = year === idx.year;
  // Another year: the same list when that year published it, else that year's overview.
  const sameList = (y: number) => (level !== UNLEVELED && publishedLevels(y).includes(level) ? listHash(level, d, v, y) : y === idx.year ? listHash(level, d, v) : listsHash(y));
  return `
    <article class="lists">
      <a class="back" href="${listsHash(year)}">← ${latest ? "" : `${editionLabel(year)} 年度`}各級各腔詞表</a>
      <h1>${esc(title)}</h1>
      ${yearChips(year, sameList)}
      ${
        // One row: a dialect with local varieties is a group of their buttons, named under it
        // (四縣：苗栗 六堆 美濃); the unleveled words have no variety lists.
        level === UNLEVELED
          ? `<nav class="chips" aria-label="腔">${idx.dialects.map((x, i) => chip(listHash(level, i, 0, year), x.name, i === d)).join("")}</nav>`
          : `<nav class="chips places" aria-label="腔與地方">${idx.dialects
              .map((x, i) => {
                const vs = idx.varieties[i];
                if (!vs) return chip(listHash(level, i, 0, year), x.name, i === d);
                return `<div class="chip-group" role="group" aria-label="${esc(x.name)}"><div class="cg-btns">${vs
                  .map((y, k) => chip(listHash(level, i, k, year), y.name, i === d && k === v, `${x.name}・${y.name}`))
                  .join("")}</div><span class="cg-name">${esc(x.name)}</span></div>`;
              })
              .join("")}</nav>`
      }
      <nav class="chips small" aria-label="級別">${publishedLevels(year)
        .map((l) => chip(listHash(l, d, v, year), LEVEL_SHORT[l]!, l === level, idx.levels[l]))
        .join("")}${latest ? chip(listHash(UNLEVELED, d), UNLEVELED_NAME, level === UNLEVELED, UNLEVELED_TITLE) : ""}</nav>
      <p class="status">${level === UNLEVELED ? year : listYear(year, level)} 年度・${n} ${level === UNLEVELED ? "個詞" : "個詞條"}${
        latest ? "" : `。詞連到 ${idx.year} 年度的詞條頁；沒有連結的詞 ${idx.year} 年度已不在詞表上`
      }</p>
      ${sections.join("") || `<p class="status">沒有這份詞表。</p>`}
    </article>`;
}

/** Groups list rows by category heading, in order: each a folded card with its count. */
function categorySections() {
  const sections: string[] = [];
  let heading = "";
  let rows: string[] = [];
  const flush = () => {
    if (rows.length)
      sections.push(
        `<details class="fold-card"><summary><h2>${esc(heading)}</h2><span class="fold-count">${rows.length}</span></summary><ol class="wordlist">${rows.join("")}</ol></details>`,
      );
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

/** A dialect's words without a level, grouped by the level of the concept they come from. */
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
    const of = head ? `<span class="of">「<a href="#/w/${head[0]}">${esc(head[1])}</a>」的其他說法</span>` : "";
    const rd = p ? pinyinHtml(p, d) : w[6]?.includes(d) ? `<span class="fp none">見於詞義說明</span>` : pinyinHtml("", d);
    out.add(
      `出自${idx.levels[idx.concepts[ci]![0]] ?? "?"}詞義`,
      `<li><span class="code">${esc(code)}</span><div><a class="hw" href="#/w/${w[0]}">${esc(w[1])}</a>${rd}${of}</div><span class="gl">${esc(gloss)}</span></li>`,
    );
    n++;
  }
  app().innerHTML = listPageHtml(idx.year, UNLEVELED, d, 0, n, out.done());
  void showView();
}

/**
 * One (level, dialect) word list of a year in code order, by category; or a dialect's words
 * without a level (latest year). A local variety's list (`v` > 0) has its own wordings and readings
 * where 【】 gives them. Words of an earlier year link to the latest word they continue as.
 */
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

async function renderList(year: number, level: number, d: number, v: number) {
  const latest = year === idx.year;
  if (level === UNLEVELED || v >= (idx.varieties[d] ?? []).length) v = 0;
  if (d >= idx.dialects.length || !((latest && level === UNLEVELED) || publishedLevels(year).includes(level))) {
    app().innerHTML = latest
      ? `<p class="status">找不到這份詞表。<a href="#/lists">看全部詞表</a></p>`
      : `<p class="status">沒有這份詞表。<a href="${listsHash(year)}">看 ${editionLabel(year)} 年度詞表</a></p>`;
    return;
  }
  if (level === UNLEVELED) return renderUnleveledList(d);
  const p = await listsFor(year, "list");
  if (!p) return;
  const out = categorySections();
  let n = 0;
  p.concepts.forEach(([l, code, cat, gloss], ci) => {
    if (l !== level) return;
    const base = listBase(p, ci, d);
    // An entry with only a variety's wording (四縣「【賭拗蠻】」) is on that variety's list alone.
    const local = v ? listWordings(p, ci, d, v) : undefined;
    const heads = local ?? (base ? [base] : []);
    if (!heads.length) return;
    const hw = heads
      .map(([, , bits, h, pinyin, id]) => {
        const now = wordsById.get(id);
        const tip = now && now[1] !== h ? ` title="${idx.year} 年度寫作「${esc(now[1])}」"` : "";
        const word = now ? `<a class="hw" href="#/w/${id}"${tip}>${esc(h)}</a>` : `<span class="hw gone" title="${idx.year} 年度已不在詞表上">${esc(h)}</span>`;
        // A wording of the local varieties, not the base list's headword: whose it is.
        return `${word}${local && h !== base?.[3] ? localChip(d, v, bits) : ""}${pinyinHtml(pinyin, d, local ? varietyName(d, v) : "")}`;
      })
      .join(SEP);
    const others = otherPlacesHtml(p, ci, d, v, new Set(heads.map((r) => r[3])));
    // The latest year's examples, filled in when the category is unfolded (fillExamples).
    const ex = latest ? `<div class="lex" data-ci="${ci}"></div>` : "";
    out.add(
      categoryName(p.categories[cat] ?? "") || "未分類",
      `<li><span class="code">${esc(code)}</span><div class="hwline">${hw}${others}</div><span class="gl">${esc(gloss)}</span>${ex}</li>`,
    );
    n++;
  });
  app().innerHTML = listPageHtml(year, level, d, v, n, out.done());
  if (!latest) return showView();
  app()
    .querySelectorAll<HTMLDetailsElement>("details.fold-card")
    .forEach((det) => det.addEventListener("toggle", () => det.open && void fillExamples(det, d)));
  // Coming back: the examples of the categories unfolded again first, so the scroll lands right.
  await showView((opened) => Promise.all(opened.map((det) => fillExamples(det, d))));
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
      const g = said.get(h) ?? said.set(h, { tags: [], id }).get(h)!;
      if (!g.tags.includes(x.name)) g.tags.push(x.name);
    }
  });
  if (!said.size) return "";
  return `<span class="others">${[...said]
    .map(([h, { tags, id }]) => {
      const word = wordsById.has(id) ? `<a href="#/w/${id}">${esc(h)}</a>` : esc(h);
      return `<span class="other"><span class="variety">${esc(tags.join("・"))}</span>${word}</span>`;
    })
    .join("")}</span>`;
}

/** The examples (with translations) of dialect d's entries in an unfolded category of a list. */
async function fillExamples(root: HTMLElement, d: number) {
  const slots = [...root.querySelectorAll<HTMLElement>(".lex[data-ci]:not([data-done])")];
  if (!slots.length) return;
  slots.forEach((x) => (x.dataset.done = "1"));
  const chunkOf = (ci: number) => Math.floor(ci / idx.chunkSize);
  let chunks: Map<number, DetailChunk>;
  try {
    const ns = [...new Set(slots.map((x) => chunkOf(Number(x.dataset.ci))))];
    chunks = new Map(await Promise.all(ns.map(async (n) => [n, await loadChunk(n)] as const)));
  } catch {
    // Tried again on the next unfolding.
    slots.forEach((x) => delete x.dataset.done);
    return;
  }
  for (const x of slots) {
    const ci = Number(x.dataset.ci);
    const examples = chunks.get(chunkOf(ci))?.[ci % idx.chunkSize]?.find((e) => e[0] === d)?.[3] ?? [];
    x.innerHTML = examples.length
      ? `<ol class="list-ex">${examples
          .map(
            ([t, tr, tag]) =>
              `<li><p class="ex">${esc(t)}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</p>${tr && tr !== t ? `<p class="tr">${esc(tr)}</p>` : ""}</li>`,
          )
          .join("")}</ol>`
      : "";
  }
}

// ------------------------------------------------------------ 音韻 and 單字

const loadChars = cached((_: 0) => fetchData<SiteChars>("chars.json"));

async function soundsContext(): Promise<SoundsContext> {
  return { dialects: idx.dialects, varieties: idx.varieties, chars: await loadChars(0), wordHanzi: (id) => wordsById.get(id)?.[1] };
}

/** One hanzi (a Han character, or one the lists write for a syllable): the 字卡 shows for it. */
const ONE_HANZI = /^[\p{Script=Han}\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]$/u;

/** The 字卡 above the results when the query is one hanzi the lists read. */
async function showCharCard(q: string, ds: Set<number>) {
  const box = document.querySelector<HTMLElement>("#charcard");
  if (!box) return;
  if (!ONE_HANZI.test(q)) {
    box.innerHTML = "";
    return;
  }
  let ctx: SoundsContext;
  try {
    ctx = await soundsContext();
  } catch {
    return;
  }
  // Still the query shown?
  const r = parseRoute();
  if (r.page !== "search" || (r.q ?? "").trim() !== q) return;
  box.innerHTML = charCardHtml(ctx, q, ds);
}

/** Links to the 單字 pages of a word's hanzi (each once), under its headword. */
/**
 * Whether an example sentence uses word `hz`; a pattern's 「…」 stands for any text (「緊…緊…」 is in
 * 「若妹緊大緊靚」).
 */
function usesWord(text: string, hz: string): boolean {
  let at = 0;
  for (const part of hz.split("…")) {
    if (!part) continue;
    const i = text.indexOf(part, at);
    if (i < 0) return false;
    at = i + part.length;
  }
  return true;
}

/** The word looked up in 哈客網路學院's 客語辭典. */
const hakkaDictionaryUrl = (hz: string) => `https://elearning.hakka.gov.tw/hakka/dictionary?keyword=${encodeURIComponent(hz)}`;

function charLinks(hanzi: string): string {
  const cs = [...new Set([...hanzi].filter((c) => ONE_HANZI.test(c)))];
  return cs.length ? `<p class="chars">單字${cs.map((c) => `<a href="${charHash(c)}">${esc(c)}</a>`).join("")}</p>` : "";
}

async function renderPhonology() {
  document.title = "音韻・植碘 ciidien";
  let ctx: SoundsContext;
  try {
    ctx = await soundsContext();
  } catch {
    app().innerHTML = `<p class="status">資料載入失敗，請重新整理。</p>`;
    return;
  }
  const { html, ready } = phonologyHtml(ctx);
  app().innerHTML = html;
  ready(app());
  await showView();
}

async function renderChar(c: string) {
  document.title = `${c}・單字・植碘 ciidien`;
  let ctx: SoundsContext;
  try {
    ctx = await soundsContext();
  } catch {
    app().innerHTML = `<p class="status">資料載入失敗，請重新整理。</p>`;
    return;
  }
  app().innerHTML = charPageHtml(ctx, c);
  app().querySelector<HTMLAnchorElement>("[data-back]")?.addEventListener("click", (ev) => {
    if (history.length > 1) {
      ev.preventDefault();
      history.back();
    }
  });
  await showView();
}

// ------------------------------------------------------------ text analysis

/** Sentences from the 115 四縣 examples (alternatives in parentheses left out), for the 範例 button. */
const SAMPLE_TEXT = "先生開个藥仔，愛記得照時間食。在這企等等，𠊎等下來載你。佢還細時節識分狗仔咬著，故所當驚狗仔。外背當涼，做得去禾埕坐尞。";

const lexicons = new Map<string, Lexicon>();
/** Removes the listeners the analysis page put on `document` when it is drawn again. */
let analyzeListeners: AbortController | undefined;

/**
 * Lowest level of the word as a headword of the dialects (empty = every dialect); UNLEVELED when
 * those dialects have it only as another wording; undefined when they do not have it.
 */
function levelIn(w: IndexWord, ds: Set<number>): number | undefined {
  const ok = (d: number) => ds.size === 0 || ds.has(d);
  const levels = conceptsOf(w)
    .filter((ci) => listedIn(w, ci).some(ok))
    .map((ci) => idx.concepts[ci]![0]);
  if (levels.length) return Math.min(...levels);
  return dialectsOf(w).some(ok) ? UNLEVELED : undefined;
}

/** Levels of every concept where the word is a headword of the dialects. */
const levelsIn = (w: IndexWord, ds: Set<number>) =>
  [...new Set(conceptsOf(w).filter((ci) => listedIn(w, ci).some((d) => ds.size === 0 || ds.has(d))).map((ci) => idx.concepts[ci]![0]))].sort();

function lexiconFor(ds: Set<number>): Lexicon {
  const key = [...ds].sort().join(",");
  let lex = lexicons.get(key);
  if (!lex) {
    const words: LexWord[] = idx.words.flatMap((w) => {
      const level = levelIn(w, ds);
      return level === undefined ? [] : [{ id: w[0], hanzi: w[1], level }];
    });
    // Earlier hanzi of headwords (濞 for 鼻), in the dialects that wrote them so: the word as it is now.
    for (const [id, hanzi, olds] of idx.oldHanzi) {
      const w = wordsById.get(id);
      const mine = ds.size ? olds.filter((d) => ds.has(d)) : olds;
      const level = w && mine.length ? levelIn(w, new Set(mine)) : undefined;
      if (level !== undefined) words.push({ id, hanzi, level, old: true });
    }
    lex = makeLexicon(words);
    lexicons.set(key, lex);
  }
  return lex;
}

/** CSS class of a level: lv0…lv4, or lvn for words without a level. */
const levelClass = (l: number) => (l === UNLEVELED ? "lvn" : `lv${l}`);
const levelChip = (l: number) =>
  l === UNLEVELED ? `<span class="badge lvn" title="${esc(UNLEVELED_TITLE)}">${UNLEVELED_NAME}</span>` : levelBadge(l);

/** The text again, each word marked with its level; drawn under the transparent-background textarea. */
function backdropHtml(tokens: Token[], cur: number): string {
  const html = tokens
    .map((t, i) => {
      if (t.kind === "text") return esc(t.text);
      const cls = t.kind === "word" ? levelClass(t.level) : "unk";
      return `<mark class="${cls}${i === cur ? " cur" : ""}" data-i="${i}">${esc(t.text)}</mark>`;
    })
    .join("");
  // A trailing line break needs something after it to take up its line.
  return `${html}​`;
}

/** The word under the caret: every word written that way, with level, readings and gloss. */
function tokenCard(t: Token | undefined, ds: Set<number>): string {
  if (!t) return `<p class="hint">點文中的詞，這裡會顯示它的級別、讀音和詞義。</p>`;
  if (t.kind === "unknown") {
    return `<p><span class="hw">${esc(t.text)}</span><span class="badge unk">未收錄</span>這個字不在認證詞彙裡（也不屬於任何詞）。<a href="${searchHash(t.text, new Set())}">搜尋含「${esc(t.text)}」的詞</a></p>`;
  }
  if (t.kind !== "word") return "";
  return t.words
    .map((lw) => {
      const w = wordsById.get(lw.id)!;
      const levels = levelsIn(w, ds);
      const tags = levels.length ? levels.map(levelBadge).join("") : levelChip(UNLEVELED);
      const rd = readingsHtml(w, ds);
      const old = lw.old ? `<span class="via" title="以前的詞表寫作「${esc(lw.hanzi)}」">舊用字「${esc(lw.hanzi)}」</span>` : "";
      return `<div class="cand"><a class="hw" href="#/w/${w[0]}">${esc(w[1])}</a>${tags}${old}
        ${rd ? `<span class="rds">${rd}</span>` : ""}<span class="gl">${esc(idx.concepts[w[2]]![3])}</span></div>`;
    })
    .join("");
}

/** Share of the Han characters, rounded. */
const pct = (n: number, total: number) => `${Math.round((n / total) * 100)}%`;

/** Counts by level and the words of each level, in order of first appearance. */
function summaryHtml(tokens: Token[]): string {
  const levelOrder = [...idx.levels.map((_, l) => l), UNLEVELED];
  const groups = new Map<number, Map<string, { text: string; ids: number[]; old: boolean; n: number }>>(levelOrder.map((l) => [l, new Map()]));
  const unknown = new Map<string, number>();
  const chars = new Map<number, number>();
  let total = 0;
  for (const t of tokens) {
    if (t.kind === "text") continue;
    const len = [...t.text].length;
    total += len;
    if (t.kind === "unknown") {
      unknown.set(t.text, (unknown.get(t.text) ?? 0) + 1);
      continue;
    }
    chars.set(t.level, (chars.get(t.level) ?? 0) + len);
    // A pattern (越…越…) is listed under its own name and counted once per occurrence.
    if (t.part !== undefined && t.part > 0) continue;
    const text = t.part !== undefined ? t.words[0]!.hanzi : t.text;
    const ids = t.words.map((w) => w.id);
    const g = groups.get(t.level)!;
    const key = `${text}|${ids.join(",")}`;
    const item = g.get(key) ?? g.set(key, { text, ids, old: t.words.every((w) => w.old), n: 0 }).get(key)!;
    item.n++;
  }
  if (!total) return "";
  const certifiedChars = idx.levels.reduce((a, _, l) => a + (chars.get(l) ?? 0), 0);
  const unknownChars = [...unknown.values()].reduce((a, b) => a + b, 0);
  const top = Math.max(-1, ...idx.levels.map((_, l) => l).filter((l) => groups.get(l)!.size));
  const topWords = top >= 0 ? [...groups.get(top)!.values()].map((x) => `「${esc(x.text)}」`).join("") : "";
  const head = `<p class="stats">共 ${total} 字：認證詞彙 ${pct(certifiedChars, total)}・其他說法 ${pct(chars.get(UNLEVELED) ?? 0, total)}・未收錄 ${pct(unknownChars, total)}${
    top >= 0 ? `<br>最高級別：${levelBadge(top)}${topWords}` : ""
  }</p>`;
  const sections = levelOrder
    .filter((l) => groups.get(l)!.size)
    .map((l) => {
      const items = [...groups.get(l)!.values()].map(({ text, ids, old, n }) => {
        const words = ids.map((id) => wordsById.get(id)!);
        const more = words.length > 1 ? words.slice(1).map((w, k) => `<a class="alt" href="#/w/${w[0]}" title="${esc(idx.concepts[w[2]]![3])}">${k + 2}</a>`).join("") : "";
        const gloss = [...new Set(words.map((w) => idx.concepts[w[2]]![3]))].join("／");
        const now = old ? `<span class="now" title="舊用字">（今作「${esc(words[0]![1])}」）</span>` : "";
        return `<li><a class="hw" href="#/w/${words[0]![0]}" title="${esc(gloss)}">${esc(text)}</a>${now}${more}${n > 1 ? `<span class="n">×${n}</span>` : ""}<span class="gl">${esc(gloss)}</span></li>`;
      });
      const name = l === UNLEVELED ? UNLEVELED_NAME : idx.levels[l]!;
      return `<section class="lvgroup"><h2><span class="swatch ${levelClass(l)}"></span>${esc(name)}<span class="count">${items.length} 詞</span></h2><ol class="vocab">${items.join("")}</ol></section>`;
    });
  if (unknown.size) {
    sections.push(`<section class="lvgroup"><h2><span class="swatch unk"></span>未收錄的字<span class="count">${unknown.size} 字</span></h2>
      <p class="unknown-chars">${[...unknown]
        .map(([c, n]) => `<a href="${searchHash(c, new Set())}" title="搜尋含「${esc(c)}」的詞">${esc(c)}</a>${n > 1 ? `<span class="n">×${n}</span>` : ""}`)
        .join("")}</p></section>`);
  }
  return head + sections.join("");
}

/**
 * The search page's dialect buttons: a dialect with local varieties is a group of their buttons,
 * named under it, as on the 詞表 pages (苗栗・六堆・美濃 四縣).
 */
function placeButtons(): string {
  return `<nav class="dialects places" aria-label="腔調篩選">${idx.dialects
    .map((x, d) => {
      const vs = idx.varieties[d];
      if (!vs) return `<button type="button" data-d="${d}">${esc(x.name)}</button>`;
      return `<div class="chip-group" role="group" aria-label="${esc(x.name)}"><div class="cg-btns">${vs
        .map((y, v) => `<button type="button" data-d="${d}" data-v="${v}" title="${esc(`${x.name}・${y.name}`)}">${esc(y.name)}</button>`)
        .join("")}</div><span class="cg-name">${esc(x.name)}</span></div>`;
    })
    .join("")}</nav>`;
}

function dialectButtons(): string {
  return `<nav class="dialects" aria-label="腔調篩選">${idx.dialects.map((x, i) => `<button type="button" data-d="${i}">${esc(x.name)}</button>`).join("")}</nav>`;
}

function renderAnalyze() {
  document.title = "文章分析・植碘 ciidien";
  const legend = [...idx.levels.map((_, l) => l), UNLEVELED]
    .map((l) => `<button type="button" data-focus="${l}" title="${esc(l === UNLEVELED ? UNLEVELED_TITLE : idx.levels[l]!)}"><span class="swatch ${levelClass(l)}"></span>${l === UNLEVELED ? UNLEVELED_NAME : LEVEL_SHORT[l]}</button>`)
    .join("");
  app().innerHTML = `
    <article class="analyze">
      <h1>文章分析</h1>
      <p class="status">輸入或貼上客語漢字，依 ${idx.year} 年度認證詞彙斷詞，以顏色標示每個詞的級別；點文中的詞看詞義。只算所選腔調的詞彙（不選＝各腔）。</p>
      ${dialectButtons()}
      <nav class="legend" aria-label="只標示一個級別">${legend}<button type="button" data-focus="unk" title="不在認證詞彙裡的字"><span class="swatch unk"></span>未收錄</button></nav>
      <div class="editor">
        <div class="backdrop" aria-hidden="true"></div>
        <textarea id="text" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="要分析的文字"
          placeholder="例如：先生開个藥仔，愛記得照時間食。"></textarea>
      </div>
      <p class="tools"><button type="button" data-act="sample">範例</button><button type="button" data-act="clear">清除</button></p>
      <div id="card" class="word-card" aria-live="polite"></div>
      <div id="summary"></div>
    </article>`;
  const ta = $<HTMLTextAreaElement>("#text");
  const editor = $(".analyze .editor");
  const backdrop = $(".analyze .backdrop");
  const card = $("#card");
  const summary = $("#summary");
  ta.value = localStorage.getItem(ANALYZE_STORE) ?? "";
  let tokens: Token[] = [];
  let cur = -1;
  let summaryTimer: number | undefined;

  const caretToken = () => {
    const t = tokenAt(tokens, ta.selectionStart);
    return t ? tokens.indexOf(t) : -1;
  };
  const showCaret = () => {
    const i = document.activeElement === ta ? caretToken() : cur;
    if (i === cur && card.innerHTML) return;
    backdrop.querySelector(".cur")?.classList.remove("cur");
    if (i >= 0) backdrop.querySelector(`[data-i="${i}"]`)?.classList.add("cur");
    cur = i;
    card.innerHTML = tokenCard(tokens[i], selectedDialects());
  };
  const update = () => {
    const ds = selectedDialects();
    tokens = analyze(ta.value, lexiconFor(ds));
    cur = -1;
    backdrop.innerHTML = backdropHtml(tokens, cur);
    ta.scrollTop = 0;
    card.innerHTML = "";
    showCaret();
    clearTimeout(summaryTimer);
    summaryTimer = window.setTimeout(() => (summary.innerHTML = summaryHtml(tokens)), 120);
    try {
      localStorage.setItem(ANALYZE_STORE, ta.value);
    } catch {
      // Storage full or disabled: the text just is not kept.
    }
  };
  const pressDialects = () => {
    const ds = selectedDialects();
    app().querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) => b.setAttribute("aria-pressed", String(ds.has(Number(b.dataset.d)))));
  };

  ta.addEventListener("input", update);
  for (const ev of ["keyup", "click", "select", "focus"]) ta.addEventListener(ev, showCaret);
  analyzeListeners?.abort();
  analyzeListeners = new AbortController();
  document.addEventListener(
    "selectionchange",
    () => {
      if (document.activeElement === ta) showCaret();
    },
    { signal: analyzeListeners.signal },
  );
  app().querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) =>
    b.addEventListener("click", () => {
      const s = selectedDialects();
      const d = Number(b.dataset.d);
      s.has(d) ? s.delete(d) : s.add(d);
      saveDialects(s);
      pressDialects();
      update();
    }),
  );
  app().querySelectorAll<HTMLButtonElement>(".legend button").forEach((b) =>
    b.addEventListener("click", () => {
      const on = editor.dataset.focus !== b.dataset.focus;
      if (on) editor.dataset.focus = b.dataset.focus!;
      else delete editor.dataset.focus;
      app().querySelectorAll<HTMLButtonElement>(".legend button").forEach((x) => x.setAttribute("aria-pressed", String(on && x === b)));
    }),
  );
  app().querySelector<HTMLButtonElement>('[data-act="sample"]')!.addEventListener("click", () => {
    ta.value = SAMPLE_TEXT;
    update();
  });
  app().querySelector<HTMLButtonElement>('[data-act="clear"]')!.addEventListener("click", () => {
    ta.value = "";
    update();
    ta.focus();
  });
  pressDialects();
  update();
  void showView();
}

// ------------------------------------------------------------ changes

/** Section of each change class on the 異動紀錄 page: heading and what it lists. */
const CHANGE_SECTIONS: Record<ChangeClass, [string, string]> = {
  hanzi: [
    "用字",
    "詞目或例句把某個字換成同音的另一個字，例如 濞 → 鼻：詞目的讀音不變；例句沒有標音，兩個字要在詞表的讀音裡同音（不計聲調）。依換了哪個字分群，多的在前。",
  ],
  attr: ["詞目屬性", "新增、刪除、合併，換了級別或編號，詞性或分類有更動。"],
  headword: ["詞目・讀音", "詞目改寫（換成別的字詞、增減字或調換次序）、詞目括號裡的其他寫法，或讀音有更動。"],
  content: ["其他內容", "詞義說明、例句、翻譯或備註有更動。"],
};

/**
 * 異動紀錄 pages: one for every edition (years published as one, 110 and 111, 113 and 114) with an
 * earlier one, under its last year.
 */
const changeYears = () => idx.editions.slice(1).map((e) => e.at(-1)!);

const changesHash = (y: number, lv = -1, d = -1) => {
  const q = new URLSearchParams();
  if (lv >= 0) q.set("lv", String(lv));
  if (d >= 0) q.set("d", String(d));
  return `#/changes${y === idx.year ? "" : `/${y}`}${q.toString() ? `?${q}` : ""}`;
};

const loadChanges = cached((y: number) => fetchData<YearChanges>(`changes/${y}.json`));

/**
 * 異動紀錄 of one year: every concept that differs from the lists published before it, under each
 * kind of change it has (new, removed, moved or merged, headword written anew, 更改用字, reading,
 * meaning, the rest) with only the changes of that kind, as on the entry page; kinds with
 * subgroups (CHANGE_SUBS, 更改用字 by swap) split into them. Filters: level and dialect.
 */
async function renderChanges(year: number | undefined, level: number, d: number) {
  const y = year ?? idx.year;
  const label = editionLabel(y);
  document.title = `${label} 年度異動紀錄・植碘 ciidien`;
  if (!changeYears().includes(y)) {
    app().innerHTML = `<article class="lists errata-page">${listsHead("changes", y)}<p class="status">${label} 年度沒有更早的詞表可以比較。</p></article>`;
    return;
  }
  app().innerHTML = `<p class="status">載入中…</p>`;
  let data: YearChanges;
  try {
    data = await loadChanges(y);
  } catch {
    app().innerHTML = `<p class="status">異動紀錄載入失敗，請重新整理。</p>`;
    return;
  }
  const r = parseRoute();
  if (r.page !== "changes" || (r.year ?? idx.year) !== y || r.level !== level || r.dialect !== d) return;

  // As if the year were the latest: what came after it is not compared.
  const ctx: HistoryContext = { ...historyContext(), year: y, snapshots: idx.snapshots.filter(([z]) => z <= y) };
  const levels = publishedLevels(y);
  /** per class: subgroup → its list items (a concept once in each subgroup it has) */
  const groups = new Map<ChangeClass, Map<string, string[]>>(CHANGE_KINDS.map((k) => [k, new Map()]));
  const counts = new Map<ChangeClass, number>(CHANGE_KINDS.map((k) => [k, 0]));
  const push = (c: ChangeClass, sub: string, li: string) => {
    const g = groups.get(c)!;
    (g.get(sub) ?? g.set(sub, []).get(sub)!).push(li);
  };
  const codeHtml = (l: number, code: string) => `<span class="code">${esc(LEVEL_SHORT[l] ?? "")} ${esc(code)}</span>`;
  /** A concept's record of the year, as on its entry page. */
  const recordOf = (k: number) => {
    const [cy, l, code, category, entries] = data.concepts[k]!;
    const input: HistoryInput = {
      year: cy,
      level: l,
      code,
      detail: true,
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
    const hw = heads.map(([h, id]) => (id ? `<a class="hw" href="#/w/${id}">${esc(h)}</a>` : `<span class="hw">${esc(h)}</span>`)).join(SEP);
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

  const chip = (href: string, label: string, current: boolean) => `<a href="${href}"${current ? ` aria-current="page"` : ""}>${esc(label)}</a>`;
  // An entry only removed is counted with the attributes too, as a concept would be.
  counts.set("attr", counts.get("attr")! + removed);
  const total = listed + removed;
  // A list goes in the page when its fold opens: laying out every record of a year (112: about
  // 5,000 concepts, 140,000 elements) at once takes seconds.
  const lazy: string[] = [];
  const list = (lis: string[]) => `<ol class="wordlist changes" data-lazy="${lazy.push(lis.join("")) - 1}"></ol>`;
  const count = (n: number) => `<span class="fold-count">${n}</span>`;
  const sections = CHANGE_KINDS.map((c) => {
    const n = counts.get(c)!;
    if (!n) return "";
    const g = groups.get(c)!;
    // Subgroups in their order; 更改用字 by swap, the most frequent first.
    const order = CHANGE_SUBS[c] ?? [];
    const keys = [...g.keys()].sort((a, b) =>
      c === "hanzi"
        ? g.get(b)!.length - g.get(a)!.length || a.localeCompare(b)
        : (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99),
    );
    const [title, what] = CHANGE_SECTIONS[c];
    const body =
      keys.length > 1 || c === "hanzi" || order.length
        ? `<div class="cg-subs">${keys
            .map((k) => `<details class="change-sub"><summary><span class="cs-title">${esc(k || "其他")}</span>${count(g.get(k)!.length)}</summary>${list(g.get(k)!)}</details>`)
            .join("")}</div>`
        : list(g.get(keys[0]!)!);
    return `<details class="fold-card"><summary><h2>${esc(title)}</h2>${count(n)}</summary><p class="what">${esc(what)}</p>${body}</details>`;
  }).join("");
  app().innerHTML = `
    <article class="lists errata-page">
      ${listsHead("changes", y, (x) => changesHash(x, level, d))}
      <p class="status">${esc(scopeNote(ctx))}一個詞義有幾類異動就列在幾類，每類只列那一類的更動。${
        y === idx.year ? "" : `詞目連到 ${idx.year} 年度的詞條頁，${idx.year} 年度已不在詞表上的沒有連結。`
      }</p>
      ${
        levels.length > 1
          ? `<nav class="chips small" aria-label="級別">${chip(changesHash(y, -1, d), "全部級別", level < 0)}${levels
              .map((l) => chip(changesHash(y, l, d), LEVEL_SHORT[l]!, l === level))
              .join("")}</nav>`
          : ""
      }
      <nav class="chips small" aria-label="腔">${chip(changesHash(y, level, -1), "全部腔", d < 0)}${idx.dialects
        .map((x, i) => chip(changesHash(y, level, i), x.name, i === d))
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

// ------------------------------------------------------------ errata

/** Kinds in ERRATUM_KINDS order (src/errata.ts): heading, and what the section's fixes are. */
const ERRATUM_INFO: [string, string][] = [
  ["個別更正", "原始檔個別儲存格的錯字、缺漏與誤植，逐筆判斷後更正（data/mapping/corrections.tsv）。"],
  ["分類", "分類欄的編號和詞目編號（分類-流水號）不一致時，以編號為準，改用同級別該編號的分類。"],
  ["詞性", "詞性欄大量錯誤的詞表（不是整欄錯位），在其他四腔都收錄且詞性一致時，改用四腔的詞性。"],
  ["造字", "原始檔中的造字（私用區字元）改為 Unicode 漢字；「刪除」是詞目或例句多出的造字。"],
  ["註記", "原始檔照原樣收錄、沒有更正，但有誤植或疑義的詞條（data/mapping/remarks.tsv）。"],
];
const REMARK = ERRATUM_KINDS.indexOf("remark");
/** Display order of the kinds: remarks after the fixes of single cells, the long part-of-speech list last. */
const ERRATUM_ORDER = [0, REMARK, 1, 3, 2];
const FIELD_NAME: Record<string, string> = {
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

/** Kinds whose fixes are mostly the same few swaps (詞性 動詞 → 形容詞, a 造字's code point), listed by swap. */
const ERRATUM_BY_SWAP = new Set([ERRATUM_KINDS.indexOf("pos"), ERRATUM_KINDS.indexOf("pua")]);

const loadErrata = cached((y: number) => fetchData<SiteErratum[]>(`errata/${y}.json`));

/**
 * Fixes npm run extract made to one year's source files: a card per kind, as on the 異動紀錄 page;
 * 詞性 and 造字 by swap, the most frequent first. A reason every fix of a list gives is said once,
 * above it.
 */
async function renderErrata(year?: number) {
  const y = year ?? idx.year;
  document.title = `${y === idx.year ? "" : `${editionLabel(y)} 年度`}勘誤表・植碘 ciidien`;
  if (!idx.errataYears.includes(y)) {
    app().innerHTML = `<article class="lists errata-page">${listsHead("errata", y)}<p class="status">${editionLabel(y)} 年度沒有勘誤表。</p></article>`;
    return;
  }
  app().innerHTML = `<p class="status">載入中…</p>`;
  let rows: SiteErratum[];
  try {
    rows = await loadErrata(y);
  } catch {
    app().innerHTML = `<p class="status">勘誤表載入失敗，請重新整理。</p>`;
    return;
  }
  const r = parseRoute();
  if (r.page !== "errata" || (r.year ?? idx.year) !== y) return;
  const count = (n: number) => `<span class="fold-count">${n}</span>`;
  /**
   * One fix, in the dialects that have it (the same fix of the same entry in several dialects is one
   * row): where (level and code, headword, dialects, field), the fix unless the list's heading says
   * it, why unless said above.
   */
  const item = ([e, ...more]: SiteErratum[], k: number, fix: boolean, why: boolean) => {
    const hw = e![9] ? `<a class="hw" href="#/w/${e![9]}">${esc(e![4])}</a>` : `<span class="hw">${esc(e![4])}</span>`;
    const dialects = [e!, ...more].map((x) => dialectName(x[1])).join("、");
    const where = `${hw}<span class="of">${esc(dialects)}${k === REMARK ? "" : `・${esc(fieldName(e!))}`}</span>`;
    return `<li><span class="code">${esc(LEVEL_SHORT[e![2]] ?? "")} ${esc(e![3])}</span><div>${where}${
      fix ? `<span class="fix">${fixHtml(e!)}</span>` : ""
    }${why && e![8] ? `<span class="why">${esc(e![8])}</span>` : ""}</div></li>`;
  };
  const list = (es: SiteErratum[], k: number, fix: boolean, why: boolean) => {
    const rows = new Map<string, SiteErratum[]>();
    for (const e of es) {
      const key = JSON.stringify([e[2], e[3], e[4], fieldName(e), e[6], e[7], e[8], e[9]]);
      (rows.get(key) ?? rows.set(key, []).get(key)!).push(e);
    }
    return `<ol class="wordlist changes errata">${[...rows.values()].map((g) => item(g, k, fix, why)).join("")}</ol>`;
  };
  const sharedReason = (es: SiteErratum[]) => (new Set(es.map((e) => e[8])).size === 1 ? es[0]![8] : "");
  const sections = ERRATUM_ORDER.map((k) => {
    const es = rows.filter((e) => e[0] === k);
    if (!es.length) return "";
    const [title, what] = ERRATUM_INFO[k]!;
    // 分類 and 詞性 give the reason the kind's description already says.
    const reason = k === 1 || k === 2 || k === REMARK ? "" : sharedReason(es);
    let body: string;
    if (ERRATUM_BY_SWAP.has(k)) {
      const swaps = new Map<string, SiteErratum[]>();
      for (const e of es) {
        const key = `${e[6]}\u0001${e[7]}`;
        (swaps.get(key) ?? swaps.set(key, []).get(key)!).push(e);
      }
      const subs = [...swaps.values()].sort((a, b) => b.length - a.length || a[0]![6].localeCompare(b[0]![6]));
      body = `<div class="cg-subs">${subs
        .map((g) => {
          const [, , , , , , from, to] = g[0]!;
          const label = k === ERRATUM_KINDS.indexOf("pua") ? `<code>${esc(from)}</code> → ${to ? esc(to) : "（刪除）"}` : `${esc(from)} → ${esc(to)}`;
          const why = reason ? "" : sharedReason(g);
          return `<details class="change-sub"><summary><span class="cs-title">${label}</span>${count(g.length)}</summary>${
            why ? `<p class="what">${esc(why)}</p>` : ""
          }${list(g, k, false, !reason && !why)}</details>`;
        })
        .join("")}</div>`;
    } else body = list(es, k, k !== REMARK, !reason);
    return `<details class="fold-card"><summary><h2>${esc(title)}</h2>${count(es.length)}</summary><p class="what">${esc(what)}${
      reason ? `<br>${esc(reason)}` : ""
    }</p>${body}</details>`;
  }).join("");
  const fixes = rows.filter((e) => e[0] !== REMARK);
  const remarks = rows.length - fixes.length;
  app().innerHTML = `
    <article class="lists errata-page">
      ${listsHead("errata", y)}
      <p class="status">本站整理 ${editionLabel(y)} 年度原始檔時所做的更正，共 ${fixes.length} 筆${remarks ? `；另有註記 ${remarks} 筆（照原樣收錄）` : ""}。詞目是原始檔的寫法${y === idx.year ? "，點選看詞條" : ""}。</p>
      <p class="note">以下不逐筆列出的一般整理：全形與半形標點、多餘的空白與換行、相容漢字與零寬字元、歇後語破折號統一為「——」、例句和翻譯其中一句以句號結尾時兩句都補上句號、詞性1 和詞性2 相同時只留一個。原始資料仍以<a href="${DOWNLOAD_PAGE}" rel="noopener">客家委員會公布的檔案</a>為準。</p>
      ${sections}
    </article>`;
  await showView();
}

// ------------------------------------------------------------ about page

/** Earlier years with word lists, oldest first. */
const pastYears = () => idx.snapshots.map(([y]) => y).filter((y) => y < idx.year);

/** Years of the data on the site: 「115」, 「113–115」 or 「111、113–115」. */
function yearRange(): string {
  const ys = [...pastYears(), idx.year];
  const runs: number[][] = [];
  for (const y of ys) {
    const last = runs.at(-1);
    if (last && y === last.at(-1)! + 1) last.push(y);
    else runs.push([y]);
  }
  return runs.map((r) => (r.length > 1 ? `${r[0]}–${r.at(-1)}` : `${r[0]}`)).join("、");
}

function renderAbout() {
  document.title = "關於・植碘 ciidien";
  app().innerHTML = `
    <article class="about">
      <h1>關於</h1>
      <p>本站整理客家委員會公布的「客語能力認證基本詞彙」，提供四縣、海陸、大埔、饒平、詔安各腔的詞彙查詢與對照。查詢以 ${idx.year} 年度版本為準${
        pastYears().length ? `，另收 ${pastYears().join("、")} 年度的詞表，用來對照歷年的異動` : ""
      }。</p>
      <p>同一詞義（同級別、同編號）在各腔用同樣漢字書寫時合併為一個詞，各腔的讀音與編號都保留。</p>
      <h2>標示說明</h2>
      <dl>
        <dt>又</dt><dd>同義的其他說法</dd>
        <dt>六堆</dt><dd>南四縣：四縣腔南部六堆地區的用字及讀音</dd>
        <dt>美濃</dt><dd>四縣腔美濃地區的用語及讀音</dd>
        <dt>卓蘭・平鎮</dt><dd>饒平腔苗栗卓蘭、桃園平鎮地區的用字及讀音（基準為新竹）</dd>
        <dt>新竹</dt><dd>饒平腔有卓蘭、平鎮的說法時，標示原本的新竹說法</dd>
        <dt>a/b</dt><dd>同一詞彙各地不同的讀音</dd>
      </dl>
      <h2>資料來源與授權</h2>
      <p class="attribution">客家委員會　${esc(yearRange())} 年度客語能力認證基本詞彙<br>
      此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
      政府資料開放授權條款：<a href="https://data.gov.tw/license">https://data.gov.tw/license</a></p>
      <p>資料集：<a href="https://data.gov.tw/dataset/176002">客家委員會各年度認證教材詞彙及音檔</a>；原始檔案下載：<a href="${DOWNLOAD_PAGE}">哈客網路學院</a>。</p>
      <p>本站資料經程式整理（拆分欄位、解析標示符號、配對例句與翻譯、跨腔合併），內容可能與原始檔案有出入，亦不代表客家委員會立場。請以原始檔案為準。${
        idx.errataYears.length ? `本站對原始檔所做的更正列在<a href="#/errata">勘誤表</a>。` : ""
      }</p>
      <h2>字型</h2>
      <p>罕用漢字（如「𠊎」）在裝置缺字時，以全字庫正宋體顯示。</p>
      <p class="attribution">全字庫正宋體　國家發展委員會<br>
      此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
      來源：<a href="https://www.cns11643.gov.tw/">CNS11643 中文標準交換碼全字庫</a></p>
      <h2>版本</h2>
      <p>${esc(versionText())}・資料建置日期 ${esc(idx.built)}<br>
      原始碼：<a href="https://github.com/stellarator-studio/ciidien">GitHub</a></p>
    </article>`;
  void showView();
}

// ------------------------------------------------------------ boot

/** 「v0.1.2（abc1234）」 */
const versionText = () => `v${__APP_VERSION__}${__APP_COMMIT__ ? `（${__APP_COMMIT__}）` : ""}`;

/** Version and commit beside the logo. */
function renderVersion() {
  const ver = $<HTMLAnchorElement>("header .ver");
  ver.textContent = versionText();
  ver.title = `植碘 ciidien ${versionText()}・${idx.year} 年度資料`;
}

/** Height of the bottom search bar on phones (filters included), for the page's bottom padding. */
function trackSearchBarHeight() {
  // The header's height too: table heads pinned under it (音韻).
  const header = $("header.site");
  const setHeader = () => document.documentElement.style.setProperty("--header-h", `${header.offsetHeight}px`);
  new ResizeObserver(setHeader).observe(header);
  setHeader();
  const form = $("form.searchbar");
  const set = () => {
    const fixed = getComputedStyle(form).position === "fixed";
    document.documentElement.style.setProperty("--bottom-bar", fixed ? `${form.offsetHeight}px` : "0px");
  };
  new ResizeObserver(set).observe(form);
  window.addEventListener("resize", set);
  set();
}

// ------------------------------------------------------------ updates

/** The build the page last reloaded to get (sessionStorage): not reloaded for again. */
const RELOADED_STORE = "ciidien.reloadedFor";
let lastUpdateCheck = 0;

/**
 * Reload when another build is deployed. A web app on the iPhone home screen resumes the page it
 * had open and has no reload button, and the browser may serve index.html from its cache: at start
 * and whenever the page comes back to the foreground (at most once a minute), version.json, fetched
 * uncached, names the deployed build. When it is not this one, the page loads again at an address
 * with that build in the query, which no cache has. Data files carry the build in their address too
 * (dataUrl), so a page never reads files of another build.
 */
async function checkForUpdate() {
  if (Date.now() - lastUpdateCheck < 60_000) return;
  lastUpdateCheck = Date.now();
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return;
    const { build } = (await r.json()) as { build?: string };
    // Once per build: if the reload still gets the old page, wait for the next build.
    if (!build || build === __APP_BUILD__ || sessionStorage.getItem(RELOADED_STORE) === build) return;
    sessionStorage.setItem(RELOADED_STORE, build);
    location.replace(`${location.pathname}?v=${encodeURIComponent(build)}${location.hash}`);
  } catch {
    // Offline, or no version.json (vite dev server): keep this build.
  }
}

function watchForUpdates() {
  // The query of a reload (checkForUpdate) is only for the cache: off the address bar again.
  if (location.search) history.replaceState(null, "", `${location.pathname}${location.hash}`);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void checkForUpdate());
  window.addEventListener("pageshow", (e) => e.persisted && void checkForUpdate());
  void checkForUpdate();
}

async function boot() {
  watchForUpdates();
  try {
    idx = await fetchData<SiteIndex>("index.json");
  } catch {
    app().innerHTML = `<p class="status">資料載入失敗，請重新整理。</p>`;
    return;
  }
  for (const w of idx.words) {
    wordsById.set(w[0], w);
    for (const ci of conceptsOf(w)) (wordsByConcept.get(ci) ?? wordsByConcept.set(ci, []).get(ci)!).push(w);
    for (const ci of w[7] ?? []) foldedInto.set(`${ci}|${w[1]}`, w);
  }
  for (const r of idx.oldHanzi) (oldHanzi.get(r[0]) ?? oldHanzi.set(r[0], []).get(r[0])!).push(r);
  for (const [ci, d, mask, id, , head] of idx.varietyRows) {
    if (!head) continue;
    for (let v = 1; 1 << v <= mask; v++) if (mask & (1 << v)) (varietyHeads.get(id) ?? varietyHeads.set(id, []).get(id)!).push([ci, d, v]);
  }
  // Build the search index once the page is drawn, unless a search needs it first.
  buildIndexWhenIdle();
  renderVersion();
  setupViews();
  setupSearchBox();
  setupFilters();
  setupToneControls();
  trackSearchBarHeight();
  window.addEventListener("hashchange", () => void render());
  await render();
}

void boot();
