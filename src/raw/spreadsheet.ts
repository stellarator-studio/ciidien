/**
 * Minimal spreadsheet reader for the 客委會 vocabulary files.
 *
 * Reads OpenDocument (.ods) and Office Open XML (.xlsx) workbooks into plain
 * string grids. The format is detected from the zip contents, not the file
 * extension: several files published as `.ods` are really xlsx.
 */
import { unzipSync, strFromU8 } from "fflate";
import { DOMParser, type Element, type Node } from "@xmldom/xmldom";

export interface Sheet {
  name: string;
  /** Rows of cell strings; trailing empty cells and rows are trimmed. */
  rows: string[][];
}

const NS_TABLE = "urn:oasis:names:tc:opendocument:xmlns:table:1.0";
const NS_TEXT = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
const NS_OFFICE = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
const NS_XLSX = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";

/** Repeat counts above this are treated as trailing filler (ODS pads rows/columns to the sheet edge). */
const MAX_REPEAT = 64;

export function readWorkbook(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes);
  if (files["xl/workbook.xml"]) return readXlsx(files);
  if (files["content.xml"]) return readOds(files);
  throw new Error("not an ods or xlsx workbook");
}

function parseXml(data: Uint8Array | undefined, what: string) {
  if (!data) throw new Error(`missing ${what}`);
  return new DOMParser().parseFromString(strFromU8(data), "text/xml");
}

function children(el: Element | Node, ns: string, local: string): Element[] {
  const out: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (n as Element).namespaceURI === ns && (n as Element).localName === local) out.push(n as Element);
  }
  return out;
}

function trimRow(row: string[]): string[] {
  let end = row.length;
  while (end > 0 && row[end - 1] === "") end--;
  return row.slice(0, end);
}

function trimRows(rows: string[][]): string[][] {
  let end = rows.length;
  while (end > 0 && rows[end - 1]!.length === 0) end--;
  return rows.slice(0, end);
}

// ---------------------------------------------------------------- ODS

function readOds(files: Record<string, Uint8Array>): Sheet[] {
  const doc = parseXml(files["content.xml"], "content.xml");
  const tables = doc.getElementsByTagNameNS(NS_TABLE, "table");
  const sheets: Sheet[] = [];
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i]!;
    const rows: string[][] = [];
    collectOdsRows(t, rows);
    sheets.push({ name: t.getAttributeNS(NS_TABLE, "name") ?? `sheet${i + 1}`, rows: trimRows(rows) });
  }
  return sheets;
}

/** Rows may be nested in table:table-row-group / table:table-header-rows / table:table-rows. */
function collectOdsRows(parent: Element, rows: string[][]): void {
  for (let n = parent.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const el = n as Element;
    if (el.namespaceURI !== NS_TABLE) continue;
    if (el.localName === "table-row") {
      const row = trimRow(odsRowCells(el));
      const rep = Number(el.getAttributeNS(NS_TABLE, "number-rows-repeated") || "1");
      const times = row.length === 0 ? Math.min(rep, MAX_REPEAT) : rep;
      for (let k = 0; k < times; k++) rows.push(row);
    } else if (el.localName === "table-row-group" || el.localName === "table-header-rows" || el.localName === "table-rows") {
      collectOdsRows(el, rows);
    }
  }
}

function odsRowCells(row: Element): string[] {
  const cells: string[] = [];
  for (let n = row.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const el = n as Element;
    if (el.namespaceURI !== NS_TABLE || (el.localName !== "table-cell" && el.localName !== "covered-table-cell")) continue;
    const text = children(el, NS_TEXT, "p").map(odsText).join("\n");
    const rep = Number(el.getAttributeNS(NS_TABLE, "number-columns-repeated") || "1");
    const times = text === "" ? Math.min(rep, MAX_REPEAT) : rep;
    for (let k = 0; k < times; k++) cells.push(text);
  }
  return cells;
}

