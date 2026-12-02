import {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFString,
  PDFHexString,
  degrees,
  pushGraphicsState,
  popGraphicsState,
  translate,
  drawObject,
  beginText,
  endText,
  setFontAndSize,
  setTextMatrix,
  showText,
  setFillingRgbColor,
  setStrokingRgbColor,
  setLineWidth,
  moveTo,
  lineTo,
  stroke
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import fs from "node:fs";
import { protectPdf } from "./src/core/pdf-build.js";

const read = async (path) => {
  const bytes = await fs.promises.readFile(path);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
const fontDir = "/usr/share/fonts/liberation-serif-fonts/";
const fileOf = {
  regular: "LiberationSerif-Regular.ttf",
  bold: "LiberationSerif-Bold.ttf",
  italic: "LiberationSerif-Italic.ttf",
  bolditalic: "LiberationSerif-BoldItalic.ttf"
};
const templates = {};
const fallback = {};
for (const variant of Object.keys(fileOf)) {
  const suffix = variant === "regular" ? "" : `-${variant}`;
  templates[variant] = await read(`./public/fonts/cipher-template-scientific${suffix}.ttf`);
  fallback[variant] = await read(`./public/fonts/fallback-scientific${suffix}.ttf`);
}
const math = await read("./public/fonts/fallback-math.ttf");

const pdf = await PDFDocument.create({ updateMetadata: false });
pdf.registerFontkit(fontkit);
pdf.setTitle("A study of café symbols: Ω ∑ — and more");
pdf.setAuthor("Ada Lovelace");
pdf.setSubject("Sans AI Desktop visual check");
pdf.setKeywords(["sans ai", "pdf", "test"]);
pdf.setCreator("Test suite");
pdf.setProducer("Test suite");

const fonts = {};
for (const variant of Object.keys(fileOf)) {
  fonts[variant] = await pdf.embedFont(fs.readFileSync(fontDir + fileOf[variant]), { subset: false });
}

const page = pdf.addPage([612, 792]);
page.drawText("A study of café symbols: Ω ∑ — and more", { x: 72, y: 720, size: 18, font: fonts.bold });
page.drawText("Ada Lovelace · Institute of Mathematics", { x: 72, y: 698, size: 10.5, font: fonts.italic });
page.drawText("Abstract", { x: 72, y: 665, size: 12, font: fonts.bold });
page.drawText("We measure α, β and γ across the naïve façade. Values like x² + y² = z²", { x: 72, y: 645, size: 11, font: fonts.regular });
page.drawText("and ½ ≤ ∑ aᵢ · 10⁻³ stay readable for people and noisy for scrapers.", { x: 72, y: 628, size: 11, font: fonts.regular });
page.drawText("Methods", { x: 72, y: 596, size: 12, font: fonts.bold });
page.drawText("The sample was small — just 42 rows — and the effect was clear.", { x: 72, y: 576, size: 11, font: fonts.regular });
page.drawText("Note: italic for emphasis, bold for headings.", { x: 72, y: 559, size: 11, font: fonts.italic });

const rows = [
  ["Name", "Value", "Unit"],
  ["Alpha", "3.14159", "rad"],
  ["Beta", "2.71828", "—"],
  ["Gamma", "1.61803", "ratio"]
];
const tableX = 72;
const tableTop = 520;
const rowH = 18;
const colW = [150, 100, 80];
for (let row = 0; row < rows.length; row++) {
  const y = tableTop - row * rowH;
  page.drawLine({
    start: { x: tableX, y: y + 14 },
    end: { x: tableX + colW.reduce((a, b) => a + b, 0), y: y + 14 },
    thickness: row === 0 || row === rows.length - 1 ? 1 : 0.5
  });
  let x = tableX;
  for (let column = 0; column < rows[row].length; column++) {
    page.drawText(rows[row][column], { x: x + 4, y, size: 10, font: row === 0 ? fonts.bold : fonts.regular });
    x += colW[column];
  }
}
page.drawLine({
  start: { x: tableX, y: tableTop - rows.length * rowH + 14 },
  end: { x: tableX + colW.reduce((a, b) => a + b, 0), y: tableTop - rows.length * rowH + 14 },
  thickness: 1
});

page.drawRectangle({ x: 72, y: 300, width: 220, height: 120, borderWidth: 1 });
page.drawText("Figure 1. Distribution of Ω values", { x: 72, y: 282, size: 9, font: fonts.italic });

const form = pdf.context.formXObject(
  [
    pushGraphicsState(),
    setFillingRgbColor(0.2, 0.2, 0.2),
    beginText(),
    setFontAndSize(PDFName.of("F1"), 10),
    setTextMatrix(1, 0, 0, 1, 10, 20),
    showText(PDFHexString.fromText("Form xobject text should vanish")),
    endText(),
    setStrokingRgbColor(0, 0, 0),
    setLineWidth(0.5),
    moveTo(0, 10),
    lineTo(180, 10),
    stroke(),
    popGraphicsState()
  ],
  {
    Resources: { Font: { F1: fonts.regular.ref } },
    BBox: [0, 0, 200, 40]
  }
);
const formRef = pdf.context.register(form);
const xobjects = page.node.Resources().lookup(PDFName.of("XObject"), PDFDict) ?? pdf.context.obj({});
page.node.Resources().set(PDFName.of("XObject"), xobjects);
xobjects.set(PDFName.of("Fm1"), formRef);
page.pushOperators(pushGraphicsState(), translate(72, 220), drawObject("Fm1"), popGraphicsState());

const link = pdf.context.register(
  pdf.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [72, 712, 540, 744],
    Border: [0, 0, 0],
    F: 4,
    A: { Type: "Action", S: "URI", URI: "https://example.com/paper" }
  })
);
page.node.addAnnot(link);

