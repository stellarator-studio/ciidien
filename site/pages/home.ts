/**
 * The home page: the search page with nothing typed. In 學習模式, first the 今日詞彙 of the place
 * learnt (site/pages/learn-daily.ts); what the site is and how far to trust it, tips with searches
 * to try, the words seen lately and the words of the day.
 */
import type { IndexWord } from "../../src/site-data.ts";
import { dialectId, DOWNLOAD_PAGE, hanziOfId, idx, levelsIn, yearRange } from "../data.ts";
import { BASE, esc } from "../html.ts";
import { dailyList, learnMode, placeKey, savedPlace, saveLearnMode } from "../learn-log.ts";
import { drawDaily } from "./learn-daily.ts";
import { learnModeSwitch, placeName } from "./learn.ts";
import { clearRecent, DAILY_COUNTS, dailyCount, recentWords, saveDailyCount, saveTipsShown, tipsShown } from "../prefs.ts";
import { learnHref, searchHref } from "../route.ts";

/** Searches to try: what is typed, what it shows, and whether in the examples. */
const TRY: [string, string, boolean][] = [
  ["食飯", "漢字", false],
  ["fad seu", "拼音（免聲調）", false],
  ["肚子", "華語", false],
  ["緊…緊", "例句句型", true],
];

const TIPS = [
  "拼音不用打聲調，音節之間空一格：<code>fad seu</code>。",
  "例句的詞可以點：滑鼠停在詞上（手機點一下）浮出讀音、詞義和 ▶，再點一次開詞條。",
  `詞條頁的讀音、例句旁按 ▶ 聽客委會的錄音；四縣、饒平依地方各念一遍的例句，每個地方各有一個鈕。<a href="${BASE}settings">「設定」頁</a>和學習頁的書本按鈕裡可以放慢、重複播放，或每段之後停頓、跟著念。`,
  `<a href="${BASE}learn">「學習」頁</a>選一個腔調或地方，依級別一條條聽、打勾，記下學過的詞條。`,
  `頁首寫著「調型」或「調值」的按鈕（手機在底部搜尋框右邊的圓鈕裡）切換調型符號或調值數字，也可標出連讀變調；<a href="${BASE}settings">「設定」頁</a>也能改。`,
  "腔調、級別篩選會記住，搜尋結果和今日詞彙都照它挑；四縣、饒平還可以選地方（六堆、卓蘭…）。",
  "例句搜尋可以找句型，「…」代表中間的 1 到 12 個字，例如「緊…緊」。",
  "手機瀏覽器「加到主畫面」可以當 App 用，有新版時開啟就會自動更新。",
  `開過本站之後，沒有網路也能搜尋詞彙；要所有內容都能離線使用，先到<a href="${BASE}settings">「設定」頁</a>下載全部資料。`,
];

/**
 * How right each part is, as far as it was checked: samples of December 2026 (115's data) read by an
 * AI against the 華語 translations, not by a speaker; the recordings' cuts against the 客委會's own
 * per-word recordings, and by ear (.work/notes/audio.md).
 */
const ACCURACY: [string, string, string][] = [
  ["詞目、拼音、詞義、例句", "未逐條核對", `由程式從客委會原始檔轉錄，發現的原檔錯誤更正後列在<a href="${BASE}errata">勘誤表</a>`],
  ["例句斷詞", "約 97%", "抽 100 句，3 句把詞切錯（已修正同類的）；另有 6.5% 的字不在任何詞裡，標成灰色"],
  ["例句的詞連到哪個詞條", "同形詞約 97%", "抽 200 個有同形詞的詞（「落」有落下、幢、疊…），6 個連錯：3 個已修正同類的，3 個是該腔沒有意思相符的詞條；這種詞占例句用詞的 19%，其他的詞寫法只有一個詞條"],
  ["歷年詞條的承接、合併、分割", "約 99%", "編號或寫法變過的抽 160 筆，1 筆可疑（已修正）；編號和寫法都沒變的沒有抽查"],
  ["歷年用字", "約 99%", "約 900 筆全部和歷年讀音比對，拿掉 10 筆換了說法的；還有約 5 筆讀音前後不一，無法確定是不是改字"],
  ["錄音切段", "約 99%", "原始音檔每檔依序念約十個詞，由程式依停頓切成每個讀音、每句例句；念兩個以上讀音的 9,038 個詞和客委會的逐詞錄音比對，99.7% 切對；例句只抽聽過"],
  ["跨腔合併、單字讀音分組、連讀變調、音韻", "未驗證", "由程式依規則推得；聲韻和變調規則依客委會詞彙書前的說明"],
];

