const EM = 0.6;
const LINE = 1.133;
const TWIP = 1 / 20;
const MAX_PDF_PAGES = 500;

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) {
    throw new Error(
      "That file isn\u2019t a Word document (.docx). Older .doc files need saving as .docx first."
    );
  }
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let index = view.getUint16(end + 10, true); index > 0; index--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error("The Word document is damaged.");
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (wanted.includes(name)) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) files.set(name, data);
      else if (method === 8) files.set(name, await inflateRaw(data));
      else throw new Error("The Word document uses a compression Sans AI Desktop can\u2019t read.");
    }
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeEntities = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code) => {
    if (code[0] === "#") {
      return String.fromCodePoint(
        code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
      );
    }
    return ENTITIES[code] ?? whole;
  });

function* tokens(xml) {
  for (const [, tag, text] of xml.matchAll(/<([^>]*)>|([^<]+)/g)) {
    if (text !== undefined) {
      yield { text: decodeEntities(text) };
      continue;
    }
    if (tag[0] === "?" || tag[0] === "!") continue;
    const close = tag[0] === "/";
    const empty = tag.endsWith("/");
    const body = tag.slice(close ? 1 : 0, empty ? -1 : undefined).trim();
    const name = body.split(/\s/, 1)[0];
    const attrs = {};
    for (const [, key, value] of body.matchAll(/([\w:]+)="([^"]*)"/g)) {
      attrs[key.replace(/^\w+:/, "")] = decodeEntities(value);
    }
    yield { name: name.replace(/^w:/, ""), ns: name, attrs, close, empty };
  }
}

const on = (attrs) => !["false", "0", "off"].includes(attrs.val ?? "true");
const number = (value) => (value === undefined || value === "" ? undefined : Number(value));

function property(name, attrs, props) {
  switch (name) {
    case "pStyle":
      props.style = attrs.val;
      break;
    case "ind":
      props.left = number(attrs.left ?? attrs.start) ?? props.left;
      props.right = number(attrs.right ?? attrs.end) ?? props.right;
      if (attrs.firstLine !== undefined) {
        props.firstLine = number(attrs.firstLine);
        props.hanging = 0;
      }
      if (attrs.hanging !== undefined) {
        props.hanging = number(attrs.hanging);
        props.firstLine = 0;
      }
      break;
    case "jc":
      props.align = attrs.val;
      break;
    case "spacing":
      props.before = number(attrs.before) ?? props.before;
      props.after = number(attrs.after) ?? props.after;
      props.line = number(attrs.line) ?? props.line;
      props.lineRule = attrs.lineRule ?? props.lineRule;
      break;
    case "pageBreakBefore":
      props.pageBreakBefore = on(attrs);
      break;
    case "sz":
      props.size = number(attrs.val) / 2;
      break;
    case "b":
    case "bCs":
      props.bold = on(attrs);
      break;
    case "i":
    case "iCs":
      props.italic = on(attrs);
      break;
    case "caps":
      props.caps = on(attrs);
      break;
    case "vanish":
      props.hidden = on(attrs);
      break;
    default:
  }
}

function readStyles(xml) {
  const styles = new Map();
  const defaults = { paragraph: {}, run: {} };
  let style;
  let part;
  let scope;
  for (const token of tokens(xml ?? "")) {
    if (token.text !== undefined) continue;
    const { name, attrs, close, empty } = token;
    if (name === "style" && !close) {
      style = {
        id: attrs.styleId,
        type: attrs.type,
        paragraph: {},
        run: {},
        isDefault: on({ val: attrs.default ?? "0" })
      };
      continue;
    }
    if (name === "style" && close) {
      if (style?.type === "paragraph") styles.set(style.id, style);
      style = undefined;
      continue;
    }
    if (name === "basedOn" && style) {
      style.basedOn = attrs.val;
      continue;
    }
    if (name === "rPrDefault" || name === "pPrDefault") {
      scope = close ? undefined : defaults;
      continue;
    }
    if (name === "pPr" || name === "rPr") {
      part = close || empty ? undefined : name === "pPr" ? "paragraph" : "run";
      continue;
    }
    const target = style ?? scope;
    if (target && part && !close) property(name, attrs, target[part]);
  }
  return { styles, defaults };
}

