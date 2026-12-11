/**
 * Readings as the reader wants them, on every page: tones as 調型 marks (as written) or as 調值
 * numbers raised after the syllable, and optionally the 連讀變調 (→ the new tone). The choice is kept
 * in the browser; every reading is a `.fp` span carrying its text, dialect and variety, so a new
 * choice redraws them in place.
 */
import { pushTo } from "../src/collections.ts";
import { DIALECTS, VARIETIES, type DialectId } from "../src/model.ts";
import { pieces, sandhiOfPieces, sandhiPlaces, toneOf, toneSystem, type Piece, type ToneSystem } from "../src/phonology.ts";
import { BASE, esc, ROUTE_CHANGE } from "./html.ts";

const STORE = "ciidien.tones";

interface ToneDisplay {
  /** show 調值 (numbers) instead of 調型 (marks) */
  values: boolean;
  /** show 連讀變調 (→ the new tone) */
  sandhi: boolean;
}

let display: ToneDisplay = load();

function load(): ToneDisplay {
  try {
    const x = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<ToneDisplay>;
    return { values: x.values === true, sandhi: x.sandhi === true };
  } catch {
    return { values: false, sandhi: false };
  }
}

/** A 調值 as the book writes it: underlined for the short 入聲 of 大埔 and 詔安. */
export const toneValueHtml = (sys: ToneSystem, value: string, checked: boolean) => (sys.underline && checked ? `<u>${value}</u>` : value);

/** Printing: the readings without 連讀變調, whatever the choice (plainForPrint). */
let printing = false;
const sandhiShown = () => display.sandhi && !printing;

/** While printing, every reading without 連讀變調 (the paper gives the 本調); after, as chosen. */
export function plainForPrint(on: boolean) {
  if (printing === on) return;
  printing = on;
  if (display.sandhi) refreshPinyin();
}

/** The mark of a 調值 in the system; "" = none: 55 and 5, and a value only 連讀變調 gives (饒平 33), which is no tone of the system. */
export const markOf = (sys: ToneSystem, value: string, checked: boolean): string =>
  sys.tones.find((x) => x.value === value && x.checked === checked)?.mark ?? "";

/** v, or vd for a checked syllable (入聲), as the book writes the tones. */
export const rhyme = (checked: boolean) => (checked ? "vd" : "v");

/** A tone of the system, not a 調值 only 連讀變調 gives (饒平 33). */
export const isTone = (sys: ToneSystem, value: string, checked: boolean) => sys.tones.some((x) => x.value === value && x.checked === checked);

/**
 * A tone as the book writes it, mark (after v or vd) and 調值, 「vˊ 24」: how 音韻 names the tones, the
 * 調類 grey beside it. A 調值 no tone of the system has, the number alone (饒平 33).
 */
export const toneHtml = (sys: ToneSystem, value: string, checked: boolean) =>
  `<span class="tone">${isTone(sys, value, checked) ? `${rhyme(checked)}${esc(markOf(sys, value, checked))} ` : ""}${toneValueHtml(sys, value, checked)}</span>`;

/** The tag of places (卓蘭・平鎮) reading alike, with where they are. */
function placeTag(dialect: DialectId, names: string[]): string {
  const regions = names.map((n) => VARIETIES[dialect]?.find((v) => v.name === n)?.region ?? n);
  return `<span class="variety" title="${esc(`${DIALECTS.find((d) => d.id === dialect)!.name}腔${regions.join("、")}地區`)}">${esc(names.join("・"))}</span>`;
}

/**
 * A reading's HTML (no wrapper) in dialect `dialect`, variety `variety` ("" = the base), its
 * syllables `dim` (by number) greyed. Of several places (「卓蘭、平鎮」) whose 連讀變調 differs, the
 * reading of each after its tag (`split`): the tag of them all before the reading is then hidden
 * (style.css).
 */
