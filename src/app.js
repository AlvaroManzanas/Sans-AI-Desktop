import { bytesToBase64, base64ToBytes } from "./core/util.js";
import { perturb } from "./core/perturbation.js";
import { createVariationCode, parseVariationCode } from "./core/variation.js";
import { normalizeFontStyle, previewText } from "./core/conversion.js";
import {
  combine,
  loadTemplates,
  loadFallbackFonts,
  loadMathFallback
} from "./core/template.js";
import { extractPdfText, protectPdf } from "./core/pdf.js";
import { readDocx, layoutDocx } from "./core/docx.js";
import {
  RESULT_KEY,
  DRAFT_KEY,
  VARIATIONS_KEY,
  MODE_KEY,
  MODES,
  VARIATIONS_VERSION,
  serializeResult,
  readStoredResult,
  readStoredVariations,
  withSelectedVariation,
  selectedVariation,
  readMode,
  fontBytes,
  embeddedCss,
  embedCode,
  storedOrder,
  looksObscured
} from "./core/state.js";

const $ = (id) => document.getElementById(id);
const themeButton = $("theme-button");
const themeOptions = $("theme-options");
const themeOptionButtons = [...themeOptions.querySelectorAll("[data-theme]")];
const SCRAPED_PREVIEW = 160;
const CODE_PREVIEW = 40;
const UNREADABLE = "Couldn\u2019t read the saved result, so it isn\u2019t shown. Your text was kept.";
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const TYPEFACE_KEY = "typeface";
const DEFAULT_TYPEFACE = "scientific";
const TYPEFACES = Object.freeze([
  { value: "scientific", label: "Times New Roman (Liberation Serif)", short: "Times New Roman" },
  { value: "manuscript", label: "Calibri (Carlito)", short: "Calibri" },
  { value: "screenplay", label: "Courier New (Liberation Mono)", short: "Courier New" }
]);
const TYPEFACE_VALUES = TYPEFACES.map((typeface) => typeface.value);
const TYPEFACE_BY_VALUE = Object.fromEntries(TYPEFACES.map((typeface) => [typeface.value, typeface]));
const THEME_KEY = "theme";
const DEFAULT_THEME = "original";
const THEMES = Object.freeze([
  { value: "original", label: "Original" },
  { value: "arctic", label: "Arctic" },
  { value: "petal", label: "Petal" }
]);
const THEME_VALUES = THEMES.map((theme) => theme.value);
const THEME_BY_VALUE = Object.fromEntries(THEMES.map((theme) => [theme.value, theme]));
const count = (value) => value.toLocaleString("en");
const plural = (value, word) => `${count(value)} ${word}${value === 1 ? "" : "s"}`;

let result;
let variations;
let face;
let rendering = 0;
let currentPdf;

function readKey(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function writeKey(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeKeys(...keys) {
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Storage is optional; clearing still resets the on-screen state.
    }
  }
}

function readTypeface() {
  const value = readKey(TYPEFACE_KEY);
  if (TYPEFACE_VALUES.includes(value)) return value;
  return normalizeFontStyle(value) ?? DEFAULT_TYPEFACE;
}

function setTypeface(value, announce = false) {
  const typeface = TYPEFACE_VALUES.includes(value)
    ? value
    : normalizeFontStyle(value) ?? DEFAULT_TYPEFACE;
  writeKey(TYPEFACE_KEY, typeface);
  for (const id of ["web-typeface", "pdf-typeface"]) {
    const select = $(id);
    if (select) select.value = typeface;
  }
  if (announce) {
    $("status").textContent = `Font: ${TYPEFACE_BY_VALUE[typeface].label}. Obscure or convert again to apply.`;
  }
  return typeface;
}

function readTheme() {
  const value = readKey(THEME_KEY);
  return THEME_VALUES.includes(value) ? value : DEFAULT_THEME;
}

function applyTheme(value) {
  const theme = THEME_VALUES.includes(value) ? value : DEFAULT_THEME;
  document.documentElement.dataset.theme = theme;
  writeKey(THEME_KEY, theme);
  $("theme-value").textContent = THEME_BY_VALUE[theme].label;
  for (const option of themeOptionButtons) {
    option.setAttribute("aria-checked", String(option.dataset.theme === theme));
  }
  return theme;
}

