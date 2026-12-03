const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  net,
  protocol,
  shell
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const SCHEME = "sansai";
const APP_ID = "au.edu.rmit.sansai";
const ORIGIN = `${SCHEME}://bundle`;
const RENDERER_DIR = path.join(__dirname, "..", "dist");
const ICON = path.join(__dirname, "..", "build", "icon.png");
const TRAY_ICON = path.join(RENDERER_DIR, "tray.png");
const DEFAULT_ZOOM_FACTOR = 1.2;

// Keep the profile directory stable even if the product display name changes,
// so drafts and settings survive upgrades.
app.setPath("userData", path.join(app.getPath("appData"), "Sans AI"));

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

let mainWindow = null;
let helpWindow = null;
let aboutWindow = null;
let tray = null;
let isQuitting = false;

function assetPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl).pathname);
  } catch {
    return null;
  }
  if (pathname === "" || pathname === "/") pathname = "/index.html";
  const resolved = path.normalize(path.join(RENDERER_DIR, pathname));
  if (resolved !== RENDERER_DIR && !resolved.startsWith(RENDERER_DIR + path.sep)) return null;
  return resolved;
}

function registerProtocol() {
  protocol.handle(SCHEME, (request) => {
    const file = assetPath(request.url);
    if (!file) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
}

function secureWindow(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(ORIGIN)) return;
    event.preventDefault();
    openExternal(url);
  });
  win.webContents.on("context-menu", (_event, params) => {
    const template = [];
    if (params.isEditable) {
      template.push(
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { type: "separator" },
        { role: "selectAll" }
      );
    } else if (params.selectionText) {
      template.push({ role: "copy" });
    }
    if (template.length) Menu.buildFromTemplate(template).popup({ window: win });
  });
}