/** A seeded random number generator (mulberry32): the same day, the same words. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Today in the reader's time zone, as YYYY-MM-DD. */
function today(): string {
  // By hand: the first toLocaleDateString loads the locale, slow on a phone at start-up.
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/**
 * `n` words of the day from the words on the lists of the dialects `ds` (empty: every dialect), of
 * levels `lv` when that leaves any: drawn by a generator seeded with the date, so they are the same
 * all day and the first of 25 are the 5 and the 1.
 */
function dailyWords(n: number, ds: Set<number>, lv: Set<number>, date = today()): IndexWord[] {
  const listed: IndexWord[] = [];
  const ofLevels: IndexWord[] = [];
  for (const w of idx.words) {
    const levels = levelsIn(w, ds);
    if (levels.length) listed.push(w);
    if (levels.some((l) => lv.has(l))) ofLevels.push(w);
  }
  const pool = ofLevels.length ? ofLevels : listed;
  let seed = 0;
  for (const c of date) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) | 0;
  const random = seeded(seed);
  // The first n of a Fisher–Yates shuffle.
  const out = [...pool];
  for (let i = 0; i < Math.min(n, out.length); i++) {
    const j = i + Math.floor(random() * (out.length - i));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out.slice(0, n);
}

/** 學習模式: the place learnt, its 今日詞彙's section (filled by drawDaily); none when off or no place chosen. */
function learnSection(): { html: string; d: number; v: number; place: string } | undefined {
  const saved = savedPlace();
  if (!learnMode() || !saved || saved[0] >= idx.dialects.length) return undefined;
  const [d, v] = saved;
  const place = placeKey(dialectId(d), v);
  const lv = dailyList(place)?.lv ?? 0;
  return {
    d,
    v,
    place,
    html: `<section class="home-learn learn" data-learn-place="${esc(place)}">
      <h2>今日詞彙<a class="daily-scope" href="${learnHref(d, v, lv)}" title="到學習頁">${esc(placeName(d, v))}</a>${learnModeSwitch()}</h2>
      <div class="daily-box"></div>
    </section>`,
  };
}

/** 小技巧's button: 隱藏 while they show, 顯示 while folded. */
const tipsToggle = (on: boolean) =>
  `<button type="button" class="tips-toggle" aria-expanded="${on}" aria-controls="home-tips-body">${on ? "隱藏" : "顯示"}</button>`;

function recentHtml(): string {
  const items = recentWords()
    .map((id) => {
      const hz = hanziOfId(id);
      return hz ? `<a href="${BASE}w/${id}">${esc(hz)}</a>` : "";
    })
    .filter(Boolean);
  if (!items.length) return "";
  return `<section class="home-recent"><h2>最近看過<button type="button" class="clear-recent">清除</button></h2><p class="recent">${items.join("")}</p></section>`;
}

/**
 * Draws the home page into `box`; `item` draws a word as a search result. The scope (the dialects and
 * levels chosen) picks the words of the day.
 */
export function renderHome(box: HTMLElement, ds: Set<number>, lv: Set<number>, scope: string, item: (w: IndexWord) => string) {
  const n = dailyCount();
  const words = dailyWords(n, ds, lv);
  const tries = TRY.map(([q, what, ex]) => `<a href="${searchHref(q, lv, ex)}"><b>${esc(q)}</b><span>${esc(what)}</span></a>`).join("");
  const counts = DAILY_COUNTS.map((c) => `<button type="button" data-n="${c}" aria-pressed="${c === n}">${c}</button>`).join("");
  const learn = learnSection();
  box.innerHTML = `${learn?.html ?? ""}
    <section class="home-intro">
      <p>整理客家委員會 ${esc(yearRange())} 年度客語能力認證基本詞彙：四縣、海陸、大埔、饒平、詔安五腔的讀音、詞義、例句對照，客委會的錄音，和歷年詞表的異動。</p>
    </section>
    <aside class="callout" aria-label="使用前請注意">
      <p><b>請小心使用：</b>本站內容由程式整理，沒有經過客語專家驗證，可能有錯。準備考試、教學或引用前，請核對<a href="${DOWNLOAD_PAGE}">客委會原始檔案</a>。</p>
      <details>
        <summary>各項內容的準確度</summary>
        <dl>${ACCURACY.map(([what, rate, how]) => `<div><dt>${what}</dt><dd><b>${rate}</b>${how}</dd></div>`).join("")}</dl>
        <p>錄音以外的比例是 2026 年 12 月由 AI 對照華語翻譯抽樣判讀的估計，樣本小，也沒有經過客語使用者確認，只供參考。</p>
      </details>
    </aside>
    <section class="home-tips"><h2>小技巧${tipsToggle(tipsShown())}</h2>
      <div id="home-tips-body"${tipsShown() ? "" : " hidden"}>
        <p class="tries">試試看：${tries}</p>
        <ul>${TIPS.map((t) => `<li>${t}</li>`).join("")}</ul>
      </div>
    </section>
    ${recentHtml()}
    ${
      // 學習模式's 今日詞彙 stands in for the random one
      learn
        ? ""
        : `<section class="home-daily">
      <h2>今日詞彙<span class="daily-scope">${esc(scope)}</span><span class="daily-n" role="group" aria-label="每日詞數">${counts}</span></h2>
      <ol class="results">${words.map(item).join("")}</ol>
    </section>`
    }`;
  if (learn) {
    drawDaily(box.querySelector<HTMLElement>(".home-learn .daily-box")!, learn);
    // switched off here: only its title and switch left till the next visit, the words back if on again
    const section = box.querySelector<HTMLElement>(".home-learn")!;
    section.querySelector<HTMLInputElement>(".learn-mode-input")?.addEventListener("change", (ev) => {
      const on = (ev.target as HTMLInputElement).checked;
      saveLearnMode(on);
      section.classList.toggle("off", !on);
      section.querySelector<HTMLElement>(".daily-box")!.hidden = !on;
    });
  }
  box.querySelectorAll<HTMLButtonElement>(".daily-n button").forEach((b) =>
    b.addEventListener("click", () => {
      saveDailyCount(Number(b.dataset.n));
      renderHome(box, ds, lv, scope, item);
    }),
  );
  box.querySelector<HTMLButtonElement>(".tips-toggle")?.addEventListener("click", (ev) => {
    const b = ev.currentTarget as HTMLButtonElement;
    const on = b.getAttribute("aria-expanded") !== "true";
    saveTipsShown(on);
    b.setAttribute("aria-expanded", String(on));
    b.textContent = on ? "隱藏" : "顯示";
    box.querySelector<HTMLElement>("#home-tips-body")!.hidden = !on;
  });
  box.querySelector(".clear-recent")?.addEventListener("click", () => {
    clearRecent();
    box.querySelector(".home-recent")?.remove();
  });
}