function openThemeMenu() {
  themeOptions.hidden = false;
  themeButton.setAttribute("aria-expanded", "true");
  const selected = themeOptionButtons.find((option) => option.getAttribute("aria-checked") === "true");
  (selected ?? themeOptionButtons[0]).focus();
}

function closeThemeMenu(focusButton = true) {
  themeOptions.hidden = true;
  themeButton.setAttribute("aria-expanded", "false");
  if (focusButton) themeButton.focus();
}

function chooseTheme(value) {
  applyTheme(value);
  closeThemeMenu();
}

function leadingCodePoints(text, limit) {
  const points = [];
  for (const point of text) {
    if (points.length === limit) return { points, truncated: true };
    points.push(point);
  }
  return { points, truncated: false };
}

function codePoints(text) {
  const { points, truncated } = leadingCodePoints(text, CODE_PREVIEW);
  return (
    points
      .map((character) => `U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`)
      .join(" ") + (truncated ? " \u2026" : "")
  );
}

const maskKey = (code) =>
  `${code.slice(0, 4)}-\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022-${code.slice(-4)}`;

function showMode(next, focus = false) {
  for (const name of MODES) {
    const tab = $(`tab-${name}`);
    const panel = $(`panel-${name}`);
    const active = name === next;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    panel.hidden = !active;
    if (active && focus) tab.focus();
  }
  $("compose").hidden = next === "pdf";
}

function selectMode(next, focus = false) {
  showMode(next, focus);
  $("status").textContent = "";
  writeKey(MODE_KEY, next);
}

async function render(next) {
  const token = ++rendering;
  if (next) {
    const nextFace = new FontFace(next.family, fontBytes(next));
    await nextFace.load();
    if (token !== rendering) return;
    document.fonts.add(nextFace);
    if (face) document.fonts.delete(face);
    face = nextFace;
    $("output").style.fontFamily = `${next.family}, ${next.fallback ?? "monospace"}`;
  } else {
    if (face) document.fonts.delete(face);
    face = undefined;
  }
  result = next;
  const preview = next ? previewText(next.encoded) : "";
  $("output").textContent = preview;
  $("preview-note").textContent =
    next && preview.length < next.encoded.length
      ? `Preview shows the first ${count(12000)} units. Copy uses the full result.`
      : "";
  $("scraped").textContent = next ? leadingCodePoints(next.encoded, SCRAPED_PREVIEW).points.join("") : "";
  $("codes").textContent = next ? codePoints(next.encoded) : "";
  $("copy-embed").disabled = $("copy-text").disabled = !next;
  describeSaved();
}

function showCount(id, done, total) {
  const width = Math.max(3, String(total ?? 0).length);
  const pad = (value) => String(value).padStart(width, "0");
  $(id).textContent = total === undefined ? "000/000" : `${pad(done ?? 0)}/${pad(total)}`;
  $(id).classList.toggle("empty", total === undefined);
}

let copiedTimer;
function showCopied(lead, rest) {
  const card = $("copied");
  const strong = document.createElement("strong");
  strong.textContent = lead;
  const line = document.createElement("span");
  line.append(strong, ` ${rest}`);
  card.replaceChildren(line);
  card.hidden = false;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(hideCopied, 4000);
}

function hideCopied() {
  clearTimeout(copiedTimer);
  $("copied").hidden = true;
}

$("copied").addEventListener("click", () => {
  hideCopied();
  $("input").focus();
});

function describeSaved() {
  const coverage = result?.coverage;
  if (coverage && result && $("input").value === result.input) {
    showCount("web-count", coverage.substituted, coverage.substituted + coverage.unsupported);
  } else {
    showCount("web-count");
  }
  const shared = result?.variation ? "shared font \u00B7 " : "";
  const typeface = result
    ? TYPEFACE_BY_VALUE[normalizeFontStyle(result.fontStyle)]?.short
    : "";
  $("saved").textContent = !result
    ? "No result yet"
    : $("input").value !== result.input
      ? "Result is for earlier text"
      : coverage
        ? `Saved \u00B7 ${typeface ? `${typeface} \u00B7 ` : ""}${shared}${count(coverage.substituted)} of ${count(
            coverage.substituted + coverage.unsupported
          )} characters obscured`
        : "Saved on this device";
}

