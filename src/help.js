// chrome-extension/help-content.ts
var HELP_TOPICS = ["Start", "Social", "Web", "PDF", "Privacy", "Limits"];
var HELP = [
  {
    id: "what",
    topic: "Start",
    q: "What is Sans AI Desktop?",
    a: [
      "A free desktop app and font that keeps your writing readable to people but harder for AI scrapers to collect.",
      "You write as normal. Sans AI Desktop swaps the hidden characters underneath, and its font draws them back as the letters you wrote. A person sees your words; a scraper copying the text gets a jumble."
    ]
  },
  {
    id: "download",
    topic: "Start",
    q: "Can I download it?",
    a: [
      "Yes. Sans AI Desktop is free. Download it for Linux (AppImage, .deb or .rpm) or Windows (installer or portable .exe), with no browser extension or account needed.",
      "It is a desktop app for Linux and Windows. There is no phone or tablet version yet."
    ]
  },
  {
    id: "free",
    topic: "Start",
    q: "Is it free? Do I need an account?",
    a: ["Free, with no account, sign-up or subscription. You do not need to be at RMIT to use it."]
  },
  {
    id: "tabs",
    topic: "Start",
    q: "Which tab should I use?",
    a: [
      "Social: posts on LinkedIn, Substack, Facebook and the like. Reads normally in any font.",
      "Web: your own website (WordPress, Squarespace, Webflow, Ghost). Strongest protection, because the font travels with your text.",
      "PDF: screenplays and documents, as PDF or Word files. Drop the file in and get a protected PDF back.",
      "Choose the tab that matches where your words will be published."
    ]
  },
  {
    id: "right-click",
    topic: "Start",
    q: "How do I protect text in another app?",
    a: [
      "Paste your words into Sans AI Desktop, obscure them, then paste the result into the site or app where you publish.",
      "The standalone app does not install a right-click menu in your browser. Keep a plain copy of your writing for editing later."
    ]
  },
  {
    id: "tray",
    topic: "Start",
    q: "Why is Sans AI Desktop still running after I close the window?",
    a: [
      "Closing the window hides Sans AI Desktop to the system tray, so it stays ready the next time you need it. Click the tray icon to reopen it.",
      "To stop it completely, choose Quit Sans AI Desktop from the tray menu, or File > Quit Sans AI Desktop (Ctrl+Q)."
    ]
  },
  {
    id: "platforms",
    topic: "Social",
    q: "Which social platforms does it work on?",
    a: [
      "Tested and working: LinkedIn, Substack, Gmail and Facebook.",
      "Not yet tested: X, Threads, Medium and Bluesky. Try it on a draft and check the preview before you post."
    ]
  },
  {
    id: "gaps",
    topic: "Social",
    q: "Why are there small gaps on Facebook?",
    a: ["Facebook draws some of the hidden characters as tiny spaces. Your words still read; it just looks a little spaced out. Nothing is lost."]
  },
  {
    id: "social-strength",
    topic: "Social",
    q: "Is Social as strong as Web?",
    a: [
      "No. Social is the lighter option: it scrambles what a scraper copies, but a determined scraper could unscramble it.",
      "Web is stronger because each piece of text gets its own font. Use Web wherever you can paste code."
    ]
  },
  {
    id: "limits-length",
    topic: "Social",
    q: "Will it push my post over the character limit?",
    a: ["It can. The hidden characters count towards limits on some platforms, so leave some room or split long posts."]
  },
  {
    id: "code-not-displaying",
    topic: "Web",
    q: "Code isn't displaying. I just see boxes.",
    a: [
      "That is normal inside the editor. The font only loads on the live page, so press Preview or View page to see your words.",
      "Paste into an HTML, Custom HTML or Embed block, not a normal paragraph. In WordPress, do not switch the block to Visual: it strips the code.",
      "Still boxes on the live page? Copy the embed code again and paste the whole thing; the font sits at the end of it."
    ]
  },
  {
    id: "which-sites",
    topic: "Web",
    q: "Which websites does Web work on?",
    a: [
      "Any site that lets you paste HTML or embed code: WordPress, Squarespace, Webflow, Ghost and most custom sites.",
      "It will not work in places that only accept plain text. Use Social there."
    ]
  },
  {
    id: "edit",
    topic: "Web",
    q: "Can I edit text after publishing?",
    a: ["Edit your original, obscure it again and replace the block. Editing the scrambled version directly will break it, so always keep a plain copy of your writing."]
  },
  {
    id: "font-key",
    topic: "Web",
    q: "What is the font key in Advanced?",
    a: [
      "Most people never need it. By default every piece of text gets a brand new font.",
      "Turn on Use the same font every time if you publish a lot and want to host one font file. Anyone with your key can unscramble those texts, so keep it private, like a password."
    ]
  },
  {
    id: "seo",
    topic: "Web",
    q: "Will Google still find my page?",
    a: [
      "Your page can still show up through its title, headings and links. The scrambled body will not be searched the same way, so keep titles and summaries in normal text and only scramble the writing you want to protect."
    ]
  },
  {
    id: "pdf-how",
    topic: "PDF",
    q: "How do I protect a PDF?",
    a: [
      "Open the PDF tab and drop your PDF or Word file in, or choose one. Sans AI Desktop then asks where to save the protected copy.",
      "Anyone who tries to copy text out of it gets scattered scraps and noise, not your lines.",
      "PDFs keep their metadata, links, bookmarks, images, tables and rules. Word files are laid out as a new PDF."
    ]
  },
  {
    id: "pdf-layout",
    topic: "PDF",
    q: "Will my screenplay layout change?",
    a: [
      "Pages keep their size and text keeps its position. Screenplay is monospaced with Courier\u2019s widths, so screenplay timing holds exactly.",
      "Scientific paper and Manuscript are proportional. They fit each line to its original width, which suits papers and reports but can shift individual words slightly."
    ]
  },
  {
    id: "pdf-typeface",
    topic: "PDF",
    q: "Can I use Calibri, Times New Roman or a monospaced font?",
    a: [
      "Yes. Choose Scientific paper (Times-like), Manuscript (Calibri-like) or Screenplay (Sans Mono) under Presets before you convert. Screenplay is the original Courier-width font for screenplays.",
      "The presets and their bold and italic variants are bundled, so you do not need Calibri or Times New Roman installed. French and Spanish accents, modern and polytonic Greek, punctuation such as en dashes, ellipses, non-breaking hyphens and primes, superscripts, subscripts, arrows and mathematical symbols are covered by the cipher; rare characters are drawn in the matching bundled typeface and stay readable.",
      "The Web tab has the same choice under Advanced. There, characters outside the cipher fall back to your reader\u2019s closest installed match."
    ]
  },
  {
    id: "word",
    topic: "PDF",
    q: "Does it work with Word documents?",
    a: [
      "Yes. Drop a Word file (.docx) into the PDF tab and you get back a protected PDF of it, set in the typeface you chose.",
      "Older .doc files need saving as .docx first. For Google Docs, download as .docx or PDF. Bold and italics are kept; images, headers and footers from the Word file aren\u2019t carried over yet.",
      "Copying protected text into Word yourself and changing the font makes it readable to scrapers again, so use the PDF tab instead."
    ]
  },
  {
    id: "uploaded",
    topic: "Privacy",
    q: "Does my writing get uploaded anywhere?",
    a: [
      "No. Everything happens on your computer. There are no servers, accounts, tracking or analytics, and nothing you write leaves your machine.",
      "The only exception is if you choose to send us a question through the help form, which is a Google Form."
    ]
  },
  {
    id: "permissions",
    topic: "Privacy",
    q: "Why does it ask for these permissions?",
    a: [
      "Clipboard: to copy your result. Files: to read only the PDF or Word document you choose and to save the protected copy.",
      "The app has no network client, no accounts and no telemetry. It cannot see your other apps or browsing."
    ]
  },
  {
    id: "stop-ai",
    topic: "Limits",
    q: "Does it stop AI reading my work?",
    a: [
      "It resists it. Scrapers that collect text at scale get scrambled characters instead of your words.",
      "It is not a lock: a screenshot can still be read by image recognition, and determined people can work harder to recover text. Think of it as making your work much harder to harvest."
    ]
  },
  {
    id: "already-trained",
    topic: "Limits",
    q: "Can it remove my work from AI that has already used it?",
    a: ["No. It only protects what you publish from now on."]
  },
  {
    id: "old-posts",
    topic: "Limits",
    q: "Can I protect things I have already published?",
    a: ["Yes. Run the text through Sans AI Desktop and republish it. Copies already saved or archived elsewhere cannot be pulled back."]
  },
  {
    id: "readers",
    topic: "Limits",
    q: "Can readers still copy, search or translate my text?",
    a: [
      "Copying gives them the scrambled version, and find-on-page, translation and screen readers may not work.",
      "Where accessibility matters, offer a plain version too."
    ]
  },
  {
    id: "who",
    topic: "Limits",
    q: "Who made Sans AI?",
    a: [
      "Sans AI: The Machine Resistant Font, by TBWA\\Melbourne with RMIT University. The typeface was designed by Eino Korkala and Daniel Coull of Public Letters, with exactly Courier\u2019s widths so screenplays keep their timing."
    ]
  }
];

