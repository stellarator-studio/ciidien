import { describe, expect, it } from "vitest";
import { MISSING, parsePdfItems, PDF_HEADER, pdfListSheet, type PdfTextItem } from "../src/raw/pdf-list.ts";

/** A text run of `str` set solid at `h` points a character. */
const item = (page: number, x: number, y: number, str: string, h = 12): PdfTextItem => ({ page, x, y, w: [...str].length * h, h, str });

/** The table of contents (page 1) and one page of entries (page 2). */
const items: PdfTextItem[] = [
  item(1, 100, 700, "一、詞彙量："),
  item(1, 100, 650, "一、人體與醫療"),
  item(1, 100, 630, "十五、代詞"),
  // 15-1 𠊎: the body text draws 𠊎 as a graphic, a gap with no text.
  item(2, 60, 500, "15-1"),
  item(2, 100, 505, "𠊎", 13),
  item(2, 100, 490, "ngaiˇ", 10),
  item(2, 220, 505, "我"),
  item(2, 220, 490, "例："),
  item(2, 256, 490, "係老師。"),
  item(2, 220, 475, "譯：我是老師。"),
  // 1-2 頭那（頭顱）: a synonym's reading on a line of its own without its （）; an example
  // wrapping onto a second line, then another example 17.8pt below with no 「例：」 of its own;
  // a gap no headword character fills.
  item(2, 60, 400, "1-2"),
  item(2, 100, 405, "頭那", 13),
  item(2, 100, 390, "teuˇ naˇ", 10),
  item(2, 100, 375, "（頭顱）", 13),
  item(2, 100, 360, "teuˇ luˇ", 10),
  item(2, 220, 405, "頭"),
  item(2, 220, 390, "例：頭那當"),
  item(2, 304, 390, "痛，"),
  item(2, 220, 375, "愛去看醫生。"),
  item(2, 220, 357.2, "頭那洗淨來。"),
  item(2, 220, 340, "譯：頭很痛，要去看醫生。"),
  item(2, 220, 322.2, "頭洗乾淨。"),
  // an entry with no code
  item(2, 100, 250, "無編號", 13),
];

describe("pdfListSheet", () => {
  const { sheet, problems, filled } = pdfListSheet(items, "初級詞彙");
  const rows = sheet.rows.slice(1);

  it("reads entries in the columns of a spreadsheet, categories from the table of contents", () => {
    expect(sheet.name).toBe("初級詞彙");
    expect(sheet.rows[0]).toEqual(PDF_HEADER);
    expect(rows.map((r) => [r[0], r[1], r[2], r[6]])).toEqual([
      ["15-1", "𠊎", "ngaiˇ", "15代詞"],
      ["1-2", "頭那（頭顱）", "teuˇ naˇ(teuˇ luˇ)", "1人體與醫療"],
    ]);
  });

  it("fills a gap with the headword's one character outside the BMP, else leaves it missing", () => {
    expect(rows[0]!.slice(3, 6)).toEqual(["我", "𠊎係老師。", "我是老師。"]);
    expect(filled).toEqual(["15-1"]);
    expect(rows[1]![4]).toBe(`頭那當${MISSING.repeat(2)}痛，愛去看醫生。\n頭那洗淨來。`);
  });

  it("splits examples and translations by line leading", () => {
    expect(rows[1]![5]).toBe("頭很痛，要去看醫生。\n頭洗乾淨。");
  });

  it("measures the leading in heights of the type (107, 108 are set smaller)", () => {
    const small = (x: number, y: number, str: string) => item(2, x, y, str, 11.2);
    const row = pdfListSheet([item(1, 100, 650, "一、人體與醫療"), small(60, 500, "1-1"), small(100, 505, "醫"), small(100, 490, "iˊ"), small(220, 505, "醫治"), small(220, 488.7, "例：病愛去"), small(220, 475.3, "病院醫。"), small(220, 459, "緊醫緊好。")], "初級詞彙").sheet.rows[1]!;
    expect(row[4]).toBe("病愛去病院醫。\n緊醫緊好。");
  });

  it("reports text with no code", () => {
    expect(problems).toEqual(["p2: no code: 無編號"]);
  });
});

describe("parsePdfItems", () => {
  it("reads page, position, size and a JSON string per line", () => {
    expect(parsePdfItems('2\t60\t500\t24\t12\t"15-1"\n\n2\t220\t505\t12\t12\t"例：\\t"\n')).toEqual([
      { page: 2, x: 60, y: 500, w: 24, h: 12, str: "15-1" },
      { page: 2, x: 220, y: 505, w: 12, h: 12, str: "例：\t" },
    ]);
  });
});
