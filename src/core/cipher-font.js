import { randomBelow, shuffle } from "./util.js";

const SPLIT_CHANCE = 0.35;
const JITTER = 2;
const ON_CURVE = 1;
const X_SHORT = 2;
const Y_SHORT = 4;
const REPEAT = 8;
const X_SAME = 16;
const Y_SAME = 32;
const NOTDEF = 0;
const SPACE = 1;
const INVISIBLE = 2;

export const INVISIBLE_CODE_POINTS = Object.freeze([
  847, 8203, 8204, 8205, 8206, 8207, 8234, 8235, 8236, 8237, 8238, 8288, 8289, 8290, 8291, 8292,
  8294, 8295, 8296, 8297, 65279
]);

const REQUIRED_TABLES = ["OS/2", "cmap", "glyf", "head", "hhea", "hmtx", "loca", "maxp", "name", "post"];

function readTables(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || view.getUint32(0) !== 0x00010000) {
    throw new Error("Cipher template is not a TrueType font");
  }
  if (12 + view.getUint16(4) * 16 > bytes.length) {
    throw new Error("Cipher template directory is truncated");
  }
  const tables = {};
  for (let i = 0; i < view.getUint16(4); i++) {
    const entry = 12 + i * 16;
    const tag = String.fromCharCode(...bytes.subarray(entry, entry + 4));
    const offset = view.getUint32(entry + 8);
    const length = view.getUint32(entry + 12);
    if (offset + length > bytes.length) {
      throw new Error(`Cipher template table ${tag} is truncated`);
    }
    tables[tag] = bytes.slice(offset, offset + length);
  }
  for (const tag of REQUIRED_TABLES) {
    if (!tables[tag]) throw new Error(`Cipher template is missing ${tag}`);
  }
  if (
    tables.maxp.length < 32 ||
    tables.head.length < 54 ||
    tables.hhea.length < 36 ||
    tables["OS/2"].length < 68
  ) {
    throw new Error("Cipher template has truncated header tables");
  }
  return tables;
}

const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function decodeGlyph(data) {
  if (!data.length) return [];
  const view = viewOf(data);
  const contourCount = view.getInt16(0);
  if (contourCount < 0) throw new Error("Cipher template glyphs must not be composites");
  const ends = Array.from({ length: contourCount }, (_, i) => view.getUint16(10 + i * 2));
  const pointCount = contourCount ? ends[contourCount - 1] + 1 : 0;
  let pos = 10 + contourCount * 2;
  pos += 2 + view.getUint16(pos);
  const flags = [];
  while (flags.length < pointCount) {
    const flag = data[pos++];
    flags.push(flag);
    if (flag & REPEAT) for (let n = data[pos++]; n > 0; n--) flags.push(flag);
  }
  const coords = (short, same) => {
    let value = 0;
    return flags.map((flag) => {
      if (flag & short) {
        value += flag & same ? data[pos] : -data[pos];
        pos += 1;
      } else if (!(flag & same)) {
        value += view.getInt16(pos);
        pos += 2;
      }
      return value;
    });
  };
  const xs = coords(X_SHORT, X_SAME);
  const ys = coords(Y_SHORT, Y_SAME);
  const contours = [];
  let start = 0;
  for (const end of ends) {
    contours.push(
      flags.slice(start, end + 1).map((flag, i) => ({
        x: xs[start + i],
        y: ys[start + i],
        on: Boolean(flag & ON_CURVE)
      }))
    );
    start = end + 1;
  }
  return contours;
}

