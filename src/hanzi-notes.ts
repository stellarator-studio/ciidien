/**
 * 備註 about a hanzi of the headword rather than the word: 「嗍」，暫用字; (丙一), a hanzi given by its
 * parts; 龔字典用(齒星)，教育部用狌. The site has them with the hanzi (單字), not in the word's 備註.
 */

export interface HanziNote {
  /** the hanzi it is about, each once */
  hanzi: string[];
  /** what it says; "" = 暫用字 */
  text: string;
}

/** Hanzi the lists give by their parts. */
const BY_PARTS: Record<string, string> = { 丙一: "㐁", 皮卜: "𱱿", 齒星: "𫠛" };

/** The note as one about hanzi of the entry's wordings `wordings`, if it is. */
export function hanziNote(note: string, wordings: string[]): HanziNote | undefined {
  const found = parse(note);
  return found && wordings.some((w) => hasAll(w, found.hanzi)) ? found : undefined;
}

/** Whether the wording has every hanzi the note is about (發癩瘑, not 發癩, for 「癩瘑」). */
export const hasAll = (wording: string, hanzi: string[]) => hanzi.every((c) => wording.includes(c));

function parse(note: string): HanziNote | undefined {
  const provisional = /^「?([^「」，]+)」?，暫用字$/.exec(note);
  if (provisional) return { hanzi: [...new Set(provisional[1]!)], text: "" };
  const parts = /^[（(]([^（）()]+)[）)]$/.exec(note);
  if (parts) {
    const c = BY_PARTS[parts[1]!];
    return c ? { hanzi: [c], text: `字形：${[...parts[1]!].join("＋")}` } : undefined;
  }
  const dictionaries = /^龔字典用[（(](.+)[）)]，教育部用(.)$/u.exec(note);
  return dictionaries ? { hanzi: [dictionaries[2]!], text: `龔字典用（${[...dictionaries[1]!].join("＋")}），教育部用「${dictionaries[2]}」` } : undefined;
}
