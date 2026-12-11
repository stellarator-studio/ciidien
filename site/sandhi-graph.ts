/**
 * 連讀變調 of one place as a state diagram: a node per tone, an arrow to the tone it changes to,
 * the tones of the syllable after it small beside it. Tones go by mark and 調值 (vˊ 24, vd for
 * 入聲), the 調類 small and grey in the nodes only. Nodes and arrows come from the rules the readings
 * follow (src/phonology.ts toneChanges); only where the nodes stand is set by hand here, a tone at
 * the same place in every diagram.
 */
import type { DialectId } from "../src/model.ts";
import { toneChanges, toneSystem, type ToneChange, type ToneSystem } from "../src/phonology.ts";
import { esc } from "./html.ts";
import { isTone, markOf, rhyme } from "./pinyin.ts";

/** 調值 that a change gives and no tone of the place has, by their shape. */
const SHAPES: Record<string, string> = { "33": "中平調", "55": "高平調", "5": "高促調", "3": "中促調" };

interface GraphNode {
  /** the 調類, 「陰入-ø」 for the second of two of a name, or the shape of a 調值 that is no tone of the place */
  key: string;
  value: string;
  checked: boolean;
  /** a tone of the place, not only what another changes to */
  own: boolean;
}

interface GraphEdge {
  from: GraphNode;
  to: GraphNode;
  change: ToneChange;
}

/** The tones of a place and their changes. */
export function sandhiGraph(dialect: DialectId, variety = ""): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const { tones } = toneSystem(dialect, variety);
  const nodes = tones.map((t, i): GraphNode => {
    const second = tones.findIndex((x) => x.name === t.name) < i;
    return { key: second ? `${t.name}-ø` : t.name, value: t.value, checked: t.checked, own: true };
  });
  const edges = tones.flatMap((t, i) =>
    toneChanges(dialect, variety, t).map((change): GraphEdge => {
      let to = nodes.find((n) => n.value === change.value && n.checked === t.checked);
      if (!to) nodes.push((to = { key: SHAPES[change.value] ?? change.value, value: change.value, checked: t.checked, own: false }));
      return { from: nodes[i]!, to, change };
    }),
  );
  // 饒平 超陰入: the rules say nothing of it. (大埔 超陰平 is what 陰平 changes to.)
  return { nodes: nodes.filter((n) => !n.key.startsWith("超") || edges.some((e) => e.to === n)), edges };
}

/**
 * Where the nodes stand, [column, row], the same in every place's diagram: 陰 over 陽, as far as
 * there are both. No place has two nodes on one spot.
 */
export const SPOTS: Record<string, [number, number]> = {
  陰平: [0, 0],
  上聲: [1, 0],
  陰去: [2, 0],
  高平調: [2, 0],
  高促調: [2, 0],
  陰入: [3, 0],
  陽平: [0, 1],
  中平調: [1, 1],
  超陰平: [1, 1],
  陽去: [2, 1],
  去聲: [2, 1],
  陽入: [3, 1],
  // 詔安 only, under what they change to or from
  "陰入-ø": [2, 2],
  中促調: [3, 2],
};

/** In the diagram's units (360 across): a node's radius, between columns and rows, a label's lines, from an arrow to its label. */
const R = 25;
const COLUMN = 94;
const ROW = 120;
const LINE = 12;
const SIDE = 6;

/** 「vˊ 24」 in the diagram, the 調值 underlined where the book does (toneValueHtml); one no tone of the system has, the number alone. */
export const toneSvg = (sys: ToneSystem, { value, checked }: { value: string; checked: boolean }) =>
  `${isTone(sys, value, checked) ? `${rhyme(checked)}${esc(markOf(sys, value, checked))}` : ""}<tspan dx="${isTone(sys, value, checked) ? 1.5 : 0}"${sys.underline && checked ? ` text-decoration="underline"` : ""}>${value}</tspan>`;

