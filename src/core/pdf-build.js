import {
  PDFDocument,
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  beginText,
  endText,
  pushGraphicsState,
  popGraphicsState,
  setFillingRgbColor,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { randomBelow, shuffle } from "./util.js";
import { FONT_VARIANTS, remapFont } from "./conversion.js";
import { buildCipherFont, parseTemplate } from "./cipher-font.js";
import { VARIATION_PATTERN, variationRandom } from "./variation.js";

export const MAX_PDF_PAGES = 500;

// Local copy of pdf-lib's TextRenderingMode to avoid depending on a named export.
const TEXT_RENDERING = { Fill: 0, Invisible: 3 };

const isWhitespace = (code) =>
  code === 0x00 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d || code === 0x20;
const isDelimiter = (code) =>
  code === 0x28 || code === 0x29 || code === 0x3c || code === 0x3e || code === 0x5b ||
  code === 0x5d || code === 0x7b || code === 0x7d || code === 0x2f || code === 0x25;

const latin1 = (bytes) => {
  let text = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return text;
};

const bytesOf = (text) => {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
  return bytes;
};

function skipComment(text, at) {
  while (at < text.length && text[at] !== "\n" && text[at] !== "\r") at++;
  return at;
}

function skipLiteralString(text, at) {
  let depth = 0;
  for (; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code === 0x5c) {
      at++;
      continue;
    }
    if (code === 0x28) depth++;
    else if (code === 0x29 && --depth === 0) return at + 1;
  }
  return at;
}

function skipHexString(text, at) {
  const end = text.indexOf(">", at + 1);
  return end < 0 ? text.length : end + 1;
}

function skipName(text, at) {
  at++;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (isWhitespace(code) || isDelimiter(code)) break;
    at++;
  }
  return at;
}

const INLINE_IMAGE_END = /[\x00\t\n\f\r ]EI(?=[\x00\t\n\f\r ]|$)/g;

function skipInlineImage(text, at) {
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (isWhitespace(code)) {
      at++;
      continue;
    }
    if (code === 0x25) {
      at = skipComment(text, at);
      continue;
    }
    if (code === 0x28) {
      at = skipLiteralString(text, at);
      continue;
    }
    if (code === 0x3c) {
      if (text.charCodeAt(at + 1) === 0x3c) at += 2;
      else at = skipHexString(text, at);
      continue;
    }
    if (code === 0x2f) {
      at = skipName(text, at);
      continue;
    }
    if (code === 0x5b || code === 0x5d || code === 0x7b || code === 0x7d || code === 0x3e) {
      at++;
      continue;
    }
    const start = at;
    while (at < text.length) {
      const next = text.charCodeAt(at);
      if (isWhitespace(next) || isDelimiter(next)) break;
      at++;
    }
    if (at === start) {
      at++;
      continue;
    }
    if (text.slice(start, at) === "ID") {
      // The ID operator is followed by one whitespace byte, then image data.
      at++;
      INLINE_IMAGE_END.lastIndex = at;
      const match = INLINE_IMAGE_END.exec(text);
      return match ? INLINE_IMAGE_END.lastIndex : text.length;
    }
  }
  return text.length;
}

// Removes every BT … ET text object from a decoded content stream. Text is
// drawn again by the cipher overlay; everything else (images, rules, table
// borders, fills, clipping and vector art) is left byte-for-byte in place.
export function stripTextBlocks(bytes) {
  const text = latin1(bytes);
  const pieces = [];
  let keepFrom = 0;
  let depth = 0;
  let removed = 0;
  let at = 0;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (isWhitespace(code)) {
      at++;
      continue;
    }
    if (code === 0x25) {
      at = skipComment(text, at);
      continue;
    }
    if (code === 0x28) {
      at = skipLiteralString(text, at);
      continue;
    }
    if (code === 0x3c) {
      if (text.charCodeAt(at + 1) === 0x3c) {
        at += 2;
        continue;
      }
      at = skipHexString(text, at);
      continue;
    }
    if (code === 0x2f) {
      at = skipName(text, at);
      continue;
    }
    if (code === 0x5b || code === 0x5d || code === 0x7b || code === 0x7d || code === 0x3e || code === 0x29) {
      at++;
      continue;
    }
    const start = at;
    while (at < text.length) {
      const next = text.charCodeAt(at);
      if (isWhitespace(next) || isDelimiter(next)) break;
      at++;
    }
    if (at === start) {
      at++;
      continue;
    }
    const token = text.slice(start, at);
    if (token === "BI") {
      at = skipInlineImage(text, at);
      continue;
    }
    if (token === "BT") {
      if (depth === 0) {
        if (start > keepFrom) pieces.push(text.slice(keepFrom, start));
        removed++;
      }
      depth++;
      continue;
    }
    if (token === "ET" && depth > 0) {
      depth--;
      if (depth === 0) keepFrom = at;
    }
  }
  if (depth === 0 && keepFrom < text.length) pieces.push(text.slice(keepFrom));
  return { data: bytesOf(pieces.join("")), removed };
}

function decodeStream(stream) {
  const decoded = decodePDFRawStream(stream).decode();
  return decoded instanceof Uint8Array ? decoded : new Uint8Array(decoded);
}

