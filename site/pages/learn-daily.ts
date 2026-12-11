/**
 * What the 學習 page and the home page (in 學習模式) share: an entry's ✓, learned entries shaded by how
 * lately they were learned, and 今日詞彙: every word of a place in the order to learn it today (the
 * due reviews, the new words of a level in 推薦學習順序, the rest), in pages of 5 to 50 words, each
 * with a ▶ reading them all through. The list is made once a day (site/learn-log.ts dailyOrder).
 */
import { idx, latestLists, publishedLevels, type YearListsData } from "../data.ts";
import { playAllButton, playChoicesButton } from "../audio.ts";
import { esc } from "../html.ts";
import { infoTip } from "../ui.ts";
import { categoryName } from "../../src/model.ts";
import {
  countOf,
  dailyList,
  dailyOrder,
  dailySize,
  dayKey,
  INTERVALS,
  isLearned,
  loadLog,
  saveDailyList,
  saveDailySize,
  DAILY_SIZES,
  type DailyList,
} from "../learn-log.ts";
import { entryKey, fillExamples, listHeads, listItems } from "./lists.ts";

/** 推薦學習順序: the units (the lists' categories, categoryName) in the order to learn them; within a unit, code order. */
export const LEARN_UNITS = [
  "代詞",
  "社會關係與行為",
  "數詞量詞",
  "特殊詞類",
  "居家生活",
  "生物",
  "自然與景觀",
  "人體與醫療",
  "心理活動與感覺",
  "外在活動與動作",
  "事物狀態與變化",
  "職業與經濟",
  "藝文與教育",
  "歲時祭儀、習俗與宗教",
  "抽象概念與形容",
  "時空與情狀副詞",
  "法律、政治與軍事",
  "通訊、建設與交通",
] as const;

/** The keys of the entries on the list of (d, v), by level (listHeads). */
export function keysByLevel(p: YearListsData, d: number, v: number): Map<number, string[]> {
  const out = new Map<number, string[]>(publishedLevels(p.year).map((l) => [l, []]));
  p.concepts.forEach(([l, code], ci) => {
    if (listHeads(p, ci, d, v).length) out.get(l)?.push(entryKey(p.year, l, code));
  });
  return out;
}

