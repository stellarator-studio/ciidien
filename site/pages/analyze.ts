/** 文章分析 (/analyze): Hakka text split into the certified words, each marked with its level; hanzi the lists have since changed, and characters that stand for a hanzi (造字, 相容漢字, 注音符號), can be written as now. */
import { fixesIn } from "../../src/char-fixes.ts";
import { getOr } from "../../src/collections.ts";
import { codePoint } from "../../src/errata.ts";
import { analyze, tokenAt, type Token } from "../analyze.ts";
import {
  charFixes,
  glossOf,
  hanziChanges,
  idx,
  levelName,
  levelShort,
  levelsIn,
  lexiconFor,
  RELATED_NAME,
  RELATED_TITLE,
  relatedHeads,
  relatedWords,
  SUPPLEMENT_NAME,
  SUPPLEMENT_TITLE,
  UNLEVELED_TITLE,
  wordsById,
} from "../data.ts";
import { BASE, esc } from "../html.ts";
import { oldWritings, presentWritings, rewritten, type OldWriting } from "../modernize.ts";
import { selectedDialects, togglePlace } from "../prefs.ts";
import { searchHref } from "../route.ts";
import { SUPPLEMENT, UNLEVELED } from "../search.ts";
import { charHref } from "../sounds.ts";
import { $, app, dialectButtons, levelBadge, levelChip, levelClass, ownWordTags, readingsHtml } from "../ui.ts";
import { showView } from "../views.ts";

const ANALYZE_STORE = "ciidien.analyze";

/** Sentences from the 115 四縣 examples (alternatives in parentheses left out), for the 範例 button. */
const SAMPLE_TEXT = "先生開个藥仔，愛記得照時間食。在這企等等，𠊎等下來載你。佢還細時節識分狗仔咬著，故所當驚狗仔。外背當涼，做得去禾埕坐尞。";

/** Removes the listeners the analysis page put on `document` when it is drawn again. */
let analyzeListeners: AbortController | undefined;

/** Every level, then the words without one, then the site's own words. */
const levelOrder = () => [...idx.levels.map((_, l) => l), UNLEVELED, SUPPLEMENT];

const presentOf = (t: Token) => presentWritings(t, hanziChanges(), (id) => wordsById.get(id)?.[1]);

/** Code points of the characters in a text that stand for a hanzi: many look like another, or like nothing. */
const fixCodes = (text: string) => [...new Set([...fixesIn(text, charFixes()).keys()].map((i) => codePoint(String.fromCodePoint(text.codePointAt(i)!))))].map((c) => `<code>${c}</code>`).join(" ");

/** The text again, each word marked with its level; drawn under the transparent-background textarea. */
function backdropHtml(tokens: Token[], cur: number, olds: OldWriting[]): string {
  const oldAt = new Set(olds.flatMap((o) => o.at.map(([start]) => start)));
  const html = tokens
    .map((t, i) => {
      if (t.kind === "text") return esc(t.text);
      const cls = `${t.kind === "word" ? levelClass(t.level) : "unk"}${oldAt.has(t.start) ? " old" : ""}`;
      return `<mark class="${cls}${i === cur ? " cur" : ""}" data-i="${i}">${esc(t.text)}</mark>`;
    })
    .join("");
  // A trailing line break needs something after it to take up its line.
  return `${html}​`;
}

