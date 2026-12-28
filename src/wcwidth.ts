const zeroWidth = /^[\p{Mn}\p{Me}\u1160-\u11ff\u200b-\u200f\ud7b0-\ud7ff\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/u;
const wideEmoji = /\p{Emoji_Presentation}|[\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}]|\u20e3|\p{Emoji}\ufe0f/u;

const wideRanges = [
  0x1100, 0x115f, 0x2329, 0x232a, 0x2e80, 0xa4cf, 0xac00, 0xd7a3,
  0xf900, 0xfaff, 0xfe10, 0xfe19, 0xfe30, 0xfe6b, 0xff01, 0xff60,
  0xffe0, 0xffe6, 0x20000, 0x3fffd,
];

function inRanges(code: number, ranges: number[]): boolean {
  let low = 0;
  let high = (ranges.length >> 1) - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const start = ranges[middle * 2]!;
    const end = ranges[middle * 2 + 1]!;
    if (code < start) high = middle - 1;
    else if (code > end) low = middle + 1;
    else return true;
  }
  return false;
}

export function wcwidth(ch: string): 0 | 1 | 2 {
  const code = ch.codePointAt(0);
  if (code === undefined) return 0;
  if (ch.length === 1 && code < 0x0300) return 1;
  if (ch.length > 1) {
    if (ch.includes('\ufe0e')) return 1;
    if (wideEmoji.test(ch)) return 2;
  }
  if (code < 0x0300) return 1;
  if (zeroWidth.test(ch)) return 0;
  return inRanges(code, wideRanges) || wideEmoji.test(ch) ? 2 : 1;
}