function dictionaryOf(stream) {
  const dictionary = {};
  for (const [name, value] of stream.dict.entries()) {
    const key = name.decodeText();
    if (key === "Filter" || key === "DecodeParms" || key === "Length") continue;
    dictionary[key] = value;
  }
  return dictionary;
}

function sanitizeStream(context, stream) {
  if (!(stream instanceof PDFRawStream)) return { stream, removed: 0 };
  let decoded;
  try {
    decoded = decodeStream(stream);
  } catch {
    throw new Error("This PDF uses a text format Sans AI Desktop can’t read without rebuilding it.");
  }
  const { data, removed } = stripTextBlocks(decoded);
  if (!removed) return { stream, removed: 0 };
  const next = context.flateStream(data, dictionaryOf(stream));
  return { stream: next, removed };
}

function sanitizePageContents(context, page) {
  const contents = page.node.Contents();
  if (!contents) return;
  const parts = [];
  if (contents instanceof PDFArray) {
    for (let index = 0; index < contents.size(); index++) {
      const stream = context.lookupMaybe(contents.get(index), PDFRawStream);
      if (stream) parts.push(decodeStream(stream));
    }
  } else if (contents instanceof PDFRawStream) {
    parts.push(decodeStream(contents));
  }
  if (!parts.length) return;
  const joined = parts.length === 1 ? parts[0] : joinBytes(parts);
  const { data, removed } = stripTextBlocks(joined);
  if (!removed) return;
  page.node.set(PDFName.of("Contents"), context.register(context.flateStream(data)));
}

function joinBytes(parts) {
  const size = parts.reduce((sum, part) => sum + part.length + 1, 0);
  const joined = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
    joined[at++] = 0x0a;
  }
  return joined;
}

function sanitizeResources(context, resources, visited) {
  if (!resources) return;
  const xobjects = resources.lookupMaybe(PDFName.of("XObject"), PDFDict);
  if (!xobjects) return;
  for (const [name, value] of xobjects.entries()) {
    const stream = context.lookupMaybe(value, PDFRawStream);
    if (!stream) continue;
    const subtype = stream.dict.lookup(PDFName.of("Subtype"));
    if (!(subtype instanceof PDFName) || subtype.asString() !== "/Form") continue;
    const ref = context.getObjectRef(stream);
    const key = ref ?? stream;
    if (visited.has(key)) continue;
    visited.add(key);
    const sanitized = sanitizeStream(context, stream);
    let nextStream = stream;
    if (sanitized.removed) {
      if (ref) context.assign(ref, sanitized.stream);
      else xobjects.set(name, context.register(sanitized.stream));
      nextStream = sanitized.stream;
    }
    sanitizeResources(
      context,
      // A form without its own Resources inherits them from the caller, so
      // keep walking the same dictionary to catch nested forms.
      nextStream.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ?? resources,
      visited
    );
  }
}

function sanitizeDocument(pdf) {
  const visited = new Set();
  for (const page of pdf.getPages()) {
    sanitizePageContents(pdf.context, page);
    sanitizeResources(pdf.context, page.node.Resources(), visited);
  }
}

function variantOf(item) {
  if (item.bold && item.italic) return "bolditalic";
  if (item.bold) return "bold";
  if (item.italic) return "italic";
  return "regular";
}

