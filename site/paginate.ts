/**
 * A list page's sheets for printing, laid out here rather than by the browser: each category's entries in two columns,
 * a sheet's left column filled before its right, the last sheet of a category balanced; a category of 8 entries or
 * more on a new sheet after another such, a shorter one kept whole. Laid out so, the 目錄 can give each category's
 * sheet, and Safari prints the two columns as Chrome does (it printed CSS columns over sheets in one).
 *
 * The entries are measured in a hidden frame of the sheet's width with the print styles (style.css @media print) on,
 * then copied into the sheets (.sheets, shown in print in place of the categories, which stay as they are).
 */

/** CSS px in a millimetre. */
const MM = 96 / 25.4;
/** The page area of an A4 sheet (style.css @page: margins 17mm 14mm 16mm). */
const PAGE_W = (210 - 14 * 2) * MM;
const PAGE_H = (297 - 17 - 16) * MM;
/** The gap between the two columns (style.css .seg-cols). */
const GAP = 7 * MM;
/** The share of a sheet's height filled: room for the browser's rounding, so no sheet runs over to another. */
const FILL = 0.975;
/** A category of this many entries or more starts a new sheet after another such (style.css .fold-card). */
const LONG = 8;

/** A category's part on one sheet: its band (where it starts) and the entries of each column, by number. */
interface Part {
  card: number;
  band: boolean;
  left: number[];
  right: number[];
}

/** Every style rule in force on paper, as the screen's: @media print as @media all, @media screen and @page left out. */
function paperCss(): string {
  const out: string[] = [];
  const walk = (rules: CSSRuleList) => {
    for (const r of rules) {
      if (r instanceof CSSMediaRule) {
        const m = r.media.mediaText;
        if (/\bprint\b/.test(m) && !/\bscreen\b/.test(m)) out.push(`@media all {${[...r.cssRules].map((x) => x.cssText).join("\n")}}`);
        else if (!/\bscreen\b/.test(m) || /\bprint\b/.test(m)) out.push(r.cssText);
      } else if (!(r instanceof CSSPageRule)) out.push(r.cssText);
    }
  };
  for (const s of document.styleSheets) {
    try {
      walk(s.cssRules);
    } catch {
      // a style sheet of another site's: not readable, and not this site's layout
    }
  }
  return out.join("\n");
}

/**
 * Measures of a list page on paper: the sheets of its title and 目錄 (which ends its last: style.css .print-toc), else
 * the height above its first category on the first sheet; each category's band and entries.
 */
interface Measures {
  toc: number;
  top: number;
  band: number[];
  gap: number[];
  rows: number[][];
}

