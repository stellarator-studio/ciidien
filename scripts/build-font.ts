/**
 * Fallback font for the rare hanzi phones often lack (CJK Ext-A, Ext-B and beyond, 𠊎):
 * subsets of 全字庫正宋體 (TW-Sung, 國家發展委員會, Open Government Data License) holding only
 * the characters that appear in data/.
 *
 *   .work/fonts/src/TW-Sung-98_1.ttf, TW-Sung-Ext-B-98_1.ttf   (from Fonts_Sung.zip, not in git)
 *     → site/public/fonts/han-ext-a.woff   U+3400–4DBF (and other BMP characters, none yet)
 *     → site/public/fonts/han-ext-b.woff   U+20000–3FFFF
 *     → site/public/fonts/han-ext.json     { covered, missing }: build-site-data checks that every
 *                                          rare character of data/ is in one of the two
 *
 * Download: https://www.cns11643.gov.tw/opendata/Fonts_Sung.zip (unzip the two .ttf files into
 * .work/fonts/src). Run again whenever data/ gains new rare characters: npm run font
 *
 * A small TrueType subsetter (glyf outlines, no layout tables) written out as WOFF 1.0 with zlib,
 * so no font tooling needs installing.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { deflateSync } from "node:zlib";
import { rareHanIn, type FontCoverage } from "../src/rare-han.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const SRC = join(ROOT, ".work/fonts/src");
const OUT = join(ROOT, "site/public/fonts");

// ------------------------------------------------------------ reading

interface Font {
  buf: Buffer;
  tables: Map<string, Buffer>;
}

function readFont(path: string): Font {
  const buf = readFileSync(path);
  const n = buf.readUInt16BE(4);
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < n; i++) {
    const p = 12 + 16 * i;
    const tag = buf.toString("latin1", p, p + 4);
    const off = buf.readUInt32BE(p + 8);
    const len = buf.readUInt32BE(p + 12);
    tables.set(tag, buf.subarray(off, off + len));
  }
  return { buf, tables };
}

const table = (f: Font, tag: string) => {
  const t = f.tables.get(tag);
  if (!t) throw new Error(`font has no ${tag} table`);
  return t;
};

/** Code point → glyph ID, from the Windows Unicode cmap (format 12 if there is one, else 4). */
function readCmap(f: Font): Map<number, number> {
  const cmap = table(f, "cmap");
  const n = cmap.readUInt16BE(2);
  const subs: { pid: number; eid: number; off: number }[] = [];
  for (let i = 0; i < n; i++) subs.push({ pid: cmap.readUInt16BE(4 + 8 * i), eid: cmap.readUInt16BE(6 + 8 * i), off: cmap.readUInt32BE(8 + 8 * i) });
  const map = new Map<number, number>();
  const full = subs.find((s) => s.pid === 3 && s.eid === 10 && cmap.readUInt16BE(s.off) === 12);
  if (full) {
    const groups = cmap.readUInt32BE(full.off + 12);
    for (let g = 0; g < groups; g++) {
      const p = full.off + 16 + 12 * g;
      const start = cmap.readUInt32BE(p);
      const end = cmap.readUInt32BE(p + 4);
      const gid = cmap.readUInt32BE(p + 8);
      for (let c = start; c <= end; c++) map.set(c, gid + c - start);
    }
    return map;
  }
  const bmp = subs.find((s) => s.pid === 3 && s.eid === 1 && cmap.readUInt16BE(s.off) === 4);
  if (!bmp) throw new Error("no Windows Unicode cmap");
  const o = bmp.off;
  const segs = cmap.readUInt16BE(o + 6) / 2;
  const ends = o + 14;
  const starts = ends + 2 * segs + 2;
  const deltas = starts + 2 * segs;
  const ranges = deltas + 2 * segs;
  for (let s = 0; s < segs; s++) {
    const end = cmap.readUInt16BE(ends + 2 * s);
    const start = cmap.readUInt16BE(starts + 2 * s);
    const delta = cmap.readInt16BE(deltas + 2 * s);
    const ro = cmap.readUInt16BE(ranges + 2 * s);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let gid: number;
      if (ro === 0) gid = (c + delta) & 0xffff;
      else {
        const p = ranges + 2 * s + ro + 2 * (c - start);
        gid = cmap.readUInt16BE(p);
        if (gid) gid = (gid + delta) & 0xffff;
      }
      if (gid) map.set(c, gid);
    }
  }
  return map;
}

