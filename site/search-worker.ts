/**
 * The search index and the searches, in a worker (site/search-client.ts): building the index takes
 * about a second and a half of a phone's time, which the page's own thread no longer spends.
 */
import { unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import type { FoundHit, ToWorker } from "./search-client.ts";
import { indexBatches, Searcher } from "./search.ts";

const port = self as unknown as Worker;
let searcher: Promise<Searcher> | undefined;
/** The query as written now (site/old-hanzi.ts rewriteQuery), worked out on the page: for the search under way. */
let rewritten: string[] = [];

async function build(url: string): Promise<Searcher> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const index = unpackIndex((await r.json()) as PackedIndex);
  return new Searcher([...indexBatches(index)].flat(), () => rewritten);
}

port.addEventListener("message", (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  if ("url" in m) {
    searcher = build(m.url);
    searcher.then(
      () => port.postMessage({ ready: true }),
      (e: unknown) => port.postMessage({ failed: String(e) }),
    );
    return;
  }
  void searcher?.then((s) => {
    rewritten = m.rewritten;
    const { hits, total } = s.search(m.query, new Set(m.levels), new Set(m.dialects));
    const found: FoundHit[] = hits.slice(0, m.limit).map(({ word, ...h }) => ({ ...h, id: word[0] }));
    port.postMessage({ n: m.n, hits: found, total });
  });
});
