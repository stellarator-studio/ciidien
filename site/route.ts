/**
 * Addresses of the pages (BASE + w/<id>, lists/115 …, the search page BASE?q=…): reading the
 * address, writing one, going to one without loading the page again, and drawing the page.
 */
import { editionOf, idx } from "./data.ts";
import { BASE, ROUTE_CHANGE } from "./html.ts";
import { UNLEVELED } from "./search.ts";

export interface Route {
  page: "search" | "entry" | "about" | "lists" | "list" | "analyze" | "errata" | "changes" | "hanzi" | "phonology" | "char" | "learn" | "settings" | "group";
  id?: number;
  /** group page: "<f|s|n>/<key>" (undefined = the list of groups); char page: the hanzi; hanzi page: the hanzi whose changes it lists (undefined = all); phonology page: its part (initials, finals, tones) */
  key?: string;
  /** hanzi page (用字): its tab (undefined = 歷年用字); learn page: its tab (undefined = 詞彙) */
  tab?: "unicode" | "provisional" | "variants" | "progress" | "daily" | "words" | "sounds";
  /** errata page: year (undefined = the latest with errata); lists and changes pages: year (undefined = the latest) */
  year?: number;
  /** search page: the query, and whether to search the example sentences instead of the words */
  q?: string;
  examples?: boolean;
  lv?: Set<number>;
  /**
   * list page: level (or UNLEVELED), dialect and local variety (0 = base); changes page: level and
   * dialect filter (-1 = all); entry page: the dialect it was reached from (undefined = none); char page: its
   * dialect tab (-1 = 全部, undefined = none chosen); learn
   * page: dialect (undefined = none chosen yet), variety and level
   */
  level?: number;
  dialect?: number;
  variety?: number;
  /** learn page: the entries' order (LearnOrder) */
  order?: LearnOrder;
}

/**
 * The 學習 page's orders: 推薦學習順序 (the units in the order to learn them, the default), by unit
 * and code as the lists have them (order=code), by how many examples use them (order=uses).
 */
export type LearnOrder = "units" | "code" | "uses";
/** The 學習 page's tabs: 今日詞彙 (the first, no tab=), 詞彙 (tab=words), 發音 (tab=sounds), 進度 (tab=progress). */
export type LearnTab = "words" | "daily" | "sounds" | "progress";
const LEARN_TABS: LearnTab[] = ["words", "daily", "sounds", "progress"];

/** Level in URLs: the digit, or "n" for UNLEVELED. */
const lvParam = (l: number) => (l === UNLEVELED ? "n" : String(l));
const parseLv = (s: string) => (s === "n" ? UNLEVELED : Number(s));

export function parseRoute(): Route {
  const r = parseAddress();
  // The 詞表 pages are by edition: a year of one (113 of 113・114) is the edition's page.
  if (r.year !== undefined && idx) r.year = editionOf(r.year);
  return r;
}

/** `/<name>` or `/<name>/<year>`: the year, or undefined for none; null when the path is not that page's. */
function yearPage(path: string, name: string): number | undefined | null {
  const m = path.match(new RegExp(`^/${name}(?:/(\\d{3}))?$`));
  return m ? (m[1] ? Number(m[1]) : undefined) : null;
}

/** The address of the page shown, for telling whether another page is shown by now. */
export const here = () => location.pathname + location.search;

/**
 * The page's path within the site, from "/": without BASE, and without the ".html" or final slash
 * GitHub Pages may leave on the address of a page file (w/123.html).
 */
function sitePath(): string {
  const p = location.pathname;
  const path = p.startsWith(BASE) ? p.slice(BASE.length - 1) : `${p}/` === BASE ? "/" : p;
  return path.replace(/\.html$/, "").replace(/(.)\/$/, "$1");
}

function parseAddress(): Route {
  const path = sitePath();
  const params = new URLSearchParams(location.search);
  if (path.startsWith("/w/")) {
    // ?d=<dialect>: the dialect the word was reached from (an example's), its tab and row shown
    const d = params.get("d");
    return { page: "entry", id: Number(path.slice(3)), dialect: d !== null && /^\d$/.test(d) ? Number(d) : undefined };
  }
  if (path === "/about") return { page: "about" };
  if (path === "/settings") return { page: "settings" };
  const phonology = path.match(/^\/phonology(?:\/(\w*))?$/);
  if (phonology) return { page: "phonology", key: phonology[1] || undefined };
  if (path.startsWith("/c/")) {
    let c = path.slice(3);
    try {
      c = decodeURIComponent(c);
    } catch {
      // as typed
    }
    // ?d=<dialect>: the dialect's tab (all: 全部), as last chosen there, so coming back opens it again
    const d = params.get("d");
    return { page: "char", key: c, dialect: d === "all" ? -1 : d !== null && /^\d$/.test(d) ? Number(d) : undefined };
  }
  if (path === "/g") return { page: "group" };
  const group = path.match(/^\/g\/([a-z])\/(.+)$/);
  if (group) {
    let k = group[2]!;
    try {
      k = decodeURIComponent(k);
    } catch {
      // as typed
    }
    return { page: "group", key: `${group[1]}/${k}` };
  }
  const lists = yearPage(path, "lists");
  if (lists !== null) return { page: "lists", year: lists };
  if (path === "/analyze") return { page: "analyze" };
  const learn = path.match(/^\/learn(?:\/(\d)(?:\/(\d))?)?$/);
  if (learn) {
    const lv = params.get("lv");
    return {
      page: "learn",
      dialect: learn[1] ? Number(learn[1]) : undefined,
      variety: Number(learn[2] ?? 0),
      level: lv && /^\d$/.test(lv) ? Number(lv) : 0,
      tab: LEARN_TABS.find((t) => t === params.get("tab")) ?? "daily",
      order: params.get("order") === "uses" ? "uses" : params.get("order") === "code" ? "code" : "units",
    };
  }
  const changes = yearPage(path, "changes");
  if (changes !== null) {
    const num = (k: string) => (params.has(k) && /^\d$/.test(params.get(k)!) ? Number(params.get(k)) : -1);
    return { page: "changes", year: changes, level: num("lv"), dialect: num("d") };
  }
  if (path === "/hanzi/unicode") return { page: "hanzi", tab: "unicode" };
  if (path === "/hanzi/provisional") return { page: "hanzi", tab: "provisional" };
  if (path === "/hanzi/variants") return { page: "hanzi", tab: "variants" };
  if (path === "/hanzi") return { page: "hanzi", key: params.get("c") || undefined };
  const errata = yearPage(path, "errata");
  if (errata !== null) return { page: "errata", year: errata };
  const m = path.match(/^\/list(?:\/(\d{3}))?\/(\d|n)\/(\d)(?:\/(\d))?$/);
  if (m) return { page: "list", year: m[1] ? Number(m[1]) : undefined, level: parseLv(m[2]!), dialect: Number(m[3]), variety: Number(m[4] ?? 0) };
  const lv = new Set((params.get("lv") ?? "").split(",").filter(Boolean).map(parseLv).filter((l) => !Number.isNaN(l)));
  return { page: "search", q: params.get("q") ?? "", lv, examples: params.get("in") === "ex" };
}

