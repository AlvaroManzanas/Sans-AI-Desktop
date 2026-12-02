import { readFile, writeFile, copyFile } from "node:fs/promises";
import fontkit from "@pdf-lib/fontkit";
import { buildTemplate } from "../src/core/cipher-font.js";
import { FONT_CHARACTERS } from "../src/core/font-characters.js";

const ROOT = new URL("../", import.meta.url);
const FONTS = new URL("public/fonts/", ROOT);
const BASE = new URL("cipher-template.ttf", FONTS);

const VARIANTS = ["regular", "bold", "italic", "bolditalic"];
const SUBFAMILIES = {
  regular: "Regular",
  bold: "Bold",
  italic: "Italic",
  bolditalic: "Bold Italic"
};
const WEIGHTS = { regular: 400, bold: 700, italic: 400, bolditalic: 700 };
const SUFFIXES = { regular: "", bold: "-Bold", italic: "-Italic", bolditalic: "-BoldItalic" };

const PRESETS = {
  scientific: {
    family: "Sans AI Scientific",
    postScriptName: "SansAIScientific",
    fixedPitch: false,
    files: {
      regular: "/usr/share/fonts/liberation-serif-fonts/LiberationSerif-Regular.ttf",
      bold: "/usr/share/fonts/liberation-serif-fonts/LiberationSerif-Bold.ttf",
      italic: "/usr/share/fonts/liberation-serif-fonts/LiberationSerif-Italic.ttf",
      bolditalic: "/usr/share/fonts/liberation-serif-fonts/LiberationSerif-BoldItalic.ttf"
    }
  },
  manuscript: {
    family: "Sans AI Manuscript",
    postScriptName: "SansAIManuscript",
    fixedPitch: false,
    files: {
      regular: "/usr/share/fonts/google-carlito-fonts/Carlito-Regular.ttf",
      bold: "/usr/share/fonts/google-carlito-fonts/Carlito-Bold.ttf",
      italic: "/usr/share/fonts/google-carlito-fonts/Carlito-Italic.ttf",
      bolditalic: "/usr/share/fonts/google-carlito-fonts/Carlito-BoldItalic.ttf"
    }
  },
  screenplay: {
    family: "Sans AI Screenplay",
    postScriptName: "SansAIScreenplay",
    fixedPitch: true,
    files: {
      regular: "/usr/share/fonts/liberation-mono-fonts/LiberationMono-Regular.ttf",
      bold: "/usr/share/fonts/liberation-mono-fonts/LiberationMono-Bold.ttf",
      italic: "/usr/share/fonts/liberation-mono-fonts/LiberationMono-Italic.ttf",
      bolditalic: "/usr/share/fonts/liberation-mono-fonts/LiberationMono-BoldItalic.ttf"
    }
  }
};

// Mathematical operators and symbols are drawn by STIX Two Math, with Noto Sans
// Math as a second opinion. The fallback keeps the same outlines in every
// preset, including the monospaced screenplay face.
const MATH_FILES = [
  "/usr/share/fonts/stix-fonts/STIXTwoMath-Regular.otf",
  "/usr/share/fonts/google-noto/NotoSansMath-Regular.ttf"
];

// A few punctuation marks, currency signs, subscript letters and polytonic
// Greek letters live in only some of the text families (the interrobang and
// tenge sign in Carlito, the bitcoin sign in Liberation, the small subscript
// letters in Noto). These sources fill the remaining gaps without changing a
// preset's main outlines.
const SHARED_EXTRA_FILES = [
  "/usr/share/fonts/google-carlito-fonts/Carlito-Regular.ttf",
  "/usr/share/fonts/liberation-serif-fonts/LiberationSerif-Regular.ttf"
];

const PRESET_EXTRA_FILES = {
  scientific: [
    "/usr/share/fonts/google-noto/NotoSerif-Regular.ttf",
    "/usr/share/fonts/google-noto/NotoSans-Regular.ttf"
  ],
  manuscript: [
    "/usr/share/fonts/google-noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/google-noto/NotoSerif-Regular.ttf"
  ],
  screenplay: [
    "/usr/share/fonts/google-noto/NotoSansMono-Regular.ttf",
    "/usr/share/fonts/google-noto/NotoSans-Regular.ttf"
  ]
};

const loaded = new Map();
async function loadFont(file) {
  if (!loaded.has(file)) {
    const bytes = new Uint8Array(await readFile(file));
    loaded.set(file, { font: fontkit.create(bytes), file });
  }
  return loaded.get(file);
}