const outlinesRef = pdf.context.nextRef();
const itemRef = pdf.context.nextRef();
pdf.catalog.set(PDFName.of("Outlines"), outlinesRef);
pdf.context.assign(outlinesRef, pdf.context.obj({ Type: "Outlines", First: itemRef, Last: itemRef, Count: 1 }));
pdf.context.assign(
  itemRef,
  pdf.context.obj({ Title: PDFString.of("A study of café symbols"), Parent: outlinesRef, Dest: [page.ref, "Fit"] })
);
pdf.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));

const page2 = pdf.addPage([612, 792]);
page2.setRotation(degrees(90));
page2.drawText("Rotated page with café, Ω and ∑.", { x: 120, y: 400, size: 14, font: fonts.regular });
page2.drawText("Second line stays aligned.", { x: 120, y: 380, size: 14, font: fonts.italic });

const source = new Uint8Array(await pdf.save());
fs.writeFileSync("/tmp/opencode/pdfcheck/source.pdf", source);

function fontStyle(font, family) {
  let bold = /bold|black|heavy|semibold|demi/i.test(family);
  let italic = /italic|oblique/i.test(family);
  const data = font?.data;
  if (data) {
    try {
      const parsed = fontkit.create(data instanceof Uint8Array ? data : new Uint8Array(data));
      const weight = parsed["OS/2"]?.usWeightClass ?? parsed["OS/2"]?.weightClass;
      const angle = parsed.post?.italicAngle;
      const names = `${parsed.familyName ?? ""} ${parsed.subfamilyName ?? ""}`;
      if (typeof weight === "number") bold = weight >= 600;
      if (typeof angle === "number") italic = Math.abs(angle) > 0.5;
      if (!bold && /bold|black|heavy|semibold|demi/i.test(names)) bold = true;
      if (!italic && /italic|oblique/i.test(names)) italic = true;
    } catch {
      // Keep the name-based guess.
    }
  }
  return { bold, italic, fontFamily: family };
}

const loading = pdfjs.getDocument({
  data: source.slice(),
  isEvalSupported: false,
  disableFontFace: true,
  useSystemFonts: false,
  fontExtraProperties: true,
  standardFontDataUrl: new URL("./node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname
});
const doc = await loading.promise;
const pages = [];
for (let number = 1; number <= doc.numPages; number++) {
  const sourcePage = await doc.getPage(number);
  const [x0, y0, x1, y1] = sourcePage.view;
  await sourcePage.getOperatorList();
  const content = await sourcePage.getTextContent();
  const styles = new Map();
  for (const [key, style] of Object.entries(content.styles)) {
    let font;
    try {
      font = sourcePage.commonObjs.get(key);
    } catch {
      // Keep the family name.
    }
    styles.set(key, fontStyle(font, style?.fontFamily ?? ""));
  }
  const items = [];
  for (const item of content.items) {
    if (!item.str) continue;
    const [a, b, c, d, e, f] = item.transform;
    const size = Math.hypot(c, d);
    if (!(size > 0)) continue;
    const style = styles.get(item.fontName) ?? { bold: false, italic: false, fontFamily: "" };
    items.push({
      text: item.str,
      x: e - x0,
      y: f - y0,
      size,
      angle: Math.atan2(b, a),
      width: item.width,
      bold: style.bold,
      italic: style.italic,
      fontFamily: style.fontFamily
    });
  }
  pages.push({ width: x1 - x0, height: y1 - y0, rotate: sourcePage.rotate || 0, originX: x0, originY: y0, items });
}
console.log(
  "style sample:",
  pages[0].items.slice(0, 6).map((item) => ({
    text: item.text.slice(0, 24),
    bold: item.bold,
    italic: item.italic,
    y: +item.y.toFixed(1),
    size: +item.size.toFixed(1)
  }))
);
const out = await protectPdf(pages, templates.regular, {
  sourcePdf: source,
  templates,
  fallbackFonts: fallback,
  mathFont: math
});
fs.writeFileSync("/tmp/opencode/pdfcheck/protected.pdf", out.bytes);
console.log("coverage", out.coverage, "preserved", out.preserved, "pages", out.pages, "rotate", pages[1]?.rotate);

const check = pdfjs.getDocument({
  data: out.bytes.slice(),
  isEvalSupported: false,
  disableFontFace: true,
  useSystemFonts: false
});
const checked = await check.promise;
const text = (await (await checked.getPage(1)).getTextContent()).items.map((item) => item.str).join("");
console.log("original text remains?", /A study of|café|Ada Lovelace|Methods|Form xobject/.test(text));
console.log("metadata", JSON.stringify((await checked.getMetadata()).info));
console.log("link count", (await (await checked.getPage(1)).getAnnotations()).length);
console.log("outline", (await checked.getOutline())?.map((item) => item.title));