function glyphData(f: Font, gid: number): Buffer {
  const loca = table(f, "loca");
  const long = table(f, "head").readInt16BE(50) === 1;
  const at = (i: number) => (long ? loca.readUInt32BE(4 * i) : loca.readUInt16BE(2 * i) * 2);
  return table(f, "glyf").subarray(at(gid), at(gid + 1));
}

// Composite glyph flags
const ARG_WORDS = 0x0001;
const HAVE_SCALE = 0x0008;
const MORE = 0x0020;
const XY_SCALE = 0x0040;
const TWO_BY_TWO = 0x0080;

/** Offsets of the component glyph indices in a composite glyph (empty for a simple glyph). */
function componentOffsets(g: Buffer): number[] {
  if (g.length < 10 || g.readInt16BE(0) >= 0) return [];
  const out: number[] = [];
  let p = 10;
  for (;;) {
    const flags = g.readUInt16BE(p);
    out.push(p + 2);
    p += 4 + (flags & ARG_WORDS ? 4 : 2);
    if (flags & HAVE_SCALE) p += 2;
    else if (flags & XY_SCALE) p += 4;
    else if (flags & TWO_BY_TWO) p += 8;
    if (!(flags & MORE)) break;
  }
  return out;
}

// ------------------------------------------------------------ writing

const pad4 = (b: Buffer) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);

function checksum(b: Buffer): number {
  const p = pad4(b);
  let sum = 0;
  for (let i = 0; i < p.length; i += 4) sum = (sum + p.readUInt32BE(i)) >>> 0;
  return sum;
}

/** cmap with a format 4 (BMP) and a format 12 subtable for the Windows platform. */
function writeCmap(map: [number, number][]): Buffer {
  const bmp = map.filter(([c]) => c < 0xffff);
  const segs = [...bmp.map(([c, g]) => ({ start: c, end: c, delta: (g - c) & 0xffff })), { start: 0xffff, end: 0xffff, delta: 1 }];
  const n = segs.length;
  const f4 = Buffer.alloc(16 + 8 * n);
  const log = Math.floor(Math.log2(n));
  f4.writeUInt16BE(4, 0);
  f4.writeUInt16BE(f4.length, 2);
  f4.writeUInt16BE(2 * n, 6);
  f4.writeUInt16BE(2 * 2 ** log, 8);
  f4.writeUInt16BE(log, 10);
  f4.writeUInt16BE(2 * n - 2 * 2 ** log, 12);
  segs.forEach((s, i) => {
    f4.writeUInt16BE(s.end, 14 + 2 * i);
    f4.writeUInt16BE(s.start, 16 + 2 * n + 2 * i);
    f4.writeUInt16BE(s.delta, 16 + 4 * n + 2 * i);
    // idRangeOffset stays 0
  });
  const f12 = Buffer.alloc(16 + 12 * map.length);
  f12.writeUInt16BE(12, 0);
  f12.writeUInt32BE(f12.length, 4);
  f12.writeUInt32BE(map.length, 12);
  map.forEach(([c, g], i) => {
    f12.writeUInt32BE(c, 16 + 12 * i);
    f12.writeUInt32BE(c, 20 + 12 * i);
    f12.writeUInt32BE(g, 24 + 12 * i);
  });
  const head = Buffer.alloc(4 + 8 * 2);
  head.writeUInt16BE(2, 2);
  head.writeUInt16BE(3, 4);
  head.writeUInt16BE(1, 6);
  head.writeUInt32BE(head.length, 8);
  head.writeUInt16BE(3, 12);
  head.writeUInt16BE(10, 14);
  head.writeUInt32BE(head.length + f4.length, 16);
  return Buffer.concat([head, f4, f12]);
}