function contoursFromCommands(commands, scale) {
  const contours = [];
  let current;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const push = (px, py, on) => {
    current.push({ x: Math.round(px * scale), y: Math.round(py * scale), on });
  };
  for (const { command, args } of commands) {
    if (command === "moveTo") {
      if (current?.length) contours.push(current);
      current = [];
      [x, y] = args;
      startX = x;
      startY = y;
      push(x, y, true);
    } else if (command === "lineTo") {
      [x, y] = args;
      push(x, y, true);
    } else if (command === "quadraticCurveTo") {
      const [controlX, controlY, endX, endY] = args;
      push(controlX, controlY, false);
      x = endX;
      y = endY;
      push(x, y, true);
    } else if (command === "bezierCurveTo") {
      const [c1x, c1y, c2x, c2y, endX, endY] = args;
      const q1x = x + (2 / 3) * (c1x - x);
      const q1y = y + (2 / 3) * (c1y - y);
      const q2x = endX + (2 / 3) * (c2x - endX);
      const q2y = endY + (2 / 3) * (c2y - endY);
      push(q1x, q1y, false);
      push((q1x + q2x) / 2, (q1y + q2y) / 2, true);
      push(q2x, q2y, false);
      x = endX;
      y = endY;
      push(x, y, true);
    } else if (command === "closePath") {
      if (current?.length) {
        const first = current[0];
        const last = current.at(-1);
        if (last.on && first.on && last.x === first.x && last.y === first.y) current.pop();
        if (current.length > 1) contours.push(current);
      }
      current = undefined;
      x = startX;
      y = startY;
    }
  }
  if (current?.length > 1) contours.push(current);
  return contours;
}

function glyphFor(sources, codePoint) {
  for (const { font, file } of sources) {
    const glyph = font.glyphForCodePoint(codePoint);
    if (!glyph || (codePoint !== 0 && glyph.id === 0)) continue;
    const scale = 1000 / font.unitsPerEm;
    return {
      advance: Math.round(glyph.advanceWidth * scale),
      contours: contoursFromCommands(glyph.path.commands, scale),
      file
    };
  }
  throw new Error(`No source font has a glyph for U+${codePoint.toString(16).toUpperCase()}`);
}

const base = new Uint8Array(await readFile(BASE));
const mathSources = await Promise.all(MATH_FILES.map(loadFont));
const sharedExtraSources = await Promise.all(SHARED_EXTRA_FILES.map(loadFont));
const presetExtraSources = Object.fromEntries(
  await Promise.all(
    Object.entries(PRESET_EXTRA_FILES).map(async ([preset, files]) => [
      preset,
      await Promise.all(files.map(loadFont))
    ])
  )
);

for (const [preset, source] of Object.entries(PRESETS)) {
  const variantFonts = Object.fromEntries(
    await Promise.all(
      VARIANTS.map(async (variant) => [variant, await loadFont(source.files[variant])])
    )
  );
  const regular = variantFonts.regular;
  for (const variant of VARIANTS) {
    const primary = variantFonts[variant];
    const sources = [
      primary,
      regular,
      ...mathSources,
      ...presetExtraSources[preset],
      ...sharedExtraSources
    ].filter((item, index, all) => all.findIndex((other) => other.file === item.file) === index);
    const glyphs = [
      glyphFor([primary], 0),
      glyphFor([primary], 32),
      ...FONT_CHARACTERS.map((character) => glyphFor(sources, character.codePointAt(0)))
    ];
    const template = buildTemplate(glyphs, {
      base,
      characters: FONT_CHARACTERS,
      unitsPerEm: 1000,
      ascent: Math.round(primary.font.ascent * (1000 / primary.font.unitsPerEm)),
      descent: Math.round(primary.font.descent * (1000 / primary.font.unitsPerEm)),
      lineGap: Math.round((primary.font.lineGap ?? 0) * (1000 / primary.font.unitsPerEm)),
      xHeight: Math.round((primary.font.xHeight ?? 0) * (1000 / primary.font.unitsPerEm)),
      capHeight: Math.round((primary.font.capHeight ?? 0) * (1000 / primary.font.unitsPerEm)),
      fixedPitch: source.fixedPitch,
      weight: WEIGHTS[variant],
      family: source.family,
      subfamily: SUBFAMILIES[variant],
      postScriptName: `${source.postScriptName}${SUFFIXES[variant]}`
    });
    const name = `cipher-template-${preset}${variant === "regular" ? "" : `-${variant}`}.ttf`;
    await writeFile(new URL(name, FONTS), template);
    console.log(`built ${name} (${template.length} bytes)`);
  }
}

// Full source fonts are used only to draw characters the cipher font does not
// cover. Keeping every weight and slant means bold and italic text stays bold
// and italic even when a symbol has to come from the readable fallback.
for (const [preset, source] of Object.entries(PRESETS)) {
  for (const variant of VARIANTS) {
    const name = `fallback-${preset}${variant === "regular" ? "" : `-${variant}`}.ttf`;
    await copyFile(source.files[variant], new URL(name, FONTS));
    console.log(`copied ${name}`);
  }
}

await copyFile(
  "/usr/share/fonts/google-noto/NotoSansMath-Regular.ttf",
  new URL("fallback-math.ttf", FONTS)
);
console.log("copied fallback-math.ttf");

await copyFile(
  "/usr/share/licenses/liberation-serif-fonts/LICENSE",
  new URL("LICENSE_LIBERATION", FONTS)
);
await writeFile(
  new URL("LICENSE_CARLITO", FONTS),
  `Carlito
Copyright (c) 2010 Google Corporation
with Reserved Font Name Carlito.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
The full licence text is in LICENSE_LIBERATION.
`
);
await copyFile("/usr/share/licenses/stix-fonts/OFL.txt", new URL("LICENSE_STIX", FONTS));
await copyFile(
  "/usr/share/licenses/google-noto-fonts-common/LICENSE",
  new URL("LICENSE_NOTO", FONTS)
);
console.log("wrote font licences");