function renderVariations(next) {
  variations = next;
  $("use-key").checked = Boolean(next?.enabled);
  $("key-tools").hidden = !next?.enabled;
  $("variation").replaceChildren(
    ...(next?.codes ?? []).map((code) => {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = maskKey(code);
      return option;
    })
  );
  if (next?.selected) $("variation").value = next.selected;
  $("copy-key").disabled = !next?.selected;
}

function currentVariations() {
  return readStoredVariations(readKey(VARIATIONS_KEY));
}

function saveVariations(next) {
  writeKey(VARIATIONS_KEY, next);
  renderVariations(next);
}

function freshCode(existing) {
  let code = createVariationCode();
  while (existing.includes(code)) code = createVariationCode();
  return code;
}

function unsupportedNote(next) {
  const unsupported = next?.coverage?.unsupported ?? 0;
  if (!unsupported) return "";
  return unsupported === 1
    ? " 1 character can\u2019t be obscured and stays readable."
    : ` ${count(unsupported)} characters can\u2019t be obscured and stay readable.`;
}

async function copy(text, success, fallback) {
  try {
    if (!window.desktop?.copyText) throw new Error("Clipboard unavailable");
    await window.desktop.copyText(text);
    $("status").textContent = success;
    showCopied(
      "Copied.",
      success.startsWith("Embed code")
        ? "Paste into an HTML block."
        : success.startsWith("Copied.")
          ? "Paste into your post."
          : "Paste it anywhere."
    );
    return true;
  } catch {
    if (fallback) {
      fallback.focus?.();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(fallback);
      selection?.removeAllRanges();
      selection?.addRange(range);
      $("status").textContent = "Selected. Press Ctrl+C to copy.";
    } else {
      $("status").textContent = "Couldn\u2019t copy to the clipboard.";
    }
    return false;
  }
}

async function saveFile({ data, encoding, defaultPath, filters, success, cancelled }) {
  try {
    if (!window.desktop?.saveFile) throw new Error("Saving is unavailable");
    const reply = await window.desktop.saveFile({ data, encoding, defaultPath, filters });
    if (reply.canceled) {
      $("status").textContent = cancelled ?? "Not saved.";
      return false;
    }
    $("status").textContent = success(reply.filePath);
    return true;
  } catch (error) {
    $("status").textContent = `Couldn\u2019t save that: ${error.message}`;
    return false;
  }
}

const EMBED_COPIED =
  "Embed code copied. Paste it into an HTML or code block. It shows as boxes in the editor; use Preview to see it.";

const copyEmbed = () =>
  result ? copy(embedCode(result), EMBED_COPIED, $("output")) : Promise.resolve(false);

const copyText = () =>
  result
    ? copy(
        result.encoded,
        "Text copied. Without its font it shows as boxes: try pasting it into a chatbot.",
        $("output")
      )
    : Promise.resolve(false);

$("output").addEventListener("copy", (event) => {
  if (!event.clipboardData) return;
  const selected = window.getSelection()?.toString() ?? "";
  event.clipboardData.setData(
    "text/plain",
    result && selected === $("output").textContent ? result.encoded : selected
  );
  event.preventDefault();
});

$("input").addEventListener("input", () => {
  hideCopied();
  describeSaved();
  if (!writeKey(DRAFT_KEY, $("input").value)) {
    $("status").textContent = "Couldn\u2019t save your draft.";
  }
});

$("copy-social").addEventListener("click", async () => {
  const text = $("input").value;
  if (!text.trim()) {
    $("status").textContent = "Write something first.";
    return;
  }
  const scrambled = perturb(text, { homoglyphs: true });
  $("social-output").textContent = previewText(scrambled);
  $("social-scraped").textContent = leadingCodePoints(
    storedOrder(scrambled),
    SCRAPED_PREVIEW
  ).points.join("");
  const visible = [...text].filter((character) => /\S/u.test(character)).length;
  showCount("social-count", visible, visible);
  await copy(scrambled, "Copied. Paste it into your post as normal.", $("social-output"));
});

