/**
 * 音韻對應 as a flow (Sankey): the sounds (tones, or initials) of one place at the left, of the other
 * at the right, a band from each to each it corresponds to, as wide as the hanzi that read so. The same
 * counts as the table under it (site/sounds.ts soundCorrespondence); a band names its table cell
 * (`data-key`), and clicking it opens that cell's hanzi. Drawn at the width it is shown (px = units),
 * so the text keeps its size and a wide screen gives the bands the room.
 */
import { esc } from "./html.ts";

/**
 * A sound at one side: its key in the counts, how it is written (SVG text), its name, what to write
 * under it (the 調類; "" none); `other`: of another group than the flow's (drawn lighter).
 */
export interface FlowTone {
  key: string;
  svg: string;
  name: string;
  sub?: string;
  outside?: boolean;
  other?: boolean;
}

/** In px: the label room each side, a bar's width, the bars' least height, between bars, a label's least room, over the bars. */
const LABEL = 50;
const BAR = 5;
const FLOW = 300;
const GAP = 7;
const LINE = 24;
const TOP = 10;
/** Of a sound's hanzi: its main way (ONE or more), a part worth naming (MAIN or more), a few (under FEW). */
const ONE = 0.7;
const MAIN = 0.2;
const FEW = 0.05;

/**
 * How a pair of sounds is coloured, in the flow and in the tables under it alike:
 * - "one" (grey): each is the other's main way, from → to and to → from (ONE or more both ways), and
 *   the two are the same (`same`: the same spelling; tones, the same 調類);
 * - "split" (dark): one of a few ways of like share, MAIN or more of a sound that has no main way, at either end;
 * - "shift" (warm): the rest that are a main way at one end only, and not a few (FEW) at the other —
 *   a regular change (each the other's main way but spelt otherwise lands here too);
 * - "few" (faint): the rest, a few hanzi.
 */
export type BandKind = "one" | "split" | "shift" | "few";
/** Drawn in this order, so that the coloured bands are on top where bands cross. */
const DRAW_ORDER: BandKind[] = ["few", "one", "shift", "split"];

/** The kinds of the pairs of `m` (a's sound → b's sound → hanzi). */
export function bandKinds(
  m: Map<string, Map<string, number>>,
  same: (a: string, b: string) => boolean = (a, b) => a === b,
): (a: string, b: string) => BandKind {
  const rowT = new Map<string, number>(), rowMax = new Map<string, number>();
  const colT = new Map<string, number>(), colMax = new Map<string, number>();
  for (const [a, to] of m)
    for (const [b, k] of to) {
      rowT.set(a, (rowT.get(a) ?? 0) + k);
      rowMax.set(a, Math.max(rowMax.get(a) ?? 0, k));
      colT.set(b, (colT.get(b) ?? 0) + k);
      colMax.set(b, Math.max(colMax.get(b) ?? 0, k));
    }
  return (a, b) => {
    const k = m.get(a)?.get(b) ?? 0;
    if (!k) return "few";
    const sf = k / rowT.get(a)!, st = k / colT.get(b)!;
    if (sf >= ONE && st >= ONE && same(a, b)) return "one";
    const rowSplit = rowMax.get(a)! / rowT.get(a)! < ONE, colSplit = colMax.get(b)! / colT.get(b)! < ONE;
    if ((rowSplit && sf >= MAIN) || (colSplit && st >= MAIN)) return "split";
    return (sf >= ONE && st >= FEW) || (st >= ONE && sf >= FEW) ? "shift" : "few";
  };
}

/** Centres for labels wanted at `ys`, moved apart to `LINE` at least, kept in [lo, hi] and in order. */
export function spread(ys: number[], lo: number, hi: number): number[] {
  const out = ys.map((y) => Math.min(Math.max(y, lo), hi));
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i]!, out[i - 1]! + LINE);
  if (out.length && out.at(-1)! > hi) {
    out[out.length - 1] = hi;
    for (let i = out.length - 2; i >= 0; i--) out[i] = Math.min(out[i]!, out[i + 1]! - LINE);
  }
  return out;
}

/**
 * The flow from `from`'s sounds to `to`'s, `width` px across; `n(a, b)`: the hanzi reading sound a
 * there and sound b here. Sounds no hanzi reads are left out. "" when nothing corresponds.
 */
