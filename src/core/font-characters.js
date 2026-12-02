// Characters the cipher font can draw. The list is deliberately broad: Latin
// (including French and Spanish), Greek, punctuation, currency, arrows,
// superscripts, subscripts and mathematical operators all get their own cipher
// glyph, so a protected document keeps its shape instead of leaving whole words
// in the clear.
//
// Ranges are filtered by Unicode general category. That drops control
// characters, format characters (bidi marks, joiners, soft hyphens), spaces,
// combining marks and unassigned code points. The build script checks that
// every listed character can be drawn by the bundled open-licence sources.

const DRAWN = /[\p{L}\p{N}\p{P}\p{S}]/u;

function range(start, end) {
  const characters = [];
  for (let codePoint = start; codePoint <= end; codePoint++) {
    const character = String.fromCodePoint(codePoint);
    if (DRAWN.test(character)) characters.push(character);
  }
  return characters;
}

const characters = [
  ...range(0x0021, 0x007e), // ASCII printable
  ...range(0x00a1, 0x024f), // Latin-1 Supplement, Extended-A and Extended-B
  ...range(0x0370, 0x03ff), // Greek and Coptic
  ...range(0x1d00, 0x1dbf), // Phonetic Extensions (subscript and superscript letters)
  ...range(0x1e00, 0x1eff), // Latin Extended Additional
  ...range(0x1f00, 0x1fff), // Greek Extended (polytonic)
  ...range(0x2000, 0x206f), // General Punctuation
  ...range(0x2070, 0x209f), // Superscripts and Subscripts
  ...range(0x20a0, 0x20bf), // Currency Symbols
  ...range(0x2100, 0x214f), // Letterlike Symbols
  ...range(0x2190, 0x21ff), // Arrows
  ...range(0x2200, 0x22ff), // Mathematical Operators
  ...range(0x25a0, 0x25ff), // Geometric Shapes
  ...range(0x27c0, 0x27ef), // Miscellaneous Mathematical Symbols-A
  ...range(0x2980, 0x29ff), // Miscellaneous Mathematical Symbols-B
  ...range(0x2a00, 0x2aff), // Supplemental Mathematical Operators
  ...range(0x2e00, 0x2e7f) // Supplemental Punctuation
];

export const FONT_CHARACTERS = [...new Set(characters)].sort(
  (a, b) => a.codePointAt(0) - b.codePointAt(0)
);