export async function protectPdf(
  pages,
  template,
  {
    random = randomBelow,
    variation,
    title = "Sans AI Desktop",
    fallbackFont,
    fallbackFonts = fallbackFont ? { regular: fallbackFont } : {},
    fallbackStandard = StandardFonts.Courier,
    templates,
    mathFont,
    sourcePdf
  } = {}
) {
  if (!Array.isArray(pages) || !pages.length) throw new Error("The PDF has no pages");
  if (variation !== undefined && (typeof variation !== "string" || !VARIATION_PATTERN.test(variation))) {
    throw new Error("Invalid variation code");
  }
  const pdf = sourcePdf
    ? await PDFDocument.load(sourcePdf, { updateMetadata: false })
    : await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  if (sourcePdf) {
    if (pdf.getPageCount() !== pages.length) throw new Error("The PDF page count changed while reading it.");
    sanitizeDocument(pdf);
  }
  const { font: fontBytes, map, assignments } = remapFont(template, {
    random: variation ? variationRandom(variation) : random
  });

  const cipherFonts = {
    regular: await pdf.embedFont(fontBytes, { subset: true })
  };
  for (const variant of FONT_VARIANTS) {
    if (variant === "regular") continue;
    const variantTemplate = templates?.[variant];
    if (!variantTemplate) continue;
    const parsed = parseTemplate(variantTemplate);
    const bytes = buildCipherFont(parsed, assignments, {
      random: variation ? variationRandom(variation) : random
    });
    cipherFonts[variant] = await pdf.embedFont(bytes, { subset: true });
  }
  for (const variant of FONT_VARIANTS) cipherFonts[variant] ??= cipherFonts.regular;

  const readableFonts = {};
  for (const variant of FONT_VARIANTS) {
    const buffer = fallbackFonts?.[variant] ?? (variant === "regular" ? undefined : fallbackFonts?.regular);
    if (buffer) readableFonts[variant] = await pdf.embedFont(buffer, { subset: true });
  }
  if (!readableFonts.regular) readableFonts.regular = await pdf.embedFont(fallbackStandard);
  for (const variant of FONT_VARIANTS) readableFonts[variant] ??= readableFonts.regular;
  const math = mathFont ? await pdf.embedFont(mathFont, { subset: true }) : undefined;

  const characterSets = new Map();
  const charactersOf = (font) => {
    if (!characterSets.has(font)) characterSets.set(font, new Set(font.getCharacterSet()));
    return characterSets.get(font);
  };
  const readableFor = (variant, character) => {
    const primary = readableFonts[variant];
    if (charactersOf(primary).has(character.codePointAt(0))) return primary;
    if (math && charactersOf(math).has(character.codePointAt(0))) return math;
    return primary;
  };

  const coverage = { substituted: 0, unsupported: 0 };
  const order = variation ? variationRandom(variation) : random;
  const decoys = [...new Set(map.values())];
  const advances = new WeakMap();
  const advanceOf = (font, character, size) => {
    if (!advances.has(font)) advances.set(font, new Map());
    const cache = advances.get(font);
    const key = `${size} ${character}`;
    if (!cache.has(key)) cache.set(key, font.widthOfTextAtSize(character, size));
    return cache.get(key);
  };

  for (let index = 0; index < pages.length; index++) {
    const source = pages[index];
    let page;
    if (sourcePdf) {
      page = pdf.getPage(index);
    } else {
      page = pdf.addPage([source.width, source.height]);
      if (source.rotate) page.setRotation(degrees(source.rotate));
    }
    const originX = source.originX ?? 0;
    const originY = source.originY ?? 0;
    const glyphs = [];
    for (const item of source.items) {
      const variant = variantOf(item);
      const cipher = cipherFonts[variant];
      const tokens = [];
      for (const character of item.text.normalize("NFC")) {
        if (/\s/u.test(character)) {
          tokens.push({ character: " ", font: cipher, advance: advanceOf(cipher, " ", item.size) });
          continue;
        }
        if (map.has(character)) {
          const alias = map.get(character);
          coverage.substituted++;
          tokens.push({
            character: alias,
            font: cipher,
            advance: advanceOf(cipher, alias, item.size)
          });
          continue;
        }
        const font = readableFor(variant, character);
        const drawable = charactersOf(font).has(character.codePointAt(0)) ? character : "?";
        coverage.unsupported++;
        tokens.push({
          character: drawable,
          font,
          advance: advanceOf(font, drawable, item.size)
        });
      }
      const natural = tokens.reduce((sum, token) => sum + token.advance, 0);
      const scale = natural > 0 && item.width > 0 ? Math.min(3, Math.max(0.3, item.width / natural)) : 1;
      const angle = item.angle ?? 0;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let x = 0;
      for (const token of tokens) {
        if (!/^\s$/u.test(token.character)) {
          const at = (offset) => [
            cos * scale,
            sin * scale,
            -sin,
            cos,
            originX + item.x + cos * scale * offset,
            originY + item.y + sin * scale * offset
          ];
          glyphs.push({ character: token.character, font: token.font, size: item.size, matrix: at(x) });
          if (decoys.length && order(5) < 3) {
            const decoy = decoys[order(decoys.length)];
            glyphs.push({
              character: decoy,
              font: cipher,
              size: item.size,
              matrix: at(x),
              invisible: true
            });
          }
        }
        x += token.advance;
      }
    }
    if (!glyphs.length) continue;
    const fonts = [...new Set(glyphs.map((glyph) => glyph.font))];
    const keys = new Map(fonts.map((font) => [font, page.node.newFontDictionary(font.name, font.ref)]));
    const operators = [pushGraphicsState(), beginText(), setFillingRgbColor(0, 0, 0)];
    operators.push(setTextRenderingMode(TEXT_RENDERING.Fill));
    let font;
    let size;
    let invisible = false;
    for (const glyph of shuffle(glyphs, order)) {
      if (glyph.font !== font || glyph.size !== size) {
        ({ font, size } = glyph);
        operators.push(setFontAndSize(keys.get(font), size));
      }
      if (Boolean(glyph.invisible) !== invisible) {
        invisible = !invisible;
        operators.push(setTextRenderingMode(invisible ? TEXT_RENDERING.Invisible : TEXT_RENDERING.Fill));
      }
      operators.push(
        setTextMatrix(...glyph.matrix.map((value) => Math.round(value * 1000) / 1000)),
        showText(font.encodeText(glyph.character))
      );
    }
    operators.push(endText(), popGraphicsState());
    page.pushOperators(...operators);
  }
  if (!sourcePdf) {
    pdf.setTitle(title);
    pdf.setProducer("Sans AI Desktop");
    pdf.setCreator("Sans AI Desktop");
  }
  return {
    bytes: await pdf.save({ useObjectStreams: true }),
    coverage,
    pages: pages.length,
    preserved: Boolean(sourcePdf)
  };
}
