/**
 * The 學習 page (/learn): the latest year's words of one place, a dialect or one of its local
 * varieties (四縣 苗栗・六堆・美濃, 饒平 新竹・卓蘭・平鎮), chosen once and kept. Its tabs (今日詞彙 besides):
 *
 *   詞彙  its whole list by level, as the 詞表 page draws it (examples, ▶ reading an entry through,
 *         with how often it was listened to through), each entry with a ✓ and how often it was checked;
 *         in 推薦學習順序 (LEARN_UNITS, code order within each), by category in code order (order=code),
 *         or by how many of the dialect's examples use it (order=uses)
 *   發音  the place's initials, finals and tones with example hanzi, and its 連讀變調 (site/sounds.ts placeSoundsHtml)
 *   進度  how many entries of each level were listened to or checked, and a heatmap of the days
 *
 * What is done is kept in the browser (site/learn-log.ts), per place; so is the page as last left
 * (its place, level, tab, unfolded categories and scroll), opened again from 學習 in the header.
 */
import { dialectId, dialectName, idx, LEVEL_SHORT, latestLists, loadUses, publishedLevels, varietyName } from "../data.ts";
import { pickPlayChoice, playChoicesHtml, PLAYED } from "../audio.ts";
import { esc } from "../html.ts";
import {
  clearPlace,
  countOf,
  dailyCounts,
  dayKey,
  learnedCount,
  learnMode,
  loadLog,
  placeKey,
  record,
  saveLearnMode,
  savedPlace,
  savePlace,
  savedView,
  saveView,
  COOLDOWN,
  type Action,
  type LearnView,
} from "../learn-log.ts";
import { here, learnHref, navigate, type LearnOrder, type LearnTab } from "../route.ts";
import { placeSoundsHtml } from "../sounds.ts";
import { app, chip, infoTip, labelTip, levelGroup, loadFailed, placeChips } from "../ui.ts";
import { showView } from "../views.ts";
import { listItems, printButton, printNote, showListView } from "./lists.ts";
import { checkButton, drawDaily, keysByLevel, LEARN_UNITS, markLearned } from "./learn-daily.ts";
import { loadChars } from "./sounds.ts";

/** The place shown, its address, and the keys of its entries by level: for redrawing the counts after an action. */
let shown: { place: string; href: string; keys: Map<number, string[]>; level: number } | undefined;
/** The view last left, to show again (renderLearn without a place). */
let resume: LearnView | undefined;

/** A place's name: 「四縣（六堆）」, 「海陸」. */
export const placeName = (d: number, v: number) => `${dialectName(d)}${idx.varieties[d] ? `（${varietyName(d, v)}）` : ""}`;

/** COOLDOWN in words: 「3 小時」. */
const cooldownText = () => (COOLDOWN % 3600000 ? `${COOLDOWN / 60000} 分鐘` : `${COOLDOWN / 3600000} 小時`);

/** n of `of` in per cent to two places, rounded down (not 100.00 till all). */
const percent = (n: number, of: number) => (of ? Math.floor((n / of) * 10000) / 100 : 0).toFixed(2);
const bar = (n: number, of: number, label: string) =>
  `<div class="lbar" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${n}"><span style="width:${(of ? (n / of) * 100 : 0).toFixed(2)}%"></span></div>`;

/**
 * The progress of the place: at `level`, a bar and its numbers; over all its levels, a bar of a part
 * for each level (as long as its entries, filled as far as learned), the numbers of all and of each other level.
 */