export function searchHref(q: string, lv: Set<number>, examples = false) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (lv.size) p.set("lv", [...lv].sort((a, b) => a - b).map(lvParam).join(","));
  if (examples) p.set("in", "ex");
  const s = p.toString();
  return `${BASE}${s ? `?${s}` : ""}`;
}

/** `<name>` for the latest year, `<name>/<year>` for an earlier one. */
const yearHref = (name: string, y: number) => `${BASE}${name}${y === idx.year ? "" : `/${y}`}`;

/** A list page; `year` only for an earlier year. */
export const listHref = (l: number, d: number, v = 0, year = idx.year) =>
  `${BASE}list/${year === idx.year ? "" : `${year}/`}${lvParam(l)}/${d}${v ? `/${v}` : ""}`;
export const listsHref = (y: number) => yearHref("lists", y);
/** The 學習 page: of a place (dialect, variety), at a level of its words or its progress; none = choosing one. */
export const learnHref = (d?: number, v = 0, lv = 0, tab: LearnTab = "daily", order: LearnOrder = "units") => {
  if (d === undefined) return `${BASE}learn`;
  const q = new URLSearchParams();
  if (lv) q.set("lv", String(lv));
  if (tab !== "daily") q.set("tab", tab);
  if (order !== "units") q.set("order", order);
  return `${BASE}learn/${d}${v ? `/${v}` : ""}${q.toString() ? `?${q}` : ""}`;
};
/** 用字, 暫用字. */
export const provisionalHref = () => `${BASE}hanzi/provisional`;
/** 用字, 異寫. */
export const variantsHref = () => `${BASE}hanzi/variants`;
/** 用字, Unicode 修正. */
export const unicodeHref = () => `${BASE}hanzi/unicode`;
/** 用字, 歷年用字: all, or of the hanzi `c` and those related to it. */
export const hanziHref = (c?: string) => `${BASE}hanzi${c ? `?c=${encodeURIComponent(c)}` : ""}`;
export const errataHref = (y: number) => yearHref("errata", y);
export const changesHref = (y: number, lv = -1, d = -1) => {
  const q = new URLSearchParams();
  if (lv >= 0) q.set("lv", String(lv));
  if (d >= 0) q.set("d", String(d));
  return `${yearHref("changes", y)}${q.toString() ? `?${q}` : ""}`;
};

let renderPage: () => Promise<void> = async () => {};

/** Sets what draws the page of the address (main.ts). */
export const onRender = (f: () => Promise<void>) => void (renderPage = f);

/** Draws the page of the address again (after a filter changed it, or the address was replaced). */
export const render = () => renderPage();

/** Shows the page at `url` (BASE + …): a new history entry, or in place of this one (`replace`). */
export function navigate(url: string, replace = false) {
  if (replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  window.dispatchEvent(new Event(ROUTE_CHANGE));
  void render();
}

/** A link's address when it is a page of this site (under BASE, not a file such as data/….json). */
function sitePage(a: HTMLAnchorElement): string | undefined {
  if (a.target || a.hasAttribute("download")) return undefined;
  const u = new URL(a.href);
  if (u.origin !== location.origin || !(u.pathname.startsWith(BASE) || `${u.pathname}/` === BASE)) return undefined;
  if (/\.\w+$/.test(u.pathname) || (u.hash && u.pathname === location.pathname && u.search === location.search)) return undefined;
  return u.pathname + u.search;
}

/**
 * The site's links show their page without loading it again; back and forward draw the page of
 * their entry. An address of the old form (BASE#/w/123, as the addresses were at first) is shown at its new one.
 */
export function setupNavigation() {
  document.addEventListener("click", (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = (ev.target as Element).closest?.<HTMLAnchorElement>("a[href]");
    const url = a && sitePage(a);
    if (!url) return;
    ev.preventDefault();
    if (url !== here()) navigate(url);
  });
  window.addEventListener("popstate", () => {
    window.dispatchEvent(new Event(ROUTE_CHANGE));
    void render();
  });
  window.addEventListener("hashchange", () => {
    const old = oldAddress();
    if (old) navigate(old, true);
  });
}

/** The new address of an old one (BASE#/w/123 → BASE + w/123); undefined when it is not old. */
export const oldAddress = () => (location.hash.startsWith("#/") ? BASE + location.hash.slice(2) : undefined);
