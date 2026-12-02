import { base64ToBytes, bytesToBase64 } from "./util.js";
import { VARIATION_PATTERN } from "./variation.js";
import { FONT_STYLES, normalizeFontStyle, webSnippet } from "./conversion.js";

export const RESULT_KEY = "latestResult";
export const DRAFT_KEY = "draftText";
export const VARIATIONS_KEY = "variations";
export const MODE_KEY = "mode";
export const MODES = ["social", "web", "pdf"];
export const STORAGE_VERSION = 1;
export const VARIATIONS_VERSION = 2;

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isCode = (value) => typeof value === "string" && VARIATION_PATTERN.test(value);

export function serializeResult(result, input) {
  const { encoded, family, filename, css, coverage, variation, fontStyle, fallback } = result;
  return {
    version: STORAGE_VERSION,
    input,
    encoded,
    font: bytesToBase64(result.font),
    family,
    filename,
    css,
    coverage,
    variation,
    fontStyle,
    fallback
  };
}

export function readStoredResult(value) {
  if (!value || typeof value !== "object") return undefined;
  const record = value;
  const {
    version,
    input,
    encoded,
    font,
    family,
    filename,
    css,
    coverage,
    variation,
    fontStyle,
    fallback
  } = record;
  if (version !== undefined && version !== STORAGE_VERSION) return undefined;
  const style =
    fontStyle === undefined ? "screenplay" : normalizeFontStyle(fontStyle);
  if (!style || !FONT_STYLES.includes(style)) return undefined;
  const safeFallback =
    typeof fallback === "string" && /^[a-zA-Z0-9,"'\- ]+$/.test(fallback) ? fallback : "monospace";
  if (![input, encoded, font, css].every((field) => typeof field === "string")) return undefined;
  if (typeof family !== "string" || !/^SansAI[a-zA-Z0-9]+$/.test(family) || filename !== `${family}.ttf`) {
    return undefined;
  }
  if (!font.length || !/^[A-Za-z0-9+/]*={0,2}$/.test(font) || font.length % 4) return undefined;
  const counts = coverage;
  const validCoverage =
    counts && typeof counts === "object" && isCount(counts.substituted) && isCount(counts.unsupported)
      ? { substituted: counts.substituted, unsupported: counts.unsupported }
      : undefined;
  return {
    version: STORAGE_VERSION,
    input,
    encoded,
    font,
    family,
    filename,
    css,
    coverage: validCoverage,
    variation: isCode(variation) ? variation : undefined,
    fontStyle: style,
    fallback: safeFallback
  };
}

export function readStoredVariations(value) {
  if (!value || typeof value !== "object") return undefined;
  const { version, enabled, selected, codes } = value;
  if (version !== VARIATIONS_VERSION || typeof enabled !== "boolean" || !Array.isArray(codes) || !codes.every(isCode)) {
    return undefined;
  }
  const unique = [...new Set(codes)];
  if (selected === undefined) {
    return unique.length || enabled ? undefined : { version: VARIATIONS_VERSION, enabled, codes: unique };
  }
  if (!isCode(selected) || !unique.includes(selected)) return undefined;
  return { version: VARIATIONS_VERSION, enabled, selected, codes: unique };
}

export function withSelectedVariation(variations, code) {
  const codes = variations?.codes ?? [];
  return {
    version: VARIATIONS_VERSION,
    enabled: true,
    selected: code,
    codes: codes.includes(code) ? codes : [...codes, code]
  };
}

export const selectedVariation = (variations) => (variations?.enabled ? variations.selected : undefined);

export function readMode(value) {
  return MODES.includes(value) ? value : "web";
}

export function fontBytes(result) {
  return base64ToBytes(result.font);
}

export function embeddedCss(result) {
  return result.css.replace(`url(${result.filename})`, `url(data:font/ttf;base64,${result.font})`);
}

export function embedCode(result) {
  return webSnippet(result.family, result.encoded, result.font, result.fallback);
}

export const storedOrder = (text) => text.replace(new RegExp("\\p{Cf}|\\u034F", "gu"), "");

export const looksObscured = (text) =>
  /[\uE000-\uF8FF]/u.test(text) ||
  /@font-face|data:font\//i.test(text) ||
  /[A-Za-z0-9+/]{160,}/.test(text);