function summaryHtml(place: string, keys: Map<number, string[]>, level: number): string {
  const log = loadLog();
  const per = [...keys].map(([l, ks]) => [l, learnedCount(log, place, ks), ks.length] as const);
  const [, n, of] = per.find(([l]) => l === level) ?? [level, 0, 0];
  const all = per.reduce((s, [, a]) => s + a, 0);
  const total = per.reduce((s, [, , b]) => s + b, 0);
  const lvName = (l: number) => esc(idx.levels[l] ?? "");
  const parts = per
    .map(([l, a, b]) => `<span class="lseg${l === level ? " cur" : ""}" style="flex:${b}" title="${lvName(l)} ${a} / ${b}"><i style="width:${(b ? (a / b) * 100 : 0).toFixed(2)}%"></i></span>`)
    .join("");
  const others = per
    .filter(([l]) => l !== level)
    .map(([l, a, b]) => `<span>${lvName(l)} ${a} / ${b}</span>`)
    .join("・");
  return `<div class="lsum-row">${bar(n, of, `${idx.levels[level] ?? ""}學過的詞條`)}<p>${lvName(level)}：<b>${n}</b> / ${of} 個詞條學過（${percent(n, of)}%）</p></div>
    <div class="lsum-row all"><div class="lbar lsegs" role="progressbar" aria-label="全部學過的詞條" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${all}">${parts}</div><p>全部：<b>${all}</b> / ${total} 個詞條學過（${percent(all, total)}%）${others ? `<span class="lsum-others">・${others}</span>` : ""}</p></div>`;
}

/** How many weeks the heatmap shows: a year (on phones it scrolls sideways, today in view). */
const WEEKS = 53;
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/**
 * The last WEEKS weeks, a column each from Sunday, today's last: each day shaded by how much was done
 * (listened to and checked), against the busiest day shown.
 */
function heatmapHtml(place: string): string {
  const days = dailyCounts(loadLog(), place);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - today.getDay() - (WEEKS - 1) * 7);
  const cells: string[] = [];
  const months: string[] = [];
  let max = 0;
  const all: { key: string; n: [number, number]; future: boolean }[] = [];
  for (let i = 0; i < WEEKS * 7; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    const key = dayKey(day.getTime());
    const n = days.get(key) ?? [0, 0];
    const future = day > today;
    if (!future) max = Math.max(max, n[0] + n[1]);
    all.push({ key, n, future });
    // A month's name over the week it starts in.
    if (i % 7 === 0) {
      const first = Array.from({ length: 7 }, (_, k) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + k)).find((x) => x.getDate() === 1);
      months.push(`<span>${first || i === 0 ? `${(first ?? day).getMonth() + 1}月` : ""}</span>`);
    }
  }
  const todayKey = dayKey(today.getTime());
  for (const { key, n, future } of all) {
    const total = n[0] + n[1];
    const level = future ? -1 : total ? Math.max(1, Math.ceil((total / max) * 4)) : 0;
    // Each day a tip (as the ⓘ notes): its date, then what was done, on a hover or a tap.
    const [, m, dd] = key.split("-").map(Number);
    const date = `${m}月${dd}日（${WEEKDAYS[new Date(`${key}T12:00`).getDay()]}）${key === todayKey ? "・今天" : ""}`;
    const what = total ? `聽過 ${n[0]} 次、打勾 ${n[1]} 次` : "沒有紀錄";
    cells.push(future ? `<span class="future"></span>` : labelTip(`<i data-n="${level}"></i>`, `<span class="tip-title">${date}</span>${what}`, `${date}：${what}`, true));
  }
  const active = days.size;
  const [heard, checked] = [...days.values()].reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
  return `<div class="heat-wrap">
      <div class="heat-months" style="--weeks:${WEEKS}">${months.join("")}</div>
      <div class="heat-days">${WEEKDAYS.map((w, i) => `<span>${i % 2 ? esc(w) : ""}</span>`).join("")}</div>
      <div class="heat" style="--weeks:${WEEKS}" role="group" aria-label="近一年每天的學習量，點一天看當天的次數">${cells.join("")}</div>
    </div>
    <p class="heat-legend">少 ${[0, 1, 2, 3, 4].map((n) => `<span data-n="${n}"></span>`).join("")} 多</p>
    <p class="status">共 ${active} 天有紀錄・聽過 ${heard} 次、打勾 ${checked} 次</p>`;
}