export function parseTemplate(buffer) {
  const tables = readTables(new Uint8Array(buffer));
  const head = viewOf(tables.head);
  const maxp = viewOf(tables.maxp);
  const hhea = viewOf(tables.hhea);
  const hmtx = viewOf(tables.hmtx);
  const glyphCount = maxp.getUint16(4);
  const longLoca = head.getInt16(50) === 1;
  const metricCount = hhea.getUint16(34);
  const loca = viewOf(tables.loca);
  const offset = (i) => (longLoca ? loca.getUint32(i * 4) : loca.getUint16(i * 2) * 2);
  const glyphs = [];
  for (let i = 0; i < glyphCount; i++) {
    const advance = hmtx.getUint16(Math.min(i, metricCount - 1) * 4);
    glyphs.push({ advance, contours: decodeGlyph(tables.glyf.subarray(offset(i), offset(i + 1))) });
  }
  return { tables, glyphs };
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function varyContour(contour, random) {
  const explicit = [];
  contour.forEach((p, i) => {
    const q = contour[(i + 1) % contour.length];
    explicit.push(p);
    if (!p.on && !q.on) explicit.push({ ...mid(p, q), on: true });
  });
  const first = explicit.findIndex((p) => p.on);
  if (first < 0) return explicit;
  const ring = [...explicit.slice(first), ...explicit.slice(0, first)];
  const out = [];
  for (let i = 0; i < ring.length; ) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    out.push(p0);
    if (p1.on) {
      if (random(100) < SPLIT_CHANCE * 100) out.push({ ...mid(p0, p1), on: true });
      i += 1;
    } else {
      const p2 = ring[(i + 2) % ring.length];
      if (random(100) < SPLIT_CHANCE * 100) {
        const c1 = mid(p0, p1);
        const c2 = mid(p1, p2);
        out.push({ ...c1, on: false }, { ...mid(c1, c2), on: true }, { ...c2, on: false });
      } else {
        out.push(p1);
      }
      i += 2;
    }
  }
  const points = out.map((p) => ({
    x: Math.round(p.x) + random(JITTER * 2 + 1) - JITTER,
    y: Math.round(p.y) + random(JITTER * 2 + 1) - JITTER,
    on: p.on
  }));
  const onCurve = points.flatMap((p, i) => (p.on ? [i] : []));
  const start = onCurve[random(onCurve.length)];
  return [...points.slice(start), ...points.slice(0, start)];
}

export const varyGlyph = (contours, { random = randomBelow } = {}) =>
  shuffle(
    contours.map((contour) => varyContour(contour, random)),
    random
  );

function encodeGlyph(contours) {
  const points = contours.flat();
  if (!points.length) {
    return {
      bytes: new Uint8Array(0),
      xMin: 0,
      yMin: 0,
      xMax: 0,
      yMax: 0,
      points: 0,
      contours: 0
    };
  }
  const xMin = Math.min(...points.map((p) => p.x));
  const xMax = Math.max(...points.map((p) => p.x));
  const yMin = Math.min(...points.map((p) => p.y));
  const yMax = Math.max(...points.map((p) => p.y));
  const flags = [];
  const xBytes = [];
  const yBytes = [];
  const delta = (d, short, same, out) => {
    if (d === 0) return same;
    if (Math.abs(d) < 256) {
      out.push(Math.abs(d));
      return short | (d > 0 ? same : 0);
    }
    out.push((d >> 8) & 255, d & 255);
    return 0;
  };
  let x = 0;
  let y = 0;
  for (const p of points) {
    let flag = p.on ? ON_CURVE : 0;
    flag |= delta(p.x - x, X_SHORT, X_SAME, xBytes);
    flag |= delta(p.y - y, Y_SHORT, Y_SAME, yBytes);
    x = p.x;
    y = p.y;
    flags.push(flag);
  }
  const packed = [];
  for (let i = 0; i < flags.length; ) {
    let run = 1;
    while (i + run < flags.length && flags[i + run] === flags[i] && run < 256) run++;
    if (run > 1) packed.push(flags[i] | REPEAT, run - 1);
    else packed.push(flags[i]);
    i += run;
  }
  const length = 10 + contours.length * 2 + 2 + packed.length + xBytes.length + yBytes.length;
  const bytes = new Uint8Array((length + 3) & ~3);
  const view = viewOf(bytes);
  view.setInt16(0, contours.length);
  view.setInt16(2, xMin);
  view.setInt16(4, yMin);
  view.setInt16(6, xMax);
  view.setInt16(8, yMax);
  let pos = 10;
  let end = -1;
  for (const contour of contours) {
    end += contour.length;
    view.setUint16(pos, end);
    pos += 2;
  }
  view.setUint16(pos, 0);
  pos += 2;
  bytes.set(packed, pos);
  pos += packed.length;
  bytes.set(xBytes, pos);
  pos += xBytes.length;
  bytes.set(yBytes, pos);
  return { bytes, xMin, yMin, xMax, yMax, points: points.length, contours: contours.length };
}

