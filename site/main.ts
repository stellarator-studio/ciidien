/**
 * The site: start-up, and drawing the page of the address (site/pages/*). The data is in
 * site/data.ts, the addresses in site/route.ts, coming back to a page as it was left in site/views.ts.
 */
import "./style.css";
import { BASE, ROUTE_CHANGE } from "./html.ts";
import { idx, loadIndex } from "./data.ts";
import { renderAbout, versionText } from "./pages/about.ts";
import { renderAnalyze } from "./pages/analyze.ts";
import { renderChanges } from "./pages/changes.ts";
import { renderEntry } from "./pages/entry.ts";
import { renderErrata } from "./pages/errata.ts";
import { renderHanzi, renderProvisional, renderUnicode, renderVariants } from "./pages/hanzi.ts";
import { renderLearn, setupLearn } from "./pages/learn.ts";
import { renderList, renderLists, setupPrint } from "./pages/lists.ts";
import { renderSettings } from "./pages/settings.ts";
import { startSearchIndex } from "./search-client.ts";
import { renderSearch, setupFilters, setupSearchBox, syncSearchBox } from "./pages/search.ts";
import { renderChar, renderPhonology } from "./pages/sounds.ts";
import { renderGroup } from "./pages/group.ts";
import { setupToneControls } from "./pinyin.ts";
import { oldAddress, onRender, parseRoute, render, setupNavigation } from "./route.ts";
import { setupOffline } from "./offline.ts";
import { setupShare } from "./share.ts";
import { $, loadFailed, setupTips, showStatus } from "./ui.ts";
import { setupWordTips } from "./wordtip.ts";
import { setupViews } from "./views.ts";
import { setupAudio, setupPlayChoices } from "./audio.ts";
import { setupMenu } from "./menu.ts";

async function renderPage() {
  const r = parseRoute();
  document.body.dataset.page = r.page;
  syncSearchBox(r);
  if (r.page === "entry") return renderEntry(r.id!, r.dialect);
  if (r.page === "about") return renderAbout();
  if (r.page === "settings") return renderSettings();
  if (r.page === "lists") return renderLists(r.year ?? idx.year);
  if (r.page === "list") return renderList(r.year ?? idx.year, r.level!, r.dialect!, r.variety ?? 0);
  if (r.page === "learn") return renderLearn(r.dialect, r.variety ?? 0, r.level ?? 0, r.tab === "progress" || r.tab === "words" || r.tab === "sounds" ? r.tab : "daily", r.order ?? "units");
  if (r.page === "analyze") return renderAnalyze();
  if (r.page === "errata") return renderErrata(r.year);
  if (r.page === "changes") return renderChanges(r.year, r.level ?? -1, r.dialect ?? -1);
  if (r.page === "hanzi") return r.tab === "unicode" ? renderUnicode() : r.tab === "provisional" ? renderProvisional() : r.tab === "variants" ? renderVariants() : renderHanzi(r.key);
  if (r.page === "phonology") return renderPhonology(r.key);
  if (r.page === "char") return renderChar(r.key ?? "", r.dialect);
  if (r.page === "group") return renderGroup(r.key);
  document.title = "植碘 ciidien・客語認證詞彙查詢";
  return renderSearch(r.q ?? "", r.lv ?? new Set(), r.examples ?? false);
}

/** Version and commit beside the logo. */
function renderVersion() {
  const ver = $<HTMLAnchorElement>("header .ver");
  ver.textContent = versionText();
  ver.title = `植碘 ciidien ${versionText()}・${idx.year} 年度資料`;
}

/** Height of the bottom search bar on phones (filters included), for the page's bottom padding. */
function trackSearchBarHeight() {
  // The header's height too: table heads pinned under it (音韻).
  const header = $("header.site");
  const setHeader = () => document.documentElement.style.setProperty("--header-h", `${header.getBoundingClientRect().height}px`);
  new ResizeObserver(setHeader).observe(header);
  setHeader();
  const form = $("form.searchbar");
  const set = () => {
    const fixed = getComputedStyle(form).position === "fixed";
    document.documentElement.style.setProperty("--bottom-bar", fixed ? `${form.offsetHeight}px` : "0px");
  };
  new ResizeObserver(set).observe(form);
  window.addEventListener("resize", set);
  set();
}

