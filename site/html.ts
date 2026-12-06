/** Escapes text for use in html content and attribute values. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** An example sentence (its text and translation given as HTML), with its tag (歇後語 …) and `extra` HTML after it. */
export const exampleItem = (textHtml: string, tag: string, translationHtml = "", extra = "") =>
  `<li><p class="ex">${textHtml}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</p>${translationHtml ? `<p class="tr">${translationHtml}</p>` : ""}${extra}</li>`;

/** A word's page, opened at dialect `d` (its example tab, its row marked) when given. */
export const wordHash = (id: number, d?: number) => `#/w/${id}${d === undefined ? "" : `?d=${d}`}`;
