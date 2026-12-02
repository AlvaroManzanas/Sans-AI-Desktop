import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import fontkit from "@pdf-lib/fontkit";
import { MAX_PDF_PAGES, protectPdf } from "./pdf-build.js";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { MAX_PDF_PAGES, protectPdf };

// pdf.js reports a generic fallback family for most fonts, so bold and italic
// are read from the embedded font itself: the OS/2 weight class and the post
// table's italic angle. Names are a fallback for fonts without those tables.
function fontStyle(font, family) {
  // The PDF font name carries the style even when the embedded program cannot
  // be parsed (Type 1 fonts, for example): Times-BoldItalic, Foo-Oblique, …
  const name = `${font?.name ?? ""} ${family}`;
  let bold = /bold|black|heavy|semibold|demi/i.test(name);
  let italic = /italic|oblique/i.test(name);
  if (typeof font?.bold === "boolean") bold ||= font.bold;
  if (typeof font?.italic === "boolean") italic ||= font.italic;
  const data = font?.data;
  if (data) {
    try {
      const parsed = fontkit.create(data instanceof Uint8Array ? data : new Uint8Array(data));
      const weight = parsed["OS/2"]?.usWeightClass ?? parsed["OS/2"]?.weightClass;
      const angle = parsed.post?.italicAngle;
      const names = `${parsed.familyName ?? ""} ${parsed.subfamilyName ?? ""} ${name}`;
      if (typeof weight === "number") bold = weight >= 600;
      if (typeof angle === "number") italic = Math.abs(angle) > 0.5;
      if (!bold && /bold|black|heavy|semibold|demi/i.test(names)) bold = true;
      if (!italic && /italic|oblique/i.test(names)) italic = true;
    } catch {
      // A damaged or unusual font keeps the name-based guess.
    }
  }
  return { bold, italic, fontFamily: family };
}

export async function extractPdfText(data, { standardFontDataUrl } = {}) {
  // pdf.js transfers the buffer it is given to its worker, so work on a copy.
  // The caller still needs the original bytes to preserve the PDF when it is
  // cipher-overlaid later.
  const source = data instanceof Uint8Array ? data.slice() : data.slice(0);
  const loading = pdfjs.getDocument({
    data: source,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    fontExtraProperties: true,
    standardFontDataUrl
  });
  const doc = await loading.promise;
  try {
    if (doc.numPages > MAX_PDF_PAGES) {
      throw new RangeError(`PDFs are limited to ${MAX_PDF_PAGES} pages`);
    }
    const pages = [];
    const styleCache = new Map();
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const [x0, y0, x1, y1] = page.view;
      // Loading the operator list makes pdf.js resolve the font objects behind
      // getTextContent().styles, which is where the bold and italic flags live.
      await page.getOperatorList();
      const content = await page.getTextContent();
      const styles = new Map();
      for (const [key, style] of Object.entries(content.styles)) {
        let font;
        try {
          font = page.commonObjs.get(key);
        } catch {
          // A font that has not resolved yet falls back to the family name.
        }
        const cacheKey = font?.loadedName ?? key;
        if (!styleCache.has(cacheKey)) {
          styleCache.set(cacheKey, fontStyle(font, style?.fontFamily ?? ""));
        }
        styles.set(key, styleCache.get(cacheKey));
      }
      const items = [];
      for (const item of content.items) {
        if (typeof item.str !== "string" || !item.str.length) continue;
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
      pages.push({
        width: x1 - x0,
        height: y1 - y0,
        rotate: page.rotate || 0,
        originX: x0,
        originY: y0,
        items
      });
      page.cleanup();
    }
    return pages;
  } finally {
    await loading.destroy();
  }
}