/** Text content of an ODS paragraph, honouring text:s / text:tab / text:line-break and skipping annotations. */
function odsText(node: Node): string {
  let out = "";
  for (let n = node.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3 || n.nodeType === 4) {
      out += n.nodeValue ?? "";
      continue;
    }
    if (n.nodeType !== 1) continue;
    const el = n as Element;
    if (el.namespaceURI === NS_OFFICE && el.localName === "annotation") continue;
    if (el.namespaceURI === NS_TEXT) {
      if (el.localName === "s") {
        out += " ".repeat(Number(el.getAttributeNS(NS_TEXT, "c") || "1"));
        continue;
      }
      if (el.localName === "tab") {
        out += "\t";
        continue;
      }
      if (el.localName === "line-break") {
        out += "\n";
        continue;
      }
    }
    out += odsText(el);
  }
  return out;
}

// ---------------------------------------------------------------- XLSX

function readXlsx(files: Record<string, Uint8Array>): Sheet[] {
  const shared = files["xl/sharedStrings.xml"] ? readSharedStrings(parseXml(files["xl/sharedStrings.xml"], "sharedStrings")) : [];
  const wb = parseXml(files["xl/workbook.xml"], "workbook.xml");
  const rels = new Map<string, string>();
  const relDoc = files["xl/_rels/workbook.xml.rels"] ? parseXml(files["xl/_rels/workbook.xml.rels"], "workbook rels") : undefined;
  if (relDoc) {
    const list = relDoc.getElementsByTagNameNS(NS_PKG_REL, "Relationship");
    for (let i = 0; i < list.length; i++) {
      const r = list[i]!;
      const target = r.getAttribute("Target") ?? "";
      rels.set(r.getAttribute("Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    }
  }
  const sheetEls = wb.getElementsByTagNameNS(NS_XLSX, "sheet");
  const sheets: Sheet[] = [];
  for (let i = 0; i < sheetEls.length; i++) {
    const s = sheetEls[i]!;
    const path = rels.get(s.getAttributeNS(NS_REL, "id") ?? "") ?? `xl/worksheets/sheet${i + 1}.xml`;
    const doc = parseXml(files[path], path);
    const rows: string[][] = [];
    const rowEls = doc.getElementsByTagNameNS(NS_XLSX, "row");
    for (let r = 0; r < rowEls.length; r++) {
      const rowEl = rowEls[r]!;
      const rowIndex = Number(rowEl.getAttribute("r") || rows.length + 1) - 1;
      while (rows.length < rowIndex) rows.push([]);
      const row: string[] = [];
      for (const c of children(rowEl, NS_XLSX, "c")) {
        const col = columnIndex(c.getAttribute("r") ?? "") ?? row.length;
        while (row.length < col) row.push("");
        row[col] = xlsxCellText(c, shared);
      }
      rows.push(trimRow(row));
    }
    sheets.push({ name: s.getAttribute("name") ?? `sheet${i + 1}`, rows: trimRows(rows) });
  }
  return sheets;
}

function readSharedStrings(doc: ReturnType<typeof parseXml>): string[] {
  const out: string[] = [];
  const items = doc.getElementsByTagNameNS(NS_XLSX, "si");
  for (let i = 0; i < items.length; i++) out.push(xlsxRichText(items[i]!));
  return out;
}

/** Concatenate <t> runs, skipping phonetic runs (<rPh>). */
function xlsxRichText(el: Element): string {
  let out = "";
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const c = n as Element;
    if (c.localName === "t") out += c.textContent ?? "";
    else if (c.localName === "r") out += xlsxRichText(c);
  }
  return out;
}

function xlsxCellText(c: Element, shared: string[]): string {
  const type = c.getAttribute("t");
  if (type === "inlineStr") {
    const is = children(c, NS_XLSX, "is")[0];
    return is ? xlsxRichText(is) : "";
  }
  const v = children(c, NS_XLSX, "v")[0]?.textContent ?? "";
  if (type === "s") return shared[Number(v)] ?? "";
  return v;
}

function columnIndex(ref: string): number | undefined {
  const m = /^[A-Z]+/.exec(ref);
  if (!m) return undefined;
  let n = 0;
  for (const ch of m[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