/** The lines of an arrow's label: the tones after, 「任何」, or the one tone it is not (「vˇ 11」「以外」). */
function labelLines(sys: ToneSystem, { before, except }: ToneChange): string[] {
  if (!except.length) return ["任何"];
  if (except.length === 1) return [toneSvg(sys, except[0]!), "以外"];
  return before.map((t) => toneSvg(sys, t));
}

/** The diagram of a place named `name`; `id`: its own among the page's diagrams. */
export function sandhiGraphSvg(id: string, name: string, dialect: DialectId, variety = ""): string {
  const { nodes, edges } = sandhiGraph(dialect, variety);
  const sys = toneSystem(dialect, variety);
  const rowOf = (n: GraphNode) => SPOTS[n.key]![1];
  const isLevel = (e: GraphEdge) => rowOf(e.from) === rowOf(e.to);
  const heightOf = (e: GraphEdge) => labelLines(sys, e.change).length * LINE;
  // Room over the first row and under the last: the nodes, or the labels of their level arrows.
  const room = (row: number) => Math.max(R, ...edges.filter((e) => isLevel(e) && rowOf(e.from) === row).map((e) => SIDE + heightOf(e))) + 4;
  const last = Math.max(...nodes.map(rowOf));
  const top = room(0);
  const at = (n: GraphNode): [number, number] => [R + 2 + SPOTS[n.key]![0] * COLUMN, top + rowOf(n) * ROW];
  const arrow = (e: GraphEdge) => {
    const [x1, y1] = at(e.from);
    const [x2, y2] = at(e.to);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
    // Two tones changing to each other: the arrows side by side, each with its label outside.
    const both = edges.some((o) => o.from === e.to && o.to === e.from);
    const off = both ? 8 : 0;
    const [ox, oy] = [uy * off, -ux * off];
    const gap = Math.sqrt(R * R - off * off);
    const point = (x: number, y: number, k: number) => `${(x + ox + ux * k).toFixed(1)} ${(y + oy + uy * k).toFixed(1)}`;
    const [mx, my] = [(x1 + x2) / 2 + ox, (y1 + y2) / 2 + oy];
    const lines = labelLines(sys, e.change);
    const h = heightOf(e);
    // A level arrow's label stands over it in the first row, else under it; an upright one's at its right, the
    // one going back at its left; a slanting one's where its upper side is: there it is clear of the line.
    const upright = x1 === x2;
    const left = upright ? both && ox < 0 : ux * uy < 0;
    const beside = SIDE + (upright ? 0 : (Math.abs(ux / uy) * h) / 2);
    const [x, y, anchor] = isLevel(e)
      ? [mx, rowOf(e.from) === 0 ? my - SIDE - h : my + SIDE, "middle"]
      : [left ? mx - beside : mx + beside, my - h / 2, left ? "end" : "start"];
    return `<path class="sg-arrow" marker-end="url(#sg-${id})" d="M${point(x1, y1, gap)}L${point(x2, y2, -gap - 3)}"/><g class="sg-label ${anchor}">${lines
      .map((l, i) => `<text x="${x.toFixed(1)}" y="${(y + i * LINE + 9.5).toFixed(1)}">${l}</text>`)
      .join("")}</g>`;
  };
  const circle = (n: GraphNode) => {
    const [x, y] = at(n);
    return `<g class="sg-node${n.own ? "" : " new"}"><circle cx="${x}" cy="${y}" r="${R}"/><text class="sg-tone" x="${x}" y="${y + 3}">${toneSvg(sys, n)}</text><text class="sg-name" x="${x}" y="${y + 15}">${esc(n.key)}</text></g>`;
  };
  const height = top + last * ROW + room(last);
  return `<svg class="sandhi-graph" viewBox="0 0 360 ${height}" role="img" aria-label="${esc(`${name}變調圖，內容同下面的規則`)}"><defs><marker id="sg-${id}" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>${edges.map(arrow).join("")}${nodes.map(circle).join("")}</svg>`;
}