$("obfuscate").addEventListener("click", async () => {
  const input = $("input").value;
  if (!input.trim()) {
    $("status").textContent = "Write something first.";
    return;
  }
  $("obfuscate").disabled = $("clear").disabled = true;
  $("status").textContent = "Obscuring\u2026";
  try {
    const variation = selectedVariation(currentVariations());
    const built = await combine(input, { fontStyle: readTypeface(), variation });
    const stored = serializeResult(built, input);
    if (!writeKey(RESULT_KEY, stored)) {
      throw new Error("Couldn\u2019t save the result on this device.");
    }
    writeKey(DRAFT_KEY, input);
    const next = readStoredResult(stored);
    if (!next) throw new Error("The saved result couldn\u2019t be read.");
    await render(next);
    await copyEmbed();
    $("status").textContent += unsupportedNote(next);
  } catch (error) {
    $("status").textContent = `Couldn\u2019t obscure that: ${error.message} Your last result is still here.`;
  } finally {
    $("obfuscate").disabled = $("clear").disabled = false;
  }
});

$("copy-embed").addEventListener("click", copyEmbed);
$("copy-text").addEventListener("click", copyText);

$("download-font").addEventListener("click", async () => {
  if (!result) {
    $("status").textContent =
      "Obscure some text first, then Download font saves the font that goes with it.";
    return;
  }
  await saveFile({
    data: result.font,
    encoding: "base64",
    defaultPath: result.filename,
    filters: [{ name: "TrueType font", extensions: ["ttf"] }],
    success: (filePath) => `Saved ${filePath}. Upload it to your site next to the CSS.`,
    cancelled: "Font not saved."
  });
});

$("copy-css").addEventListener("click", async () => {
  if (!result) {
    $("status").textContent =
      "Obscure some text first, then Copy CSS copies the matching font and styles.";
    return;
  }
  const css = embeddedCss(result);
  try {
    if (!window.desktop?.copyText) throw new Error("Clipboard unavailable");
    await window.desktop.copyText(css);
    $("status").textContent =
      "CSS copied with the font inside. It goes in your site stylesheet, not the post.";
  } catch {
    const filename = `${result.family}.css`;
    await saveFile({
      data: css,
      encoding: "utf8",
      defaultPath: filename,
      filters: [{ name: "CSS stylesheet", extensions: ["css"] }],
      success: (filePath) => `Couldn\u2019t copy, so saved ${filePath} instead. It contains the font.`,
      cancelled: "CSS not saved."
    });
  }
});

$("use-key").addEventListener("change", () => {
  const enabled = $("use-key").checked;
  let next;
  if (enabled && !currentVariations()?.selected) {
    const current = currentVariations();
    next = withSelectedVariation(current, freshCode(current?.codes ?? []));
  } else {
    next = {
      ...(currentVariations() ?? { version: VARIATIONS_VERSION, codes: [] }),
      enabled
    };
  }
  saveVariations(next);
  $("status").textContent = enabled
    ? "Same font every time is on. Obscure to use it."
    : "Off. Each text gets its own new font.";
});

$("variation").addEventListener("change", () => {
  const code = $("variation").value;
  if (!code) return;
  const next = withSelectedVariation(currentVariations(), code);
  saveVariations(next);
  $("status").textContent = "Key selected. Obscure to use it.";
});

$("new-variation").addEventListener("click", () => {
  const current = currentVariations();
  const next = withSelectedVariation(current, freshCode(current?.codes ?? []));
  saveVariations(next);
  $("status").textContent = "New key made. Obscure to use it.";
});

$("copy-key").addEventListener("click", () => {
  if (!variations?.selected) return;
  copy(
    variations.selected,
    "Key copied. Keep it private: anyone with it can unscramble your texts.",
    $("variation")
  );
});

$("load-variation").addEventListener("submit", (event) => {
  event.preventDefault();
  const code = parseVariationCode($("variation-code").value);
  if (!code) {
    $("status").textContent = "That key isn\u2019t valid. Paste the whole key: 24 letters and numbers.";
    $("variation-code").focus();
    return;
  }
  saveVariations(withSelectedVariation(currentVariations(), code));
  $("variation-code").value = "";
  $("status").textContent = "Key added. Obscure to use it.";
});

