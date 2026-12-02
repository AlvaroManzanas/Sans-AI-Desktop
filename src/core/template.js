import { randomBelow } from "./util.js";
import {
  FONT_STYLES,
  FONT_VARIANTS,
  normalizeFontStyle,
  validateInput,
  combineWithTemplate
} from "./conversion.js";
import { variationFamily } from "./variation.js";

export const FONT_FALLBACKS = Object.freeze({
  scientific: '"Times New Roman","Liberation Serif",Times,"STIX Two Math","Noto Sans Math",serif',
  manuscript: '"Carlito","Calibri","Segoe UI","Noto Sans Math",sans-serif',
  screenplay: '"Courier New","Liberation Mono","Noto Sans Math",monospace'
});

const templates = new Map();
const fallbackFonts = new Map();
let mathFallback;

async function fetchFont(filename) {
  const url = new URL(`fonts/${filename}`, document.baseURI).href;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Font could not be loaded");
  return response.arrayBuffer();
}

const filename = (prefix, fontStyle, variant) =>
  `${prefix}-${fontStyle}${variant === "regular" ? "" : `-${variant}`}.ttf`;

function check(fontStyle, variant) {
  const style = normalizeFontStyle(fontStyle);
  if (!style) throw new Error("Unknown font style");
  if (!FONT_VARIANTS.includes(variant)) throw new Error("Unknown font variant");
  return style;
}

export async function loadTemplate(fontStyle = "screenplay", variant = "regular") {
  const style = check(fontStyle, variant);
  const key = `${style}:${variant}`;
  if (templates.has(key)) return templates.get(key);
  const buffer = await fetchFont(filename("cipher-template", style, variant));
  templates.set(key, buffer);
  return buffer;
}

export async function loadFallbackFont(fontStyle = "screenplay", variant = "regular") {
  const style = check(fontStyle, variant);
  const key = `${style}:${variant}`;
  if (fallbackFonts.has(key)) return fallbackFonts.get(key);
  const buffer = await fetchFont(filename("fallback", style, variant));
  fallbackFonts.set(key, buffer);
  return buffer;
}

export async function loadMathFallback() {
  if (!mathFallback) mathFallback = await fetchFont("fallback-math.ttf");
  return mathFallback;
}

export async function loadTemplates(fontStyle = "screenplay") {
  const style = check(fontStyle, "regular");
  const entries = await Promise.all(
    FONT_VARIANTS.map(async (variant) => [variant, await loadTemplate(style, variant)])
  );
  return Object.fromEntries(entries);
}

export async function loadFallbackFonts(fontStyle = "screenplay") {
  const style = check(fontStyle, "regular");
  const entries = await Promise.all(
    FONT_VARIANTS.map(async (variant) => [variant, await loadFallbackFont(style, variant)])
  );
  return Object.fromEntries(entries);
}

export async function combine(text, { fontStyle = "screenplay", variation } = {}) {
  validateInput(text);
  const style = normalizeFontStyle(fontStyle);
  if (!style || !FONT_STYLES.includes(style)) throw new Error("Unknown font style");
  const family =
    variation !== undefined
      ? variationFamily(variation, style)
      : `SansAI${crypto.randomUUID().replaceAll("-", "")}`;
  const template = await loadTemplate(style);
  return combineWithTemplate(text, template, {
    random: randomBelow,
    family,
    variation,
    fontStyle: style,
    fallback: FONT_FALLBACKS[style]
  });
}
