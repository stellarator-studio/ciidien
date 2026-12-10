/**
 * site/dist (after vite build) → a page file for every word and 單字 page, for search engines and
 * link previews:
 *
 *   w/<id>.html      a word's page (GitHub Pages serves it at w/<id>)
 *   c/<hanzi>.html   a 單字 page
 *   404.html         the site for every other address (GitHub Pages answers 404 with it)
 *   sitemap.xml      the home page, the words and the 單字
 *
 * Each page file is index.html with the page's title, description, canonical address and og:
 * tags, and a summary in #app (`data-ssg`): the word, its levels, gloss and each dialect's
 * reading; the hanzi and its readings. The site draws the whole page over it once loaded
 * (site/ui.ts loadForPage). The site's address is package.json homepage.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LEVEL_SHORT } from "../src/model.ts";
import { unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import type { ExtraWord, IndexWord, RelatedWord } from "../src/site-data.ts";
import { esc, linesHtml } from "../site/html.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const DIST = join(ROOT, "site/dist");
const DATA = join(ROOT, "site/public/data");

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { homepage: string };
const SITE = pkg.homepage.endsWith("/") ? pkg.homepage : `${pkg.homepage}/`;
const BASE = new URL(SITE).pathname;
const SITE_NAME = "植碘 ciidien";

const idx = unpackIndex(JSON.parse(readFileSync(join(DATA, "index.json"), "utf8")) as PackedIndex);
/** hanzi → [dialect, variety, reading, word IDs][] (site/sounds.ts) */
const chars = JSON.parse(readFileSync(join(DATA, "chars.json"), "utf8")) as Record<string, [number, number, string, number[]][]>;
// Without the tags this script adds, in case index.html already has them (run again without vite build).
const template = readFileSync(join(DIST, "index.html"), "utf8").replace(/\s*<(link rel="canonical"|meta property="og:)[^>]*>/g, "");

// ------------------------------------------------------------ the page file

interface Page {
  /** address within the site, without BASE: w/123, c/發, "" for the home page */
  path: string;
  title: string;
  description: string;
  /** summary in #app; none for the home page */
  body?: string;
}

/** Text for a meta description: one line, at most `max` characters. */
const oneLine = (s: string, max = 150) => {
  const t = s.replace(/\s+/g, " ").trim();
  return [...t].length > max ? `${[...t].slice(0, max - 1).join("")}…` : t;
};

function pageHtml(p: Page): string {
  const url = SITE + p.path.split("/").map(encodeURIComponent).join("/");
  const head = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="zh_TW" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${SITE}apple-touch-icon.png" />`,
  ].join("\n    ");
  let html = template.replace(/<meta name="description"[^>]*>\s*/, "").replace(/<title>[^<]*<\/title>/, head);
  if (p.body !== undefined) html = html.replace(/<main id="app">[\s\S]*?<\/main>/, `<main id="app" data-ssg>${p.body}</main>`);
  return html;
}

const files = new Map<string, string>();
const write = (file: string, html: string) => {
  const f = join(DIST, file);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, html);
  files.set(file, html);
};

// ------------------------------------------------------------ words

const dialectName = (d: number) => idx.dialects[d]?.name ?? "?";

/** First reading of each dialect, in dialect order (the main one for headword dialects). */
function readings(w: IndexWord): [number, string][] {
  const out = new Map<number, string>();
  for (const [d, p] of w[3]) if (!out.has(d)) out.set(d, p);
  return [...out].sort((a, b) => a[0] - b[0]);
}

/** Levels of a certified word: those of its own concept and of the concepts it is also a headword in. */
const levelsOf = (w: IndexWord) =>
  w[5].length ? [...new Set([w[2], ...(w[8] ?? []).map(([c]) => c)].map((ci) => idx.concepts[ci]![0]))].sort((a, b) => a - b) : [];

/** Links to the 單字 pages of the word's hanzi that have one, as the site's 單字 row (site/pages/entry.ts factsHtml). */
const charLinks = (hanzi: string) => {
  const cs = [...new Set([...hanzi])].filter((c) => chars[c]);
  return cs.length ? `<dl class="facts"><div><dt>單字</dt><dd>${cs.map((c) => `<a href="${BASE}c/${encodeURIComponent(c)}">${esc(c)}</a>`).join("")}</dd></div></dl>` : "";
};

/** A gloss as a sentence: many already end with 。. */
const sentence = (gloss: string) => gloss.trim().replace(/(?<![。！？])$/, "。");

const mentionGlosses = new Map(idx.mentionGlosses);