/** The word under the caret: every word written that way, with level, readings and gloss. */
function tokenCard(t: Token | undefined, ds: Set<number>): string {
  if (!t) return `<p class="hint">點文中的詞，這裡會顯示它的級別、讀音和詞義。</p>`;
  if (t.kind === "text") return "";
  const fix = t.fixed === undefined ? "" : `<p class="fixed">${fixCodes(t.text)} 是造字、相容漢字或注音符號，應作「${esc(t.fixed)}」。</p>`;
  const text = t.fixed ?? t.text;
  if (t.kind === "unknown") {
    const now = presentOf(t).filter((h) => h !== t.fixed);
    if (now.length)
      return `${fix}<p><span class="hw">${esc(text)}</span><span class="badge old">舊用字</span>現在的詞表寫作${now.map((h) => `「<a href="${charHref(h)}">${esc(h)}</a>」`).join("或")}。</p>`;
    return `${fix}<p><span class="hw">${esc(text)}</span><span class="badge unk">未收錄</span>這個字不在認證詞彙裡（也不屬於任何詞）。<a href="${searchHref(text, new Set())}">搜尋含「${esc(text)}」的詞</a></p>`;
  }
  const words = t.words
    .map((lw) => {
      const w = wordsById.get(lw.id);
      if (!w) return `<div class="cand"><a class="hw" href="${BASE}w/${lw.id}">${esc(lw.hanzi)}</a>${ownWordTags(lw.id) ?? ""}</div>`;
      const levels = levelsIn(w, ds);
      const tags = levels.length ? levels.map(levelBadge).join("") : levelChip(UNLEVELED);
      const rd = readingsHtml(w, ds);
      const old = lw.old ? `<span class="via" title="以前的詞表寫作「${esc(lw.hanzi)}」">舊用字「${esc(lw.hanzi)}」</span>` : "";
      return `<div class="cand"><a class="hw" href="${BASE}w/${w[0]}">${esc(w[1])}</a>${tags}${old}
        ${rd ? `<span class="rds">${rd}</span>` : ""}<span class="gl">${esc(glossOf(w))}</span></div>`;
    })
    .join("");
  return fix + words;
}

/**
 * The earlier writings in the text, each with a button for what is written now (several to choose from
 * when the lists changed it differently by word), and one for all that have only one; `changed`: places
 * just written anew, which can be undone.
 */
function oldWritingsHtml(olds: OldWriting[], changed: number): string {
  const places = (os: OldWriting[]) => os.reduce((n, o) => n + o.at.length, 0);
  const undo = changed ? `<p>已改 ${changed} 處。<button type="button" data-old="undo">復原</button></p>` : "";
  if (!olds.length) return undo;
  const sure = olds.filter((o) => o.now.length === 1);
  const items = olds.map(
    (o, i) =>
      `<li>${esc(o.text)}${o.fix ? fixCodes(o.text) : ""}<span class="arrow">→</span>${o.now.map((h, k) => `<button type="button" data-old="${i}" data-k="${k}" title="把「${esc(o.text)}」改成「${esc(h)}」">${esc(h)}</button>`).join("")}${
        o.at.length > 1 ? `<span class="n">×${o.at.length}</span>` : ""
      }</li>`,
  );
  const [fixes, changes] = [olds.filter((o) => o.fix), olds.filter((o) => !o.fix)];
  const said = [
    ...(changes.length ? [`<b>舊用字</b> ${places(changes)} 處，${idx.year} 年度詞表改了寫法。`] : []),
    ...(fixes.length ? [`<b>造字、相容漢字或注音符號</b> ${places(fixes)} 處，應改用一般的漢字。`] : []),
  ].join("");
  return `${undo}<p>${said}點現在的寫法就改。${
    sure.length ? `<button type="button" data-old="all">${sure.length === olds.length ? "全部改" : `改只有一種寫法的 ${places(sure)} 處`}</button>` : ""
  }</p><ul>${items.join("")}</ul>`;
}

/** Share of the Han characters, rounded. */
const pct = (n: number, total: number) => `${Math.round((n / total) * 100)}%`;