const CHECK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>`;

/** Under an entry's ▶: its ✓ with how often it was checked. */
export function checkButton(place: string, key: string): string {
  const n = countOf(loadLog(), place, key, "check");
  return `<button type="button" class="check${n ? " on" : ""}" title="打勾（${n} 次）" aria-label="打勾，已打 ${n} 次">${CHECK}<span class="n">${n || ""}</span></button>`;
}

/** Days after which a learned entry's shade is at its lightest. */
const FADE_DAYS = 30;

/**
 * The entries of each place's list in `root` (an element with data-learn-place, or inside one)
 * marked learned, shaded by how lately (--fresh: 1 today, down to 0.2 after FADE_DAYS).
 */
export function markLearned(root: ParentNode) {
  const log = loadLog();
  const now = Date.now();
  root.querySelectorAll<HTMLElement>("li[data-k]").forEach((li) => {
    const place = li.closest<HTMLElement>("[data-learn-place]")?.dataset.learnPlace;
    if (!place) return;
    const e = log[place]?.[li.dataset.k!];
    const learned = isLearned(e);
    li.classList.toggle("learned", learned);
    if (!learned) return li.style.removeProperty("--fresh");
    const days = (now - Math.max(...(e!.l ?? []), ...(e!.k ?? []))) / 86400000;
    li.style.setProperty("--fresh", Math.max(0.2, 1 - Math.max(0, days) / FADE_DAYS).toFixed(2));
  });
}

/** The entries of level `l` at (d, v), in 推薦學習順序 (LEARN_UNITS, code order within a unit). */
function unitKeys(p: YearListsData, l: number, d: number, v: number): string[] {
  const units = LEARN_UNITS as readonly string[];
  const at = (ci: number) => {
    const i = units.indexOf(categoryName(p.categories[p.concepts[ci]![2]] ?? ""));
    return i < 0 ? units.length : i;
  };
  return p.concepts
    .flatMap(([lv], ci) => (lv === l && listHeads(p, ci, d, v).length ? [ci] : []))
    .sort((a, b) => at(a) - at(b))
    .map((ci) => entryKey(p.year, l, p.concepts[ci]![1]));
}

/** A place's 今日詞彙: where, and the level its new words come from (undefined: as last chosen, else the first). */
export interface DailyPlace {
  d: number;
  v: number;
  place: string;
  level?: number;
}

/** Today's list at `x`: as made earlier today for the same level, else made now and kept. */
export function todayList(x: DailyPlace): DailyList {
  const now = Date.now();
  const day = dayKey(now);
  const old = dailyList(x.place);
  const level = x.level ?? old?.lv ?? 0;
  if (old && old.day === day && old.lv === level) return old;
  const p = latestLists();
  const all = [...keysByLevel(p, x.d, x.v).values()].flat();
  const list: DailyList = { day, lv: level, items: dailyOrder(loadLog()[x.place] ?? {}, all, unitKeys(p, level, x.d, x.v), now), pg: 0 };
  saveDailyList(x.place, list);
  return list;
}

const TAG = ["新詞", "複習", "已學"];

/** One page (`pg`, from 0) of today's list at `x`: its counts, the bar of pager and 全部播放 (kept in view), its words as on the 詞彙 tab (each tagged). */
function pageHtml(x: DailyPlace, list: DailyList, pg: number): string {
  const size = dailySize();
  const pages = Math.max(1, Math.ceil(list.items.length / size));
  const at = Math.min(Math.max(pg, 0), pages - 1);
  const items = list.items.slice(at * size, (at + 1) * size);
  const p = latestLists();
  const log = loadLog();
  const rows = new Map<string, string>();
  for (const l of new Set(items.map(([k]) => Number(k.split(":")[1])))) {
    const { items: got } = listItems(p, l, x.d, x.v, {
      pick: new Set(items.map(([k]) => k)),
      extra: (key) => `<span class="lrn">${checkButton(x.place, key)}</span>`,
      heard: (key) => countOf(log, x.place, key, "listen"),
    });
    for (const r of got) rows.set(r.key, r.html);
  }
  const list_ = items
    .filter(([k]) => rows.has(k))
    // 新詞 in its level's colour (as its badge)
    .map(([k, why]) => rows.get(k)!.replace(`<span class="gl">`, `<span class="gl"><span class="dtag t${why}${why ? "" : ` lv${k.split(":")[1]}`}">${TAG[why]}</span>`))
    .join("");
  const due = list.items.filter(([, w]) => w === 1).length;
  const fresh = list.items.filter(([, w]) => w === 0).length;
  const pager = () =>
    pages > 1
      ? `<nav class="dpager" aria-label="分頁"><button type="button" data-pg="${at - 1}"${at ? "" : " disabled"}>上一頁</button><span>第 ${at + 1} / ${pages} 頁</span><button type="button" data-pg="${at + 1}"${at < pages - 1 ? "" : " disabled"}>下一頁</button></nav>`
      : "";
  return `<div class="daily-head">
      <p class="status">到期複習 ${due}・${esc(idx.levels[list.lv] ?? "")}新詞 ${fresh}${list.items.length > due + fresh ? `・還不到複習的 ${list.items.length - due - fresh}` : ""}${infoTip(DAILY_NOTE, "今日詞彙的說明")}</p>
      <label class="daily-size">每頁 <select>${DAILY_SIZES.map((n) => `<option${n === size ? " selected" : ""}>${n}</option>`).join("")}</select> 個</label>
    </div>
    <div class="daily-bar"><div class="daily-bar-in">${pager()}<span class="daily-play"><span class="daily-all-slot"></span>${playChoicesButton()}</span></div></div>
    ${list_ ? `<ol class="wordlist daily-list">${list_}</ol>` : `<p class="status">沒有詞。</p>`}`;
}

/** How the list is made (an ⓘ by its counts): one paragraph, the details grey and small. */
const sub = (s: string) => `<span class="tip-sub">${s}</span>`;
const DAILY_NOTE = [
  `每天排一次：先排到期要複習的詞${sub("（過期越久越前面）")}，再排選定那一級還沒學過的詞${sub("（推薦學習順序）")}，最後是學過、還沒到期的詞。${sub("當天的順序固定，換級別時重排。")}`,
  `複習的間隔依學過的天數：第一次學過後隔 ${INTERVALS[0]} 天，之後 ${INTERVALS.slice(1).join("、")} 天。${sub("打過勾的日子算一次，只聽完的算半次。")}`,
  `「全部播放」依序播這一頁每個詞的讀音和例句。${sub("等於一個一個按 ▶，每個詞播完都算聽完一次。")}`,
  "學過的詞，編號的顏色越淡，表示越久沒學。",
].join("");

/**
 * Today's list at `x` drawn into `box` at page `pg` (undefined: the page last shown today): its
 * examples and ▶ filled, the ▶ of the page, the pager and page size working in place. `turned`, after
 * a page is turned (the 學習 page keeps its view).
 */
export function drawDaily(box: HTMLElement, x: DailyPlace, pg?: number, turned?: () => void) {
  const list = todayList(x);
  const at = pg ?? list.pg ?? 0;
  if (at !== list.pg) saveDailyList(x.place, { ...list, pg: at });
  box.innerHTML = pageHtml(x, list, at);
  markLearned(box);
  box.querySelectorAll<HTMLButtonElement>(".dpager button").forEach((b) =>
    b.addEventListener("click", () => {
      drawDaily(box, x, Number(b.dataset.pg), turned);
      // the list's top just under the bar
      const bar = box.querySelector<HTMLElement>(".daily-bar")!;
      const ol = box.querySelector<HTMLElement>(".daily-list");
      if (ol) window.scrollTo({ top: window.scrollY + ol.getBoundingClientRect().top - bar.offsetHeight - parseFloat(getComputedStyle(bar).top || "0"), behavior: "smooth" });
      turned?.();
    }),
  );
  box.querySelector<HTMLSelectElement>(".daily-size select")?.addEventListener("change", (ev) => {
    const size = Number((ev.target as HTMLSelectElement).value);
    // the page holding the first word shown
    const first = at * dailySize();
    saveDailySize(size);
    drawDaily(box, x, Math.floor(first / size), turned);
  });
  const ol = box.querySelector<HTMLElement>(".daily-list");
  if (!ol) return;
  box.dataset.seqRoot = "";
  void fillExamples(ol, x.d).then(() => {
    const slot = box.querySelector<HTMLElement>(".daily-all-slot");
    if (slot && ol.querySelector(".lplay button.play"))
      slot.innerHTML = playAllButton(".daily-list .lplay button.play", "全部播放：依序播這一頁每個詞的讀音和例句", "daily-all", "全部播放");
  });
}