function pinyinInner(p: string, dialect: DialectId, variety: string, dim: number[] = []): { html: string; split: boolean } {
  const whole = (html: string) => ({ html, split: false });
  if (!display.values && !sandhiShown() && !dim.length) return whole(esc(p));
  const ps = pieces(p);
  const places = sandhiShown() ? sandhiPlaces(dialect, variety) : [];
  if (places.length < 2) return whole(readingIn(ps, dialect, places[0] ?? variety, dim));
  const said = new Map<string, string[]>();
  for (const v of places) pushTo(said, readingIn(ps, dialect, v, dim), v);
  if (said.size === 1) return whole([...said.keys()][0]!);
  return { html: [...said].map(([html, vs]) => `<span class="pl">${placeTag(dialect, vs)}${html}</span>`).join(" "), split: true };
}

/** A reading's pieces as one place reads them, its syllables `dim` (by number) greyed. */
function readingIn(ps: Piece[], dialect: DialectId, variety: string, dim: number[] = []): string {
  const sys = toneSystem(dialect, variety);
  const changed = sandhiShown() ? sandhiOfPieces(dialect, variety, ps) : [];
  let n = -1;
  return ps
    .map(({ text, syllable: s }, i) => {
      if (s) n++;
      const tone = s && toneOf(sys, s);
      const html = (() => {
        if (!s || !tone || !(display.values || sandhiShown())) return esc(text);
        const short = (v: string) => toneValueHtml(sys, v, s.checked);
        const to = changed[i];
        if (display.values) return `${esc(s.letters)}<sup class="tv">${short(tone.value)}${to ? `<span class="sd">→${short(to)}</span>` : ""}</sup>`;
        if (!to) return esc(text);
        const m = markOf(sys, to, s.checked) || to;
        return `${esc(text)}<sup class="sd${/\d/.test(m) ? " num" : ""}">→${esc(m)}</sup>`;
      })();
      return s && dim.includes(n) ? `<span class="rep">${html}</span>` : html;
    })
    .join("");
}

/** A reading in a `.fp` span that follows the display choice, its syllables `dim` (by number) greyed. */
export function pinyinSpan(p: string, dialect: DialectId, variety = "", cls = "fp", dim: number[] = []): string {
  const { html, split } = pinyinInner(p, dialect, variety, dim);
  return `<span class="${cls}${split ? " split" : ""}" data-p="${esc(p)}" data-dl="${dialect}"${variety ? ` data-v="${esc(variety)}"` : ""}${
    dim.length ? ` data-dim="${dim.join(",")}"` : ""
  }>${html}</span>`;
}

/**
 * A syllable over its hanzi (the printed ruby), as the display choice has it: its tone after the letters apart
 * (.tm, of no width in print: the hanzi under it stands under its letters).
 */
function rubyInner(p: string, dialect: DialectId, variety: string): string {
  const sys = toneSystem(dialect, variety);
  return pieces(p)
    .map(({ text, syllable: s }) => {
      if (!s) return esc(text);
      const tone = toneOf(sys, s);
      const t = display.values && tone ? `<sup class="tv">${toneValueHtml(sys, tone.value, s.checked)}</sup>` : esc(s.mark);
      return t ? `${esc(s.letters)}<span class="tm">${t}</span>` : esc(s.letters);
    })
    .join("");
}

/** A syllable for a ruby's <rt> (rubyInner), redrawn on a new choice like the readings. */
export const rubySyllable = (p: string, dialect: DialectId, variety = "") =>
  `<span class="rs" data-p="${esc(p)}" data-dl="${dialect}"${variety ? ` data-v="${esc(variety)}"` : ""}>${rubyInner(p, dialect, variety)}</span>`;