const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
const isWord = (file) =>
  /\.docx$/i.test(file.name) ||
  file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function checkPdf(file) {
  if (!file) return "Choose a PDF or Word document first.";
  if (/\.doc$/i.test(file.name)) {
    return "That\u2019s an older Word file (.doc). Open it in Word and save it as .docx first.";
  }
  if (!isPdf(file) && !isWord(file)) return "That isn\u2019t a PDF or Word document (.docx).";
  if (file.size > MAX_PDF_BYTES) return "That file is over 50 MB.";
  return undefined;
}

async function saveCurrentPdf() {
  if (!currentPdf) return;
  await saveFile({
    data: bytesToBase64(currentPdf.bytes),
    encoding: "base64",
    defaultPath: currentPdf.filename,
    filters: [{ name: "PDF document", extensions: ["pdf"] }],
    success: (filePath) => `Saved ${filePath}.`,
    cancelled: "Not saved. Press Save PDF to try again."
  });
}

async function convertPdf(file) {
  if (!file) return;
  const problem = checkPdf(file);
  if (problem) {
    $("status").textContent = problem;
    return;
  }
  const drop = $("pdf-drop");
  drop.classList.add("busy");
  $("pdf-result").hidden = true;
  currentPdf = undefined;
  $("status").textContent = `Reading ${file.name}\u2026`;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    const pages = isWord(file)
      ? layoutDocx(await readDocx(data))
      : await extractPdfText(data, {
          standardFontDataUrl: new URL("standard_fonts/", document.baseURI).href
        });
    const characters = pages.reduce(
      (sum, page) => sum + page.items.reduce((total, item) => total + item.text.length, 0),
      0
    );
    if (!characters) {
      throw new Error(
        "No text found. It may be a scan; scans are already images, so there\u2019s nothing to swap."
      );
    }
    $("status").textContent = `Protecting ${plural(pages.length, "page")}\u2026`;
    const fontStyle = readTypeface();
    const [templates, fallbackFonts, mathFont] = await Promise.all([
      loadTemplates(fontStyle),
      loadFallbackFonts(fontStyle),
      loadMathFallback()
    ]);
    const base = file.name.replace(/\.(pdf|docx)$/i, "");
    const { bytes, coverage, preserved } = await protectPdf(pages, templates.regular, {
      title: `${base} (Sans AI Desktop)`,
      templates,
      fallbackFonts,
      mathFont,
      sourcePdf: isPdf(file) ? data : undefined
    });
    const filename = `${base} - Sans AI Desktop.pdf`;
    currentPdf = { bytes, filename, fontStyle };
    const readable = coverage.unsupported
      ? ` ${plural(coverage.unsupported, "character")} the font doesn\u2019t cover yet (rare symbols) ${
          coverage.unsupported === 1 ? "stays" : "stay"
        } readable.`
      : "";
    $("pdf-summary").textContent = `Done: ${TYPEFACE_BY_VALUE[fontStyle].short} \u00B7 ${plural(
      pages.length,
      "page"
    )}, ${plural(coverage.substituted, "character")} obscured.${readable} ${
      preserved
        ? "Original metadata, links, bookmarks, images and layout are kept."
        : "Text, bold and italic are kept; Word images, headers and footers are not carried over."
    } ${filename}`;
    $("pdf-result").hidden = false;
    $("status").textContent = "Protected copy ready.";
    await saveCurrentPdf();
  } catch (error) {
    $("status").textContent = `Couldn\u2019t convert that file: ${error.message}`;
  } finally {
    drop.classList.remove("busy");
    $("pdf-file").value = "";
  }
}

$("pdf-file").addEventListener("change", () => convertPdf($("pdf-file").files?.[0]));
$("pdf-drop").addEventListener("dragover", (event) => {
  event.preventDefault();
  $("pdf-drop").classList.add("over");
});
$("pdf-drop").addEventListener("dragleave", () => $("pdf-drop").classList.remove("over"));
$("pdf-drop").addEventListener("drop", (event) => {
  event.preventDefault();
  $("pdf-drop").classList.remove("over");
  convertPdf(event.dataTransfer?.files[0]);
});
window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => event.preventDefault());
$("pdf-save").addEventListener("click", saveCurrentPdf);
$("pdf-another").addEventListener("click", () => {
  $("pdf-result").hidden = true;
  currentPdf = undefined;
  $("status").textContent = "";
  $("pdf-file").click();
});