function wordPage(w: IndexWord): Page {
  const [id, hanzi, ci] = w;
  const gloss = mentionGlosses.get(id) ?? idx.concepts[ci]![3];
  const levels = levelsOf(w);
  const rs = readings(w);
  const levelText = levels.map((l) => idx.levels[l]).join("、");
  const description = oneLine(
    `客語「${hanzi}」，華語：${sentence(gloss)}${rs.map(([d, p]) => `${dialectName(d)} ${p}`).join("；")}${levelText ? `（客語能力認證${levelText}詞彙）` : ""}`,
  );
  const body = `
    <article class="entry">
      <header>
        <h1>${esc(hanzi)}</h1>
        ${levels.length ? `<p class="meta">${levels.map((l) => `<span class="badge lv${l}">${LEVEL_SHORT[l]}</span>`).join("")}</p>` : ""}
        ${charLinks(hanzi)}
      </header>
      <section><h2>華語詞義</h2><p>${linesHtml(gloss)}</p></section>
      <section><h2>各腔對照</h2><ul class="per-dialect">${rs
        .map(([d, p]) => `<li><span class="dn">${esc(dialectName(d))}</span><span>${esc(p)}</span></li>`)
        .join("")}</ul></section>
      <p class="id">ID：${id}</p>
    </article>`;
  return { path: `w/${id}`, title: `${hanzi}｜${SITE_NAME}`, description, body };
}

/** A word this site adds: its hanzi and dialects, no reading or gloss (site/pages/entry.ts renderExtraEntry). */
function extraPage([id, hanzi, ds]: ExtraWord): Page {
  const names = ds.map(dialectName).join("、");
  const description = oneLine(`客語「${hanzi}」（${names}）：認證詞彙表沒有收，例句用到的詞，本站補充。`);
  const body = `
    <article class="entry">
      <header><h1>${esc(hanzi)}</h1>${charLinks(hanzi)}</header>
      <p class="meta-note">不在認證詞彙表上，是本站依例句補充的詞（${esc(names)}）。</p>
      <p class="id">ID：${id}</p>
    </article>`;
  return { path: `w/${id}`, title: `${hanzi}｜${SITE_NAME}`, description, body };
}

/** A related word that is no word of the lists: whose related word it is, in which dialects (site/pages/entry.ts renderRelatedEntry). */
function relatedPage([id, hanzi]: RelatedWord): Page {
  const places = (idx.related ?? []).filter(([, , x]) => x === id);
  const names = [...new Set(places.map(([, d]) => d))].sort((a, b) => a - b).map(dialectName).join("、");
  const heads = [...new Set(places.flatMap(([ci, d]) => idx.words.filter((w) => w[2] === ci && w[5].includes(d)).map((w) => w[1])))];
  const of = heads.map((h) => `「${h}」`).join("");
  const description = oneLine(`客語「${hanzi}」（${names}）：${of}的相關詞，詞義說明裡提到的說法。`);
  const body = `
    <article class="entry">
      <header><h1>${esc(hanzi)}</h1>${charLinks(hanzi)}</header>
      <p class="meta-note">不在認證詞彙表上，是${esc(of)}詞義說明裡提到的相關說法（${esc(names)}）。</p>
      <p class="id">ID：${id}</p>
    </article>`;
  return { path: `w/${id}`, title: `${hanzi}｜${SITE_NAME}`, description, body };
}

// ------------------------------------------------------------ 單字

function charPage(c: string): Page {
  const byDialect = new Map<number, string[]>();
  for (const [d, , r] of chars[c]!) {
    const list = byDialect.get(d) ?? [];
    if (!list.includes(r)) list.push(r);
    byDialect.set(d, list);
  }
  const rows = [...byDialect].sort((a, b) => a[0] - b[0]);
  const description = oneLine(`客語「${c}」字的讀音：${rows.map(([d, rs]) => `${dialectName(d)} ${rs.join("、")}`).join("；")}。依客語能力認證詞彙整理。`);
  const body = `
    <article class="entry charpage">
      <header><h1 class="bigchar">${esc(c)}</h1></header>
      <ul class="per-dialect">${rows.map(([d, rs]) => `<li><span class="dn">${esc(dialectName(d))}</span><span>${rs.map(esc).join("、")}</span></li>`).join("")}</ul>
    </article>`;
  return { path: `c/${c}`, title: `${c}・單字｜${SITE_NAME}`, description, body };
}

// ------------------------------------------------------------ out

const pages: Page[] = [
  ...idx.words.map(wordPage),
  ...(idx.extraWords ?? []).map(extraPage),
  ...(idx.relatedWords ?? []).map(relatedPage),
  ...Object.keys(chars).map(charPage),
];
for (const p of pages) write(`${p.path}.html`, pageHtml(p));
// Every other address (詞表, 音韻 …, the search page with a query): the site, drawn from the address.
write("404.html", template);
// The home page with its canonical address and og: tags too.
const home: Page = { path: "", title: `${SITE_NAME}・客語認證詞彙查詢`, description: template.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "" };
writeFileSync(join(DIST, "index.html"), pageHtml(home));

const urls = [home, ...pages].map((p) => `  <url><loc>${esc(SITE + p.path.split("/").map(encodeURIComponent).join("/"))}</loc><lastmod>${idx.built}</lastmod></url>`);
writeFileSync(join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);

const bytes = [...files.values()].reduce((n, h) => n + Buffer.byteLength(h), 0);
console.log(`site/dist: ${pages.length} page files (${(bytes / 1024 / 1024).toFixed(1)} MB), 404.html, sitemap.xml (${urls.length} URLs)`);