function buildCmap(pairs) {
  const runs = [];
  for (const [cp, glyph] of pairs) {
    const last = runs.at(-1);
    if (last && cp === last.end + 1 && glyph === last.glyph + (cp - last.start)) last.end = cp;
    else runs.push({ start: cp, end: cp, glyph });
  }
  const segments = [...runs.filter((r) => r.end < 65535), { start: 65535, end: 65535, glyph: 0 }];
  const segCount = segments.length;
  const f4Length = 16 + segCount * 8;
  if (f4Length > 65535) throw new Error("Too many cipher glyph runs for a format 4 cmap");
  const searchRange = 2 ** Math.floor(Math.log2(segCount)) * 2;
  const f12Length = 16 + runs.length * 12;
  const bytes = new Uint8Array(4 + 2 * 8 + f4Length + f12Length);
  const view = viewOf(bytes);
  view.setUint16(2, 2);
  const f4 = 20;
  const f12 = f4 + f4Length;
  view.setUint16(4, 3);
  view.setUint16(6, 1);
  view.setUint32(8, f4);
  view.setUint16(12, 3);
  view.setUint16(14, 10);
  view.setUint32(16, f12);
  view.setUint16(f4, 4);
  view.setUint16(f4 + 2, f4Length);
  view.setUint16(f4 + 6, segCount * 2);
  view.setUint16(f4 + 8, searchRange);
  view.setUint16(f4 + 10, Math.log2(searchRange / 2));
  view.setUint16(f4 + 12, segCount * 2 - searchRange);
  segments.forEach((s, i) => {
    view.setUint16(f4 + 14 + i * 2, s.end);
    view.setUint16(f4 + 16 + segCount * 2 + i * 2, s.start);
    view.setUint16(f4 + 16 + segCount * 4 + i * 2, s.start === 65535 ? 1 : (s.glyph - s.start) & 65535);
  });
  view.setUint16(f12, 12);
  view.setUint32(f12 + 4, f12Length);
  view.setUint32(f12 + 12, runs.length);
  runs.forEach((r, i) => {
    view.setUint32(f12 + 16 + i * 12, r.start);
    view.setUint32(f12 + 20 + i * 12, r.end);
    view.setUint32(f12 + 24 + i * 12, r.glyph);
  });
  return bytes;
}

function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    let word = 0;
    for (let j = 0; j < 4; j++) word = word * 256 + (i + j < bytes.length ? bytes[i + j] : 0);
    sum = (sum + word) >>> 0;
  }
  return sum;
}

function writeNameTable({ family, subfamily, fullName, postScriptName, version = "Version 1.000" }) {
  const strings = [
    [1, family],
    [2, subfamily],
    [3, `${version};${postScriptName}`],
    [4, fullName ?? family],
    [6, postScriptName],
    [16, family],
    [17, subfamily]
  ];
  const records = strings.map(([nameID, value]) => {
    const bytes = new Uint8Array(value.length * 2);
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      bytes[i * 2] = code >> 8;
      bytes[i * 2 + 1] = code & 255;
    }
    return { nameID, bytes };
  });
  const stringOffset = 6 + records.length * 12;
  const table = new Uint8Array(stringOffset + records.reduce((sum, record) => sum + record.bytes.length, 0));
  const view = viewOf(table);
  view.setUint16(0, 0);
  view.setUint16(2, records.length);
  view.setUint16(4, stringOffset);
  let recordAt = 6;
  let stringAt = stringOffset;
  for (const record of records) {
    view.setUint16(recordAt, 3);
    view.setUint16(recordAt + 2, 1);
    view.setUint16(recordAt + 4, 0x409);
    view.setUint16(recordAt + 6, record.nameID);
    view.setUint16(recordAt + 8, record.bytes.length);
    view.setUint16(recordAt + 10, stringAt - stringOffset);
    table.set(record.bytes, stringAt);
    recordAt += 12;
    stringAt += record.bytes.length;
  }
  return table;
}

