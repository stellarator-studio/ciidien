/**
 * Where the site is served from, with a final slash (vite `base`: "/ciidien/" on GitHub Pages);
 * every address of a page starts with it. "/" outside vite (scripts, tests).
 */
export const BASE: string = import.meta.env?.BASE_URL ?? "/";

/** Event on window when another page's address is shown (a link followed, back or forward), before it is drawn (site/route.ts). */
export const ROUTE_CHANGE = "routechange";

/** Escapes text for use in html content and attribute values. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Text with its line breaks kept. */
export const linesHtml = (s: string) => esc(s).replace(/\n/g, "<br>");

export const dialectChip = (label: string) => `<span class="badge dc">${esc(label)}</span>`;

/** An example sentence (its text and translation given as HTML), with its tag (歇後語 …) and `extra` HTML after it. */
export const exampleItem = (textHtml: string, tag: string, translationHtml = "", extra = "", cls = "") =>
  `<li><p class="ex${cls ? ` ${cls}` : ""}">${textHtml}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</p>${translationHtml ? `<p class="tr">${translationHtml}</p>` : ""}${extra}</li>`;

/** A word's page, opened at dialect `d` (its example tab, its row marked) when given. */
export const wordHref = (id: number, d?: number) => `${BASE}w/${id}${d === undefined ? "" : `?d=${d}`}`;
