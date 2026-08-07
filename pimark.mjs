#!/usr/bin/env node
// pimark — render markdown using pi's exact renderer
//
// Reuses:
//   - `Markdown` from @earendil-works/pi-tui (public export) — the renderer
//     that owns the structure pi uses: box-drawing tables, fenced-code
//     borders, `│ ` blockquote borders, ANSI-aware wrapping, OSC 8 links.
//   - local theme.mjs / highlight.mjs — extracted from pi-coding-agent's
//     theme module so pimark gets byte-identical colors + code highlighting
//     WITHOUT importing pi-coding-agent (which dragged in typebox etc.).
//     See COUPLING.md for the contract and upgrade procedure.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

// Force chalk to always emit styling. Otherwise bold/italic/strikethrough
// (which go through chalk) are dropped when stdout isn't a TTY — e.g. when
// paging through `less` or piping — while pi's heading/code colors (manual
// ANSI) stay on, giving inconsistent output. (Matches glow's forced color.)
process.env.FORCE_COLOR = process.env.FORCE_COLOR ?? "3";

const { Markdown } = await import("@earendil-works/pi-tui");
const { createTheme, getMarkdownTheme, getDefaultTheme, preloadHighlight } = await import("./theme.mjs");

// --- Arg parsing ----------------------------------------------------------
const opts = { theme: null, width: process.stdout.columns || 80, pad: 0, noPager: false };
const files = [];
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if ((a === "--theme" || a === "-t") && i + 1 < process.argv.length) opts.theme = process.argv[++i];
  else if ((a === "--width" || a === "-w") && i + 1 < process.argv.length) opts.width = parseInt(process.argv[++i], 10);
  else if ((a === "--pad" || a === "-p") && i + 1 < process.argv.length) opts.pad = parseInt(process.argv[++i], 10);
  else if (a === "--no-pager") opts.noPager = true;
  else if (a === "--help" || a === "-h") { printHelp(); process.exit(0); }
  else if (a.startsWith("--")) { console.error(`pimark: unknown option: ${a}`); process.exit(2); }
  else files.push(a);
}

// --- Theme ---------------------------------------------------------------
// Auto-detect light/dark from the terminal, unless overridden.
const themeName = opts.theme ?? getDefaultTheme();
let theme;
try {
  theme = createTheme(themeName);
} catch {
  theme = createTheme("dark");
}
const mdTheme = getMarkdownTheme(theme);

// Canary: assert the theme object has every field the Markdown renderer reads
// (COUPLING.md §7). Turns silent drift into a fast, loud error.
const REQUIRED = [
  "heading", "link", "linkUrl", "code", "codeBlock", "codeBlockBorder",
  "quote", "quoteBorder", "hr", "listBullet", "bold", "italic",
  "underline", "strikethrough", "highlightCode",
];
const missing = REQUIRED.filter((k) => typeof mdTheme[k] !== "function");
if (missing.length) {
  console.error(`pimark: theme missing fields: ${missing.join(", ")} — see COUPLING.md §4`);
  process.exit(3);
}

// --- Read input ----------------------------------------------------------
function readMarkdownFile(filePath) {
  try {
    return readFileSync(filePath, "utf-8");
  } catch (err) {
    const reason = err.code === "ENOENT" ? "No such file or directory"
      : err.code === "EISDIR" ? "Is a directory"
      : err.message;
    console.error(`pimark: ${filePath}: ${reason}`);
    process.exit(1);
  }
}

let text;
if (files.length > 0) {
  text = files.map(readMarkdownFile).join("\n\n");
} else if (!process.stdin.isTTY) {
  text = await readStdin();
} else {
  printHelp();
  process.exit(2);
}

// --- Render --------------------------------------------------------------
// paddingX = left/right padding; paddingY = top/bottom blank lines.
// pi itself renders messages with paddingX=1; a full-width viewer defaults
// to 0 (override with --pad) so content can use the whole terminal width.
//
// highlight.js is lazy-loaded: only preload it when the document actually
// contains a fenced code block, so plain-text docs skip its ~260ms cost.
// The renderer's highlightCode callback is synchronous, so it must be ready
// before render() runs.
if (/^[ \t]*(`{3,}|~{3,})/m.test(text)) {
  await preloadHighlight();
}
const md = new Markdown(text, opts.pad, 0, mdTheme);
const out = md.render(opts.width).join("\n");

// --- Output --------------------------------------------------------------
const usePager = !opts.noPager && process.stdout.isTTY;
if (usePager) {
  // Honor $PAGER if set (split on whitespace into command + args); fall back
  // to less -RFX (raw ANSI, quit if one screen, don't clear on exit).
  const pagerCmd = process.env.PAGER && process.env.PAGER.trim();
  const pagerArgs = pagerCmd ? pagerCmd.split(/\s+/).filter(Boolean) : ["less", "-RFX"];
  const pager = spawn(pagerArgs[0], pagerArgs.slice(1), { stdio: ["pipe", "inherit", "inherit"] });
  pager.on("error", () => {
    // Pager binary missing or failed to spawn — fall back to direct stdout.
    process.stdout.write(out + (out.endsWith("\n") ? "" : "\n"));
  });
  pager.stdin.write(out);
  pager.stdin.end();
  pager.on("exit", (code) => process.exit(code ?? 0));
} else {
  process.stdout.write(out + (out.endsWith("\n") ? "" : "\n"));
}

// --- Helpers -------------------------------------------------------------
async function readStdin() {
  let data = "";
  process.stdin.setEncoding("utf-8");
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

function printHelp() {
  process.stdout.write(
    `pimark — render markdown using pi's renderer\n\n` +
      `Usage: pimark [options] [file ...]\n` +
      `       cat file.md | pimark [options]\n\n` +
      `Options:\n` +
      `  -t, --theme <name>   dark | light (default: auto-detect)\n` +
      `  -w, --width <n>      render width in columns (default: terminal width)\n` +
      `  -p, --pad <n>        left/right padding (default: 0)\n` +
      `      --no-pager       write straight to stdout, don't page with less\n` +
      `  -h, --help           show this help\n`,
  );
}
