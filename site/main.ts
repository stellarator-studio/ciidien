import "./style.css";
import type { DetailChunk, DetailEntry, IndexWord, SiteForm, SiteIndex } from "../src/site-data.ts";
import { buildIndex, search, type Indexed } from "./search.ts";

// ------------------------------------------------------------ data

const LEVEL_SHORT = ["基礎", "初級", "中級", "中高", "高級"];
const DIALECT_STORE = "ciidien.dialects";
const DOWNLOAD_PAGE = "https://elearning.hakka.gov.tw/hakka/mooc/download.php";

let idx: SiteIndex;
let items: Indexed[];
const wordsById = new Map<number, IndexWord>();
const wordsByConcept = new Map<number, IndexWord[]>();
const chunkCache = new Map<number, Promise<DetailChunk>>();

function loadChunk(n: number): Promise<DetailChunk> {
  if (!chunkCache.has(n)) {
    chunkCache.set(
      n,
      fetch(`data/concepts/${n}.json`).then((r) => {
        if (!r.ok) throw new Error(`${r.status} concepts/${n}.json`);
        return r.json() as Promise<DetailChunk>;
      }),
    );
  }
  return chunkCache.get(n)!;
}

async function conceptDetail(ci: number): Promise<DetailEntry[]> {
  const chunk = await loadChunk(Math.floor(ci / idx.chunkSize));
  return chunk[ci % idx.chunkSize] ?? [];
}

const dialectName = (d: number) => idx.dialects[d]?.name ?? "?";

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

// ------------------------------------------------------------ html helpers

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const app = () => $("#app");

const levelBadge = (l: number) => `<span class="badge lv${l}" title="${esc(idx.levels[l] ?? "")}">${LEVEL_SHORT[l]}</span>`;
/** "1人體與醫療" → "人體與醫療" */
const categoryName = (k: string) => k.replace(/^\d+/, "");

const VARIETY_LABEL: Record<string, [string, string]> = {
  南四縣: ["六堆", "南四縣：四縣腔南部六堆地區"],
  美濃: ["美濃", "四縣腔美濃地區"],
  卓蘭: ["卓蘭", "饒平腔苗栗卓蘭地區"],
  桃園: ["桃園", "饒平腔桃園地區"],
  "卓蘭、桃園": ["卓蘭・桃園", "饒平腔苗栗卓蘭、桃園地區"],
};
function varietyTag(v: string) {
  const [label, title] = VARIETY_LABEL[v] ?? [v, v];
  return `<span class="variety" title="${esc(title)}">${esc(label)}</span>`;
}

/** Main reading of each dialect of a word, in dialect order: [dialect, pinyin]. */
function mainReadings(w: IndexWord): [number, string][] {
  const out: [number, string][] = [];
  for (const [d, p] of w[3]) if (!out.some(([x]) => x === d)) out.push([d, p]);
  return out;
}

// ------------------------------------------------------------ routing

interface Route {
  page: "search" | "entry" | "about";
  id?: number;
  q?: string;
  lv?: Set<number>;
}

function parseRoute(): Route {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path, qs = ""] = h.split("?");
  const params = new URLSearchParams(qs);
  if (path!.startsWith("/w/")) return { page: "entry", id: Number(path!.slice(3)) };
  if (path === "/about") return { page: "about" };
  const lv = new Set((params.get("lv") ?? "").split(",").filter(Boolean).map(Number));
  return { page: "search", q: params.get("q") ?? "", lv };
}

function searchHash(q: string, lv: Set<number>) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (lv.size) p.set("lv", [...lv].sort().join(","));
  const s = p.toString();
  return `#/${s ? `?${s}` : ""}`;
}

async function render() {
  const r = parseRoute();
  document.body.dataset.page = r.page;
  if (r.page === "entry") return renderEntry(r.id!);
  if (r.page === "about") return renderAbout();
  document.title = "植碘 ciidien・客語認證詞彙查詢";
  return renderSearch(r.q ?? "", r.lv ?? new Set());
}

// ------------------------------------------------------------ search page

let searchTimer: number | undefined;