function readBody(xml) {
  const paragraphs = [];
  const stack = [];
  const page = {};
  let inPPr = false;
  let inRPr = false;
  let inText = false;
  let run;
  let skip = 0;
  for (const token of tokens(xml)) {
    const current = stack.at(-1);
    if (token.text !== undefined) {
      if (inText && current && run && !skip) current.runs.push({ ...run, text: token.text });
      continue;
    }
    const { name, ns, attrs, close, empty } = token;
    if (ns === "mc:Fallback") {
      skip += close ? -1 : empty ? 0 : 1;
      continue;
    }
    if (skip) continue;
    switch (name) {
      case "p":
        if (close) paragraphs.push(stack.pop());
        else if (empty) paragraphs.push({ props: {}, runs: [] });
        else stack.push({ props: {}, runs: [] });
        break;
      case "pPr":
        inPPr = !close && !empty;
        break;
      case "rPr":
        inRPr = !close && !empty;
        break;
      case "r":
        run = close ? undefined : { props: {} };
        break;
      case "t":
        inText = !close && !empty;
        break;
      case "tab":
        if (inPPr && current) {
          current.props.tabs = [...(current.props.tabs ?? []), number(attrs.pos)];
        } else if (current && run) {
          current.runs.push({ ...run, text: "\t" });
        }
        break;
      case "br":
        if (current && !close) current.runs.push({ ...run, text: attrs.type === "page" ? "\f" : "\n" });
        break;
      case "cr":
        if (current && !close) current.runs.push({ ...run, text: "\n" });
        break;
      case "noBreakHyphen":
        if (current && run) current.runs.push({ ...run, text: "-" });
        break;
      case "pgSz":
        page.width = number(attrs.w);
        page.height = number(attrs.h);
        break;
      case "pgMar":
        Object.assign(page, {
          top: number(attrs.top),
          bottom: number(attrs.bottom),
          left: number(attrs.left),
          right: number(attrs.right)
        });
        break;
      default:
        if (close) break;
        if (inRPr && run) property(name, attrs, run.props);
        else if (inPPr && current) property(name, attrs, current.props);
    }
  }
  return { paragraphs, page };
}

export async function readDocx(bytes) {
  const files = await unzip(bytes, ["word/document.xml", "word/styles.xml"]);
  const document = files.get("word/document.xml");
  if (!document) throw new Error("That file isn\u2019t a Word document (.docx).");
  const text = (data) => (data ? new TextDecoder().decode(data) : undefined);
  return { ...readBody(text(document)), ...readStyles(text(files.get("word/styles.xml"))) };
}

function resolve(styles, id, part, seen = new Set()) {
  const style = styles.get(id);
  if (!style || seen.has(id)) return {};
  seen.add(id);
  return { ...resolve(styles, style.basedOn, part, seen), ...style[part] };
}

const clean = (props) => Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined));

