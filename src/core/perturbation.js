import { randomBelow } from "./util.js";
import { HOMOGLYPHS, ZERO_WIDTH } from "./constants.js";

const LRI = "\u2066";
const RLO = "\u202E";
const PDF = "\u202C";
const PDI = "\u2069";
const MIN_CHUNK = 2;
const MAX_CHUNK = 4;
const MAX_ZW_PER_GAP = 3;
const SIMPLE =
  /^(?:[0-9]|[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}]|[!-/:-@[-`{-~])$/u;
const MIRRORED = /^[()<>[\]{}]$/;
const EMOJI = new RegExp("\\p{Extended_Pictographic}", "u");
const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

export function graphemes(text) {
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
}

const isSimple = (g) => SIMPLE.test(g) && !EMOJI.test(g);
const isSwappable = (g) => isSimple(g) && !MIRRORED.test(g);

export function perturb(text = "", { random = randomBelow, homoglyphs = true } = {}) {
  if (typeof text !== "string") throw new TypeError("Text must be a string");
  if (!text) return "";
  const randInt = (min, max) => min + random(max - min + 1);
  const pick = (list) => list[random(list.length)];
  const orig = graphemes(text);
  const n = orig.length;
  const subbed = orig.map((g) =>
    homoglyphs && Object.hasOwn(HOMOGLYPHS, g) ? pick(HOMOGLYPHS[g]) : g
  );
  const gap = new Array(n).fill("");
  for (let i = 1; i < n; i++) {
    if (!isSimple(orig[i - 1]) || !isSimple(orig[i])) continue;
    let s = "";
    for (let c = randInt(1, MAX_ZW_PER_GAP); c > 0; c--) s += pick(ZERO_WIDTH);
    gap[i] = s;
  }
  let out = "";
  let i = 0;
  while (i < n) {
    if (!isSwappable(orig[i])) {
      out += gap[i] + subbed[i];
      i++;
      continue;
    }
    let end = i;
    while (end < n && isSwappable(orig[end])) end++;
    while (i < end) {
      const remaining = end - i;
      let len = Math.min(randInt(MIN_CHUNK, MAX_CHUNK), remaining);
      if (remaining - len === 1) len = remaining;
      if (len < MIN_CHUNK) {
        out += gap[i] + subbed[i];
      } else {
        out += gap[i] + LRI + RLO;
        for (let t = i + len - 1; t >= i; t--) {
          out += subbed[t];
          if (t > i) out += gap[t];
        }
        out += PDF + PDI;
      }
      i += len;
    }
  }
  return out;
}
