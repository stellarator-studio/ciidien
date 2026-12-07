/**
 * 連讀變調 of one place as a state diagram: a node per tone, an arrow to the tone it changes to,
 * labelled with the 調類 of the syllable after it. Nodes and arrows come from the rules the readings
 * follow (src/phonology.ts toneChanges); only where the nodes stand is set by hand here, a tone at
 * the same place in every diagram.
 */
import type { DialectId } from "../src/model.ts";
import { toneChanges, toneSystem, type ToneChange } from "../src/phonology.ts";
import { esc } from "./html.ts";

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

/** A node's radius, and the line height of the labels, in the diagram's units (360 across). */
const R = 24;
const LINE = 13;

/** 「＋任何」, 「＋陰平以外」, or the 調類, `n` to a line. */
function labelLines({ before, except }: ToneChange, n: number): string[] {
  if (!except.length) return ["＋任何"];
  if (except.length === 1) return [`＋${except[0]}`, "以外"];
  const lines: string[] = [];
  for (let i = 0; i < before.length; i += n) lines.push(before.slice(i, i + n).join(" "));
  return [`＋${lines[0]}`, ...lines.slice(1)];
}

/** The diagram of a place named `name`; `id`: its own among the page's diagrams. */
export function sandhiGraphSvg(id: string, name: string, dialect: DialectId, variety = ""): string {
  const { nodes, edges } = sandhiGraph(dialect, variety);
  const { underline } = toneSystem(dialect, variety);
  const at = (n: GraphNode): [number, number] => {
    const [col, row] = SPOTS[n.key]!;
    return [26 + col * 94, 60 + row * 112];
  };
  const arrow = ({ from, to, change }: GraphEdge) => {
    const [x1, y1] = at(from);
    const [x2, y2] = at(to);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
    // Two tones changing to each other: the arrows side by side, each with its label outside.
    const both = edges.some((e) => e.from === to && e.to === from);
    const off = both ? 8 : 0;
    const [ox, oy] = [uy * off, -ux * off];
    const gap = Math.sqrt(R * R - off * off);
    const point = (x: number, y: number, k: number) => `${(x + ox + ux * k).toFixed(1)} ${(y + oy + uy * k).toFixed(1)}`;
    const [mx, my] = [(x1 + x2) / 2 + ox, (y1 + y2) / 2 + oy];
    const level = y1 === y2;
    const upright = x1 === x2;
    const lines = labelLines(change, level ? 1 : 2);
    const rest = (lines.length - 1) * LINE;
    // A level arrow's label stands outside the two rows: over it in the first, else under it. An
    // upright one's stands at its right, the one going back at its left; a slanting one's over it.
    const left = upright ? both && ox < 0 : ux * uy < 0;
    const side = left ? -7 : 7;
    const [x, y] = level ? [mx, SPOTS[from.key]![1] === 0 ? my - 7 - rest : my + 16] : [mx + side, upright ? my + 4 - rest / 2 : my - 3 - rest];
    const text = lines.map((l, i) => `<tspan x="${x.toFixed(1)}" y="${(y + i * LINE).toFixed(1)}">${esc(l)}</tspan>`).join("");
    return `<path class="sg-arrow" marker-end="url(#sg-${id})" d="M${point(x1, y1, gap)}L${point(x2, y2, -gap - 3)}"/><text class="sg-label${level ? "" : left ? " left" : " right"}">${text}</text>`;
  };
  const circle = (n: GraphNode) => {
    const [x, y] = at(n);
    const short = underline && n.checked ? ` text-decoration="underline"` : "";
    return `<g class="sg-node${n.own ? "" : " new"}"><circle cx="${x}" cy="${y}" r="${R}"/><text x="${x}" y="${y - 2}">${esc(n.key)}</text><text class="sg-value" x="${x}" y="${y + 14}"${short}>${n.value}</text></g>`;
  };
  const height = Math.max(...nodes.map((n) => at(n)[1])) + R + 28;
  return `<svg class="sandhi-graph" viewBox="0 0 360 ${height}" role="img" aria-label="${esc(`${name}變調圖，內容同下面的規則`)}"><defs><marker id="sg-${id}" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>${edges.map(arrow).join("")}${nodes.map(circle).join("")}</svg>`;
}