export function layoutDocx({ paragraphs, page = {}, styles = new Map(), defaults = { paragraph: {}, run: {} } }) {
  const width = (page.width ?? 12240) * TWIP;
  const height = (page.height ?? 15840) * TWIP;
  const margin = {
    top: (page.top ?? 1440) * TWIP,
    bottom: (page.bottom ?? 1440) * TWIP,
    left: (page.left ?? 1440) * TWIP,
    right: (page.right ?? 1440) * TWIP
  };
  const area = width - margin.left - margin.right;
  const normal = [...styles.values()].find((style) => style.isDefault)?.id;
  const pages = [];
  let sheet;
  let y;
  const newPage = () => {
    sheet = { width, height, items: [] };
    pages.push(sheet);
    y = height - margin.top;
  };
  newPage();
  for (const paragraph of paragraphs) {
    const id = paragraph.props.style ?? normal;
    const props = {
      ...defaults.paragraph,
      ...resolve(styles, id, "paragraph"),
      ...clean(paragraph.props)
    };
    const runDefaults = { ...defaults.run, ...resolve(styles, id, "run") };
    const left = (props.left ?? 0) * TWIP;
    const right = area - (props.right ?? 0) * TWIP;
    const first = left + ((props.firstLine ?? 0) - (props.hanging ?? 0)) * TWIP;
    const stops = (props.tabs ?? []).map((stop) => stop * TWIP).sort((a, b) => a - b);
    const nextTab = (x) => stops.find((stop) => stop > x + 0.01) ?? (Math.floor(x / 36 + 1e-6) + 1) * 36;
    const baseSize = runDefaults.size ?? 11;
    const lines = [];
    let line = { cells: [], start: first, breakAfter: false };
    let x = first;
    const finish = (pageBreak = false, soft = false) => {
      line.breakAfter = pageBreak;
      lines.push(line);
      line = { cells: [], start: left, soft };
      x = left;
    };
    const words = [];
    for (const run of paragraph.runs) {
      const runProps = { ...runDefaults, ...clean(run.props ?? {}) };
      if (runProps.hidden) continue;
      const size = runProps.size ?? baseSize;
      const text = runProps.caps ? run.text.toUpperCase() : run.text;
      const bold = Boolean(runProps.bold);
      const italic = Boolean(runProps.italic);
      for (const piece of text.split(/([ \t\n\f])/u)) {
        if (piece) words.push({ text: piece, size, bold, italic });
      }
    }
    for (const word of words) {
      const advance = word.size * EM;
      if (word.text === "\n" || word.text === "\f") {
        finish(word.text === "\f");
        continue;
      }
      if (word.text === "\t") {
        const to = nextTab(x);
        if (to > right && line.cells.length) finish(false, true);
        else x = to;
        continue;
      }
      if (word.text === " ") {
        if (line.cells.length || !line.soft) {
          line.cells.push({ character: " ", x, size: word.size, bold: word.bold, italic: word.italic });
          x += advance;
        }
        continue;
      }
      const span = [...word.text].length * advance;
      if (x + span > right + 0.01 && line.cells.length) {
        while (line.cells.at(-1)?.character === " ") line.cells.pop();
        finish(false, true);
      }
      for (const character of word.text) {
        if (x + advance > right + 0.01 && line.cells.length) finish(false, true);
        line.cells.push({ character, x, size: word.size, bold: word.bold, italic: word.italic });
        x += advance;
      }
    }
    lines.push(line);
    if (props.pageBreakBefore && sheet.items.length) newPage();
    if (sheet.items.length) y -= (props.before ?? 0) * TWIP;
    for (const current of lines) {
      const size = Math.max(baseSize, ...current.cells.map((cell) => cell.size));
      const spacing = props.line ?? 240;
      const height =
        props.lineRule === "exact"
          ? spacing * TWIP
          : props.lineRule === "atLeast"
            ? Math.max(spacing * TWIP, size * LINE)
            : (size * LINE * spacing) / 240;
      if (y - height < margin.bottom - 0.01 && sheet.items.length) newPage();
      y -= height;
      const baseline = y + height - size * 0.86;
      while (current.cells.at(-1)?.character === " ") current.cells.pop();
      const used = current.cells.length
        ? current.cells.at(-1).x + current.cells.at(-1).size * EM
        : 0;
      const offset = !current.cells.length
        ? 0
        : props.align === "center"
          ? (left + right) / 2 - (current.start + used) / 2
          : props.align === "right" || props.align === "end"
            ? right - used
            : 0;
      let item;
      for (const cell of current.cells) {
        const contiguous =
          item &&
          item.size === cell.size &&
          item.bold === cell.bold &&
          item.italic === cell.italic &&
          Math.abs(item.end - cell.x) < 0.01;
        if (!contiguous) {
          item = {
            text: "",
            x: margin.left + cell.x + offset,
            y: baseline,
            size: cell.size,
            bold: cell.bold,
            italic: cell.italic,
            width: 0,
            end: cell.x
          };
          sheet.items.push(item);
        }
        item.text += cell.character;
        item.width += cell.size * EM;
        item.end = cell.x + cell.size * EM;
      }
      if (current.breakAfter) newPage();
    }
    y -= (props.after ?? 0) * TWIP;
    if (pages.length > MAX_PDF_PAGES) {
      throw new RangeError(`Documents are limited to ${MAX_PDF_PAGES} pages`);
    }
  }
  for (const current of pages) {
    for (const item of current.items) delete item.end;
  }
  if (pages.length > 1 && !pages.at(-1).items.length) pages.pop();
  return pages;
}
