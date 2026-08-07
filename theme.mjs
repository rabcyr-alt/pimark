// Theme + markdown color wiring — extracted from pi-coding-agent's
// dist/modes/interactive/theme/theme.js.
//
// Dropped vs. the original:
//   - typebox schema validation (pure overhead for a viewer; the bundled
//     theme-dark.json / theme-light.json are known-good)
//   - the global theme Proxy + watcher machinery (pimark passes the Theme
//     instance explicitly to getMarkdownTheme instead)
//   - thinking-border / bash-mode color accessors (unused by the renderer)
//
// Kept verbatim: every color utility, the Theme class methods the renderer
// touches, buildCliHighlightTheme, and the COLORFGBG-based background
// detection used by getDefaultTheme().
//
// Source: @earendil-works/pi-coding-agent 0.83.0

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { getCapabilities } from "@earendil-works/pi-tui";
import chalk from "chalk";

// highlight.js (~260ms to import) is loaded lazily. pimark calls
// preloadHighlight() before render() ONLY when the document contains a
// fenced code block, so documents with no code skip the cost entirely.
// getMarkdownTheme() captures the loaded module in a closure; its
// highlightCode callback runs synchronously inside pi-tui's sync render().
let highlightMod = null;

export async function preloadHighlight() {
  if (!highlightMod) highlightMod = await import("./highlight.mjs");
  return highlightMod;
}

const __dirname = dirname(fileURLToPath(import.meta.url));