// chrome-extension/help.ts
function element(id) {
  const found = document.getElementById(id);
  if (!found) throw new Error(`help.html is missing #${id}`);
  return found;
}
var list = element("list");
var search = element("search");
var chips = element("chips");
var count = element("count");
var empty = element("empty");
var topic = "All";
var number = new Map(HELP.map((item, index) => [item.id, String(index + 1).padStart(2, "0")]));
for (const label of ["All", ...HELP_TOPICS]) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.textContent = label;
  chip.setAttribute("aria-pressed", String(label === topic));
  chip.addEventListener("click", () => {
    topic = label;
    for (const other of chips.querySelectorAll(".chip")) other.setAttribute("aria-pressed", String(other === chip));
    render();
  });
  chips.append(chip);
}
function highlight(parent, text, query) {
  if (!query) {
    parent.append(text);
    return;
  }
  const lower = text.toLowerCase();
  let at = 0;
  for (let found = lower.indexOf(query); found !== -1; found = lower.indexOf(query, at)) {
    parent.append(text.slice(at, found));
    const mark = document.createElement("mark");
    mark.textContent = text.slice(found, found + query.length);
    parent.append(mark);
    at = found + query.length;
  }
  parent.append(text.slice(at));
}
function matches(item, query) {
  return !query || `${item.q} ${item.a.join(" ")}`.toLowerCase().includes(query);
}
function entry(item, query, open) {
  const details = document.createElement("details");
  details.id = item.id;
  details.open = open;
  const summary = document.createElement("summary");
  const n = document.createElement("span");
  n.className = "n";
  n.textContent = number.get(item.id) ?? "";
  const q = document.createElement("span");
  highlight(q, item.q, query);
  const sign = document.createElement("span");
  sign.className = "sign";
  sign.setAttribute("aria-hidden", "true");
  summary.append(n, q, sign);
  const answer = document.createElement("div");
  answer.className = "answer";
  for (const paragraph of item.a) {
    const p = document.createElement("p");
    highlight(p, paragraph, query);
    answer.append(p);
  }
  details.append(summary, answer);
  return details;
}
function render() {
  const query = search.value.trim().toLowerCase();
  const items = HELP.filter((item) => (topic === "All" || item.topic === topic) && matches(item, query));
  const target = location.hash.slice(1);
  list.replaceChildren();
  HELP_TOPICS.forEach((name, index) => {
    const group = items.filter((item) => item.topic === name);
    if (!group.length) return;
    const head = document.createElement("p");
    head.className = "section";
    const left = document.createElement("span");
    left.textContent = `${String(index + 1).padStart(2, "0")}  ${name}`;
    const right = document.createElement("span");
    right.textContent = String(group.length).padStart(2, "0");
    head.append(left, right);
    list.append(head);
    for (const item of group) list.append(entry(item, query, item.id === target || !!query && !item.q.toLowerCase().includes(query)));
  });
  empty.hidden = items.length > 0;
  count.classList.toggle("hit", !!query);
  count.textContent = query ? `${items.length} ${items.length === 1 ? "result" : "results"} for \u201C${search.value.trim()}\u201D` : `${items.length} questions${topic === "All" ? "" : ` \xB7 ${topic}`}`;
}
search.addEventListener("input", render);
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && document.activeElement !== search) {
    event.preventDefault();
    search.focus();
  } else if (event.key === "Escape" && search.value) {
    search.value = "";
    render();
  }
});
function showLinked() {
  const target = location.hash.slice(1);
  if (target) {
    topic = "All";
    search.value = "";
    for (const chip of chips.querySelectorAll(".chip")) chip.setAttribute("aria-pressed", String(chip.textContent === "All"));
  }
  render();
  document.getElementById(target)?.scrollIntoView({ block: "start" });
}
window.addEventListener("hashchange", showLinked);
showLinked();
search.focus();
document.getElementById("back")?.addEventListener("click", (event) => {
  event.preventDefault();
  if (window.desktop?.closeWindow) window.desktop.closeWindow();
  else window.close();
});