/** The 進度 tab: each level's progress, the heatmap, and forgetting the place's records. */
function progressHtml(d: number, v: number, place: string, keys: Map<number, string[]>, order: LearnOrder): string {
  const log = loadLog();
  const rows = [...keys].map(([l, ks]) => {
    const learned = learnedCount(log, place, ks);
    return `<tr><th scope="row"><a href="${learnHref(d, v, l, "words", order)}">${esc(idx.levels[l] ?? "")}</a></th><td>${bar(learned, ks.length, `${idx.levels[l]}學過的詞條`)}</td><td class="num">${learned} / ${ks.length}</td></tr>`;
  });
  return `<h2>各級${infoTip("學過：聽完過（按詞條的 ▶ 播到最後）或打過勾的詞條。", "學過的說明")}</h2>
    <table class="lvprog"><tbody>${rows.join("")}</tbody></table>
    <h2>每天${infoTip(`紀錄只存在這個瀏覽器，各地方分開記；聽完一次算一次，同一個詞條 ${cooldownText()}內重複打勾只算一次。`, "紀錄的說明")}</h2>
    ${heatmapHtml(place)}
    <p><button type="button" class="clear-log">清除${esc(placeName(d, v))}的學習紀錄</button></p>`;
}

/**
 * 排列: a button naming the order in force, opening a dropdown of the orders ([address, name, what
 * it is, in force]); setupLearn opens and closes it.
 */
function orderPicker(orders: [string, string, string, boolean][]): string {
  const [, name] = orders.find((o) => o[3]) ?? orders[0]!;
  const byDefault = orders[0]![3];
  return `<div class="learn-order">
      <button type="button" class="order-toggle${byDefault ? "" : " active"}" aria-haspopup="true" aria-expanded="false" title="排列：${esc(name)}"><span class="fl">${esc(name)}</span></button>
      <div class="order-menu" hidden>
        <p class="filter-label">排列</p>
        ${orders
          .map(([href, label, what, on]) => `<a href="${href}"${on ? ` aria-current="true"` : ""}><span class="ol">${esc(label)}</span><span class="ow">${esc(what)}</span></a>`)
          .join("")}
      </div>
    </div>`;
}