/** Counts by level and the words of each level, in order of first appearance. */
function summaryHtml(tokens: Token[]): string {
  const groups = new Map<number, Map<string, { text: string; ids: number[]; old: boolean; n: number }>>(levelOrder().map((l) => [l, new Map()]));
  const unknown = new Map<string, number>();
  const chars = new Map<number, number>();
  let total = 0;
  for (const t of tokens) {
    if (t.kind === "text") continue;
    const read = t.fixed ?? t.text;
    const len = [...read].length;
    total += len;
    if (t.kind === "unknown") {
      unknown.set(read, (unknown.get(read) ?? 0) + 1);
      continue;
    }
    chars.set(t.level, (chars.get(t.level) ?? 0) + len);
    // A pattern (越…越…) is listed under its own name and counted once per occurrence.
    if (t.part !== undefined && t.part > 0) continue;
    const text = t.part !== undefined ? t.words[0]!.hanzi : read;
    const ids = t.words.map((w) => w.id);
    getOr(groups.get(t.level)!, `${text}|${ids.join(",")}`, () => ({ text, ids, old: t.words.every((w) => w.old), n: 0 })).n++;
  }
  if (!total) return "";
  const certifiedChars = idx.levels.reduce((a, _, l) => a + (chars.get(l) ?? 0), 0);
  const unknownChars = [...unknown.values()].reduce((a, b) => a + b, 0);
  const top = Math.max(-1, ...idx.levels.map((_, l) => l).filter((l) => groups.get(l)!.size));
  const topWords = top >= 0 ? [...groups.get(top)!.values()].map((x) => `「${esc(x.text)}」`).join("") : "";
  const supplement = chars.get(SUPPLEMENT) ?? 0;
  // The site's own words and related words of no list share a group: named for what is in it.
  const own = [...groups.get(SUPPLEMENT)!.values()];
  const ownName = [
    ...(own.some((x) => !relatedWords.has(x.ids[0]!)) ? [SUPPLEMENT_NAME] : []),
    ...(own.some((x) => relatedWords.has(x.ids[0]!)) ? [RELATED_NAME] : []),
  ].join("・");
  const head = `<p class="stats">共 ${total} 字：認證詞彙 ${pct(certifiedChars, total)}・其他說法 ${pct(chars.get(UNLEVELED) ?? 0, total)}${
    supplement ? `・${ownName} ${pct(supplement, total)}` : ""
  }・未收錄 ${pct(unknownChars, total)}${
    top >= 0 ? `<br>最高級別：${levelBadge(top)}${topWords}` : ""
  }</p>`;
  const sections = levelOrder()
    .filter((l) => groups.get(l)!.size)
    .map((l) => {
      const items = [...groups.get(l)!.values()].map(({ text, ids, old, n }) => {
        const count = n > 1 ? `<span class="n">×${n}</span>` : "";
        if (l === SUPPLEMENT) {
          const related = relatedWords.has(ids[0]!) ? `<span class="gl">${relatedHeads(ids[0]!).map((w) => `「${esc(w[1])}」`).join("")}的${RELATED_NAME}</span>` : "";
          return `<li><a class="hw" href="${BASE}w/${ids[0]}" title="${esc(related ? RELATED_TITLE : SUPPLEMENT_TITLE)}">${esc(text)}</a>${count}${related}</li>`;
        }
        const words = ids.map((id) => wordsById.get(id)!);
        const more = words.length > 1 ? words.slice(1).map((w, k) => `<a class="alt" href="${BASE}w/${w[0]}" title="${esc(glossOf(w))}">${k + 2}</a>`).join("") : "";
        const gloss = [...new Set(words.map(glossOf))].join("／");
        const now = old ? `<span class="now" title="舊用字">（今作「${esc(words[0]![1])}」）</span>` : "";
        return `<li><a class="hw" href="${BASE}w/${words[0]![0]}" title="${esc(gloss)}">${esc(text)}</a>${now}${more}${count}<span class="gl">${esc(gloss)}</span></li>`;
      });
      return `<section class="lvgroup"><h2><span class="swatch ${levelClass(l)}"></span>${esc(l === SUPPLEMENT ? ownName : levelName(l))}<span class="count">${items.length} 詞</span></h2><ol class="vocab">${items.join("")}</ol></section>`;
    });
  if (unknown.size) {
    sections.push(`<section class="lvgroup"><h2><span class="swatch unk"></span>未收錄的字<span class="count">${unknown.size} 字</span></h2>
      <p class="unknown-chars">${[...unknown]
        .map(([c, n]) => `<a href="${searchHref(c, new Set())}" title="搜尋含「${esc(c)}」的詞">${esc(c)}</a>${n > 1 ? `<span class="n">×${n}</span>` : ""}`)
        .join("")}</p></section>`);
  }
  return head + sections.join("");
}