function renderSearch(q: string, lv: Set<number>) {
  if (!document.querySelector("#q")) {
    app().innerHTML = `
      <form class="searchbar" role="search" onsubmit="return false">
        <input id="q" type="search" inputmode="search" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="漢字、拼音（免聲調）或華語" aria-label="搜尋" />
      </form>
      <nav class="dialects" aria-label="腔調篩選">${idx.dialects
        .map((x, i) => `<button type="button" data-d="${i}">${esc(x.name)}</button>`)
        .join("")}</nav>
      <nav class="levels" aria-label="級別篩選">${idx.levels
        .map((name, i) => `<button type="button" data-lv="${i}" title="${esc(name)}">${LEVEL_SHORT[i]}</button>`)
        .join("")}</nav>
      <p id="status" class="status" aria-live="polite"></p>
      <ol id="results" class="results"></ol>`;
    const input = $<HTMLInputElement>("#q");
    input.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        history.replaceState(null, "", searchHash(input.value, parseRoute().lv ?? new Set()));
        void render();
      }, 150);
    });
    app().querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) =>
      b.addEventListener("click", () => {
        const s = selectedDialects();
        const d = Number(b.dataset.d);
        s.has(d) ? s.delete(d) : s.add(d);
        saveDialects(s);
        void render();
      }),
    );
    app().querySelectorAll<HTMLButtonElement>(".levels button").forEach((b) =>
      b.addEventListener("click", () => {
        const r = parseRoute();
        const set = new Set(r.lv);
        const n = Number(b.dataset.lv);
        set.has(n) ? set.delete(n) : set.add(n);
        history.replaceState(null, "", searchHash(r.q ?? "", set));
        void render();
      }),
    );
  }
  const ds = selectedDialects();
  const input = $<HTMLInputElement>("#q");
  if (input.value !== q) input.value = q;
  app().querySelectorAll<HTMLButtonElement>(".dialects button").forEach((b) => b.setAttribute("aria-pressed", String(ds.has(Number(b.dataset.d)))));
  app().querySelectorAll<HTMLButtonElement>(".levels button").forEach((b) => b.setAttribute("aria-pressed", String(lv.has(Number(b.dataset.lv)))));

  const status = $("#status");
  const list = $("#results");
  const scope = ds.size ? [...ds].sort().map(dialectName).join("、") : "各腔";
  if (!q.trim()) {
    status.textContent = `${idx.year} 年度客語能力認證詞彙・${idx.concepts.length} 個詞義、${idx.words.length} 個詞・目前範圍：${scope}`;
    list.innerHTML = "";
    return;
  }
  const { hits, total } = search(items, q, lv, ds);
  status.textContent = total ? `${total} 筆（${scope}）${total > hits.length ? `，顯示前 ${hits.length} 筆` : ""}` : `查無結果（${scope}）`;
  list.innerHTML = hits
    .map(({ word: w, via }) => {
      const [level, , , gloss] = idx.concepts[w[2]]!;
      const rd = mainReadings(w)
        .filter(([d]) => ds.size === 0 || ds.has(d))
        .map(([d, p]) => `<span class="rd"><span class="dn">${esc(dialectName(d))}</span>${esc(p)}</span>`)
        .join("");
      const tag = via === "variant" ? `<span class="via">其他說法符合</span>` : "";
      return `<li><a href="#/w/${w[0]}">
        <span class="hw">${esc(w[1])}</span>${levelBadge(level)}
        <span class="rds">${rd}</span>
        <span class="gl">${tag}${esc(gloss)}</span></a></li>`;
    })
    .join("");
}

// ------------------------------------------------------------ entry page

