import { describe, expect, it } from "vitest";
import { hanziNote } from "../src/hanzi-notes.ts";

describe("hanziNote", () => {
  it("reads 暫用字, of one hanzi or several", () => {
    expect(hanziNote("「嗍」，暫用字", ["嗍水"])).toEqual({ hanzi: ["嗍"], text: "" });
    expect(hanziNote("盎，暫用字", ["盎過"])).toEqual({ hanzi: ["盎"], text: "" });
    expect(hanziNote("「纏纏絞絞」，暫用字", ["纏纏絞絞"])?.hanzi).toEqual(["纏", "絞"]);
    expect(hanziNote("「癩瘑」，暫用字", ["發癩瘑", "發癩"])?.hanzi).toEqual(["癩", "瘑"]);
  });

  it("reads the parts of a hanzi and what dictionaries write", () => {
    expect(hanziNote("(丙一)", ["㐁舌"])).toEqual({ hanzi: ["㐁"], text: "字形：丙＋一" });
    expect(hanziNote("龔字典用(齒星)，教育部用狌", ["狌人"])).toEqual({ hanzi: ["狌"], text: "龔字典用（齒＋星），教育部用「狌」" });
  });

  it("leaves other notes, and those about a hanzi the entry does not have", () => {
    expect(hanziNote("本讀bau+，口語bauˊ", ["包"])).toBeUndefined();
    expect(hanziNote("(某某)", ["㐁舌"])).toBeUndefined();
    expect(hanziNote("「縈」，暫用字", ["多子多衍牽"])).toBeUndefined();
    expect(hanziNote("", ["包"])).toBeUndefined();
  });
});