export function renderAnalyze() {
  document.title = "文章分析｜植碘 ciidien";
  const legendButton = (l: number) =>
    `<button type="button" data-focus="${l}" title="${esc(l === UNLEVELED ? UNLEVELED_TITLE : l === SUPPLEMENT ? `${SUPPLEMENT_TITLE}；詞義說明裡提到的${RELATED_NAME}也用這個顏色` : idx.levels[l]!)}"><span class="swatch ${levelClass(l)}"></span>${levelShort(l)}</button>`;
  // 基礎 to 高級 joined as one group (as the level rows elsewhere), 未分級 and 本站補充 beside it
  const levels = levelOrder();
  const certified = levels.filter((l) => l >= 0);
  const legend = `<div class="chip-group" role="group" aria-label="級別"><div class="cg-btns">${certified.map(legendButton).join("")}</div></div>${levels
    .filter((l) => l < 0)
    .map(legendButton)
    .join("")}`;
  app().innerHTML = `
    <article class="analyze">
      <h1>文章分析</h1>
      <p class="status">輸入或貼上客語漢字，依 ${idx.year} 年度認證詞彙斷詞，以顏色標示每個詞的級別；點文中的詞看詞義。以前的詞表用過、後來改掉的字（舊用字），和原始檔裡的造字、相容漢字、代替漢字的注音符號，都畫波浪線，可以改成現在的寫法。只算所選腔調的詞彙（不選＝各腔）。</p>
      ${dialectButtons()}
      <nav class="legend" aria-label="只標示一個級別">${legend}<button type="button" data-focus="unk" title="不在認證詞彙裡的字"><span class="swatch unk"></span>未收錄</button></nav>
      <div class="editor">
        <div class="backdrop" aria-hidden="true"></div>
        <textarea id="text" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="要分析的文字"
          placeholder="例如：先生開个藥仔，愛記得照時間食。"></textarea>
      </div>
      <p class="tools"><button type="button" data-act="sample">範例</button><button type="button" data-act="clear">清除</button></p>
      <div id="old" class="old-fix" aria-live="polite"></div>
      <div id="card" class="word-card" aria-live="polite"></div>
      <div id="summary"></div>
    </article>`;
  const ta = $<HTMLTextAreaElement>("#text");
  const editor = $(".analyze .editor");
  const backdrop = $(".analyze .backdrop");
  const card = $("#card");
  const summary = $("#summary");
  ta.value = localStorage.getItem(ANALYZE_STORE) ?? "";
  const old = $("#old");
  let tokens: Token[] = [];
  let olds: OldWriting[] = [];
  /** the text before earlier writings in it were changed, until it is typed in */
  let before: { text: string; places: number } | undefined;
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
    tokens = analyze(ta.value, lexiconFor(ds), charFixes());
    cur = -1;
    olds = oldWritings(tokens, hanziChanges(), (id) => wordsById.get(id)?.[1]);
    backdrop.innerHTML = backdropHtml(tokens, cur, olds);
    old.innerHTML = oldWritingsHtml(olds, before?.places ?? 0);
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

  const setText = (text: string) => {
    ta.value = text;
    update();
  };
  ta.addEventListener("input", () => {
    before = undefined;
    update();
  });
  old.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button[data-old]");
    if (!b) return;
    if (b.dataset.old === "undo") {
      const text = before!.text;
      before = undefined;
      return setText(text);
    }
    const changes =
      b.dataset.old === "all"
        ? olds.filter((o) => o.now.length === 1).map((o) => ({ at: o.at, now: o.now[0]! }))
        : [{ at: olds[Number(b.dataset.old)]!.at, now: olds[Number(b.dataset.old)]!.now[Number(b.dataset.k)]! }];
    // One 復原 for all changed since the text was last typed in.
    before = { text: before?.text ?? ta.value, places: (before?.places ?? 0) + changes.reduce((n, c) => n + c.at.length, 0) };
    setText(rewritten(ta.value, changes));
  });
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
      togglePlace(Number(b.dataset.d));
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
    before = undefined;
    setText(SAMPLE_TEXT);
  });
  app().querySelector<HTMLButtonElement>('[data-act="clear"]')!.addEventListener("click", () => {
    before = undefined;
    setText("");
    ta.focus();
  });
  pressDialects();
  update();
  void showView();
}
