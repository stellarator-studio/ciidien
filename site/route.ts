/** Addresses of the pages (#/…): reading the address, writing one, and drawing the page again. */
import { editionOf, idx } from "./data.ts";
import { UNLEVELED } from "./search.ts";

export interface Route {
  page: "search" | "entry" | "about" | "lists" | "list" | "analyze" | "errata" | "changes" | "phonology" | "char";
  id?: number;
  /** char page: the hanzi; phonology page: its part (initials, finals, tones) */
  key?: string;
  /** errata page: year (undefined = the latest with errata); lists and changes pages: year (undefined = the latest) */
  year?: number;
  /** search page: the query, and whether to search the example sentences instead of the words */
  q?: string;
  examples?: boolean;
  lv?: Set<number>;
  /**
   * list page: level (or UNLEVELED), dialect and local variety (0 = base); changes page: level and
   * dialect filter (-1 = all); entry page: the dialect it was reached from (undefined = none)
   */
  level?: number;
  dialect?: number;
  variety?: number;
}

/** Level in URLs: the digit, or "n" for UNLEVELED. */
const lvParam = (l: number) => (l === UNLEVELED ? "n" : String(l));
const parseLv = (s: string) => (s === "n" ? UNLEVELED : Number(s));

export function parseRoute(): Route {
  const r = parseHash();
  // The 詞表 pages are by edition: a year of one (113 of 113・114) is the edition's page.
  if (r.year !== undefined && idx) r.year = editionOf(r.year);
  return r;
}

/** `/<name>` or `/<name>/<year>`: the year, or undefined for none; null when the path is not that page's. */
function yearPage(path: string, name: string): number | undefined | null {
  const m = path.match(new RegExp(`^/${name}(?:/(\\d{3}))?$`));
  return m ? (m[1] ? Number(m[1]) : undefined) : null;
}

function parseHash(): Route {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path = "", qs = ""] = h.split("?");
  const params = new URLSearchParams(qs);
  if (path.startsWith("/w/")) {
    // ?d=<dialect>: the dialect the word was reached from (an example's), its tab and row shown
    const d = params.get("d");
    return { page: "entry", id: Number(path.slice(3)), dialect: d !== null && /^\d$/.test(d) ? Number(d) : undefined };
  }
  if (path === "/about") return { page: "about" };
  const phonology = path.match(/^\/phonology(?:\/(\w*))?$/);
  if (phonology) return { page: "phonology", key: phonology[1] || undefined };
  if (path.startsWith("/c/")) {
    let c = path.slice(3);
    try {
      c = decodeURIComponent(c);
    } catch {
      // as typed
    }
    return { page: "char", key: c };
  }
  const lists = yearPage(path, "lists");
  if (lists !== null) return { page: "lists", year: lists };
  if (path === "/analyze") return { page: "analyze" };
  const changes = yearPage(path, "changes");
  if (changes !== null) {
    const num = (k: string) => (params.has(k) && /^\d$/.test(params.get(k)!) ? Number(params.get(k)) : -1);
    return { page: "changes", year: changes, level: num("lv"), dialect: num("d") };
  }
  const errata = yearPage(path, "errata");
  if (errata !== null) return { page: "errata", year: errata };
  const m = path.match(/^\/list(?:\/(\d{3}))?\/(\d|n)\/(\d)(?:\/(\d))?$/);
  if (m) return { page: "list", year: m[1] ? Number(m[1]) : undefined, level: parseLv(m[2]!), dialect: Number(m[3]), variety: Number(m[4] ?? 0) };
  const lv = new Set((params.get("lv") ?? "").split(",").filter(Boolean).map(parseLv).filter((l) => !Number.isNaN(l)));
  return { page: "search", q: params.get("q") ?? "", lv, examples: params.get("in") === "ex" };
}

export function searchHash(q: string, lv: Set<number>, examples = false) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (lv.size) p.set("lv", [...lv].sort((a, b) => a - b).map(lvParam).join(","));
  if (examples) p.set("in", "ex");
  const s = p.toString();
  return `#/${s ? `?${s}` : ""}`;
}

/** `#/<name>` for the latest year, `#/<name>/<year>` for an earlier one. */
const yearHash = (name: string, y: number) => `#/${name}${y === idx.year ? "" : `/${y}`}`;

/** A list page; `year` only for an earlier year. */
export const listHash = (l: number, d: number, v = 0, year = idx.year) =>
  `#/list/${year === idx.year ? "" : `${year}/`}${lvParam(l)}/${d}${v ? `/${v}` : ""}`;
export const listsHash = (y: number) => yearHash("lists", y);
export const errataHash = (y: number) => yearHash("errata", y);
export const changesHash = (y: number, lv = -1, d = -1) => {
  const q = new URLSearchParams();
  if (lv >= 0) q.set("lv", String(lv));
  if (d >= 0) q.set("d", String(d));
  return `${yearHash("changes", y)}${q.toString() ? `?${q}` : ""}`;
};

let renderPage: () => Promise<void> = async () => {};

/** Sets what draws the page of the address (main.ts). */
export const onRender = (f: () => Promise<void>) => void (renderPage = f);

/** Draws the page of the address again (after a filter changed it, or the address was replaced). */
export const render = () => renderPage();
