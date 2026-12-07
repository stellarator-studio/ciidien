import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheName, carryOver, deleteData, deleteOtherBuilds, fetchMissing, hashOf, keptPaths, LIST, loadList, setWantsAll, wantsAll, type OfflineList } from "../site/offline-files.ts";

const ORIGIN = "https://x.test";
const BASE = "/ciidien/";

/** The parts of CacheStorage the module uses, in memory. */
function fakeCaches() {
  const all = new Map<string, Map<string, Response>>();
  const url = (k: string | Request) => new URL(typeof k === "string" ? k : k.url, ORIGIN).href;
  return {
    keys: async () => [...all.keys()],
    delete: async (n: string) => all.delete(n),
    open: async (n: string) => {
      const m = all.get(n) ?? new Map<string, Response>();
      all.set(n, m);
      return {
        match: async (k: string) => m.get(url(k))?.clone(),
        put: async (k: string, r: Response) => void m.set(url(k), r),
        delete: async (k: string | Request) => m.delete(url(k)),
        keys: async () => [...m.keys()].map((u) => new Request(u)),
      };
    },
  };
}

/** What the server has, and the addresses asked of it. */
let served: Record<string, string>;
let asked: string[];

async function deploy(build: string, files: Record<string, string>): Promise<OfflineList> {
  const list: OfflineList = { build, files: {} };
  for (const [p, s] of Object.entries(files)) list.files[p] = [await hashOf(new TextEncoder().encode(s)), s.length];
  served = { ...files, [LIST]: JSON.stringify(list) };
  return list;
}

beforeEach(() => {
  asked = [];
  vi.stubGlobal("caches", fakeCaches());
  vi.stubGlobal("fetch", async (u: string) => {
    asked.push(u);
    const s = served[u.slice(BASE.length).replace(/\?.*/, "")];
    return s === undefined ? new Response(null, { status: 404 }) : new Response(s);
  });
});
afterEach(() => vi.unstubAllGlobals());

const V1 = { "index.html": "page 1", "data/index.json": "[1]", "data/a.json": "a", "data/b.json": "b" };

describe("the files kept for use without a network", () => {
  it("fetches what is missing, once", async () => {
    await deploy("1", V1);
    const list = await loadList(BASE, "1");
    await fetchMissing(BASE, list, ["index.html", "data/a.json"]);
    expect([...(await keptPaths(BASE, list))].sort()).toEqual(["data/a.json", "index.html"]);
    asked = [];
    await fetchMissing(BASE, list, Object.keys(V1));
    expect(asked.sort()).toEqual([`${BASE}data/b.json?v=1`, `${BASE}data/index.json?v=1`]);
  });

  it("keeps no file of another build", async () => {
    await deploy("1", V1);
    const list = await loadList(BASE, "1");
    await deploy("2", { ...V1, "data/a.json": "a2" });
    await expect(fetchMissing(BASE, list, ["data/a.json"])).rejects.toThrow("data/a.json");
    expect((await keptPaths(BASE, list)).size).toBe(0);
    // Nor another build's list as its own.
    await expect(loadList(BASE, "3")).rejects.toThrow("build 2");
  });

  it("takes unchanged files over from the last build", async () => {
    await deploy("1", V1);
    await fetchMissing(BASE, await loadList(BASE, "1"), Object.keys(V1));
    await deploy("2", { ...V1, "index.html": "page 2", "data/a.json": "a2" });
    const list = await loadList(BASE, "2");
    await carryOver(BASE, list);
    expect([...(await keptPaths(BASE, list))].sort()).toEqual(["data/b.json", "data/index.json"]);
    await fetchMissing(BASE, list, Object.keys(V1));
    await deleteOtherBuilds("2");
    expect(await caches.keys()).toEqual([cacheName("2")]);
    expect(await (await (await caches.open(cacheName("2"))).match(`${BASE}data/a.json`))!.text()).toBe("a2");
  });

  it("deletes the data but not what the site starts with, and remembers the reader's choice", async () => {
    await deploy("1", V1);
    const list = await loadList(BASE, "1");
    await fetchMissing(BASE, list, Object.keys(V1));
    await deleteData(BASE);
    expect([...(await keptPaths(BASE, list))].sort()).toEqual(["data/index.json", "index.html"]);
    expect(await wantsAll(BASE)).toBe(false);
    await setWantsAll(BASE, true);
    await deleteOtherBuilds("2");
    expect(await wantsAll(BASE)).toBe(true);
    await setWantsAll(BASE, false);
    expect(await wantsAll(BASE)).toBe(false);
  });
});
