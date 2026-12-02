import { readFile } from "node:fs/promises";
import {
  PDFDocument,
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  StandardFonts,
  decodePDFRawStream,
  beginText,
  endText,
  setFontAndSize,
  setTextMatrix,
  showText,
  pushGraphicsState,
  popGraphicsState,
  translate,
  drawObject,
  moveTo,
  lineTo,
  stroke
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { combineWithTemplate, remapFont, FONT_STYLES } from "../src/core/conversion.js";
import { parseTemplate } from "../src/core/cipher-font.js";
import { FONT_CHARACTERS } from "../src/core/font-characters.js";
import { perturb } from "../src/core/perturbation.js";
import { createVariationCode, parseVariationCode, variationFamily, variationRandom } from "../src/core/variation.js";
import { readDocx, layoutDocx } from "../src/core/docx.js";
import { protectPdf } from "../src/core/pdf-build.js";

const readFont = async (name) => {
  const bytes = await readFile(new URL(`../public/fonts/${name}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};

const readTemplates = async (style) =>
  Object.fromEntries(
    await Promise.all(
      ["regular", "bold", "italic", "bolditalic"].map(async (variant) => [
        variant,
        await readFont(`cipher-template-${style}${variant === "regular" ? "" : `-${variant}`}.ttf`)
      ])
    )
  );

const readFallbacks = async (style) =>
  Object.fromEntries(
    await Promise.all(
      ["regular", "bold", "italic", "bolditalic"].map(async (variant) => [
        variant,
        await readFont(`fallback-${style}${variant === "regular" ? "" : `-${variant}`}.ttf`)
      ])
    )
  );

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const screenplayTemplate = await readFont("cipher-template-screenplay.ttf");
const scientificTemplates = await readTemplates("scientific");
const manuscriptTemplates = await readTemplates("manuscript");
const screenplayTemplates = await readTemplates("screenplay");
const scientificFallbacks = await readFallbacks("scientific");
const screenplayFallbacks = await readFallbacks("screenplay");
const mathFallback = await readFont("fallback-math.ttf");

{
  const code = createVariationCode();
  assert(/^[0-9A-Z]{4}(?:-[0-9A-Z]{4}){5}$/.test(code), "variation code format");
  assert(parseVariationCode(code.toWellFormed().toLowerCase()) === code, "variation code normalisation");
  assert(parseVariationCode("not a code") === undefined, "bad variation code rejected");
  const a = variationRandom(code);
  const b = variationRandom(code);
  assert(a(1000) === b(1000), "variation random is deterministic");
  assert(variationFamily(code).startsWith("SansAI"), "variation family format");
  const shaped = variationFamily(code, "italic");
  assert(shaped.endsWith("Italic"), "variation family style suffix");
}

{
  const text = "Hello, world! This is a Sans AI test \u2014 with curly quotes and an emoji \uD83D\uDE00.";
  const first = await combineWithTemplate(text, screenplayTemplate, {
    random: variationRandom(createVariationCode()),
    family: "SansAItestregular"
  });
  assert(first.font.length > 1000, "font bytes generated");
  const parsed = fontkit.create(first.font);
  assert(parsed.numGlyphs === first.glyphCount + 3, "cipher font glyph count");
  assert(first.encoded.length >= first.plain.length, "encoded text includes aliases");
  assert(first.coverage.substituted > 20, "coverage counts substituted characters");
  assert(first.html.includes("data:font/ttf;base64,"), "embed code includes font");
  assert(first.document.startsWith("<!doctype html>"), "standalone document generated");
}

{
  const fallbacks = {
    scientific: '"Times New Roman","Liberation Serif",Times,"STIX Two Math","Noto Sans Math",serif',
    manuscript: '"Carlito","Calibri","Segoe UI","Noto Sans Math",sans-serif',
    screenplay: '"Courier New","Liberation Mono","Noto Sans Math",monospace'
  };
  const required = [
    "\u00E9", // é (French)
    "\u00F1", // ñ (Spanish)
    "\u03A9", // Ω (Greek)
    "\u03B1", // α (Greek)
    "\u2013", // en dash
    "\u2026", // ellipsis
    "\u2011", // non-breaking hyphen
    "\u2032", // prime
    "\u2033", // double prime
    "\u00B2", // superscript two
    "\u2082", // subscript two
    "\u1D62", // subscript i (Phonetic Extensions)
    "\u2211", // n-ary summation
    "\u221E" // infinity
  ];
  const missing = required.filter((character) => !FONT_CHARACTERS.includes(character));
  assert(missing.length === 0, `cipher covers required characters (${missing.join(" ")})`);
  const [scientific, manuscript, screenplay] = FONT_STYLES;
  for (const [label, bytes, proportional] of [
    [scientific, scientificTemplates.regular, true],
    [manuscript, manuscriptTemplates.regular, true],
    [screenplay, screenplayTemplates.regular, false]
  ]) {
    const parsed = parseTemplate(bytes);
    assert(parsed.glyphs.length === FONT_CHARACTERS.length + 2, `${label} template glyph count`);
    const advance = (character) => parsed.glyphs[FONT_CHARACTERS.indexOf(character) + 2].advance;
    if (proportional) {
      assert(advance("i") !== advance("m"), `${label} template spacing`);
    } else {
      assert(advance("i") === 600 && advance("m") === 600, `${label} template spacing`);
    }
    const combined = await combineWithTemplate(
      "A paper: \u00E9 \u00F1 \u2013 \u2026 \u2011 \u2032 \u2033 \u03A9 \u03B1 x\u00B2 H\u2082O a\u1D62 \u2211 \u221E (test).",
      bytes,
      {
        random: variationRandom(createVariationCode()),
        family: `SansAItest${label}`,
        fontStyle: label,
        fallback: fallbacks[label]
      }
    );
    const parsedFont = fontkit.create(combined.font);
    assert(parsedFont.numGlyphs === combined.glyphCount + 3, `${label} cipher font glyph count`);
    assert(combined.css.includes(fallbacks[label]), `${label} fallback in CSS`);
    assert(combined.fontStyle === label && combined.fallback === fallbacks[label], `${label} result metadata`);
    assert(combined.coverage.unsupported === 0, `${label} covers accents, Greek and maths`);
  }
}

{
  for (const [style, templates] of [
    [FONT_STYLES[0], scientificTemplates],
    [FONT_STYLES[1], manuscriptTemplates],
    [FONT_STYLES[2], screenplayTemplates]
  ]) {
    for (const variant of ["regular", "bold", "italic", "bolditalic"]) {
      const parsed = parseTemplate(templates[variant]);
      assert(
        parsed.glyphs.length === FONT_CHARACTERS.length + 2,
        `${style} ${variant} template glyph count`
      );
    }
  }
}

{
  const code = createVariationCode();
  const family = variationFamily(code, "regular");
  const one = await combineWithTemplate("same key, same font", screenplayTemplate, {
    random: variationRandom(createVariationCode()),
    family,
    variation: code
  });
  const two = await combineWithTemplate("same key, same font", screenplayTemplate, {
    random: variationRandom(createVariationCode()),
    family,
    variation: code
  });
  assert(Buffer.compare(Buffer.from(one.font), Buffer.from(two.font)) === 0, "variation font is deterministic");
  assert(one.family === two.family && one.filename === two.filename, "variation family is stable");
}

{
  const scrambled = perturb("The quick brown fox jumps over the lazy dog.");
  assert(scrambled.includes("\u202E"), "social mode uses bidi");
  assert(scrambled.includes("\u2066"), "social mode uses isolate");
  assert([...scrambled].length > [...("The quick brown fox jumps over the lazy dog.")].length, "social mode adds hidden characters");
  assert(perturb("") === "", "empty text stays empty");
}

{
  const { font, map } = remapFont(screenplayTemplate, { random: variationRandom(createVariationCode()) });
  assert(font.length > 1000, "remap creates font");
  assert(map.size === FONT_CHARACTERS.length, "all cipher characters mapped");
  const points = [...map.values()].map((character) => character.codePointAt(0));
  assert(points.every((point) => point >= 0xe000 && point <= 0xf8ff), "aliases are private-use");
  assert(new Set(points).size === points.length, "aliases are unique");
}

const crc32 = (bytes) => {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
  }
  return (value ^ 0xffffffff) >>> 0;
};

function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(content);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const record = Buffer.concat([local, nameBytes, data]);
    locals.push(record);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0, 8);
    entry.writeUInt16LE(0, 10);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([entry, nameBytes]));
    offset += record.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

{
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
  <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="24"/></w:rPr><w:t>FADE IN:</w:t></w:r></w:p>
  <w:p><w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">INT. WRITERS ROOM - DAY</w:t></w:r></w:p>
  <w:p><w:pPr><w:ind w:firstLine="720"/></w:pPr><w:r><w:t>A writer protects a screenplay with Sans AI.</w:t></w:r></w:p>
  <w:p><w:r><w:br w:type="page"/></w:r><w:r><w:t>SECOND PAGE</w:t></w:r></w:p>
</w:body></w:document>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:pPr><w:spacing w:line="240" w:lineRule="auto"/></w:pPr></w:style>
</w:styles>`;
  const bytes = zip({ "word/document.xml": documentXml, "word/styles.xml": stylesXml });
  const parsed = await readDocx(bytes);
  assert(parsed.paragraphs.length === 4, "docx paragraphs parsed");
  assert(parsed.paragraphs[0].props.align === "center", "docx alignment parsed");
  assert(parsed.paragraphs[0].runs[0].props.bold === true, "docx bold parsed");
  assert(parsed.paragraphs[1].runs[0].props.italic === true, "docx italic parsed");
  const pages = layoutDocx(parsed);
  assert(pages.length === 2, "docx page break layout");
  assert(pages[0].items.some((item) => item.text.includes("FADE IN:")), "docx text laid out");
  assert(pages[0].items.filter((item) => item.text.includes("FADE IN:")).every((item) => item.bold), "docx bold laid out");
  assert(pages[0].items.filter((item) => item.text.includes("ROOM")).every((item) => item.italic), "docx italic laid out");
  assert(pages[0].items.every((item) => item.width > 0), "docx layout widths");
}

{
  const items = [
    { text: "INT. OFFICE - DAY", x: 72, y: 700, size: 12, angle: 0, width: 180, bold: true },
    {
      text: "A test PDF with text and symbols: \u00E9 \u2014 \u03A9 \u2211.",
      x: 72,
      y: 680,
      size: 11,
      angle: 0,
      width: 260,
      italic: true
    }
  ];
  const pages = [{ width: 612, height: 792, rotate: 0, items }];

  for (const [label, templates, fallbacks] of [
    [FONT_STYLES[0], scientificTemplates, scientificFallbacks],
    [FONT_STYLES[1], manuscriptTemplates, scientificFallbacks],
    [FONT_STYLES[2], screenplayTemplates, screenplayFallbacks]
  ]) {
    const protectedTypeface = await protectPdf(pages, templates.regular, {
      title: `${label} test`,
      templates,
      fallbackFonts: fallbacks,
      mathFont: mathFallback
    });
    assert(protectedTypeface.pages === 1, `${label} pdf page count`);
    assert(protectedTypeface.coverage.substituted > 20, `${label} pdf coverage`);
    assert(protectedTypeface.coverage.unsupported === 0, `${label} pdf covers symbols`);
    assert(!protectedTypeface.preserved, `${label} pdf is rebuilt`);
    const loadedTypeface = await PDFDocument.load(protectedTypeface.bytes);
    assert(loadedTypeface.getPageCount() === 1, `${label} pdf loads`);
    assert(loadedTypeface.getTitle() === `${label} test`, `${label} pdf title`);
  }
}

{
  // A source PDF with metadata, a link annotation, vector rules and text.
  const source = await PDFDocument.create({ updateMetadata: false });
  source.setTitle("Original paper");
  source.setAuthor("Original author");
  source.setSubject("Original subject");
  const sourcePage = source.addPage([612, 792]);
  sourcePage.drawText("Original line to remove", { x: 72, y: 700, size: 12 });
  sourcePage.drawRectangle({ x: 72, y: 640, width: 220, height: 2 });
  const formFont = await source.embedFont(StandardFonts.Helvetica);
  const form = source.context.formXObject(
    [
      beginText(),
      setFontAndSize(PDFName.of("F1"), 10),
      setTextMatrix(1, 0, 0, 1, 10, 20),
      showText(PDFHexString.fromText("Form XObject text to remove")),
      endText(),
      moveTo(0, 10),
      lineTo(180, 10),
      stroke()
    ],
    {
      Resources: { Font: { F1: formFont.ref } },
      BBox: [0, 0, 200, 40]
    }
  );
  const formRef = source.context.register(form);
  const xobjects = sourcePage.node.Resources().lookup(PDFName.of("XObject"), PDFDict) ?? source.context.obj({});
  sourcePage.node.Resources().set(PDFName.of("XObject"), xobjects);
  xobjects.set(PDFName.of("Fm1"), formRef);
  sourcePage.pushOperators(pushGraphicsState(), translate(72, 220), drawObject("Fm1"), popGraphicsState());
  const link = source.context.register(
    source.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [72, 690, 240, 712],
      Border: [0, 0, 0],
      F: 4,
      A: { Type: "Action", S: "URI", URI: "https://example.com/paper" }
    })
  );
  sourcePage.node.addAnnot(link);
  const outlineRef = source.context.nextRef();
  const itemRef = source.context.nextRef();
  source.context.assign(
    itemRef,
    source.context.obj({
      Title: "Introduction",
      Parent: outlineRef,
      Dest: [sourcePage.ref, "XYZ", 72, 700, 0]
    })
  );
  source.context.assign(
    outlineRef,
    source.context.obj({ Type: "Outlines", First: itemRef, Last: itemRef, Count: 1 })
  );
  source.catalog.set(PDFName.of("Outlines"), outlineRef);
  const sourceBytes = new Uint8Array(await source.save());

  const pages = [
    {
      width: 612,
      height: 792,
      rotate: 0,
      originX: 0,
      originY: 0,
      items: [
        {
          text: "Ciphered replacement text",
          x: 72,
          y: 700,
          size: 12,
          angle: 0,
          width: 150,
          bold: true
        }
      ]
    }
  ];
  const protectedPdf = await protectPdf(pages, scientificTemplates.regular, {
    title: "Should not replace",
    sourcePdf: sourceBytes,
    templates: scientificTemplates,
    fallbackFonts: scientificFallbacks,
    mathFont: mathFallback
  });
  assert(protectedPdf.preserved === true, "pdf overlay keeps source");
  assert(protectedPdf.bytes[0] === 0x25 && protectedPdf.bytes[1] === 0x50, "protected pdf signature");

  const loaded = await PDFDocument.load(protectedPdf.bytes);
  assert(loaded.getPageCount() === 1, "protected pdf loads");
  assert(loaded.getTitle() === "Original paper", "pdf metadata title preserved");
  assert(loaded.getAuthor() === "Original author", "pdf metadata author preserved");
  assert(loaded.getSubject() === "Original subject", "pdf metadata subject preserved");

  const annots = loaded.getPage(0).node.Annots();
  assert(annots && annots.size() === 1, "pdf link annotation preserved");
  const target = annots
    .lookup(0, PDFDict)
    .lookup(PDFName.of("A"), PDFDict)
    .lookup(PDFName.of("URI"))
    .decodeText();
  assert(target === "https://example.com/paper", "pdf link target preserved");

  const outlines = loaded.catalog.lookup(PDFName.of("Outlines"), PDFDict);
  assert(outlines, "pdf bookmarks preserved");
  const first = loaded.context.lookup(outlines.get(PDFName.of("First")), PDFDict);
  assert(first.lookup(PDFName.of("Title")).decodeText() === "Introduction", "pdf bookmark title preserved");

  const contents = loaded.getPage(0).node.Contents();
  const streams = (contents instanceof PDFArray ? contents.asArray() : [contents]).map((stream) =>
    loaded.context.lookup(stream)
  );
  const text = streams
    .map((stream) => new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode()))
    .join("\n");
  assert(!text.includes("Original line to remove"), "original text removed");
  assert(/\bBT\b/.test(text), "cipher overlay drawn");
  assert(/\bh\b/.test(text) && /\bf\b/.test(text), "vector rules preserved");

  const formResources = loaded.getPage(0).node.Resources().lookup(PDFName.of("XObject"), PDFDict);
  assert(formResources, "form xobject resources preserved");
  const protectedForm = loaded.context.lookup(formResources.get(PDFName.of("Fm1")));
  const formContent = new TextDecoder("latin1").decode(decodePDFRawStream(protectedForm).decode());
  assert(!formContent.includes("Form XObject text to remove"), "form xobject text removed");
  assert(/\bl\b/.test(formContent) && /\bS\b/.test(formContent), "form xobject rules preserved");
  assert(protectedPdf.coverage.substituted > 10, "pdf overlay coverage");
}

console.log("Sans AI Desktop core tests passed");