/** A TrueType font with only the glyphs of `chars` (and .notdef). Returns the font and the characters it has. */
function subset(f: Font, chars: number[]): { sfnt: Map<string, Buffer>; covered: number[] } {
  const cmap = readCmap(f);
  const covered = chars.filter((c) => cmap.has(c));
  // Old glyph IDs to keep, components of composite glyphs included.
  const keep = new Set<number>([0]);
  const queue = covered.map((c) => cmap.get(c)!);
  while (queue.length) {
    const g = queue.pop()!;
    if (keep.has(g)) continue;
    keep.add(g);
    const data = glyphData(f, g);
    for (const p of componentOffsets(data)) queue.push(data.readUInt16BE(p));
  }
  const order = [...keep].sort((a, b) => a - b);
  const newId = new Map(order.map((g, i) => [g, i]));

  const glyphs = order.map((g) => {
    const data = Buffer.from(glyphData(f, g));
    for (const p of componentOffsets(data)) data.writeUInt16BE(newId.get(data.readUInt16BE(p))!, p);
    return pad4(data);
  });
  const glyf = Buffer.concat(glyphs);
  const loca = Buffer.alloc(4 * (order.length + 1));
  let off = 0;
  glyphs.forEach((g, i) => {
    loca.writeUInt32BE(off, 4 * i);
    off += g.length;
  });
  loca.writeUInt32BE(off, 4 * order.length);

  const hhea = Buffer.from(table(f, "hhea"));
  const nMetrics = hhea.readUInt16BE(34);
  const hmtxIn = table(f, "hmtx");
  const hmtx = Buffer.alloc(4 * order.length);
  order.forEach((g, i) => {
    const m = Math.min(g, nMetrics - 1);
    hmtx.writeUInt16BE(hmtxIn.readUInt16BE(4 * m), 4 * i);
    hmtx.writeInt16BE(g < nMetrics ? hmtxIn.readInt16BE(4 * g + 2) : hmtxIn.readInt16BE(4 * nMetrics + 2 * (g - nMetrics)), 4 * i + 2);
  });
  hhea.writeUInt16BE(order.length, 34);

  const head = Buffer.from(table(f, "head"));
  head.writeUInt32BE(0, 8); // checkSumAdjustment, set once the font is assembled
  head.writeInt16BE(1, 50); // long loca
  const maxp = Buffer.from(table(f, "maxp"));
  maxp.writeUInt16BE(order.length, 4);
  const post = Buffer.from(table(f, "post").subarray(0, 32));
  post.writeUInt32BE(0x00030000, 0); // no glyph names

  const sfnt = new Map<string, Buffer>([
    ["OS/2", table(f, "OS/2")],
    ["cmap", writeCmap(covered.map((c) => [c, newId.get(cmap.get(c)!)!]))],
    ["glyf", glyf],
    ["head", head],
    ["hhea", hhea],
    ["hmtx", hmtx],
    ["loca", loca],
    ["maxp", maxp],
    ["name", table(f, "name")],
    ["post", post],
  ]);
  // Hinting programs the glyph instructions may call.
  for (const tag of ["cvt ", "fpgm", "gasp", "prep"]) if (f.tables.has(tag)) sfnt.set(tag, f.tables.get(tag)!);
  return { sfnt, covered };
}