/** The page `root` (its categories unfolded) measured on paper, in a hidden frame of the sheet's width. */
async function measure(root: HTMLElement, cards: HTMLElement[]): Promise<Measures> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${PAGE_W}px;height:${PAGE_H}px;border:0;visibility:hidden`;
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const html = document.documentElement;
    doc.open();
    // Each category's entries in one column of a sheet's column's width, to measure one by one: so from the start,
    // as CSS columns (style.css) took most of the time laying them out, balancing them again and again.
    const oneColumn = `.fold-card > .wordlist { column-count: auto !important; width: calc((100% - ${GAP}px) / 2); }`;
    doc.write(
      `<!DOCTYPE html><html class="${html.className}" lang="${html.lang}"><head><base href="${document.baseURI}"><style>${paperCss()}</style><style>${oneColumn}</style></head><body></body></html>`,
    );
    doc.close();
    // The site's fonts (style.css @font-face) loaded before the page is put in: each that came in later had the whole
    // frame laid out again, seconds each.
    await Promise.all([...doc.fonts].map((f) => f.load().catch(() => undefined)));
    doc.body.innerHTML = `<main id="app">${root.innerHTML}</main>`;
    await doc.fonts.ready;
    const copies = cards.map((c) => doc.getElementById(c.id)!);
    const y = (x: Element) => x.getBoundingClientRect().top;
    const after = (x: Element) => parseFloat(doc.defaultView!.getComputedStyle(x).marginBottom) || 0;
    // The 目錄's rows over sheets, as the browser breaks them (a row not split).
    let top = y(copies[0]!) - y(doc.documentElement);
    let toc = 0;
    const tocRows = [...doc.querySelectorAll(".print-toc li")];
    if (tocRows.length) {
      let used = y(tocRows[0]!) - y(doc.documentElement);
      toc = 1;
      for (const li of tocRows) {
        const h = li.getBoundingClientRect().height;
        if (used + h > PAGE_H) [toc, used] = [toc + 1, 0];
        used += h;
      }
      top = 0;
    }
    const band: number[] = [];
    const gap: number[] = [];
    const rows = copies.map((card) => {
      const summary = card.querySelector(":scope > summary")!;
      band.push(summary.getBoundingClientRect().height + after(summary));
      gap.push(after(card));
      const lis = [...card.querySelectorAll(":scope > ol.wordlist > li")];
      const tops = lis.map(y);
      return lis.map((li, i) => (i + 1 < lis.length ? tops[i + 1]! - tops[i]! : li.getBoundingClientRect().height + after(li)));
    });
    return { toc, top, band, gap, rows };
  } finally {
    frame.remove();
  }
}

/** The sheets: each a list of category parts. */
function layOut(m: Measures): Part[][] {
  const room = PAGE_H * FILL;
  const sheets: Part[][] = [[]];
  let used = m.top;
  const fresh = () => used === (sheets.length === 1 ? m.top : 0);
  const next = () => {
    sheets.push([]);
    used = 0;
  };
  const sum = (hs: number[], from: number, to: number) => hs.slice(from, to).reduce((a, b) => a + b, 0);
  let lastLong = false;
  m.rows.forEach((hs, card) => {
    const long = hs.length >= LONG;
    if (card > 0 && long && lastLong && !fresh()) next();
    lastLong = long;
    let i = 0;
    let band = true;
    while (i < hs.length) {
      const head = band ? m.band[card]! : 0;
      // The rest balanced in two columns: where it fits, the category ends on this sheet.
      const total = sum(hs, i, hs.length);
      let split = i + 1;
      let tall = Infinity;
      for (let s = i + 1, left = 0; s <= hs.length; s++) {
        left += hs[s - 1]!;
        const h = Math.max(left, total - left);
        if (h < tall) [tall, split] = [h, s];
      }
      if (head + tall <= room - used) {
        sheets.at(-1)!.push({ card, band, left: range(i, split), right: range(split, hs.length) });
        used += head + tall + m.gap[card]!;
        return;
      }
      // A short category whole on the next sheet; a long one (or one longer than a sheet) over this one's columns.
      if (!fresh() && (!long || head + hs[i]! > room - used)) {
        next();
        continue;
      }
      const fill = (from: number) => {
        let to = from;
        let h = 0;
        while (to < hs.length && h + hs[to]! <= room - used - head) h += hs[to++]!;
        return to === from && from < hs.length && fresh() ? from + 1 : to;
      };
      const mid = fill(i);
      const end = fill(mid);
      sheets.at(-1)!.push({ card, band, left: range(i, mid), right: range(mid, end) });
      i = end;
      band = false;
      next();
    }
  });
  if (!sheets.at(-1)!.length) sheets.pop();
  return sheets;
}

/**
 * The page zoomed out on paper whose page area is smaller than the sheets laid out for, so each sheet still fits on
 * one: Safari laid pages out at 1.25 CSS px a point until WebKit's 2026-10 change to 96 px an inch (A4 7% smaller than
 * Chrome's), and on iPhones and iPads its own margins in place of @page's. A media query sees the page area, in CSS
 * px unzoomed: each step's rule where the area is narrower or shorter than the sheet at the step above, the last
 * matching (the smallest) in force. Added after measuring (paperCss would take it as @media all).
 *
 * In WebKit, also zoomed in where the page area is larger, as far as both its width and height allow (the last
 * matching, the largest, in force), the page as wide as the sheets were measured at so its lines break there: iOS
 * (Safari and Chrome, both WebKit) laid A4 out some 1.27 times as many CSS px as Chrome, then shrank it to the paper,
 * so the sheets filled 70% of each page, their type 0.76 times Chrome's. Not in Chrome: its media queries see the
 * whole paper, margins and all (A4 794 px across for a page area of 688), and these would zoom the page past its area.
 * WebKit's are taken to see the area it lays out (iOS: about 877 px); not tried in WebKit here.
 */
function fitCss(): string {
  const rules: string[] = [];
  for (let k = 99; k >= 60; k--) {
    const above = (k + 1) / 100;
    rules.push(
      `@media print and (max-width: ${(PAGE_W * above - 1).toFixed(1)}px), print and (max-height: ${(PAGE_H * above - 1).toFixed(1)}px) { html { zoom: ${k / 100}; } }`,
    );
  }
  const larger: string[] = [`@media print { main { width: ${PAGE_W.toFixed(1)}px; } }`];
  // A step's rule where the area holds the sheet at the step above: a little room, as FILL leaves.
  for (let k = 101; k <= 200; k++) {
    const above = (k + 1) / 100;
    larger.push(`@media print and (min-width: ${(PAGE_W * above).toFixed(1)}px) and (min-height: ${(PAGE_H * above).toFixed(1)}px) { html { zoom: ${k / 100}; } }`);
  }
  // Only WebKit knows the font keyword (style.css uses it so too).
  rules.push(`@supports (font: -apple-system-body) {\n${larger.join("\n")}\n}`);
  return rules.join("\n");
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => from + k);

/**
 * Lays the list page `root` out in sheets for printing (its categories unfolded, their examples in), the 目錄 given each
 * category's sheet. Undone by unpaginate.
 */
export async function paginate(root: HTMLElement): Promise<void> {
  unpaginate(root);
  const cards = [...root.querySelectorAll<HTMLDetailsElement>("details.fold-card:has(> ol.wordlist)")];
  if (!cards.length || cards.some((c) => c.parentElement !== cards[0]!.parentElement)) return;
  cards.forEach((c, k) => (c.id ||= `cat-${k + 1}`));
  const m = await measure(root, cards);
  const sheets = layOut(m);
  const at = new Map<number, number>();
  const html = sheets
    .map((parts, n) => {
      const body = parts
        .map((p) => {
          if (p.band) at.set(p.card, m.toc + n + 1);
          const card = cards[p.card]!;
          const ol = card.querySelector<HTMLElement>(":scope > ol.wordlist")!;
          const lis = ol.children;
          const col = (ks: number[]) => `<ol class="${ol.className}">${ks.map((k) => (lis[k] as HTMLElement).outerHTML).join("")}</ol>`;
          return `<div class="fold-card seg"${p.band ? ` id="sheet-${card.id}"` : ""}>${p.band ? card.querySelector(":scope > summary")!.outerHTML : ""}<div class="seg-cols">${col(p.left)}${col(p.right)}</div></div>`;
        })
        .join("");
      return `<div class="sheet">${body}</div>`;
    })
    .join("");
  cards[0]!.insertAdjacentHTML("beforebegin", `<div class="sheets">${html}</div>`);
  cards[0]!.parentElement!.classList.add("paged");
  document.head.append(Object.assign(document.createElement("style"), { id: "sheet-fit", textContent: fitCss() }));
  // The 目錄: each category's sheet, its link to the category's part there.
  root.querySelectorAll<HTMLAnchorElement>(".print-toc a[data-card]").forEach((a) => {
    const k = Number(a.dataset.card);
    a.href = `#sheet-${cards[k]!.id}`;
    a.querySelector(".toc-page")!.textContent = String(at.get(k) ?? "");
  });
}

/** The page as before paginate: the categories printed as CSS columns again, the 目錄 without sheets. */
export function unpaginate(root: HTMLElement) {
  root.querySelector(".sheets")?.remove();
  document.getElementById("sheet-fit")?.remove();
  root.querySelector(".paged")?.classList.remove("paged");
  root.querySelectorAll<HTMLAnchorElement>(".print-toc a[data-card]").forEach((a) => {
    a.href = `#cat-${Number(a.dataset.card) + 1}`;
    a.querySelector(".toc-page")!.textContent = "";
  });
}
