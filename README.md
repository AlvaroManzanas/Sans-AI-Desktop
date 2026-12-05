# Sans AI Desktop

<p align="center">
  <img src="build/screenshot.png" alt="Sans AI Desktop screenshot" width="372">
</p>

A standalone desktop port of **Sans AI**, the machine resistant font. It keeps
writing readable to people while making copied text harder for AI scrapers and
bulk collectors to use. The app runs entirely offline and ships as an AppImage,
`.deb`, `.rpm`, Windows installer and portable `.exe`.

> ## Disclaimer and credits
>
> This project is a simple, unofficial desktop port of the **Sans AI** browser
> extension for Chrome. It is **not** an official RMIT University product and is
> not affiliated with, endorsed by, or supported by RMIT University.
>
> **All credit for the original idea, research, design, browser extension and
> the great work behind Sans AI belongs to RMIT University and its
> collaborators.** This repository only reimplements the concept as a desktop
> application so it can be used outside the browser.
>
> Official Sans AI page and source information:
> <https://www.rmit.edu.au/about/schools-colleges/media-and-communication/industry/sans-ai>
>
> If you are looking for the original, supported version, use the official page
> above. Names, branding and trademarks remain the property of their respective
> owners.

## Contents

- [What it is](#what-it-is)
- [How it works](#how-it-works)
- [What it protects against](#what-it-protects-against)
- [Download](#download)
- [Install](#install)
- [Requirements](#requirements)
- [Build from source](#build-from-source)
- [GitHub Actions releases](#github-actions-releases)
- [Tests](#tests)
- [Project layout](#project-layout)
- [Settings and local data](#settings-and-local-data)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting)
- [Fonts and licences](#fonts-and-licences)
- [Licence](#licence)

## What it is

Sans AI Desktop replaces the characters underneath your writing with a private cipher
and draws the original letters back with a bundled font. A person reading the
page, PDF or post sees normal text. A scraper that copies the characters gets a
jumble instead.

The desktop app provides three workflows:

- **Social** — for posts on LinkedIn, Substack, Facebook, X and similar sites.
  The text reads normally in any font because the protection is in the Unicode
  characters, not a font file.
- **Web** — for pages you control (WordPress, Squarespace, Webflow, Ghost and
  hand-written HTML). It generates a fresh TrueType cipher font, encodes the
  text and produces a self-contained HTML/CSS snippet you can paste into your
  site.
- **PDF** — for screenplays, papers and documents. Drop in a PDF or Word
  (`.docx`) file and get a protected PDF back. Existing PDFs keep their
  metadata, links, bookmarks, images, tables and rules.

A system tray icon keeps the app available in the background after the window
is closed.

The interface has three themes: **Original**, **Arctic** (a dark blue palette
with Liberation Serif) and **Petal** (a warm rose palette with Carlito). The
choice is saved locally and restored on the next launch.

## How it works

The project is a framework-free port of the original extension's core modules.

### Social

Each character is replaced with a visually similar homoglyph, and zero-width
characters and bidirectional control characters are mixed in. The result looks
unchanged in any font, but copied text contains non-standard letters and
invisible markers. This is the lightest protection and is intended for short
social posts.

### Web

The app builds a TrueType font on the fly:

1. Every supported character is assigned a private-use codepoint.
2. The font draws the original glyph at that private-use codepoint.
3. The text is encoded to those private-use codepoints.
4. The encoded text, the font (as a data URI) and the CSS are combined into an
   embeddable snippet.

A browser renders the cipher font and shows the original words. Copying the
text yields private-use characters, which do not map back to the original
letters. You can generate a fresh font key per snippet, or reuse a shared font
key when hosting one font file across many posts.

### PDF

For PDFs, the app parses the document, rewrites the text runs to the cipher
codepoints and embeds the matching cipher font. Page geometry, images, links,
bookmarks and metadata are preserved. Word files are first laid out as a new
PDF with bold and italic retained, then protected the same way.

### Fonts and fallbacks

Both Web and PDF offer three fonts:

| Font | Look | Source typeface |
| --- | --- | --- |
| **Times New Roman** | Times-like, proportional | Liberation Serif |
| **Calibri** | Calibri-like, proportional | Carlito |
| **Courier New** | Courier-width, monospaced | Liberation Mono |

All fonts include regular, bold, italic and bold-italic variants, so the
target fonts do not need to be installed.

The cipher covers about 2,500 characters: Latin (including French and Spanish
accents), Latin Extended-B and Additional, modern and polytonic Greek,
punctuation such as en/em dashes, ellipses, non-breaking hyphens and primes,
currency signs, arrows, geometric shapes, superscripts, subscripts and
mathematical operators. Rare characters outside the cipher stay readable in the
matching bundled source font or the bundled maths fallback (STIX Two Math with
Noto Sans Math). Web snippets fall back to the reader's closest installed font
for characters the cipher font does not contain.

## What it protects against

Sans AI Desktop raises the cost of bulk text collection. It is useful for published
writing where casual scraping is the concern.

It does **not** prevent:

- Screenshots or OCR.
- A determined person reading and retyping the text.
- A browser extension or reader that knows the cipher.
- Access to the underlying source when you publish it yourself.
- Anyone who can read the page from being able to understand it.

It is not a DRM system, a confidentiality tool or a replacement for access
controls. Do not use it for secrets.

## Download

Grab the package for your system from the repository's **Releases** page:

| System | File | Notes |
| --- | --- | --- |
| Linux (any) | `Sans-AI-Desktop-<version>-linux-x86_64.AppImage` | No installation needed. |
| Debian / Ubuntu | `Sans-AI-Desktop-<version>-linux-amd64.deb` | Installs a desktop entry and icon. |
| Fedora / RHEL | `Sans-AI-Desktop-<version>-linux-x86_64.rpm` | Installs a desktop entry and icon. |
| Windows | `Sans-AI-Desktop-Setup-<version>.exe` | Installer with Start menu and desktop shortcuts. |
| Windows | `Sans-AI-Desktop-<version>-portable.exe` | Runs without installing. |

Windows builds are not code-signed yet. Windows SmartScreen may show a warning
the first time you run the installer or the portable executable. Choose
**More info → Run anyway** if you trust the build, or build it yourself from
source.

## Install

### Linux AppImage

```sh
chmod +x "Sans-AI-Desktop-1.3.0-linux-x86_64.AppImage"
"./Sans-AI-Desktop-1.3.0-linux-x86_64.AppImage"
```

If FUSE is not available:

```sh
"./Sans-AI-Desktop-1.3.0-linux-x86_64.AppImage" --appimage-extract-and-run
```

### Debian / Ubuntu

```sh
sudo apt install "./Sans-AI-Desktop-1.3.0-linux-amd64.deb"
```

### Fedora / RHEL

```sh
sudo dnf install "./Sans-AI-Desktop-1.3.0-linux-x86_64.rpm"
```

### Windows

Run `Sans-AI-Desktop-Setup-1.3.0.exe` and follow the installer. The portable executable
needs no installation.

### Tray behaviour

On Linux and Windows, closing the main window hides the app to the system tray
instead of quitting. Click the tray icon to toggle the window, or use the tray
menu to open Help or quit. On Linux desktops without StatusNotifier/AppIndicator
support, the app falls back to quitting when the window is closed. GNOME users
may need the AppIndicator extension.

## Requirements

**To run:**

- Linux x86_64 (AppImage, deb, rpm) or Windows x64 (installer, portable).
- A desktop environment with a system tray for background mode. The rest of the
  app works without one.

**To build:**

- Node.js 22 or newer and npm.
- Linux build host for AppImage/deb/rpm. `rpmbuild` (the `rpm` package) is
  needed for RPM output.
- Windows build host for the `.exe` files. Cross-building Windows packages from
  Linux is possible with Wine but is not tested here; the included GitHub
  Actions workflow uses a native Windows runner.

There are no native Node modules to compile. All runtime libraries are bundled
by Vite.

### Dependencies

| Package | Used for |
| --- | --- |
| `electron` | Desktop runtime (main and preload processes). |
| `pdf-lib`, `@pdf-lib/fontkit` | Reading, editing and writing PDFs, and embedding the cipher fonts. |
| `pdfjs-dist` | Parsing input PDFs and rendering DOCX layouts in the renderer. |
| `vite` | Building the renderer into `dist/`. |
| `electron-builder` | Producing AppImage, deb, rpm and Windows packages. |

Only the first four are shipped inside the app. `electron-builder` and `vite`
are build-time tools.

## Build from source

```sh
git clone <your-repository-url>
cd Sans-AI-Desktop

npm ci          # or: npm install
npm test
npm start       # builds the renderer and launches Electron
```

`npm start` runs `vite build` and then Electron against the built `dist/`
folder.

### Package scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server for the renderer. |
| `npm run build` | Build the renderer into `dist/`. |
| `npm start` | Build the renderer and launch Electron. |
| `npm run dev:electron` | Launch Electron against the existing `dist/` (no rebuild). |
| `npm run dist` | Build an AppImage only (quick local check). |
| `npm run dist:linux` | Build AppImage, `.deb` and `.rpm` for x64. |
| `npm run dist:win` | Build the NSIS installer and portable `.exe` for x64. |
| `npm test` | Run the Node core test suite. |
| `npm run build:fonts` | Regenerate the cipher templates and fallbacks. |

Packages are written to `release/`. The `release/` and `dist/` folders are
git-ignored.

On Debian/Ubuntu, install the RPM tooling before `npm run dist:linux`:

```sh
sudo apt-get install rpm
```

electron-builder downloads its own `fpm` helper the first time it builds a
`.deb` or `.rpm`.

On Fedora 45 and newer, that helper needs the legacy `libcrypt.so.1` library. If
deb/rpm builds fail with `libcrypt.so.1: cannot open shared object file`, install
the compatibility package:

```sh
sudo dnf install libxcrypt-compat
```

### Rebuilding the fonts

The generated cipher templates, readable fallbacks and maths fallback are
committed, so `npm run build:fonts` is only needed if you change the character
set or the source fonts.

The script reads system font files from the paths below. They are the standard
Fedora locations:

```sh
sudo dnf install \
  liberation-serif-fonts liberation-mono-fonts \
  google-carlito-fonts \
  stix-fonts google-noto-sans-math-fonts \
  google-noto-serif-fonts google-noto-sans-fonts google-noto-sans-mono-fonts

npm run build:fonts
```

The script is intentionally Linux/Fedora-oriented. If your fonts live elsewhere,
adjust the paths at the top of `scripts/build-fonts.mjs`. The generated fonts are
checked into `public/fonts/`.

### Code signing

Windows packages are unsigned by default. To sign them later, add a code-signing
certificate to the repository secrets and expose it to electron-builder, for
example:

- `WIN_CSC_LINK` — base64 or path to the `.pfx` certificate.
- `WIN_CSC_KEY_PASSWORD` — the certificate password.

electron-builder picks these up automatically on the Windows runner. The
workflow does not require them; unsigned builds succeed without them.

## GitHub Actions releases

The workflow lives at `.github/workflows/release.yml`.

### One-time setup

1. Create a GitHub repository and push this project:

   ```sh
   git remote add origin git@github.com:<owner>/<repo>.git
   git push -u origin main
   ```

2. In **Settings → Actions → General**, allow GitHub Actions to run and give the
   workflow read/write permissions (the workflow requests `contents: write` so it
   can publish a release).

No other secrets are required for unsigned builds. `GITHUB_TOKEN` is provided
automatically.

### Cut a release

The current release is **1.3**. In `package.json` it is written in full semver
form as `1.3.0`, because electron-builder requires three version parts. The tag
may be `v1.3` or `v1.3.0`; both are treated as the same version by the workflow.
Add the release notes at `.github/release-notes/<tag>.md` (for example
`.github/release-notes/v1.3.md`); the filename must match the tag exactly.

```sh
npm version patch --no-git-tag-version   # only if bumping
git add package.json package-lock.json
git commit -m "Release 1.3.0"
git tag v1.3
git push origin main v1.3
```

The workflow then:

1. Runs the test suite on Linux and Windows.
2. Builds the AppImage, `.deb` and `.rpm` on `ubuntu-22.04`.
3. Builds the NSIS installer and portable `.exe` on `windows-latest`.
4. Smoke-tests the packaged AppImage under Xvfb.
5. Uploads all packages as build artifacts.
6. Creates a GitHub Release titled `Sans AI Desktop <version> (Unofficial)` with
   the notes from `.github/release-notes/<tag>.md` and attaches the packages.

You can also run the workflow manually from the **Actions** tab. Manual runs
build and upload artifacts but do not create a release.

## Tests

```sh
npm test
```

The core suite covers cipher-font generation, font-key determinism, social-mode
perturbation, DOCX parsing and layout with bold and italic, PDF protection for
every font, and metadata, link and bookmark preservation. It writes no files.

There is also a visual/integration check that builds a sample PDF, protects it
and inspects the extracted text:

```sh
node .visual-check.mjs
```

This script reads Liberation Serif from the system font path, so run it on a
Linux machine with the fonts listed above.

## Project layout

```text
desktop/
├── .github/workflows/release.yml   CI: builds Linux and Windows packages
├── build/                          App icons and README screenshot
├── electron/
│   ├── main.js                     Windows, tray, menus, custom protocol, IPC
│   └── preload.js                  window.desktop bridge
├── public/
│   ├── fonts/                      Cipher templates, fallbacks, licences
│   ├── standard_fonts/             PDF.js standard font data
│   ├── theme-init.js               Applies the saved theme before first paint
│   └── tray.png                    Tray icon
├── scripts/
│   ├── build-fonts.mjs             Regenerates templates and fallbacks
│   └── core-test.mjs               Node test suite
├── src/
│   ├── core/                       Cipher, perturbation, PDF, DOCX, fonts
│   ├── app.js                      Social/Web/PDF UI
│   ├── help.js                     In-app help content
│   ├── index.html                  Main window
│   └── help.html                   Help window
├── .visual-check.mjs               Visual/integration PDF check
├── package.json                    Scripts and electron-builder config
└── vite.config.mjs                 Renderer build config
```

### How the pieces fit together

- `electron/main.js` creates the main and help windows, registers the privileged
  `sansai://` protocol that serves the built renderer, owns the tray and
  application menu, and handles clipboard and save-file IPC.
- `electron/preload.js` exposes a minimal `window.desktop` API with
  `contextIsolation` and `sandbox` enabled. The renderer has no Node access.
- `src/core/` is framework-free JavaScript shared by the UI and tests. It
  handles character coverage, cipher font generation, Unicode perturbation,
  PDF/DOCX processing and variation keys.
- `src/app.js` is the interface. It loads the font templates from
  `public/fonts/`, drives the three panels and calls the core modules.
- `public/fonts/` contains the generated TrueType cipher fonts and the readable
  fallbacks used to draw uncovered characters.

## Settings and local data

Everything is stored locally in the Electron profile:

- Linux: `~/.config/Sans AI`
- Windows: `%APPDATA%\Sans AI`

The app pins this folder explicitly so the profile survives display-name
changes. It contains settings, drafts and the last result. Nothing is uploaded.

## Privacy and security

- No network client, accounts, telemetry, analytics or uploads.
- The renderer runs with `contextIsolation: true`, `nodeIntegration: false` and
  `sandbox: true`.
- A strict Content Security Policy allows only local scripts, styles, fonts and
  images.
- The custom `sansai://bundle` protocol only serves files from the bundled
  `dist/` directory.
- Clipboard and file access go through small, validated IPC handlers.

## Troubleshooting

**The AppImage will not start / FUSE missing**

```sh
"./Sans-AI-Desktop-1.3.0-linux-x86_64.AppImage" --appimage-extract-and-run
```

**No tray icon on Linux**

Install your desktop's StatusNotifier/AppIndicator support. On GNOME this
usually means the AppIndicator extension. Without a tray, closing the window
quits the app.

**"Unknown publisher" or SmartScreen on Windows**

The Windows builds are unsigned. Use **More info → Run anyway**, or build from
source. Code signing can be added later via repository secrets.

**Copied protected text shows boxes or gibberish**

That is the protection working. The cipher font is only embedded in the Web
snippet or PDF. Keep a plain copy of your writing for editing.

**PDF/DOCX formatting changed**

DOCX files are re-laid out as a new PDF. Bold and italic are kept, but images,
headers, footers and some advanced layout are not carried over. Save legacy
`.doc` files as `.docx` first.

**Wayland/Vulkan warnings in the terminal**

Electron may log non-fatal Wayland or Vulkan messages. The app still runs. If
you have problems, try an X11 session.

## Fonts and licences

The app bundles generated cipher fonts plus readable fallback fonts. The
fallbacks and their licences are in `public/fonts/`:

- `LICENSE_CARLITO` — Carlito, SIL Open Font License 1.1.
- `LICENSE_LIBERATION` — Liberation fonts, SIL Open Font License 1.1.
- `LICENSE_NOTO` — Noto fonts, Apache License 2.0.
- `LICENSE_STIX` — STIX fonts, SIL Open Font License 1.1.

The generated cipher templates are derived from those fonts. If you redistribute
them, keep the licence files with them.

## Licence

The Sans AI name, the original browser extension and the official materials
belong to RMIT University and the original Sans AI team. This repository is an
unofficial port and claims no ownership over them. See the official page for the
original project's terms:

<https://www.rmit.edu.au/about/schools-colleges/media-and-communication/industry/sans-ai>
