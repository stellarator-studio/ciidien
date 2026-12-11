/**
 * 設定 (/settings): the reader's choices kept in this browser, in one place. Most can be made where
 * they act too (the 聲調 menu, the search page's 篩選, the home page's 今日詞彙, the 學習 page); 離線使用
 * is only here.
 */
import { dialectId, idx } from "../data.ts";
import { BASE, esc } from "../html.ts";
import { clearPlace, learnedCount, loadLog, placeKey, savedPlace } from "../learn-log.ts";
import { renderOffline } from "../offline.ts";
import { syncControls, TONE_CHOICES } from "../pinyin.ts";
import {
  clearRecent,
  DAILY_COUNTS,
  dailyCount,
  dialectScope,
  placePressed,
  PLAY_RATES,
  PLAY_TIMES,
  playPrefs,
  recentWords,
  saveDailyCount,
  savePlayPrefs,
  saveTipsShown,
  selectedDialects,
  selectedVarieties,
  tipsShown,
  togglePlace,
  type PlayPrefs,
} from "../prefs.ts";
import { learnHref } from "../route.ts";
import { app, infoTip, placeButtons, placeOfButton } from "../ui.ts";
import { showView } from "../views.ts";
import { learnModeSwitch, placeName } from "./learn.ts";

/** The places with a 學習 record: [key, name, entries learned], in the order of the places. */
function learnedPlaces(): [string, string, number][] {
  const log = loadLog();
  return idx.dialects.flatMap((_, d) =>
    (idx.varieties[d] ?? [undefined]).flatMap((__, v) => {
      const key = placeKey(dialectId(d), v);
      const n = learnedCount(log, key);
      return n ? [[key, placeName(d, v), n] as [string, string, number]] : [];
    }),
  );
}

/** 搜尋範圍: the place buttons as chosen, and what is in force. */
function scopeHtml(): string {
  const ds = selectedDialects();
  const vm = selectedVarieties(ds);
  const buttons = placeButtons("搜尋範圍", (d, v) => placePressed(d, v, ds, vm));
  const scope = ds.size ? [...ds].sort((a, b) => a - b).map((d) => dialectScope(d, vm)).join("、") : "各腔";
  return `${buttons}<p class="note">目前：${esc(scope)}</p>`;
}

function learnHtml(): string {
  const saved = savedPlace();
  const at = saved && saved[0] < idx.dialects.length ? placeName(saved[0], saved[1]) : "";
  const places = learnedPlaces();
  const rows = places.length
    ? `<ul class="set-log">${places
        .map(([key, name, n]) => `<li><span>${esc(name)}</span><span class="n">學過 ${n} 個詞條</span><button type="button" class="clear-place" data-place="${esc(key)}" data-name="${esc(name)}">清除</button></li>`)
        .join("")}</ul>`
    : `<p class="note">還沒有學習紀錄。</p>`;
  return `<p>${at ? `正在學：<a href="${learnHref(saved![0], saved![1])}">${esc(at)}</a>，在<a href="${learnHref(saved![0], saved![1])}">學習頁</a>標題右側的按鈕換地方。` : `還沒有選地方，到<a href="${learnHref()}">學習頁</a>選一個。`}</p>
    <div class="set-mode">${learnModeSwitch()}<span class="desc">開著時，首頁最上面列出${at ? esc(at) : "正在學的地方"}的今日詞彙</span></div>
    ${rows}`;
}

const rateName = (r: number) => (r === 1 ? "原速" : `${r} 倍`);
const timesName = (n: number) => (n ? `${n} 遍` : "重複到按停");

/** 錄音: speed, times through, 跟讀 pause; each a row of buttons, the one in force pressed. */
function playHtml(): string {
  const p = playPrefs();
  const row = <K extends keyof PlayPrefs>(key: K, label: string, values: PlayPrefs[K][], name: (v: PlayPrefs[K]) => string) =>
    `<nav class="levels set-play" aria-label="${esc(label)}"><span class="set-label">${esc(label)}</span>${values
      .map((v) => `<button type="button" data-key="${key}" data-v="${String(v)}" aria-pressed="${p[key] === v}">${esc(name(v))}</button>`)
      .join("")}</nav>`;
  return [
    row("rate", "速度", PLAY_RATES, rateName),
    row("times", "播放", PLAY_TIMES, timesName),
    row("pause", "跟讀", [false, true], (v) => (v ? "每段後停頓" : "不停頓")),
  ].join("");
}

