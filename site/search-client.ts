/**
 * Searching the words: in a worker (site/search-worker.ts) that loads index.json and builds the
 * search index itself, off the page's thread; where there is no worker, or it fails, on the page
 * as before (the index built at the first search).
 */
import { dataUrl, hanziChanges, idx, wordsById } from "./data.ts";
import { rewriteQuery } from "./old-hanzi.ts";
import { indexBatches, Searcher, type Hit } from "./search.ts";

/** A hit as the worker sends it: the word by its ID. */
export type FoundHit = Omit<Hit, "word"> & { id: number };

export type ToWorker = { url: string } | ({ n: number } & Query);
type FromWorker = { ready: true } | { failed: string } | { n: number; hits: FoundHit[]; total: number };

interface Query {
  query: string;
  levels: number[];
  dialects: number[];
  /** the query as written now (site/old-hanzi.ts rewriteQuery) */
  rewritten: string[];
  /** hits sent: the first so many */
  limit: number;
}

export interface Found {
  hits: Hit[];
  total: number;
}

let worker: Worker | undefined;
let asked = 0;
const waiting = new Map<number, { q: Query; resolve: (r: Found) => void }>();

/** Start building the search index in the worker; index.json is loaded on the page by now. */
export function startSearchIndex() {
  if (worker || typeof Worker === "undefined") return;
  try {
    worker = new Worker(new URL("./search-worker.ts", import.meta.url), { type: "module" });
  } catch {
    return;
  }
  worker.addEventListener("message", (ev: MessageEvent<FromWorker>) => {
    const m = ev.data;
    if ("failed" in m) return giveUp();
    if (!("n" in m)) return;
    const w = waiting.get(m.n);
    waiting.delete(m.n);
    w?.resolve({ hits: m.hits.map(({ id, ...h }) => ({ ...h, word: wordsById.get(id)! })), total: m.total });
  });
  worker.addEventListener("error", giveUp);
  worker.postMessage({ url: new URL(dataUrl("index.json"), location.href).href } satisfies ToWorker);
}

/** No worker after all: the searches waiting, and the next ones, on the page. */
function giveUp() {
  worker?.terminate();
  worker = undefined;
  for (const { q, resolve } of waiting.values()) resolve(searchHere(q));
  waiting.clear();
}

let onPage: Searcher | undefined;
let onPageRewritten: string[] = [];
function searchHere(q: Query): Found {
  onPageRewritten = q.rewritten;
  onPage ??= new Searcher([...indexBatches(idx)].flat(), () => onPageRewritten);
  const { hits, total } = onPage.search(q.query, new Set(q.levels), new Set(q.dialects));
  return { hits: hits.slice(0, q.limit), total };
}

/** The words found for `query`, the first `limit` of them, and how many there are. */
export function searchWords(query: string, levels: Set<number>, dialects: Set<number>, limit: number): Promise<Found> {
  const q: Query = { query, levels: [...levels], dialects: [...dialects], rewritten: rewriteQuery(hanziChanges(), query), limit };
  if (!worker) return Promise.resolve(searchHere(q));
  const n = ++asked;
  const found = new Promise<Found>((resolve) => waiting.set(n, { q, resolve }));
  worker.postMessage({ n, ...q } satisfies ToWorker);
  return found;
}