export function buildTemplate(
  glyphs,
  {
    base,
    characters,
    unitsPerEm = 1000,
    ascent,
    descent,
    lineGap = 0,
    xHeight = 0,
    capHeight = 0,
    fixedPitch = false,
    weight = 400,
    family,
    subfamily = "Regular",
    postScriptName
  } = {}
) {
  if (!Array.isArray(glyphs) || glyphs.length < 2) throw new Error("A template needs glyphs");
  if (!Array.isArray(characters) || characters.length < 1) throw new Error("A template needs characters");
  if (!base) throw new Error("A template needs base font tables");
  const parsed = parseTemplate(base);
  const encoded = glyphs.map((glyph) => {
    if (!Number.isInteger(glyph.advance) || glyph.advance < 0 || glyph.advance > 65535) {
      throw new Error("Template glyph advances must be 16-bit integers");
    }
    return encodeGlyph(glyph.contours ?? []);
  });
  const advances = glyphs.map((glyph) => glyph.advance);
  const inked = encoded.filter((glyph) => glyph.points);
  if (!inked.length) throw new Error("Template has no inked glyphs");

  const glyfLength = encoded.reduce((sum, glyph) => sum + glyph.bytes.length, 0);
  const glyf = new Uint8Array(glyfLength);
  const loca = new Uint8Array((encoded.length + 1) * 4);
  const hmtx = new Uint8Array(encoded.length * 4);
  const locaView = viewOf(loca);
  const hmtxView = viewOf(hmtx);
  let at = 0;
  encoded.forEach((glyph, index) => {
    locaView.setUint32(index * 4, at);
    glyf.set(glyph.bytes, at);
    at += glyph.bytes.length;
    hmtxView.setUint16(index * 4, advances[index]);
    hmtxView.setInt16(index * 4 + 2, glyph.xMin);
  });
  locaView.setUint32(encoded.length * 4, at);

  const pairs = [
    [32, 1],
    [160, 1],
    ...characters.map((character, index) => {
      const points = [...character];
      if (points.length !== 1) {
        throw new Error(`Template character ${JSON.stringify(character)} is not a single code point`);
      }
      return [points[0].codePointAt(0), index + 2];
    })
  ]
    .sort((a, b) => a[0] - b[0])
    .filter((pair, index, all) => index === 0 || pair[0] !== all[index - 1][0]);

  const head = parsed.tables.head.slice();
  const hhea = parsed.tables.hhea.slice();
  const maxp = parsed.tables.maxp.slice();
  const os2 = parsed.tables["OS/2"].slice();
  const post = parsed.tables.post.slice();
  const headView = viewOf(head);
  const hheaView = viewOf(hhea);
  const maxpView = viewOf(maxp);
  const os2View = viewOf(os2);
  const postView = viewOf(post);
  headView.setUint16(18, unitsPerEm);
  headView.setUint32(8, 0);
  headView.setInt16(36, Math.min(...inked.map((glyph) => glyph.xMin)));
  headView.setInt16(38, Math.min(...inked.map((glyph) => glyph.yMin)));
  headView.setInt16(40, Math.max(...inked.map((glyph) => glyph.xMax)));
  headView.setInt16(42, Math.max(...inked.map((glyph) => glyph.yMax)));
  headView.setInt16(50, 1);
  hheaView.setInt16(4, ascent);
  hheaView.setInt16(6, descent);
  hheaView.setInt16(8, lineGap);
  hheaView.setUint16(10, Math.max(...advances));
  hheaView.setInt16(12, Math.min(...inked.map((glyph) => glyph.xMin)));
  hheaView.setInt16(
    14,
    Math.min(...encoded.map((glyph, index) => (glyph.points ? advances[index] - glyph.xMax : Infinity)))
  );
  hheaView.setInt16(16, Math.max(...inked.map((glyph) => glyph.xMax)));
  hheaView.setUint16(34, encoded.length);
  maxpView.setUint16(4, encoded.length);
  maxpView.setUint16(6, Math.max(...encoded.map((glyph) => glyph.points)));
  maxpView.setUint16(8, Math.max(...encoded.map((glyph) => glyph.contours)));
  for (const field of [10, 12, 28, 30]) maxpView.setUint16(field, 0);
  os2View.setUint16(4, weight);
  os2View.setUint16(6, 5);
  os2View.setUint16(62, 0x40);
  os2View.setUint16(64, pairs[0][0]);
  os2View.setUint16(66, Math.min(pairs.at(-1)[0], 65535));
  os2View.setInt16(68, ascent);
  os2View.setInt16(70, descent);
  os2View.setInt16(72, lineGap);
  os2View.setUint16(74, Math.max(ascent, Math.max(...inked.map((glyph) => glyph.yMax))));
  os2View.setUint16(76, Math.max(-descent, -Math.min(...inked.map((glyph) => glyph.yMin))));
  if (os2.length >= 90) {
    os2View.setInt16(86, xHeight);
    os2View.setInt16(88, capHeight);
  }
  postView.setUint32(12, fixedPitch ? 1 : 0);

  return writeSfnt({
    ...parsed.tables,
    name:
      family && postScriptName
        ? writeNameTable({ family, subfamily, fullName: family, postScriptName })
        : parsed.tables.name,
    head,
    hhea,
    maxp,
    "OS/2": os2,
    cmap: buildCmap(pairs),
    glyf,
    loca,
    hmtx
  });
}

function writeSfnt(tables) {
  const tags = Object.keys(tables).sort();
  const searchRange = 2 ** Math.floor(Math.log2(tags.length)) * 16;
  let offset = 12 + tags.length * 16;
  const layout = tags.map((tag) => {
    const at = offset;
    offset += (tables[tag].length + 3) & ~3;
    return at;
  });
  const font = new Uint8Array(offset);
  const view = viewOf(font);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tags.length);
  view.setUint16(6, searchRange);
  view.setUint16(8, Math.log2(searchRange / 16));
  view.setUint16(10, tags.length * 16 - searchRange);
  tags.forEach((tag, i) => {
    const entry = 12 + i * 16;
    for (let j = 0; j < 4; j++) font[entry + j] = tag.charCodeAt(j);
    view.setUint32(entry + 4, checksum(tables[tag]));
    view.setUint32(entry + 8, layout[i]);
    view.setUint32(entry + 12, tables[tag].length);
    font.set(tables[tag], layout[i]);
  });
  const head = layout[tags.indexOf("head")];
  view.setUint32(head + 8, (2981146554 - checksum(font)) >>> 0);
  return font;
}