/** Table data in tag order, with the head checkSumAdjustment of the font they make up. */
function finish(sfnt: Map<string, Buffer>): [string, Buffer][] {
  const tags = [...sfnt.keys()].sort();
  const n = tags.length;
  const dir = Buffer.alloc(12 + 16 * n);
  const log = Math.floor(Math.log2(n));
  dir.writeUInt32BE(0x00010000, 0);
  dir.writeUInt16BE(n, 4);
  dir.writeUInt16BE(16 * 2 ** log, 6);
  dir.writeUInt16BE(log, 8);
  dir.writeUInt16BE(16 * n - 16 * 2 ** log, 10);
  let off = dir.length;
  tags.forEach((tag, i) => {
    const t = sfnt.get(tag)!;
    dir.write(tag, 12 + 16 * i, "latin1");
    dir.writeUInt32BE(checksum(t), 16 + 16 * i);
    dir.writeUInt32BE(off, 20 + 16 * i);
    dir.writeUInt32BE(t.length, 24 + 16 * i);
    off += pad4(t).length;
  });
  const whole = Buffer.concat([dir, ...tags.map((t) => pad4(sfnt.get(t)!))]);
  sfnt.get("head")!.writeUInt32BE((0xb1b0afba - checksum(whole)) >>> 0, 8);
  return tags.map((t) => [t, sfnt.get(t)!]);
}

/** WOFF 1.0: each table zlib-compressed when that is smaller. */
function woff(tables: [string, Buffer][]): Buffer {
  const n = tables.length;
  const entries = tables.map(([tag, data]) => {
    const z = deflateSync(data, { level: 9 });
    return { tag, data, stored: z.length < data.length ? z : data };
  });
  const header = Buffer.alloc(44 + 20 * n);
  let off = header.length;
  let sfntSize = 12 + 16 * n;
  entries.forEach((e, i) => {
    const p = 44 + 20 * i;
    header.write(e.tag, p, "latin1");
    header.writeUInt32BE(off, p + 4);
    header.writeUInt32BE(e.stored.length, p + 8);
    header.writeUInt32BE(e.data.length, p + 12);
    header.writeUInt32BE(checksum(e.data), p + 16);
    off += pad4(e.stored).length;
    sfntSize += pad4(e.data).length;
  });
  header.write("wOFF", 0, "latin1");
  header.writeUInt32BE(0x00010000, 4);
  header.writeUInt32BE(off, 8);
  header.writeUInt16BE(n, 12);
  header.writeUInt32BE(sfntSize, 16);
  header.writeUInt16BE(1, 20); // font version 1.0
  return Buffer.concat([header, ...entries.map((e) => pad4(e.stored))]);
}

// ------------------------------------------------------------ main

function main() {
  const need = [...rareHanIn(join(ROOT, "data"))].sort((a, b) => a - b);
  mkdirSync(OUT, { recursive: true });
  const covered: number[] = [];
  for (const [src, out, inPlane] of [
    ["TW-Sung-98_1.ttf", "han-ext-a.woff", (c: number) => c < 0x10000],
    ["TW-Sung-Ext-B-98_1.ttf", "han-ext-b.woff", (c: number) => c >= 0x20000 && c < 0x30000],
  ] as const) {
    const font = readFont(join(SRC, src));
    const s = subset(font, need.filter(inPlane));
    const data = woff(finish(s.sfnt));
    writeFileSync(join(OUT, out), data);
    covered.push(...s.covered);
    console.log(`${out}: ${s.covered.length} characters, ${data.length} bytes`);
  }
  const has = new Set(covered);
  const missing = need.filter((c) => !has.has(c));
  const str = (cs: number[]) => String.fromCodePoint(...cs);
  const coverage: FontCoverage = { covered: str(covered.sort((a, b) => a - b)), missing: str(missing) };
  writeFileSync(join(OUT, "han-ext.json"), JSON.stringify(coverage, null, 1) + "\n");
  if (missing.length) console.log(`not in 全字庫正宋體 (shown with the system's fonts): ${str(missing)}`);
}

main();
