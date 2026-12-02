export const CODEPOINTS = {
  // lowercase
  a: [1072],
  c: [1089],
  e: [1077],
  i: [1110],
  j: [1112],
  o: [1086],
  p: [1088],
  s: [1109],
  x: [1093],
  y: [1091],
  // uppercase
  A: [1040],
  B: [1042],
  C: [1057],
  E: [1045],
  H: [1053],
  I: [1030],
  J: [1032],
  M: [1052],
  O: [1054],
  P: [1056],
  S: [1029],
  T: [1058],
  V: [1140],
  X: [1061]
};

export const HOMOGLYPHS = Object.freeze(
  Object.fromEntries(
    Object.entries(CODEPOINTS).map(([key, cps]) => [
      key,
      Object.freeze(cps.map((cp) => String.fromCodePoint(cp)))
    ])
  )
);

export const ZERO_WIDTH = Object.freeze([
  "\u200C", // zero width non-joiner
  "\u200D", // zero width joiner
  "\u2060", // word joiner
  "\u2063", // invisible separator
  "\u034F" // combining grapheme joiner
]);