async function runInteractionTest(win, pdfBase64, typeface) {
  return win.webContents.executeJavaScript(`(async () => {
    const $ = (id) => document.getElementById(id);
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (test, timeout = 60000) => {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const value = test();
        if (value) return value;
        await sleep(100);
      }
      return undefined;
    };
    const report = {};

    $("tab-web").click();
    if (${JSON.stringify(typeface ?? "")}) {
      $("web-typeface").value = ${JSON.stringify(typeface ?? "")};
      $("web-typeface").dispatchEvent(new Event("change", { bubbles: true }));
    }
    const input = $("input");
    input.value = "The quick brown fox jumps over the lazy dog. Hello, Sans AI.";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    $("obfuscate").click();
    await waitFor(() => !$("obfuscate").disabled && $("status").textContent && !$("status").textContent.startsWith("Obscuring"));
    await sleep(400);
    const family = getComputedStyle($("output")).fontFamily.split(",")[0].trim();
    report.web = {
      status: $("status").textContent,
      outputLength: $("output").textContent.length,
      scrapedLength: $("scraped").textContent.length,
      codesLength: $("codes").textContent.length,
      saved: $("saved").textContent,
      count: $("web-count").textContent,
      family,
      fontLoaded: document.fonts.check("12px " + family)
    };

    $("tab-social").click();
    input.value = "Social post: the quick brown fox jumps over the lazy dog.";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    $("copy-social").click();
    await waitFor(() => $("status").textContent.includes("Copied"));
    report.social = {
      status: $("status").textContent,
      readerLength: $("social-output").textContent.length,
      scrapedLength: $("social-scraped").textContent.length,
      count: $("social-count").textContent,
      hasBidi: /[\\u2066\\u202E\\u202C\\u2069]/.test($("social-output").textContent)
    };

    $("tab-pdf").click();
    if (${JSON.stringify(typeface ?? "")}) {
      $("pdf-typeface").value = ${JSON.stringify(typeface ?? "")};
      $("pdf-typeface").dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (${JSON.stringify(Boolean(pdfBase64))}) {
      const bytes = Uint8Array.from(atob(${JSON.stringify(pdfBase64)}), (character) => character.charCodeAt(0));
      const file = new File([bytes], "sample.pdf", { type: "application/pdf" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      $("pdf-file").files = transfer.files;
      $("pdf-file").dispatchEvent(new Event("change"));
      await waitFor(() => /Protected copy ready|Couldn.t convert/.test($("status").textContent), 90000);
      report.pdf = {
        status: $("status").textContent,
        summary: $("pdf-summary").textContent,
        visible: !$("pdf-result").hidden
      };
    }
    report.typeface = {
      web: $("web-typeface").value,
      pdf: $("pdf-typeface").value,
      saved: $("saved").textContent
    };

    return report;
  })()`);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 460,
    height: 860,
    minWidth: 380,
    minHeight: 620,
    maxWidth: 1380,
    show: false,
    title: "Sans AI Desktop",
    backgroundColor: "#f4efea",
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  secureWindow(mainWindow);
  mainWindow.once("ready-to-show", () => {
    mainWindow.webContents.setZoomFactor(DEFAULT_ZOOM_FACTOR);
    mainWindow.show();
  });
  mainWindow.on("close", (event) => {
    if (isQuitting || !tray) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on("show", updateTrayMenu);
  mainWindow.on("hide", updateTrayMenu);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.loadURL(`${ORIGIN}/index.html`);

  const smoke = process.env.SANS_AI_SMOKE;
  if (smoke) {
    mainWindow.webContents.on("console-message", (event) => {
      if (event.level === "error" || event.level === "warning") {
        console.log(`[renderer ${event.level}] ${event.message}`);
      }
    });
    mainWindow.webContents.on("did-fail-load", (_event, code, description, url) => {
      console.log(`[load failed] ${code} ${description} ${url}`);
    });
    mainWindow.webContents.on("preload-error", (_event, preloadPath, error) => {
      console.error(`[preload failed] ${preloadPath}`, error);
    });
    mainWindow.webContents.once("did-finish-load", async () => {
      try {
        await mainWindow.webContents.executeJavaScript(
          "document.fonts.ready.then(() => new Promise((resolve) => setTimeout(resolve, 1200)))"
        );
        const report = await mainWindow.webContents.executeJavaScript(`(async () => ({
          title: document.title,
          background: getComputedStyle(document.body).backgroundColor,
          text: document.body.innerText.slice(0, 600),
          desktop: Object.keys(window.desktop ?? {}),
          fonts: [...document.fonts].map((font) => ({ family: font.family, status: font.status })),
          monoLoaded: document.fonts.check('12px "Sans AI Mono"'),
          wordmarkLoaded: document.fonts.check('20px "Sans AI Wordmark"'),
          height: document.documentElement.scrollHeight,
          width: document.documentElement.scrollWidth,
          panels: ["social", "web", "pdf"].map((name) => ({
            name,
            hidden: document.getElementById("panel-" + name)?.hidden
          }))
        }))()`);
        if (process.env.SANS_AI_E2E) {
          const pdfPath = process.env.SANS_AI_E2E_PDF;
          const pdfBase64 = pdfPath ? fs.readFileSync(pdfPath).toString("base64") : "";
          report.interactions = await runInteractionTest(
            mainWindow,
            pdfBase64,
            process.env.SANS_AI_E2E_TYPEFACE
          );
          openHelp();
          await new Promise((resolve) => {
            if (!helpWindow?.webContents.isLoading()) return resolve();
            helpWindow.webContents.once("did-finish-load", resolve);
          });
          await new Promise((resolve) => setTimeout(resolve, 400));
          report.help = await helpWindow.webContents.executeJavaScript(`({
            title: document.title,
            questions: document.querySelectorAll("details").length,
            text: document.body.innerText.slice(0, 200),
            closeButton: document.getElementById("back")?.textContent
          })`);
          helpWindow.close();
          if (tray) {
            mainWindow.close();
            await new Promise((resolve) => setTimeout(resolve, 300));
            report.tray = {
              created: true,
              hiddenOnClose: !mainWindow.isVisible(),
              windowAlive: !mainWindow.isDestroyed()
            };
            showMainWindow();
            await new Promise((resolve) => setTimeout(resolve, 300));
            report.tray.restored = mainWindow.isVisible();
          } else {
            report.tray = { created: false };
          }
        }
        fs.writeFileSync(smoke.replace(/\.png$/i, ".json"), JSON.stringify(report, null, 2));
        const image = await mainWindow.webContents.capturePage();
        fs.writeFileSync(smoke, image.toPNG());
        console.log(`Sans AI Desktop smoke screenshot: ${smoke}`);
        console.log(JSON.stringify(report, null, 2));
      } catch (error) {
        console.error("Sans AI Desktop smoke test failed:", error);
        process.exitCode = 1;
      } finally {
        app.quit();
      }
    });
  }
}

function openHelp() {
  if (helpWindow && !helpWindow.isDestroyed()) {
    helpWindow.show();
    helpWindow.focus();
    return;
  }
  helpWindow = new BrowserWindow({
    width: 480,
    height: 780,
    minWidth: 360,
    minHeight: 480,
    parent: mainWindow ?? undefined,
    title: "Sans AI Desktop Help",
    backgroundColor: "#f4efea",
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  secureWindow(helpWindow);
  helpWindow.on("closed", () => {
    helpWindow = null;
  });
  helpWindow.loadURL(`${ORIGIN}/help.html`);
}

function openAbout() {
  if (aboutWindow && !aboutWindow.isDestroyed()) {
    aboutWindow.show();
    aboutWindow.focus();
    return;
  }
  aboutWindow = new BrowserWindow({
    width: 560,
    height: 560,
    minWidth: 420,
    minHeight: 420,
    parent: mainWindow ?? undefined,
    title: "About Sans AI Desktop",
    backgroundColor: "#f4efea",
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  const win = aboutWindow;
  secureWindow(win);
  win.on("closed", () => {
    aboutWindow = null;
  });
  win.loadURL(`${ORIGIN}/about.html`);
  win.webContents.once("did-finish-load", () => {
    win.webContents.executeJavaScript(
      `document.getElementById("version").textContent = ${JSON.stringify(`Version ${app.getVersion()}`)};`
    );
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function hideMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
}

function toggleMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) hideMainWindow();
  else showMainWindow();
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const visible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: visible ? "Hide Sans AI Desktop" : "Open Sans AI Desktop",
        click: visible ? hideMainWindow : showMainWindow
      },
      { label: "Sans AI Desktop Help", click: openHelp },
      { type: "separator" },
      { label: "Quit Sans AI Desktop", click: quitApp }
    ])
  );
}

function createTray() {
  if (tray) return;
  try {
    let image = nativeImage.createFromPath(TRAY_ICON);
    if (image.isEmpty()) image = nativeImage.createFromPath(ICON);
    if (image.isEmpty()) throw new Error(`No tray icon at ${TRAY_ICON}`);
    tray = new Tray(image);
  } catch (error) {
    console.error("Sans AI Desktop could not create the tray icon:", error);
    tray = null;
    return;
  }
  tray.setToolTip("Sans AI Desktop \u2014 still running in the background");
  tray.on("click", toggleMainWindow);
  updateTrayMenu();
}

function createMenu() {
  const template = [
    {
      label: "File",
      submenu: [
        { label: "Hide Sans AI Desktop", click: hideMainWindow },
        { type: "separator" },
        { label: "Quit Sans AI Desktop", accelerator: "CmdOrCtrl+Q", click: quitApp }
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "delete" },
        { type: "separator" },
        { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Help",
      submenu: [
        { label: "Sans AI Desktop Help", accelerator: "F1", click: openHelp },
        {
          label: "About Sans AI Desktop",
          click: openAbout
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle("clipboard:write", (_event, text) => {
  if (typeof text !== "string") throw new TypeError("Clipboard text must be a string");
  if (text.length > 10_000_000) throw new RangeError("Text is too large for the clipboard");
  clipboard.writeText(text);
});

ipcMain.handle("file:save", async (event, options) => {
  const win = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
  const data = options?.data;
  if (typeof data !== "string") throw new TypeError("Missing file data");
  const encoding = options?.encoding === "base64" ? "base64" : "utf8";
  const filters = Array.isArray(options?.filters)
    ? options.filters
        .filter((filter) => filter && typeof filter.name === "string" && Array.isArray(filter.extensions))
        .map((filter) => ({
          name: filter.name,
          extensions: filter.extensions.filter((extension) => typeof extension === "string")
        }))
    : undefined;
  const defaultPath =
    typeof options?.defaultPath === "string" && options.defaultPath ? options.defaultPath : undefined;

  if (process.env.SANS_AI_TEST_SAVE_DIR) {
    await fs.promises.mkdir(process.env.SANS_AI_TEST_SAVE_DIR, { recursive: true });
    const filePath = path.join(
      process.env.SANS_AI_TEST_SAVE_DIR,
      path.basename(defaultPath ?? "sans-ai-output")
    );
    await fs.promises.writeFile(filePath, Buffer.from(data, encoding));
    return { canceled: false, filePath };
  }

  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: options?.title ?? "Save Sans AI Desktop file",
    defaultPath,
    filters,
    properties: ["createDirectory", "showOverwriteConfirmation"]
  });
  if (canceled || !filePath) return { canceled: true };
  await fs.promises.writeFile(filePath, Buffer.from(data, encoding));
  return { canceled: false, filePath };
});

ipcMain.handle("help:open", () => {
  openHelp();
});

ipcMain.handle("window:close", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.close();
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  app.on("will-quit", () => {
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
  });

  app.whenReady().then(() => {
    // Windows uses the App User Model ID for taskbar grouping, jump lists and
    // tray/notification identity. Match the appId in package.json.
    if (process.platform === "win32") app.setAppUserModelId(APP_ID);
    registerProtocol();
    createMenu();
    createMainWindow();
    createTray();
    app.on("activate", () => showMainWindow());
  });

  app.on("window-all-closed", () => {
    if (!tray && process.platform !== "darwin") app.quit();
  });
}
