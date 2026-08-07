#!/usr/bin/env node
// mdcat — render markdown using pi's exact renderer (prototype)
//
// Reuses:
//   - `Markdown` from @earendil-works/pi-tui (public export) — the renderer
//     that owns the structure pi uses: box-drawing tables, fenced-code
//     borders, `│ ` blockquote borders, ANSI-aware wrapping, OSC 8 links.
//   - pi-coding-agent's theme module — `getMarkdownTheme()` + the syntax
//     highlighter are already wired together there, so we get byte-identical
//     colors and code highlighting too.
//
// The theme module is an internal path (not in pi-coding-agent's `exports`),
// so we resolve the installed package root from its main entry and import the
// file directly via a file:// URL. See README.md for why this is prototype
// coupling and how to harden it.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

// Force chalk to always emit styling. Otherwise bold/italic/strikethrough
// (which go through chalk) are dropped when stdout isn't a TTY — e.g. when
// paging through `less` or piping — while pi's heading/code colors (manual
// ANSI) stay on, giving inconsistent output. (Matches glow's forced color.)
process.env.FORCE_COLOR = process.env.FORCE_COLOR ?? "3";

const { Markdown } = await import("@earendil-works/pi-tui");

// --- Resolve pi-coding-agent's internal theme module ----------------------
const pkgMain = import.meta.resolve("@earendil-works/pi-coding-agent");
const pkgRoot = new URL("../", pkgMain); // dist/index.js -> package root
const themeUrl = new URL("dist/modes/interactive/theme/theme.js", pkgRoot);
const { initTheme, getMarkdownTheme, getDefaultTheme } = await import(themeUrl.href);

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
  else if (a.startsWith("--")) { console.error(`mdcat: unknown option: ${a}`); process.exit(2); }
  else files.push(a);
}

// --- Theme ---------------------------------------------------------------
// Auto-detect light/dark from the terminal, unless overridden.
const themeName = opts.theme ?? getDefaultTheme();
try {
  initTheme(themeName);
} catch {
  try { initTheme("dark"); } catch { /* fall back to default text styling */ }
}
const mdTheme = getMarkdownTheme();

// --- Read input ----------------------------------------------------------
let text;
if (files.length > 0) {
  text = files.map((f) => readFileSync(f, "utf-8")).join("\n\n");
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
const md = new Markdown(text, opts.pad, 0, mdTheme);
const out = md.render(opts.width).join("\n");

// --- Output --------------------------------------------------------------
const usePager = !opts.noPager && process.stdout.isTTY;
if (usePager) {
  // -R raw ANSI, -F quit if one screen, -X don't clear on exit
  const less = spawn("less", ["-RFX"], { stdio: ["pipe", "inherit", "inherit"] });
  less.stdin.write(out);
  less.stdin.end();
  less.on("exit", (code) => process.exit(code ?? 0));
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
    `mdcat — render markdown using pi's renderer\n\n` +
      `Usage: mdcat [options] [file ...]\n` +
      `       cat file.md | mdcat [options]\n\n` +
      `Options:\n` +
      `  -t, --theme <name>   dark | light (default: auto-detect)\n` +
      `  -w, --width <n>      render width in columns (default: terminal width)\n` +
      `  -p, --pad <n>        left/right padding (default: 0)\n` +
      `      --no-pager       write straight to stdout, don't page with less\n` +
      `  -h, --help           show this help\n`,
  );
}