/**
 * Phones: the floating search box moves away while the page scrolls down and comes back when it
 * scrolls up, reaches its end or goes to another page; it stays while being typed in or while
 * its options are open.
 */
function hideSearchBarOnScroll() {
  const form = $<HTMLFormElement>("form.searchbar");
  let lastY = window.scrollY;
  const show = () => document.body.classList.remove("bar-away");
  window.addEventListener(
    "scroll",
    () => {
      const y = window.scrollY;
      const dy = y - lastY;
      if (Math.abs(dy) < 8) return;
      lastY = y;
      const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
      const busy = form.dataset.open !== undefined || form.contains(document.activeElement);
      document.body.classList.toggle("bar-away", dy > 0 && y > 80 && !atEnd && !busy);
    },
    { passive: true },
  );
  window.addEventListener(ROUTE_CHANGE, show);
  form.addEventListener("focusin", show);
}

// ------------------------------------------------------------ updates

/** The build the page last reloaded to get (sessionStorage): not reloaded for again. */
const RELOADED_STORE = "ciidien.reloadedFor";
let lastUpdateCheck = 0;

/**
 * Reload when another build is deployed. A web app on the iPhone home screen resumes the page it
 * had open and has no reload button, and the browser may serve index.html from its cache: at start
 * and whenever the page comes back to the foreground (at most once a minute), version.json, fetched
 * uncached, names the deployed build. When it is not this one, the page loads again at an address
 * with that build in the query, which no cache has. Data files carry the build in their address too
 * (site/data.ts), so a page never reads files of another build.
 */
async function checkForUpdate() {
  if (Date.now() - lastUpdateCheck < 60_000) return;
  lastUpdateCheck = Date.now();
  try {
    const r = await fetch(`${BASE}version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return;
    const { build } = (await r.json()) as { build?: string };
    // Once per build: if the reload still gets the old page, wait for the next build.
    if (!build || build === __APP_BUILD__ || sessionStorage.getItem(RELOADED_STORE) === build) return;
    sessionStorage.setItem(RELOADED_STORE, build);
    const u = new URL(location.href);
    u.searchParams.set("v", build);
    location.replace(u.href);
  } catch {
    // Offline, or no version.json (vite dev server): keep this build.
  }
}

function watchForUpdates() {
  // The v= of a reload (checkForUpdate) is only for the cache: off the address bar again.
  const u = new URL(location.href);
  if (u.searchParams.has("v")) {
    u.searchParams.delete("v");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void checkForUpdate());
  window.addEventListener("pageshow", (e) => e.persisted && void checkForUpdate());
  void checkForUpdate();
}

async function boot() {
  // A link of the old form (BASE#/w/123): the page at its address now.
  const old = oldAddress();
  if (old) history.replaceState(null, "", old);
  watchForUpdates();
  try {
    await loadIndex();
  } catch {
    showStatus(loadFailed());
    return;
  }
  // The search index, built in a worker meanwhile.
  startSearchIndex();
  renderVersion();
  setupViews();
  setupMenu();
  setupSearchBox();
  setupFilters();
  setupToneControls();
  setupWordTips();
  setupTips();
  setupAudio();
  setupPlayChoices();
  // After setupAudio: a ▶ is marked playing by the time a click reaches it.
  setupLearn();
  setupPrint();
  setupShare();
  trackSearchBarHeight();
  hideSearchBarOnScroll();
  onRender(renderPage);
  setupNavigation();
  await render();
  // The page file's summary is drawn over by now: the next pages show 「載入中…」 again.
  $("#app").removeAttribute("data-ssg");
  // After the page: keeping its files is not to slow it down.
  void setupOffline();
}

void boot();