function recentHtml(): string {
  const n = recentWords().length;
  return n ? `<p>首頁列出最近看過的 ${n} 個詞條。<button type="button" class="clear-recent">清除</button></p>` : `<p class="note">沒有最近看過的詞條。</p>`;
}

export function renderSettings() {
  document.title = "設定｜植碘 ciidien";
  const n = dailyCount();
  app().innerHTML = `
    <article class="settings">
      <h1>設定${infoTip("這些設定只存在這個瀏覽器。", "設定的說明")}</h1>
      <section>
        <h2>讀音標示</h2>
        <p class="desc">拼音的聲調用調型符號或調值數字標示，以及是否標出連讀變調。頁首寫著「調型」或「調值」的按鈕（手機在底部搜尋框右邊的圓鈕裡）也能切換。</p>
        <div class="set-tones">${TONE_CHOICES}</div>
        <p class="note"><a href="${BASE}phonology/tones">各腔聲調與變調規則</a></p>
      </section>
      <section>
        <h2>錄音</h2>
        <p class="desc">各頁的 ▶ 播放錄音的方式：放慢速度（音高不變）、播幾遍，以及跟讀時每段錄音之後停頓一段和錄音一樣長的時間，留時間跟著念。再按一次 ▶ 就停。</p>
        <div class="set-plays">${playHtml()}</div>
      </section>
      <section>
        <h2>搜尋範圍</h2>
        <p class="desc">搜尋、首頁的今日詞彙和分析頁只看選的腔調，詞條頁的例句和單字頁也先開這些腔調。四縣、饒平可以只選某些地方，搜尋結果就列那些地方的說法和讀音。不選就是各腔都看。搜尋頁的「篩選」和分析頁的腔調按鈕也能改。</p>
        <div class="set-scope">${scopeHtml()}</div>
      </section>
      <section>
        <h2>首頁</h2>
        <p class="desc">今日詞彙每天列幾個詞：</p>
        <nav class="levels set-daily" aria-label="每日詞數">${DAILY_COUNTS.map((c) => `<button type="button" data-n="${c}" aria-pressed="${c === n}">${c}</button>`).join("")}</nav>
        <div class="set-mode"><label class="learn-mode"><input type="checkbox" role="switch" class="tips-input"${tipsShown() ? " checked" : ""}><span>小技巧</span></label><span class="desc">首頁列出小技巧；首頁「小技巧」旁的「隱藏」「顯示」也能切換</span></div>
        <div class="set-recent">${recentHtml()}</div>
      </section>
      <section>
        <h2>學習</h2>
        <div class="set-learn">${learnHtml()}</div>
      </section>
      <section>
        <h2>離線使用</h2>
        <p class="desc">下載全部資料，沒有網路也能使用所有內容（錄音除外）。iPhone、iPad 請先加到主畫面再下載。詳見<a href="${BASE}about">關於</a>。</p>
        <div id="offline"></div>
      </section>
    </article>`;
  const page = app().querySelector<HTMLElement>(".settings")!;
  syncControls();
  page.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.closest(".set-scope") && b.dataset.d !== undefined) {
      togglePlace(...placeOfButton(b));
      page.querySelector(".set-scope")!.innerHTML = scopeHtml();
    } else if (b.closest(".set-play")) {
      const v = b.dataset.v!;
      savePlayPrefs({ [b.dataset.key!]: v === "true" ? true : v === "false" ? false : Number(v) });
      page.querySelector(".set-plays")!.innerHTML = playHtml();
    } else if (b.closest(".set-daily")) {
      saveDailyCount(Number(b.dataset.n));
      page.querySelectorAll<HTMLButtonElement>(".set-daily button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    } else if (b.classList.contains("clear-recent")) {
      clearRecent();
      page.querySelector(".set-recent")!.innerHTML = recentHtml();
    } else if (b.classList.contains("clear-place")) {
      if (!confirm(`清除${b.dataset.name}的所有學習紀錄？`)) return;
      clearPlace(b.dataset.place!);
      page.querySelector(".set-learn")!.innerHTML = learnHtml();
    }
  });
  page.querySelector<HTMLInputElement>(".tips-input")!.addEventListener("change", (ev) => saveTipsShown((ev.target as HTMLInputElement).checked));
  void renderOffline(page.querySelector<HTMLElement>("#offline")!);
  void showView();
}
