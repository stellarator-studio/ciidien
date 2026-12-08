/**
 * The timeline beside 資料來源: a dot for each list entry, newest first, joined to the earlier ones
 * it continues. Laid out in lanes: the entry's main line keeps its lane downwards, what was merged
 * into it comes from a lane to the right. Each row draws its own part over its whole height, so the
 * lines stay joined when a row is unfolded.
 */

/** `from`, an earlier list entry, continues as `to`; the main line of `to` before what was merged into it. */
export interface TimelineEdge {
  from: string;
  to: string;
}

export interface TimelineRow {
  /** lane of the row's dot */
  lane: number;
  /** lanes of other lines going past */
  through: number[];
  /** lanes from later entries that end at the dot (its own: straight up) */
  up: number[];
  /** lanes to earlier entries that start at the dot (its own: straight down) */
  down: number[];
}

/** The rows' parts of the timeline; an entry must come after (below) those it continues as. */
export function timelineRows(keys: string[], edges: TimelineEdge[]): TimelineRow[] {
  /** per lane, the entry its line goes down to */
  const lanes: (string | undefined)[] = [];
  const free = (from: number) => {
    let i = from;
    while (lanes[i] !== undefined) i++;
    return i;
  };
  return keys.map((key) => {
    const up = lanes.flatMap((k, i) => (k === key ? [i] : []));
    const lane = up[0] ?? free(0);
    const through = lanes.flatMap((k, i) => (k !== undefined && k !== key ? [i] : []));
    for (const i of up) lanes[i] = undefined;
    const down = [...new Set(edges.filter((e) => e.to === key).map((e) => e.from))].map((from, n) => {
      const i = n ? free(lane + 1) : lane;
      lanes[i] = from;
      return i;
    });
    return { lane, through, up, down };
  });
}

/** Distances in rem: between lanes, from the top of a row to its dot, from the dot to where a joining line is straight. */
const LANE = 0.8;
const DOT = 0.98;
const BEND = 0.9;
const rem = (n: number) => `${Number(n.toFixed(3))}rem`;
const x = (lane: number) => (lane + 0.5) * LANE;

const line = (lane: number, y1: string, y2: string) => `<line x1="${rem(x(lane))}" x2="${rem(x(lane))}" y1="${y1}" y2="${y2}"/>`;

/** A curve from lane `a` at `y` down to lane `b`, `h` lower, upright at both ends. */
function curve(a: number, b: number, y: number, h: number): string {
  const [p, q] = a < b ? [0, 1] : [1, 0];
  return `<svg x="${rem(x(Math.min(a, b)))}" y="${rem(y)}" width="${rem(Math.abs(a - b) * LANE)}" height="${rem(h)}" viewBox="0 0 1 1" preserveAspectRatio="none"><path d="M${p} 0C${p} .6 ${q} .4 ${q} 1"/></svg>`;
}

function rowSvg(r: TimelineRow, width: number): string {
  const parts = [
    ...r.through.map((i) => line(i, "0", "100%")),
    ...r.up.map((i) => (i === r.lane ? line(i, "0", rem(DOT)) : curve(i, r.lane, 0, DOT))),
    ...r.down.map((i) => (i === r.lane ? line(i, rem(DOT), "100%") : curve(r.lane, i, DOT, BEND) + line(i, rem(DOT + BEND), "100%"))),
  ];
  return `<svg class="tl-line" style="width:${rem(width * LANE)}" aria-hidden="true">${parts.join("")}<circle cx="${rem(x(r.lane))}" cy="${rem(DOT)}" r="0.24rem"/></svg>`;
}

/**
 * The rows with the timeline at their left; those without a key (no history given) have no dot.
 * Only the rows when none continues another.
 */
export function timelineHtml(rows: { key?: string; html: string }[], edges: TimelineEdge[]): string {
  if (!edges.length) return rows.map((r) => r.html).join("");
  const laid = timelineRows(rows.flatMap((r) => (r.key === undefined ? [] : [r.key])), edges);
  const width = 1 + Math.max(...laid.flatMap((r) => [r.lane, ...r.through, ...r.up, ...r.down]));
  let n = 0;
  return `<div class="timeline" style="--tl:${rem(width * LANE)}">${rows
    .map((r) => `<div class="tl-row">${r.key === undefined ? "" : rowSvg(laid[n++]!, width)}${r.html}</div>`)
    .join("")}</div>`;
}