export function toneFlowSvg(
  fromName: string,
  toName: string,
  from: FlowTone[],
  to: FlowTone[],
  n: (a: string, b: string) => number,
  width = 360,
  kindOf?: (a: string, b: string) => BandKind,
): string {
  const rowTotal = (a: FlowTone) => to.reduce((s, b) => s + n(a.key, b.key), 0);
  const colTotal = (b: FlowTone) => from.reduce((s, a) => s + n(a.key, b.key), 0);
  const left = from.map((t) => ({ t, total: rowTotal(t) })).filter((x) => x.total);
  const right = to.map((t) => ({ t, total: colTotal(t) })).filter((x) => x.total);
  const all = left.reduce((s, x) => s + x.total, 0);
  if (!all) return "";
  const kind =
    kindOf ?? bandKinds(new Map(left.map((a) => [a.t.key, new Map(right.map((b): [string, number] => [b.t.key, n(a.t.key, b.t.key)]).filter(([, k]) => k))])));
  const W = Math.max(width, 200);
  const most = Math.max(left.length, right.length);
  // With many sounds a side the flow is taller anyway, and the bars get the room too.
  const scale = (Math.max(FLOW, most * LINE) - (most - 1) * GAP) / all;
  // Each bar's label is at its middle: bars next to each other are kept LINE apart middle to middle
  // (thin bars get wider gaps), and a thin bar at an end LINE / 2 from the edge. The taller side sets
  // the height; the other spreads its gaps over it.
  const heights = (side: { total: number }[]) => side.map((x) => x.total * scale);
  const gaps = (hs: number[]) => hs.slice(1).map((h, i) => Math.max(GAP, LINE - (hs[i]! + h) / 2));
  const pad = (h: number) => Math.max(0, (LINE - h) / 2);
  const natural = (hs: number[]) =>
    pad(hs[0]!) + hs.reduce((s, h) => s + h, 0) + gaps(hs).reduce((s, g) => s + g, 0) + pad(hs.at(-1)!);
  const LH = heights(left), RH = heights(right);
  const flowH = Math.max(FLOW, natural(LH), natural(RH));
  const place = (hs: number[]) => {
    const extra = flowH - natural(hs);
    const gs = gaps(hs).map((g) => g + extra / (hs.length - 1));
    let y = TOP + pad(hs[0]!) + (hs.length > 1 ? 0 : extra / 2);
    return hs.map((h, i) => {
      const at = { y, h };
      y += h + (gs[i] ?? 0);
      return at;
    });
  };
  const L = place(LH), R = place(RH);
  const xl = LABEL + BAR, xr = W - LABEL - BAR;
  // Bands leave a bar in the order of the sounds they go to, and reach one in the order of those they come from.
  const outY = L.map((b) => b.y), inY = R.map((b) => b.y);
  const bands: { kind: BandKind; svg: string }[] = [];
  left.forEach((a, i) => {
    right.forEach((b, j) => {
      const k = n(a.t.key, b.t.key);
      if (!k) return;
      const h = k * scale;
      const y0 = outY[i]!, y1 = inY[j]!;
      outY[i] = y0 + h;
      inY[j] = y1 + h;
      const xm = (xl + xr) / 2;
      const w = Math.max(h, 0.8);
      const d = `M${xl} ${y0.toFixed(1)}C${xm} ${y0.toFixed(1)} ${xm} ${y1.toFixed(1)} ${xr} ${y1.toFixed(1)}V${(y1 + w).toFixed(1)}C${xm} ${(y1 + w).toFixed(1)} ${xm} ${(y0 + w).toFixed(1)} ${xl} ${(y0 + w).toFixed(1)}Z`;
      const share = k / a.total;
      const pct = Math.round(share * 100);
      const kd = kind(a.t.key, b.t.key);
      bands.push({
        kind: kd,
        svg: `<path class="tf-band k-${kd}" data-key="${esc(`tc|${a.t.key}|${b.t.key}`)}" d="${d}"><title>${esc(
          `${fromName} ${a.t.name} → ${toName} ${b.t.name}：${k} 字（${pct || "<1"}%）`,
        )}</title></path>`,
      });
    });
  });
  const bar = (x: number, at: { y: number; h: number }, t: FlowTone) =>
    `<rect class="tf-bar${t.outside ? " out" : ""}${t.other ? " other" : ""}" x="${x}" y="${at.y.toFixed(1)}" width="${BAR}" height="${Math.max(at.h, 0.8).toFixed(1)}"/>`;
  const labels = (side: { t: FlowTone; total: number }[], at: { y: number; h: number }[], x: number, anchor: "start" | "end") => {
    const ys = spread(at.map((b) => b.y + b.h / 2), TOP + LINE / 2, TOP + flowH - LINE / 2);
    return side
      .map(({ t, total }, i) => {
        const sub = [t.sub ?? t.name, total].filter((s) => s !== "").join(" ");
        return `<g class="tf-label ${anchor}${t.other ? " other" : ""}"><text class="tf-tone" x="${x}" y="${(ys[i]! - 1).toFixed(1)}">${t.svg}</text><text class="tf-name" x="${x}" y="${(ys[i]! + 10).toFixed(1)}">${esc(sub)}</text></g>`;
      })
      .join("");
  };
  const height = TOP + flowH + 6;
  return `<svg class="tone-flow" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(`${fromName}到${toName}的對應流向圖，數字同下表`)}">
    ${DRAW_ORDER.flatMap((kd) => bands.filter((x) => x.kind === kd).map((x) => x.svg)).join("")}
    ${left.map((x, i) => bar(LABEL, L[i]!, x.t)).join("")}${right.map((x, i) => bar(xr, R[i]!, x.t)).join("")}
    ${labels(left, L, LABEL - 4, "end")}${labels(right, R, xr + BAR + 4, "start")}
  </svg>`;
}