const BOOK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19.5V4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /><path d="M10 3v7l2-1.6 2 1.6V3" /></svg>`;

/** The button by the title opening and closing the panel (place, level, how the recordings play); 學習模式 kept as ticked. */
function wirePanel() {
  const b = app().querySelector<HTMLButtonElement>(".learn-set");
  const panel = app().querySelector<HTMLElement>(".learn-panel");
  if (!b || !panel) return;
  b.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    b.setAttribute("aria-expanded", String(!panel.hidden));
  });
  panel.addEventListener("click", (ev) => {
    const choice = (ev.target as Element).closest<HTMLButtonElement>(".set-play button");
    if (choice) pickPlayChoice(choice);
  });
}

/** 學習模式 as a switch: on, the home page starts with this place's 今日詞彙 (site/pages/home.ts). */
export const learnModeSwitch = () =>
  `<label class="learn-mode" title="開著時，首頁最上面列出正在學的地方的今日詞彙"><input type="checkbox" role="switch" class="learn-mode-input"${learnMode() ? " checked" : ""}><span>學習模式</span></label>`;

/** Choosing a place, the first time. */
function pickerHtml(): string {
  return `<article class="lists learn">
      <h1>學習${infoTip("學習紀錄只存在這個瀏覽器，各地方分開記。", "學習紀錄的說明")}</h1>
      <p>選一個腔調或地方，學習 ${idx.year} 年度的認證詞彙：依級別列出整份詞表，聽詞條的讀音和例句，打勾標記學過的詞，並看學習進度。</p>
      ${placeChips(learnHref, () => false)}
    </article>`;
}

/**
 * The 學習 page of place (d, v) at `level` of its words in `order` (LearnOrder), or its
 * progress; no place: the page as last left (its categories unfolded and scroll too), else the place
 * last chosen, else a choice.
 */
export async function renderLearn(d: number | undefined, v: number, level: number, tab: LearnTab = "daily", order: LearnOrder = "units") {
  const byUses = order === "uses";
  const progress = tab === "progress";
  const sounds = tab === "sounds";
  if (d === undefined) {
    const view = savedView();
    if (view) {
      resume = view;
      return navigate(view.href, true);
    }
    const saved = savedPlace();
    if (saved && saved[0] < idx.dialects.length) return navigate(learnHref(saved[0], saved[1]), true);
    shown = undefined;
    document.title = "學習｜植碘 ciidien";
    app().innerHTML = pickerHtml();
    return showView();
  }
  if (d >= idx.dialects.length) return navigate(learnHref(), true);
  if (v >= (idx.varieties[d]?.length ?? 1)) v = 0;
  const levels = publishedLevels(idx.year);
  if (!levels.includes(level)) level = levels[0] ?? 0;
  savePlace(d, v);
  const p = latestLists();
  const place = placeKey(dialectId(d), v);
  const keys = keysByLevel(p, d, v);
  shown = { place, href: here(), keys, level };
  const name = placeName(d, v);
  document.title = `學習・${name}｜植碘 ciidien`;
  const places = placeChips(
    (i, k) => learnHref(i, k, level, tab, order),
    (i, k) => i === d && k === v,
  );
  const tabs = `<nav class="page-tabs" aria-label="學習">${chip(learnHref(d, v, level, "daily", order), "今日詞彙", tab === "daily")}${chip(
    learnHref(d, v, level, "words", order),
    "詞彙",
    tab === "words",
  )}${chip(learnHref(d, v, level, "sounds", order), "發音", sounds)}${chip(learnHref(d, v, level, "progress", order), "進度", progress)}</nav>`;
  let body: string;
  if (progress) body = progressHtml(d, v, place, keys, order);
  else if (sounds) body = `<div class="snd-box"><p class="status">載入中…</p></div>`;
  else if (tab === "daily") body = `<div class="daily-box"></div>`;
  else {
    const log = loadLog();
    // Without uses.json (offline, not downloaded): in code order, said so.
    const uses = byUses ? await loadUses().then((u) => u[d], () => undefined) : undefined;
    const { sections, n } = listItems(p, level, d, v, {
      extra: (key) => `<span class="lrn">${checkButton(place, key)}</span>`,
      heard: (key) => countOf(log, place, key, "listen"),
      uses,
      categoryOrder: order === "units" ? LEARN_UNITS : undefined,
    });
    const done = learnedCount(log, place, keys.get(level) ?? []);
    const picker = orderPicker([
      [learnHref(d, v, level, "words"), "推薦學習順序", "依推薦的單元順序（代詞、社會關係、數詞量詞…），單元內依編號", order === "units"],
      [learnHref(d, v, level, "words", "code"), "依編號", "依詞表的分類和編號", order === "code"],
      [learnHref(d, v, level, "words", "uses"), "依例句次數", `依${dialectName(d)}的例句用到幾句，常用的在前`, byUses],
    ]);
    const orderNote = byUses
      ? uses
        ? infoTip(`依 ${idx.year} 年度${esc(dialectName(d))}的例句裡用到幾句排列（例句斷詞後連到這個詞條的句數，含它自己的例句），句數相同的依編號。`, "排列的說明")
        : infoTip("例句次數的資料載入失敗，依推薦學習順序排列。", "排列的說明")
      : "";
    const print = sections.length ? printButton(d, `${idx.year} 年度 ${idx.levels[level] ?? ""}・${name}詞表${uses ? "（依例句次數）" : ""}`, level) : "";
    body = `<div class="lv-bar">
        <div class="bar-tools">${picker}${print}</div>
      </div>
      <p class="status">${idx.year} 年度${esc(idx.levels[level] ?? "")}・${n} 個詞條<span class="lv-learned">・學過 <span class="lv-done">${done}</span></span>${orderNote}</p>
      ${printNote()}
      ${sections.join("") || `<p class="status">沒有這份詞表。</p>`}`;
  }
  // Where and which level, seldom changed: behind a button by the title, with 學習模式.
  const levelChips =
    progress || sounds
      ? ""
    : `<p class="filter-label">級別${tab === "daily" ? "（今日詞彙的新詞從這一級挑）" : ""}</p><nav class="chips small lv-row" aria-label="級別">${levelGroup(
        levels.map((l) => chip(learnHref(d, v, l, tab, order), LEVEL_SHORT[l]!, l === level, idx.levels[l])),
      )}</nav>`;
  const panel = `<div class="learn-panel" id="learn-panel" hidden>
      <p class="filter-label">腔調、地方</p>${places}
      ${levelChips}
      <p class="filter-label lp-play">錄音</p><div class="set-plays">${playChoicesHtml()}</div>
    </div>`;
  app().innerHTML = `<article class="lists learn${progress ? " progress" : tab === "daily" ? " daily" : sounds ? " sounds" : ""}" data-place="${esc(place)}" data-learn-place="${esc(place)}" data-lv="${level}">
      <div class="learn-title"><h1><span class="ln">${esc(idx.levels[level] ?? "")}${esc(name)}</span></h1><div class="learn-tools">${learnModeSwitch()}<button type="button" class="learn-set" aria-expanded="false" aria-controls="learn-panel" title="腔調、地方、級別、錄音" aria-label="腔調、地方、級別、錄音">${BOOK}</button></div></div>
      ${panel}
      <section class="lsum" aria-label="學習進度">${summaryHtml(place, keys, level)}</section>
      ${tabs}
      ${body}
    </article>`;
  markLearned(app());
  wirePanel();
  // Opened from 學習 in the header: as it was left.
  if (resume?.href === here()) history.replaceState({ ...(history.state as object | null), view: { y: resume.y, open: resume.open } }, "");
  resume = undefined;
  if (progress) {
    // the heatmap scrolled to its end, today, where it is wider than the page
    const heat = app().querySelector<HTMLElement>(".heat-wrap");
    if (heat) heat.scrollLeft = heat.scrollWidth;
    app()
      .querySelector(".clear-log")
      ?.addEventListener("click", () => {
        if (!confirm(`清除${name}的所有學習紀錄？`)) return;
        clearPlace(place);
        navigate(learnHref(d, v, level, "progress", order), true);
      });
    await showView();
    return keepView();
  }
  if (sounds) {
    const at = here();
    const box = app().querySelector<HTMLElement>(".snd-box")!;
    try {
      const chars = await loadChars();
      if (here() !== at) return;
      const { html, ready } = placeSoundsHtml(chars, d, v);
      box.innerHTML = html;
      ready(box);
    } catch {
      if (here() === at) box.innerHTML = `<p class="status">${loadFailed("讀音資料")}</p>`;
    }
    await showView();
    return keepView();
  }
  if (tab === "daily") {
    drawDaily(app().querySelector<HTMLElement>(".daily-box")!, { d, v, place, level }, undefined, keepSoon);
    await showView();
    return keepView();
  }
  await showListView(d);
  keepView();
}

/** The 學習 page shown kept as it is now: its address, unfolded sections and scroll. */
function keepView() {
  if (!shown || shown.href !== here() || document.body.dataset.page !== "learn") return;
  const open = [...app().querySelectorAll("details")].flatMap((x, i) => (x.open ? [i] : []));
  saveView({ href: shown.href, open, y: Math.round(window.scrollY) });
}

/** The place of the list entry `li` is on (data-learn-place: the 學習 page, the home page's 今日詞彙). */
const placeOf = (li: HTMLElement) => li.closest<HTMLElement>("[data-learn-place]")?.dataset.learnPlace;

/** After an action on entry `li`: its counts, and on the 學習 page the summary and the level's count, redrawn. */
function redraw(li: HTMLElement) {
  const place = placeOf(li);
  if (!place) return;
  const key = li.dataset.k!;
  const slot = li.querySelector<HTMLElement>(".lrn");
  if (slot) slot.innerHTML = checkButton(place, key);
  // How often it was listened to, in its ▶.
  const heard = countOf(loadLog(), place, key, "listen");
  li.dataset.heard = String(heard);
  const play = li.querySelector<HTMLElement>(".lplay button.play");
  if (play && heard) {
    play.classList.add("lab");
    let n = play.querySelector("span");
    if (!n) play.append((n = document.createElement("span")));
    n.textContent = String(heard);
  }
  markLearned(li.parentElement ?? app());
  if (!shown || shown.place !== place) return;
  const sum = app().querySelector<HTMLElement>(".lsum");
  if (sum) sum.innerHTML = summaryHtml(shown.place, shown.keys, shown.level);
  const lv = Number(app().querySelector<HTMLElement>("article.learn")?.dataset.lv);
  const done = app().querySelector<HTMLElement>(".lv-done");
  if (done) done.textContent = String(learnedCount(loadLog(), shown.place, shown.keys.get(lv) ?? []));
}

/** Action `a` on the entry of `li`: counted unless a check just done (COOLDOWN), else its button says so a moment. */
function act(li: HTMLElement, a: Action, button?: HTMLElement) {
  const place = placeOf(li);
  if (!place) return;
  if (record(place, li.dataset.k!, a)) return redraw(li);
  if (!button) return;
  button.classList.add("cool");
  button.title = `${cooldownText()}內已打過勾，不重複計算`;
  setTimeout(() => button.classList.remove("cool"), 1200);
}

let keepTimer: number | undefined;
const keepSoon = () => {
  clearTimeout(keepTimer);
  keepTimer = window.setTimeout(keepView, 300);
};

/**
 * The 學習 page: a ✓ clicked, an entry's ▶ played through (site/audio.ts PLAYED); the page as it
 * is kept on scrolling, unfolding, leaving. Once, at start-up.
 */
export function setupLearn() {
  document.addEventListener("click", (ev) => {
    const t = ev.target as Element;
    // Before a link leaves the page.
    if (t.closest?.("a[href]")) keepView();
    const li = t.closest<HTMLElement>("[data-learn-place] li[data-k]");
    const check = li && t.closest<HTMLElement>("button.check");
    if (li && check) act(li, "check", check);
  }, true);
  // 學習模式's switch (learnModeSwitch), wherever it is
  document.addEventListener("change", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.classList?.contains("learn-mode-input")) saveLearnMode(t.checked);
  });
  document.addEventListener(PLAYED, (ev) => {
    const t = ev.target as Element;
    const li = t.closest<HTMLElement>("[data-learn-place] li[data-k]");
    // the word's own ▶, or 今日詞彙's 全部播放 come to it (site/audio.ts plays its words' ▶ one by one)
    if (li && t.closest(".lplay")) act(li, "listen");
  });
  // 排列's dropdown: opened and closed from its button, closed on Escape or a click elsewhere.
  const menuOpen = (open: boolean) => {
    const t = document.querySelector<HTMLButtonElement>(".learn-order .order-toggle");
    const menu = document.querySelector<HTMLElement>(".learn-order .order-menu");
    if (!t || !menu) return;
    menu.hidden = !open;
    t.setAttribute("aria-expanded", String(open));
  };
  document.addEventListener("click", (ev) => {
    const t = ev.target as Element;
    if (t.closest?.(".learn-order .order-toggle")) menuOpen(document.querySelector(".learn-order .order-menu")?.hasAttribute("hidden") ?? false);
    else if (!t.closest?.(".learn-order .order-menu")) menuOpen(false);
  });
  document.addEventListener("keydown", (ev) => {
    const menu = document.querySelector<HTMLElement>(".learn-order .order-menu");
    if (ev.key !== "Escape" || !menu || menu.hidden) return;
    menuOpen(false);
    document.querySelector<HTMLButtonElement>(".learn-order .order-toggle")?.focus();
  });
  window.addEventListener("scroll", keepSoon, { passive: true });
  document.addEventListener("toggle", keepSoon, true);
  window.addEventListener("pagehide", keepView);
}