function closeClearConfirm(focusClear = true) {
  $("clear-confirm").hidden = true;
  $("clear").setAttribute("aria-expanded", "false");
  if (focusClear) $("clear").focus();
}

$("clear").addEventListener("click", () => {
  $("clear-confirm").hidden = false;
  $("clear").setAttribute("aria-expanded", "true");
  $("clear-cancel").focus();
});

$("clear-cancel").addEventListener("click", () => closeClearConfirm());

$("clear-confirm").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeClearConfirm();
  }
});

$("clear-confirm-button").addEventListener("click", async () => {
  $("clear-confirm-button").disabled = true;
  try {
    removeKeys(RESULT_KEY, DRAFT_KEY);
    $("input").value = "";
    $("social-output").textContent = $("social-scraped").textContent = "";
    showCount("social-count");
    hideCopied();
    await render(undefined);
    closeClearConfirm(false);
    if ($("compose").hidden) $("tab-pdf").focus();
    else $("input").focus();
    $("status").textContent = "Cleared.";
  } catch (error) {
    $("status").textContent = error.message;
  } finally {
    $("clear-confirm-button").disabled = false;
  }
});

for (const id of ["web-typeface", "pdf-typeface"]) {
  $(id).addEventListener("change", (event) => setTypeface(event.target.value, true));
}

themeButton.addEventListener("click", () => {
  if (themeOptions.hidden) openThemeMenu();
  else closeThemeMenu();
});

themeButton.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  if (themeOptions.hidden) openThemeMenu();
});

themeOptions.addEventListener("click", (event) => {
  const option = event.target.closest("[data-theme]");
  if (option) chooseTheme(option.dataset.theme);
});

themeOptions.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeThemeMenu();
    return;
  }
  if (event.key === "Tab") {
    closeThemeMenu(false);
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const index = themeOptionButtons.indexOf(document.activeElement);
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? themeOptionButtons.length - 1
        : (index + (event.key === "ArrowDown" ? 1 : -1) + themeOptionButtons.length) %
          themeOptionButtons.length;
  themeOptionButtons[next].focus();
});

document.addEventListener("pointerdown", (event) => {
  if (!themeOptions.hidden && !event.target.closest(".theme-menu")) closeThemeMenu(false);
});

$("help-link").addEventListener("click", (event) => {
  event.preventDefault();
  if (window.desktop?.openHelp) window.desktop.openHelp();
  else window.open("help.html");
});

for (const name of MODES) {
  $(`tab-${name}`).addEventListener("click", () => selectMode(name));
  $(`tab-${name}`).addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? MODES.length - 1
          : (MODES.indexOf(name) + step + MODES.length) % MODES.length;
    if (!step && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    selectMode(MODES[index], true);
  });
}

async function restore() {
  try {
    const storedResult = readKey(RESULT_KEY);
    const savedDraft = readKey(DRAFT_KEY);
    const savedVariations = readKey(VARIATIONS_KEY);
    const savedMode = readKey(MODE_KEY);
    showMode(readMode(savedMode));
    const savedResult = readStoredResult(storedResult);
    const restored = savedDraft ?? savedResult?.input ?? "";
    if (looksObscured(restored)) {
      removeKeys(RESULT_KEY, DRAFT_KEY);
      $("input").value = "";
    } else {
      $("input").value = restored;
    }
    if (storedResult !== undefined && !savedResult) $("status").textContent = UNREADABLE;
    renderVariations(readStoredVariations(savedVariations));
    await render(looksObscured(restored) ? undefined : savedResult);
  } catch (error) {
    $("status").textContent = `Couldn\u2019t restore the saved result: ${error.message}`;
  } finally {
    $("obfuscate").disabled = false;
  }
}

applyTheme(readTheme());
setTypeface(readTypeface());
restore();
