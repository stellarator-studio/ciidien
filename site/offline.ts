/**
 * Using the site without a network, from the page's side: starting the service worker (site/sw.ts),
 * and the 離線使用 part of the 設定 page, where the reader can keep all the data on the device.
 */
import { BASE } from "./html.ts";
import { deleteData, fetchMissing, keptPaths, loadList, setWantsAll, wantsAll, type OfflineList } from "./offline-files.ts";

/** Not on the dev server (no sw.js), nor where the browser has no service workers or caches (private windows of some). */
const SUPPORTED = !!import.meta.env?.PROD && "serviceWorker" in navigator && "caches" in window;

/** The download going on, with how much of it is done. */
let running: { done: number; total: number } | undefined;
/** Draws the 設定 page's part again as the download goes on; nothing on other pages. */
let redraw: () => void = () => {};

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);
const sizeOf = (list: OfflineList, paths: Iterable<string>) => [...paths].reduce((n, p) => n + list.files[p]![1], 0);

/** Fetches the data not kept yet. */
async function download(): Promise<void> {
  if (running) return;
  running = { done: 0, total: 0 };
  const now = running;
  try {
    const list = await loadList(BASE, __APP_BUILD__);
    const paths = Object.keys(list.files);
    now.total = sizeOf(list, paths);
    now.done = sizeOf(list, await keptPaths(BASE, list));
    redraw();
    await fetchMissing(BASE, list, paths, (p) => {
      now.done += list.files[p]![1];
      redraw();
    });
  } finally {
    running = undefined;
  }
}

/** Starts the service worker, and goes on with a download of all the data that was cut short. */
export async function setupOffline(): Promise<void> {
  if (!SUPPORTED) return;
  try {
    await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE });
    await navigator.serviceWorker.ready;
    if (navigator.onLine && (await wantsAll(BASE))) await download();
  } catch {
    // Offline, storage full, or a newer build deployed: tried again at the next start.
  }
  redraw();
}

/** Deletes the data kept, but for what the site starts with. */
async function removeAll(): Promise<void> {
  await setWantsAll(BASE, false);
  await deleteData(BASE);
}

/** Fills `box` (設定) with what is kept and the button to keep all of it, or to delete it. */
export async function renderOffline(box: HTMLElement): Promise<void> {
  if (!SUPPORTED) {
    box.innerHTML = `<p>這個瀏覽器不支援離線使用。</p>`;
    return;
  }
  const show = (text: string, button = "", act?: () => Promise<void>, failed = "") => {
    box.innerHTML = `<p class="offline-state" role="status">${text}</p>${button ? `<p><button type="button" class="offline-act">${button}</button></p>` : ""}`;
    box.querySelector("button")?.addEventListener("click", () => {
      act!()
        .then(() => draw())
        .catch(() => draw(failed));
    });
  };
  const draw = async (message = "") => {
    if (!box.isConnected) return;
    if (running) return show(`下載中… ${running.total ? `${mb(running.done)}／${mb(running.total)} MB` : ""}`);
    let list: OfflineList;
    let kept: Set<string>;
    try {
      list = await loadList(BASE, __APP_BUILD__);
      kept = await keptPaths(BASE, list);
    } catch {
      return show("目前查不到離線資料的狀態，請連上網路後重新整理。");
    }
    if (running) return draw();
    const missing = Object.keys(list.files).filter((p) => !kept.has(p));
    // Kept, but without the worker yet (it is being installed): setupOffline draws again.
    if (!missing.length && !(await navigator.serviceWorker.getRegistration(BASE))?.active) return show("資料已下載，正在完成設定…");
    if (!missing.length) return show("全部資料已存在這台裝置，沒有網路也能使用所有功能。", "刪除離線資料", removeAll, "刪除失敗，請再試一次。");
    const start = async () => {
      // Asks the browser not to clear the data when space runs short; it may say no.
      void navigator.storage?.persist?.().catch(() => false);
      await setWantsAll(BASE, true);
      await download();
    };
    show(message || "全部資料還沒有存在這台裝置。", `下載全部資料（約 ${mb(sizeOf(list, missing))} MB）`, start, "下載沒有完成，已下載的部分會保留。請確認網路後再按一次。");
  };
  redraw = () => void draw();
  await draw();
}