/** Readings of one dialect entry: main line plus synonyms and local varieties. */
function dialectRows(e: DetailEntry, wordHanzi: string): string {
  const [d, forms] = e;
  const main = forms.find((f) => !f[2] && !f[3]);
  const showHanzi = (f: SiteForm) => f[0] !== wordHanzi;
  const formHtml = (f: SiteForm) =>
    `<span class="form${f[3] ? " syn" : ""}">${showHanzi(f) || f[3] ? `<span class="fh">${esc(f[0])}</span> ` : ""}<span class="fp">${esc(f[1])}</span></span>`;
  const synonyms = forms.filter((f) => !f[2] && f[3]);
  const varieties = new Map<string, SiteForm[]>();
  for (const f of forms) if (f[2]) (varieties.get(f[2]) ?? varieties.set(f[2], []).get(f[2])!).push(f);
  const sub = [
    ...(synonyms.length ? [`<div class="sub">${synonyms.map(formHtml).join(`<span class="sep">・</span>`)}</div>`] : []),
    ...[...varieties].map(([v, fs]) => `<div class="sub">${varietyTag(v)}${fs.map(formHtml).join(`<span class="sep">・</span>`)}</div>`),
  ];
  return `<li><span class="dn">${esc(dialectName(d))}</span><div class="rdcol">
    <div class="mainrd">${main && showHanzi(main) ? `<span class="fh">${esc(main[0])}</span> ` : ""}<span class="fp">${esc(main?.[1] ?? e[6][1])}</span></div>
    ${sub.join("")}</div></li>`;
}

