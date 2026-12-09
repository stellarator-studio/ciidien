/**
 * The header's links: 學習 and 分析 always, the other pages after them where there is room and
 * in a ☰ menu where there is not (style.css). The menu opens from its button and closes from it
 * again, on Escape, on a click elsewhere and on another page. The link of the page shown is marked
 * (aria-current), and ☰ too when that link is in the menu.
 */
import { ROUTE_CHANGE } from "./html.ts";
import { parseRoute } from "./route.ts";
import { $ } from "./ui.ts";

export function setupMenu() {
  const more = $(".links .more");
  const toggle = more.querySelector<HTMLButtonElement>(".menu-toggle")!;
  const setOpen = (open: boolean) => {
    more.toggleAttribute("data-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => setOpen(!more.hasAttribute("data-open")));
  document.addEventListener("click", (ev) => {
    if (!more.contains(ev.target as Node)) setOpen(false);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && more.hasAttribute("data-open")) {
      setOpen(false);
      toggle.focus();
    }
  });
  const mark = () => {
    setOpen(false);
    const page = parseRoute().page;
    let inMenu = false;
    document.querySelectorAll<HTMLAnchorElement>(".links a.nav").forEach((a) => {
      const here = (a.dataset.for ?? "").split(" ").includes(page);
      if (here) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
      if (here && more.contains(a)) inMenu = true;
    });
    toggle.classList.toggle("here", inMenu);
  };
  window.addEventListener(ROUTE_CHANGE, mark);
  mark();
}