export function buildCipherFont(template, assignments, { random = randomBelow } = {}) {
  const seen = new Set();
  for (const { glyph, codePoint } of assignments) {
    if (!Number.isInteger(glyph) || !template.glyphs[glyph] || glyph <= SPACE) {
      throw new Error(`Invalid template glyph ${glyph}`);
    }
    if (!Number.isInteger(codePoint) || codePoint < 0xe000 || codePoint > 0xf8ff || seen.has(codePoint)) {
      throw new Error(`Invalid cipher code point ${codePoint}`);
    }
    seen.add(codePoint);
  }
  const notdef = template.glyphs[NOTDEF];
  const space = template.glyphs[SPACE];
  const order = shuffle([...assignments], random);
  const glyphs = [
    encodeGlyph(notdef.contours),
    encodeGlyph(space.contours),
    encodeGlyph([]),
    ...order.map(({ glyph }) => encodeGlyph(varyGlyph(template.glyphs[glyph].contours, { random })))
  ];
  const advances = [
    notdef.advance,
    space.advance,
    0,
    ...order.map(({ glyph }) => template.glyphs[glyph].advance)
  ];
  const pairs = [
    [32, SPACE],
    [160, SPACE],
    ...INVISIBLE_CODE_POINTS.map((cp) => [cp, INVISIBLE]),
    ...order.map(({ codePoint }, i) => [codePoint, INVISIBLE + 1 + i])
  ].sort((a, b) => a[0] - b[0]);
  const glyfLength = glyphs.reduce((sum, g) => sum + g.bytes.length, 0);
  const glyf = new Uint8Array(glyfLength);
  const loca = new Uint8Array((glyphs.length + 1) * 4);
  const hmtx = new Uint8Array(glyphs.length * 4);
  const locaView = viewOf(loca);
  const hmtxView = viewOf(hmtx);
  let at = 0;
  glyphs.forEach((g, i) => {
    locaView.setUint32(i * 4, at);
    glyf.set(g.bytes, at);
    at += g.bytes.length;
    hmtxView.setUint16(i * 4, advances[i]);
    hmtxView.setInt16(i * 4 + 2, g.xMin);
  });
  locaView.setUint32(glyphs.length * 4, at);
  const inked = glyphs.filter((g) => g.points);
  const head = template.tables.head.slice();
  const hhea = template.tables.hhea.slice();
  const maxp = template.tables.maxp.slice();
  const os2 = template.tables["OS/2"].slice();
  const headView = viewOf(head);
  const hheaView = viewOf(hhea);
  const maxpView = viewOf(maxp);
  const os2View = viewOf(os2);
  headView.setUint32(8, 0);
  headView.setInt16(36, Math.min(...inked.map((g) => g.xMin)));
  headView.setInt16(38, Math.min(...inked.map((g) => g.yMin)));
  headView.setInt16(40, Math.max(...inked.map((g) => g.xMax)));
  headView.setInt16(42, Math.max(...inked.map((g) => g.yMax)));
  headView.setInt16(50, 1);
  hheaView.setUint16(10, Math.max(...advances));
  hheaView.setInt16(12, Math.min(...inked.map((g) => g.xMin)));
  hheaView.setInt16(14, Math.min(...glyphs.map((g, i) => (g.points ? advances[i] - g.xMax : Infinity))));
  hheaView.setInt16(16, Math.max(...inked.map((g) => g.xMax)));
  hheaView.setUint16(34, glyphs.length);
  maxpView.setUint16(4, glyphs.length);
  maxpView.setUint16(6, Math.max(...glyphs.map((g) => g.points)));
  maxpView.setUint16(8, Math.max(...glyphs.map((g) => g.contours)));
  for (const field of [10, 12, 28, 30]) maxpView.setUint16(field, 0);
  os2View.setUint16(64, pairs[0][0]);
  os2View.setUint16(66, Math.min(pairs.at(-1)[0], 65535));
  return writeSfnt({
    ...template.tables,
    head,
    hhea,
    maxp,
    "OS/2": os2,
    cmap: buildCmap(pairs),
    glyf,
    loca,
    hmtx
  });
}
