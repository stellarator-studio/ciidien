/**
 * The timeline beside 資料來源: a dot for each list entry, newest first, joined to the earlier ones
 * it continues. Laid out in lanes: the entry's main line keeps its lane downwards, what was merged
 * into it comes from a lane to the right. Where an entry was split, the line to what was split off is
 * dashed, as is the one of another word's entry merged into it; another word's has a hollow dot. Each row draws its own part over its whole height, so the
 * lines stay joined when a row is unfolded.
 */

/** `from`, an earlier list entry, continues as `to`; the main line of `to` before what was merged into it. */
export interface TimelineEdge {
  from: string;
  to: string;
  /** only part of `from` went on so, split off, or it is another word's: a dashed line */
  aside?: boolean;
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
  /** the lanes whose line is dashed (TimelineEdge.aside), if any: of `through` and `up`, */
  dashed?: number[];
  /** and of `down` */
  dashedDown?: number[];
}

/** The rows' parts of the timeline; an entry must come after (below) those it continues as. */
export function timelineRows(keys: string[], edges: TimelineEdge[]): TimelineRow[] {
  /** per lane, the entry its line goes down to */
  const lanes: (string | undefined)[] = [];
  const dashed = new Set<number>();
  const free = (from: number) => {
    let i = from;
    while (lanes[i] !== undefined) i++;
    return i;
  };
  return keys.map((key) => {
    const up = lanes.flatMap((k, i) => (k === key ? [i] : []));
    const lane = up.find((i) => !dashed.has(i)) ?? up[0] ?? free(0);
    const through = lanes.flatMap((k, i) => (k !== undefined && k !== key ? [i] : []));
    const dashes = [...through, ...up].filter((i) => dashed.has(i));
    for (const i of up) {
      lanes[i] = undefined;
      dashed.delete(i);
    }
    const into = edges.filter((e) => e.to === key);
    const dashedDown: number[] = [];
    const down = [...new Set(into.map((e) => e.from))].map((from, n) => {
      const i = n ? free(lane + 1) : lane;
      lanes[i] = from;
      if (into.every((e) => e.from !== from || e.aside)) {
        dashed.add(i);
        dashedDown.push(i);
      }
      return i;
    });
    return { lane, through, up, down, ...(dashes.length ? { dashed: dashes } : {}), ...(dashedDown.length ? { dashedDown } : {}) };
  });
}

/** Distances in rem: between lanes, from the top of a row to its dot, from the dot to where a joining line is straight. */
const LANE = 0.8;
const DOT = 0.98;
const BEND = 0.9;
const rem = (n: number) => `${Number(n.toFixed(3))}rem`;
const DASHED = ` class="aside"`;
const x = (lane: number) => (lane + 0.5) * LANE;

const line = (lane: number, y1: string, y2: string, dashed = false) => `<line${dashed ? DASHED : ""} x1="${rem(x(lane))}" x2="${rem(x(lane))}" y1="${y1}" y2="${y2}"/>`;

/** A curve from lane `a` at `y` down to lane `b`, `h` lower, upright at both ends. */
function curve(a: number, b: number, y: number, h: number, dashed = false): string {
  const [p, q] = a < b ? [0, 1] : [1, 0];
  return `<svg x="${rem(x(Math.min(a, b)))}" y="${rem(y)}" width="${rem(Math.abs(a - b) * LANE)}" height="${rem(h)}" viewBox="0 0 1 1" preserveAspectRatio="none"><path${dashed ? DASHED : ""} d="M${p} 0C${p} .6 ${q} .4 ${q} 1"/></svg>`;
}

function rowSvg(r: TimelineRow, width: number, hollow = false): string {
  const dashed = (i: number) => !!r.dashed?.includes(i);
  const dashedDown = (i: number) => !!r.dashedDown?.includes(i);
  const parts = [
    ...r.through.map((i) => line(i, "0", "100%", dashed(i))),
    ...r.up.map((i) => (i === r.lane ? line(i, "0", rem(DOT), dashed(i)) : curve(i, r.lane, 0, DOT, dashed(i)))),
    ...r.down.map((i) => (i === r.lane ? line(i, rem(DOT), "100%", dashedDown(i)) : curve(r.lane, i, DOT, BEND, dashedDown(i)) + line(i, rem(DOT + BEND), "100%", dashedDown(i)))),
  ];
  return `<svg class="tl-line" style="width:${rem(width * LANE)}" aria-hidden="true">${parts.join("")}<circle${hollow ? DASHED : ""} cx="${rem(x(r.lane))}" cy="${rem(DOT)}" r="0.24rem"/></svg>`;
}

/**
 * The rows with the timeline at their left; those without a key (no history given) have no dot, those
 * of another word (`hollow`) a hollow one.
 * Only the rows when none continues another.
 */
export function timelineHtml(rows: { key?: string; html: string; hollow?: boolean }[], edges: TimelineEdge[]): string {
  if (!edges.length) return rows.map((r) => r.html).join("");
  const laid = timelineRows(rows.flatMap((r) => (r.key === undefined ? [] : [r.key])), edges);
  const width = 1 + Math.max(...laid.flatMap((r) => [r.lane, ...r.through, ...r.up, ...r.down]));
  let n = 0;
  return `<div class="timeline" style="--tl:${rem(width * LANE)}">${rows
    .map((r) => `<div class="tl-row">${r.key === undefined ? "" : rowSvg(laid[n++]!, width, r.hollow)}${r.html}</div>`)
    .join("")}</div>`;
}