// ============================================================================
// Color Utilities
// ============================================================================
function hexToRgb(hex) {
  const cleaned = hex.replace("#", "");
  if (cleaned.length !== 6) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const r = parseInt(cleaned.substring(0, 2), 16);
  const g = parseInt(cleaned.substring(2, 4), 16);
  const b = parseInt(cleaned.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return { r, g, b };
}

const CUBE_VALUES = [0, 95, 135, 175, 215, 255];
const GRAY_VALUES = Array.from({ length: 24 }, (_, i) => 8 + i * 10);

function findClosestCubeIndex(value) {
  let minDist = Infinity;
  let minIdx = 0;
  for (let i = 0; i < CUBE_VALUES.length; i++) {
    const dist = Math.abs(value - CUBE_VALUES[i]);
    if (dist < minDist) {
      minDist = dist;
      minIdx = i;
    }
  }
  return minIdx;
}

function findClosestGrayIndex(gray) {
  let minDist = Infinity;
  let minIdx = 0;
  for (let i = 0; i < GRAY_VALUES.length; i++) {
    const dist = Math.abs(gray - GRAY_VALUES[i]);
    if (dist < minDist) {
      minDist = dist;
      minIdx = i;
    }
  }
  return minIdx;
}

function colorDistance(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
}

function rgbTo256(r, g, b) {
  const rIdx = findClosestCubeIndex(r);
  const gIdx = findClosestCubeIndex(g);
  const bIdx = findClosestCubeIndex(b);
  const cubeR = CUBE_VALUES[rIdx];
  const cubeG = CUBE_VALUES[gIdx];
  const cubeB = CUBE_VALUES[bIdx];
  const cubeIndex = 16 + 36 * rIdx + 6 * gIdx + bIdx;
  const cubeDist = colorDistance(r, g, b, cubeR, cubeG, cubeB);
  const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  const grayIdx = findClosestGrayIndex(gray);
  const grayValue = GRAY_VALUES[grayIdx];
  const grayIndex = 232 + grayIdx;
  const grayDist = colorDistance(r, g, b, grayValue, grayValue, grayValue);
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const spread = maxC - minC;
  if (spread < 10 && grayDist < cubeDist) {
    return grayIndex;
  }
  return cubeIndex;
}

function hexTo256(hex) {
  const { r, g, b } = hexToRgb(hex);
  return rgbTo256(r, g, b);
}

function fgAnsi(color, mode) {
  if (color === "") return "\x1b[39m";
  if (typeof color === "number") return `\x1b[38;5;${color}m`;
  if (color.startsWith("#")) {
    if (mode === "truecolor") {
      const { r, g, b } = hexToRgb(color);
      return `\x1b[38;2;${r};${g};${b}m`;
    }
    return `\x1b[38;5;${hexTo256(color)}m`;
  }
  throw new Error(`Invalid color value: ${color}`);
}

function bgAnsi(color, mode) {
  if (color === "") return "\x1b[49m";
  if (typeof color === "number") return `\x1b[48;5;${color}m`;
  if (color.startsWith("#")) {
    if (mode === "truecolor") {
      const { r, g, b } = hexToRgb(color);
      return `\x1b[48;2;${r};${g};${b}m`;
    }
    return `\x1b[48;5;${hexTo256(color)}m`;
  }
  throw new Error(`Invalid color value: ${color}`);
}

// --- 256->hex (only for COLORFGBG luminance detection) -------------------
function ansi256ToHex(index) {
  const basicColors = [
    "#000000", "#800000", "#008000", "#808000", "#000080", "#800080",
    "#008080", "#c0c0c0", "#808080", "#ff0000", "#00ff00", "#ffff00",
    "#0000ff", "#ff00ff", "#00ffff", "#ffffff",
  ];
  if (index < 16) return basicColors[index];
  if (index < 232) {
    const cubeIndex = index - 16;
    const r = Math.floor(cubeIndex / 36);
    const g = Math.floor((cubeIndex % 36) / 6);
    const b = cubeIndex % 6;
    const toHex = (n) => (n === 0 ? 0 : 55 + n * 40).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
  const gray = 8 + (index - 232) * 10;
  const grayHex = gray.toString(16).padStart(2, "0");
  return `#${grayHex}${grayHex}${grayHex}`;
}

// --- Variable reference resolution ---------------------------------------
function resolveVarRefs(value, vars, visited = new Set()) {
  if (typeof value === "number" || value === "" || value.startsWith("#")) {
    return value;
  }
  if (visited.has(value)) {
    throw new Error(`Circular variable reference detected: ${value}`);
  }
  if (!(value in vars)) {
    throw new Error(`Variable reference not found: ${value}`);
  }
  visited.add(value);
  return resolveVarRefs(vars[value], vars, visited);
}

function resolveThemeColors(colors, vars = {}) {
  const resolved = {};
  for (const [key, value] of Object.entries(colors)) {
    resolved[key] = resolveVarRefs(value, vars);
  }
  return resolved;
}

function withThemeColorFallbacks(colors) {
  return { ...colors, thinkingMax: colors.thinkingMax ?? colors.thinkingXhigh };
}

// ============================================================================
// Theme Class
// ============================================================================
export class Theme {
  name;
  sourcePath;
  mode;
  fgColors;
  bgColors;
  constructor(fgColors, bgColors, mode, options = {}) {
    this.name = options.name;
    this.sourcePath = options.sourcePath;
    this.mode = mode;
    this.fgColors = new Map();
    const colors = { ...fgColors, thinkingMax: fgColors.thinkingMax ?? fgColors.thinkingXhigh };
    for (const [key, value] of Object.entries(colors)) {
      this.fgColors.set(key, fgAnsi(value, mode));
    }
    this.bgColors = new Map();
    const backgrounds = {
      ...bgColors,
      scrollbarThumb: bgColors.scrollbarThumb ?? bgColors.selectedBg,
    };
    for (const [key, value] of Object.entries(backgrounds)) {
      this.bgColors.set(key, bgAnsi(value, mode));
    }
  }
  fg(color, text) {
    const ansi = this.fgColors.get(color);
    if (!ansi) throw new Error(`Unknown theme color: ${color}`);
    return `${ansi}${text}\x1b[39m`;
  }
  bg(color, text) {
    const ansi = this.bgColors.get(color);
    if (!ansi) throw new Error(`Unknown theme background color: ${color}`);
    return `${ansi}${text}\x1b[49m`;
  }
  bold(text) { return chalk.bold(text); }
  italic(text) { return chalk.italic(text); }
  underline(text) { return chalk.underline(text); }
  inverse(text) { return chalk.inverse(text); }
  strikethrough(text) { return chalk.strikethrough(text); }
}

// ============================================================================
// Theme Loading
// ============================================================================
const BUILTIN_FILES = {
  dark: "theme-dark.json",
  light: "theme-light.json",
};

function loadThemeJson(name) {
  const file = BUILTIN_FILES[name];
  if (!file) {
    throw new Error(`Unknown theme: ${name}`);
  }
  return JSON.parse(readFileSync(join(__dirname, file), "utf-8"));
}

export function createTheme(name, mode) {
  const themeJson = loadThemeJson(name);
  const colorMode = mode ?? (getCapabilities().trueColor ? "truecolor" : "256color");
  const resolvedColors = resolveThemeColors(
    withThemeColorFallbacks(themeJson.colors),
    themeJson.vars,
  );
  const fgColors = {};
  const bgColors = {};
  const bgColorKeys = new Set([
    "selectedBg", "userMessageBg", "customMessageBg",
    "toolPendingBg", "toolSuccessBg", "toolErrorBg",
  ]);
  for (const [key, value] of Object.entries(resolvedColors)) {
    if (bgColorKeys.has(key)) {
      bgColors[key] = value;
    } else {
      fgColors[key] = value;
    }
  }
  return new Theme(fgColors, bgColors, colorMode, { name: themeJson.name });
}

// ============================================================================
// Syntax highlight scope -> theme color (buildCliHighlightTheme)
// ============================================================================
function buildCliHighlightTheme(t) {
  return {
    keyword: (s) => t.fg("syntaxKeyword", s),
    built_in: (s) => t.fg("syntaxType", s),
    literal: (s) => t.fg("syntaxNumber", s),
    number: (s) => t.fg("syntaxNumber", s),
    regexp: (s) => t.fg("syntaxString", s),
    string: (s) => t.fg("syntaxString", s),
    comment: (s) => t.fg("syntaxComment", s),
    doctag: (s) => t.fg("syntaxComment", s),
    meta: (s) => t.fg("muted", s),
    function: (s) => t.fg("syntaxFunction", s),
    title: (s) => t.fg("syntaxFunction", s),
    class: (s) => t.fg("syntaxType", s),
    type: (s) => t.fg("syntaxType", s),
    tag: (s) => t.fg("syntaxPunctuation", s),
    name: (s) => t.fg("syntaxKeyword", s),
    attr: (s) => t.fg("syntaxVariable", s),
    variable: (s) => t.fg("syntaxVariable", s),
    params: (s) => t.fg("syntaxVariable", s),
    operator: (s) => t.fg("syntaxOperator", s),
    punctuation: (s) => t.fg("syntaxPunctuation", s),
    emphasis: (s) => t.italic(s),
    strong: (s) => t.bold(s),
    link: (s) => t.underline(s),
    addition: (s) => t.fg("toolDiffAdded", s),
    deletion: (s) => t.fg("toolDiffRemoved", s),
  };
}

// ============================================================================
// Markdown theme (getMarkdownTheme) — parameterized by a Theme instance
// ============================================================================
export function getMarkdownTheme(theme) {
  const cliHighlightTheme = buildCliHighlightTheme(theme);
  return {
    heading: (text) => theme.fg("mdHeading", text),
    link: (text) => theme.fg("mdLink", text),
    linkUrl: (text) => theme.fg("mdLinkUrl", text),
    code: (text) => theme.fg("mdCode", text),
    codeBlock: (text) => theme.fg("mdCodeBlock", text),
    codeBlockBorder: (text) => theme.fg("mdCodeBlockBorder", text),
    quote: (text) => theme.fg("mdQuote", text),
    quoteBorder: (text) => theme.fg("mdQuoteBorder", text),
    hr: (text) => theme.fg("mdHr", text),
    listBullet: (text) => theme.fg("mdListBullet", text),
    bold: (text) => theme.bold(text),
    italic: (text) => theme.italic(text),
    underline: (text) => theme.underline(text),
    strikethrough: (text) => chalk.strikethrough(text),
    highlightCode: (code, lang) => {
      // highlight.js is lazy-loaded; if it wasn't preloaded (no fenced code
      // block detected, or preload failed), fall back to plain coloring
      // instead of crashing. The sync renderer can't await a load here.
      if (!highlightMod) {
        return code.split("\n").map((line) => theme.fg("mdCodeBlock", line));
      }
      const { highlight, supportsLanguage } = highlightMod;
      const validLang = lang && supportsLanguage(lang) ? lang : undefined;
      if (!validLang) {
        return code.split("\n").map((line) => theme.fg("mdCodeBlock", line));
      }
      try {
        return highlight(code, {
          language: validLang,
          ignoreIllegals: true,
          theme: cliHighlightTheme,
        }).split("\n");
      } catch {
        return code.split("\n").map((line) => theme.fg("mdCodeBlock", line));
      }
    },
  };
}

// ============================================================================
// Terminal background detection (getDefaultTheme / detectTerminalBackgroundFromEnv)
// ============================================================================
function getColorFgBgBackgroundIndex(colorfgbg) {
  const parts = colorfgbg.split(";");
  for (let i = parts.length - 1; i >= 0; i--) {
    const bg = parseInt(parts[i].trim(), 10);
    if (Number.isInteger(bg) && bg >= 0 && bg <= 255) {
      return bg;
    }
  }
  return undefined;
}

function getRgbColorLuminance({ r, g, b }) {
  const toLinear = (channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getAnsiColorLuminance(index) {
  return getRgbColorLuminance(hexToRgb(ansi256ToHex(index)));
}

export function getDefaultTheme() {
  const colorfgbg = process.env.COLORFGBG || "";
  const bg = getColorFgBgBackgroundIndex(colorfgbg);
  if (bg !== undefined) {
    return getAnsiColorLuminance(bg) >= 0.5 ? "light" : "dark";
  }
  return "dark";
}