async function renderEntry(id: number) {
  const w = wordsById.get(id);
  if (!w) {
    app().innerHTML = `<p class="status">找不到詞條 ${esc(String(id))}。<a href="#/">回到搜尋</a></p>`;
    return;
  }
  const ci = w[2];
  const [level, code, cat] = idx.concepts[ci]!;
  app().innerHTML = `<p class="status">載入中…</p>`;
  const detail = await conceptDetail(ci);
  if (parseRoute().id !== id) return;
  const byDialect = new Map(detail.map((e) => [e[0], e]));
  const conceptWords = [w, ...(wordsByConcept.get(ci) ?? []).filter((x) => x !== w)];
  const dialectsOf = (x: IndexWord) => mainReadings(x).map(([d]) => d);

  // Gloss: one line when every dialect agrees.
  const glosses = [...new Set(detail.map((e) => e[2]))];
  const glossHtml =
    glosses.length <= 1
      ? `<p class="gloss">${esc(glosses[0] ?? "").replace(/\n/g, "<br>")}</p>`
      : `<ul class="per-dialect">${detail.map((e) => `<li><span class="dn">${esc(dialectName(e[0]))}</span><span>${esc(e[2])}</span></li>`).join("")}</ul>`;

  const pos = [...new Set(dialectsOf(w).flatMap((d) => byDialect.get(d)?.[4] ?? []))];

  const groups = conceptWords
    .map((x, i) => {
      const rows = dialectsOf(x)
        .map((d) => byDialect.get(d))
        .filter((e): e is DetailEntry => !!e)
        .map((e) => dialectRows(e, x[1]))
        .join("");
      const head = conceptWords.length > 1 ? `<h3>${i === 0 ? esc(x[1]) : `<a href="#/w/${x[0]}">${esc(x[1])}</a>`}</h3>` : "";
      return `<div class="word-group${i === 0 ? " current" : ""}">${head}<ul class="readings">${rows}</ul></div>`;
    })
    .join("");

  // Examples: one tab per dialect that has any.
  const withExamples = detail.filter((e) => e[3].length);
  const ds = selectedDialects();
  const firstTab = withExamples.find((e) => ds.has(e[0]) && dialectsOf(w).includes(e[0])) ?? withExamples.find((e) => dialectsOf(w).includes(e[0])) ?? withExamples[0];
  const examplesHtml = withExamples.length
    ? `<section><h2>例句</h2>
        <div class="tabs" role="tablist">${withExamples
          .map((e) => `<button type="button" role="tab" data-tab="${e[0]}" aria-selected="${e === firstTab}">${esc(dialectName(e[0]))}</button>`)
          .join("")}</div>
        ${withExamples
          .map(
            (e) => `<ol class="examples" data-panel="${e[0]}"${e === firstTab ? "" : " hidden"}>${e[3]
              .map(([t, tr, tag]) => `<li><p class="ex">${esc(t)}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</p>${tr ? `<p class="tr">${esc(tr)}</p>` : ""}</li>`)
              .join("")}</ol>`,
          )
          .join("")}
      </section>`
    : "";

  const notes = detail.filter((e) => e[5]);
  const notesHtml = notes.length
    ? `<section><h2>備註</h2><ul class="per-dialect">${notes.map((e) => `<li><span class="dn">${esc(dialectName(e[0]))}</span><span>${esc(e[5])}</span></li>`).join("")}</ul></section>`
    : "";

  const files = detail
    .map((e) => {
      const src = idx.sources.find(([d, l]) => d === e[0] && l === level);
      return `<li><span class="dn">${esc(dialectName(e[0]))}</span><span>${esc(src?.[2] ?? "")}<br><span class="raw">原文：${esc(e[6][0])}　${esc(e[6][1])}</span></span></li>`;
    })
    .join("");

  document.title = `${w[1]}・植碘 ciidien`;
  app().innerHTML = `
    <article class="entry">
      <a class="back" href="#/" data-back>← 返回</a>
      <header>
        <h1>${esc(w[1])}</h1>
        <p class="meta">${levelBadge(level)}
          ${cat >= 0 ? `<span class="badge">${esc(categoryName(idx.categories[cat] ?? ""))}</span>` : ""}
          ${pos.map((p) => `<span class="badge pos">${esc(p)}</span>`).join("")}</p>
      </header>
      <section><h2>華語詞義</h2>${glossHtml}</section>
      <section><h2>各腔對照</h2>${groups}</section>
      ${examplesHtml}
      ${notesHtml}
      <details class="source">
        <summary>資料來源</summary>
        <p>${idx.year} 年度客語能力認證詞彙・${esc(idx.levels[level] ?? "")}・編號 ${esc(code)}</p>
        <ul class="per-dialect">${files}</ul>
        <p>原始檔案：<a href="${DOWNLOAD_PAGE}" rel="noopener">哈客網路學院 下載專區</a></p>
        <p class="id">ID：${id}</p>
      </details>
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
  window.scrollTo(0, 0);
}

// ------------------------------------------------------------ about page

function renderAbout() {
  document.title = "關於・植碘 ciidien";
  app().innerHTML = `
    <article class="about">
      <h1>關於</h1>
      <p>本站整理客家委員會公布的「客語能力認證基本詞彙」，提供四縣、海陸、大埔、饒平、詔安各腔的詞彙查詢與對照。目前收錄 ${idx.year} 年度版本。</p>
      <p>同一詞義（同級別、同編號）在各腔用同樣漢字書寫時合併為一個詞，各腔的讀音與編號都保留。</p>
      <h2>標示說明</h2>
      <dl>
        <dt>又</dt><dd>同義的其他說法</dd>
        <dt>六堆</dt><dd>南四縣：四縣腔南部六堆地區的用字及讀音</dd>
        <dt>美濃</dt><dd>四縣腔美濃地區的用語及讀音</dd>
        <dt>卓蘭・桃園</dt><dd>饒平腔苗栗卓蘭、桃園地區的用字及讀音（基準為新竹）</dd>
        <dt>a/b</dt><dd>同一詞彙各地不同的讀音</dd>
      </dl>
      <h2>資料來源與授權</h2>
      <p class="attribution">客家委員會　${idx.year} 年度客語能力認證基本詞彙<br>
      此開放資料依政府資料開放授權條款（Open Government Data License）進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。<br>
      政府資料開放授權條款：<a href="https://data.gov.tw/license">https://data.gov.tw/license</a></p>
      <p>資料集：<a href="https://data.gov.tw/dataset/176002">客家委員會各年度認證教材詞彙及音檔</a>；原始檔案下載：<a href="${DOWNLOAD_PAGE}">哈客網路學院</a>。</p>
      <p>本站資料經程式整理（拆分欄位、解析標示符號、配對例句與翻譯、跨腔合併），內容可能與原始檔案有出入，亦不代表客家委員會立場。請以原始檔案為準。</p>
      <p>資料建置日期：${esc(idx.built)}</p>
    </article>`;
}

// ------------------------------------------------------------ boot

async function boot() {
  try {
    idx = await fetch("data/index.json").then((r) => r.json());
  } catch {
    app().innerHTML = `<p class="status">資料載入失敗，請重新整理。</p>`;
    return;
  }
  for (const w of idx.words) {
    wordsById.set(w[0], w);
    (wordsByConcept.get(w[2]) ?? wordsByConcept.set(w[2], []).get(w[2])!).push(w);
  }
  items = buildIndex(idx);
  window.addEventListener("hashchange", () => void render());
  await render();
}

void boot();
