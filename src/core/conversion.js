import { bytesToBase64, randomBelow } from "./util.js";
import { parseTemplate, buildCipherFont } from "./cipher-font.js";
import { FONT_CHARACTERS } from "./font-characters.js";
import { perturb } from "./perturbation.js";
import { VARIATION_PATTERN, variationRandom } from "./variation.js";

export const MAX_INPUT_LENGTH = 100000;
export const FONT_STYLES = Object.freeze(["scientific", "manuscript", "screenplay"]);
export const FONT_VARIANTS = Object.freeze(["regular", "bold", "italic", "bolditalic"]);
export const LEGACY_FONT_STYLES = Object.freeze({
  regular: "screenplay",
  italic: "screenplay",
  sans: "manuscript",
  calibri: "manuscript",
  serif: "scientific"
});
export const normalizeFontStyle = (value) =>
  FONT_STYLES.includes(value) ? value : LEGACY_FONT_STYLES[value];
export const PUA_START = 57344;
export const PUA_END = 63744;
export const PREVIEW_LIMIT = 12000;

export function validateInput(text) {
  if (typeof text !== "string") throw new TypeError("Text must be a string");
  if (text.length > MAX_INPUT_LENGTH) {
    throw new RangeError(`Text exceeds ${MAX_INPUT_LENGTH} UTF-16 code units`);
  }
}

export function remapFont(template, { random = randomBelow, exclude = [] } = {}) {
  if (!(template instanceof ArrayBuffer) && !(template instanceof Uint8Array)) {
    throw new TypeError("Template must contain font bytes");
  }
  const parsed = parseTemplate(template);
  const excluded = new Set(exclude);
  const available = Array.from({ length: PUA_END - PUA_START }, (_, index) => PUA_START + index).filter(
    (codePoint) => !excluded.has(codePoint)
  );
  if (available.length < FONT_CHARACTERS.length) {
    throw new RangeError("Text contains too many different private-use characters");
  }
  const assignments = [];
  const map = new Map();
  for (const [index, character] of FONT_CHARACTERS.entries()) {
    const selected = random(available.length);
    const codePoint = available[selected];
    available[selected] = available.at(-1);
    available.pop();
    assignments.push({ glyph: index + 2, codePoint });
    map.set(character, String.fromCodePoint(codePoint));
  }
  return { font: buildCipherFont(parsed, assignments, { random }), map, assignments };
}

export const escapeHTML = (text) =>
  text.replace(
    /[&<>"']/g,
    (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]
  );

export const segmentGraphemes = (text) =>
  new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);

export function previewText(text, limit = PREVIEW_LIMIT) {
  if (text.length <= limit) return text;
  let end = 0;
  for (const { segment } of segmentGraphemes(text)) {
    if (end + segment.length > limit) break;
    end += segment.length;
  }
  const preview = text.slice(0, end);
  const open = preview.lastIndexOf("\u2066");
  return open > preview.lastIndexOf("\u2069") ? preview.slice(0, open) : preview;
}

export function aliasFor(segment, map) {
  const base = map.get(segment[0]);
  return map.get(segment) ?? (base && /^[\u034F\u200C\u200D]+$/u.test(segment.slice(1)) ? base + segment.slice(1) : undefined);
}

export function encodeText(plain, map) {
  const output = [];
  for (const { segment } of segmentGraphemes(plain)) output.push(aliasFor(segment, map) ?? segment);
  return output.join("");
}

export function measureCoverage(text, map) {
  const coverage = { substituted: 0, unsupported: 0 };
  for (const { segment } of segmentGraphemes(text)) {
    if (/^[\s\p{Cf}]+$/u.test(segment)) continue;
    if (aliasFor(segment, map)) coverage.substituted++;
    else coverage.unsupported++;
  }
  return coverage;
}

export function privateUseCodePoints(text) {
  const codePoints = new Set();
  for (const character of text) {
    const codePoint = character.codePointAt(0);
    if (codePoint >= PUA_START && codePoint < PUA_END) codePoints.add(codePoint);
  }
  return codePoints;
}

const safeFallback = (fallback) =>
  typeof fallback === "string" && /^[a-zA-Z0-9,"'\- ]+$/.test(fallback) ? fallback : "monospace";

export const textRules = (family, fallback = "monospace") =>
  `font-family:${family},${safeFallback(fallback)};white-space:pre-wrap;direction:ltr;unicode-bidi:isolate;font-weight:normal;font-style:normal;`;

export function fontFaceCss(family, source, fallback = "monospace") {
  return `@font-face{font-family:${family};src:url(${source}) format('truetype');font-weight:normal;font-style:normal;} .${family}{${textRules(family, fallback)}}`;
}

export function webSnippet(family, encoded, fontBase64, fallback = "monospace") {
  if (typeof family !== "string" || !/^SansAI[a-zA-Z0-9]+$/.test(family)) {
    throw new Error("Invalid font family");
  }
  return `<style>${fontFaceCss(family, `data:font/ttf;base64,${fontBase64}`, fallback)}</style><div class="${family}" style="${textRules(family, fallback)}">${escapeHTML(encoded)}</div>`;
}

export function combineWithTemplate(
  text,
  template,
  { random, family, variation, fontStyle = "screenplay", fallback = "monospace" } = {}
) {
  validateInput(text);
  if (typeof random !== "function") throw new TypeError("A random source is required");
  if (variation !== undefined && (typeof variation !== "string" || !VARIATION_PATTERN.test(variation))) {
    throw new Error("Invalid variation code");
  }
  if (typeof family !== "string" || !/^SansAI[a-zA-Z0-9]+$/.test(family)) {
    throw new Error("Invalid font family");
  }
  const privateUse = privateUseCodePoints(text);
  const { font, map } = variation
    ? remapFont(template, { random: variationRandom(variation) })
    : remapFont(template, { random, exclude: privateUse });
  if (variation && [...map.values()].some((alias) => privateUse.has(alias.codePointAt(0)))) {
    throw new Error("Text contains private-use characters reserved by this font key");
  }
  const plain = perturb(text, { random, homoglyphs: false });
  const encoded = encodeText(plain, map);
  const filename = `${family}.ttf`;
  const fontBase64 = bytesToBase64(font);
  const safe = safeFallback(fallback);
  const css = fontFaceCss(family, filename, safe);
  const embeddedCss = fontFaceCss(family, `data:font/ttf;base64,${fontBase64}`, safe);
  const html = webSnippet(family, encoded, fontBase64, safe);
  return {
    plain,
    encoded,
    font,
    family,
    filename,
    variation,
    fontStyle,
    fallback: safe,
    css,
    embeddedCss,
    glyphCount: map.size,
    coverage: measureCoverage(text, map),
    html,
    document: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sans AI Desktop text</title>${html}</html>`
  };
}