/** Redraw every reading (after a new choice). */
function refreshPinyin() {
  document.querySelectorAll<HTMLElement>("[data-p][data-dl]").forEach((x) => {
    if (x.classList.contains("rs")) {
      x.innerHTML = rubyInner(x.dataset.p!, x.dataset.dl as DialectId, x.dataset.v ?? "");
      return;
    }
    const dim = x.dataset.dim ? x.dataset.dim.split(",").map(Number) : [];
    const { html, split } = pinyinInner(x.dataset.p!, x.dataset.dl as DialectId, x.dataset.v ?? "", dim);
    x.innerHTML = html;
    x.classList.toggle("split", split);
  });
}

/** The choices of the 聲調 menu, 調型｜調值 and 本調｜變調; on the 設定 page too. */
export const TONE_CHOICES = `<p class="filter-label">標示</p>
  <nav class="levels" aria-label="聲調標示"><button type="button" data-tone="marks" title="以調型符號標示（ˊ ˇ ˋ ^ +），同原資料">調型 ˊ</button><button type="button" data-tone="values" title="以調值數字標示，寫在音節右上">調值 ²⁴</button></nav>
  <p class="filter-label">連讀變調</p>
  <nav class="levels" aria-label="連讀變調"><button type="button" data-tone="plain" title="只標本調">本調</button><button type="button" data-tone="sandhi" title="依客語變調規則標出前字變調">變調 →</button></nav>`;

/** The 聲調 menu: its choices, and a link to 音韻. */
const PANEL = `${TONE_CHOICES}
  <p class="tone-more"><a href="${BASE}phonology/tones">各腔聲調與變調規則</a></p>`;

/** The buttons of the choices (the menus', the 設定 page's) and the menus' labels, as chosen. */
export function syncControls() {
  const pressed: Record<string, boolean> = { marks: !display.values, values: display.values, plain: !display.sandhi, sandhi: display.sandhi };
  document.querySelectorAll<HTMLButtonElement>("[data-tone]").forEach((b) => b.setAttribute("aria-pressed", String(pressed[b.dataset.tone!])));
  // Where room is short (phones) only a glyph of the choice shows: ˊ or ²⁴, → for 變調.
  const html = `<span class="tt-long">${display.values ? "調值" : "調型"}${display.sandhi ? "・變調" : ""}</span><span class="tt-short" aria-hidden="true">${
    display.values ? "²⁴" : "ˊ"
  }${display.sandhi ? "→" : ""}</span>`;
  document.querySelectorAll<HTMLButtonElement>(".tone-toggle").forEach((toggle) => {
    toggle.innerHTML = html;
    toggle.title = `讀音標示：${display.values ? "調值" : "調型"}${display.sandhi ? "，標出連讀變調" : ""}`;
    toggle.classList.toggle("active", display.values || display.sandhi);
  });
}

/**
 * The 聲調 menus: beside the search box, and in the header for the pages without one (style.css
 * shows one or the other). Each opens from its button, closes on Escape, a click elsewhere or
 * another page; a choice, there or on the 設定 page, redraws every reading.
 */
export function setupToneControls() {
  document.querySelectorAll<HTMLElement>(".tonebox").forEach(setupBox);
  syncControls();
  // A choice, in a menu or on the 設定 page.
  document.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-tone]");
    if (!b) return;
    const k = b.dataset.tone;
    display = k === "marks" || k === "values" ? { ...display, values: k === "values" } : { ...display, sandhi: k === "sandhi" };
    try {
      localStorage.setItem(STORE, JSON.stringify(display));
    } catch {
      // private mode: the choice lasts for the page
    }
    syncControls();
    refreshPinyin();
  });
}

function setupBox(box: HTMLElement) {
  const toggle = box.querySelector<HTMLButtonElement>(".tone-toggle")!;
  const panel = box.querySelector<HTMLElement>(".tonepanel")!;
  panel.innerHTML = PANEL;
  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("click", (ev) => {
    if (!box.contains(ev.target as Node)) setOpen(false);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
  window.addEventListener(ROUTE_CHANGE, () => setOpen(false));
}
