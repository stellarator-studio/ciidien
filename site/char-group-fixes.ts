/**
 * The 單字 page's groupings corrected by hand (applyGroupFixes, site/char-groups.ts): where the readings'
 * correspondences and the words they share do not tell. From the judgments of the 單字分組判斷 page,
 * 2026-12-10/11 (.work/notes/sounds.md §7). Readings: "place reading" as the page names them.
 */
import type { GroupFix } from "./char-groups.ts";

export const GROUP_FIXES: Readonly<Record<string, readonly GroupFix[]>> = {
  // 詔安 suˇ (梳) answers both 四縣 siiˊ … and 海陸 soˋ, 饒平 soˇ
  梳: [{ reading: "詔安 suˇ", also: "海陸 soˋ" }],
  // 四縣 pied (陽入) is an exception reading of the 陰入 piedˋ
  撇: [{ reading: "四縣 pied", to: "四縣 piedˋ", odd: true }],
  刺: [{ reading: "詔安 cagˋ", alone: true }],
  // 大埔 hebˋ: an exception reading beside habˋ
  合: [{ reading: "大埔 hebˋ", to: "大埔 habˋ", odd: true }],
  輪: [
    { reading: "饒平・卓蘭 lenˋ", to: "四縣 linˇ" },
    { reading: "饒平・平鎮 linˋ", to: "四縣 linˇ" },
  ],
  研: [{ reading: "饒平・平鎮 ngienˇ", to: "四縣 nganˊ" }],
  // 海陸 a+ (陽去) goes with 四縣 a (去聲), apart from 阿姊, 阿哥 …
  阿: [
    { reading: "四縣 a", alone: true },
    { reading: "海陸 a+", to: "四縣 a" },
  ],
  嗶: [{ reading: "四縣 bi", odd: true }],
  垃: [
    { reading: "饒平・平鎮 la", odd: true },
    { reading: "詔安 li^", to: "四縣 lebˋ" },
  ],
  毫: [{ reading: "四縣 hauˊ", odd: true }],
  危: [{ reading: "四縣・六堆 munˇ", to: "四縣 nguiˇ", odd: true }],
  餒: [{ reading: "四縣・六堆 neˋ", odd: true }],
  噦: [{ reading: "四縣 veˋ", alone: true }],
  // 詔安 puˊ, 陰入, with 饒平 pugˋ …, not 四縣 pug …, 陽入
  伏: [{ reading: "詔安 puˊ", to: "饒平 pugˋ" }],
  狺: [{ reading: "饒平 gien", to: "海陸 guen" }],
  啐: [{ reading: "詔安 sudˊ", odd: true }],
  弇: [{ reading: "詔安 kem^", alone: true }],
};
