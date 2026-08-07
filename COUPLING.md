# pimark ↔ pi coupling contract

This documents exactly how pimark depends on pi, so that a future pi release
can be compared against it point-by-point to decide whether pimark needs
updating (and how). It is the reference for the "is it safe to bump pi?" and
"did pi's theme code change?" questions.

---

## 1. Two layers, one runtime, one snapshot

pimark reuses pi in two ways with very different stability profiles.

| Layer | Source | How pimark uses it | Stability |
| ----- | ------ | ----------------- | --------- |
| Renderer | `@earendil-works/pi-tui` → `Markdown` | **runtime import** (public named export) | Public API. Signature changes are real (detectable) breaking changes. |
| Theme + syntax highlighting | `@earendil-works/pi-coding-agent`'s `dist/modes/interactive/theme/theme.js` + `dist/utils/syntax-highlight.js` + `dist/utils/html.js` | **local snapshot** copied into `theme.mjs` / `highlight.mjs` | Frozen copy. Must be re-synced manually when pi changes them. |

The renderer is a normal dependency. The theme layer is a **snapshot**: the
relevant pi source was copied verbatim (minus typebox validation and global
state — see §3) so pimark does **not** import `pi-coding-agent` at runtime at
all. The trade-off is that pi improvements to that code don't arrive
automatically; you diff and re-copy (§7).

---

## 2. The runtime surface: `Markdown` from pi-tui

**Location:** `@earendil-works/pi-tui` → `dist/components/markdown.js`
(re-exported from the package entry `dist/index.js`).

```ts
class Markdown {
  constructor(
    text: string,
    paddingX: number,        // left/right padding
    paddingY: number,        // top/bottom blank lines
    theme: MarkdownTheme,    // the callback object (see §4)
    defaultTextStyle?: { color?, bold?, italic?, strikethrough?, underline?, bgColor? },
    options?: { preserveBackslashEscapes?, preserveOrderedListMarkers? },
  )
  render(width: number): string[]   // pure; cached by (text, width)
  setText(text: string): void
  invalidate(): void
}
```

pimark calls: `new Markdown(text, pad, 0, mdTheme)` then `.render(width)`.
`defaultTextStyle` and `options` are omitted (defaults: undefined/{}), so body
text is unstyled and only inline tokens + block elements get theme callbacks.
`render(width)` is a pure function of `text` and `width` — no TUI event loop —
which is what makes a standalone viewer possible.

pimark also imports `getCapabilities` from pi-tui (public export) for truecolor
detection inside `createTheme`.

---

## 3. The snapshot: extracted theme + highlight code

These local files are verbatim excerpts of pi-coding-agent 0.83.0 source. They
are NOT a runtime dependency on `pi-coding-agent`.

| pimark file | Copied from (pi-coding-agent 0.83.0) | What it contains |
| ---------- | ------------------------------------ | ---------------- |
| `theme.mjs` | `dist/modes/interactive/theme/theme.js` | color utilities (`hexToRgb`, `rgbTo256`, `hexTo256`, `fgAnsi`, `bgAnsi`, `ansi256ToHex`), var resolution (`resolveVarRefs`, `resolveThemeColors`, `withThemeColorFallbacks`), `Theme` class, `createTheme`, `buildCliHighlightTheme`, `getMarkdownTheme`, `getDefaultTheme` + `detectTerminalBackgroundFromEnv` |
| `highlight.mjs` | `dist/utils/syntax-highlight.js` + `decodeHtmlEntityAt` from `dist/utils/html.js` | `highlight`, `supportsLanguage`, `renderHighlightedHtml` + scope/formatter helpers + HTML-entity decoding |
| `theme-dark.json` | `dist/modes/interactive/theme/dark.json` | builtin dark theme (copied unchanged) |
| `theme-light.json` | `dist/modes/interactive/theme/light.json` | builtin light theme (copied unchanged) |

**Deliberately dropped vs. the original** (to remove the slow `typebox` dep
and global state):

- **typebox schema validation** (`ThemeJsonSchema`, `validateThemeJson`,
  `parseThemeJson`'s error reporting). The bundled JSON files are known-good;
  pimark trusts them. ~90 lines + the entire `typebox`/`typebox/compile`
  dependency gone.
- **global theme Proxy + watcher** (`theme` Proxy, `initTheme`, `setTheme`,
  `setThemeInstance`, `globalThis` symbol, fs-watch). `getMarkdownTheme`
  was changed to take a `Theme` instance as a parameter instead of reading a
  global. No behavior change in output.
- **thinking-border / bash-mode accessors** on `Theme` (unused by the
  renderer).
- **HTML export helpers** (`getResolvedThemeColors`, `getThemeExportColors`,
  `getThemeForRgbColor`) — only `ansi256ToHex` + luminance were kept, and only
  because `getDefaultTheme` needs them for COLORFGBG detection.

Everything the `Markdown` renderer touches is kept verbatim.

---

## 4. The theme object contract (the real de-facto API)

`Markdown` calls exactly these fields on the `theme` object. `getMarkdownTheme`
provides 15 of them; `codeBlockIndent` defaults to `"  "` via `??` in the
renderer. This shape is not a declared TypeScript type pimark can import — it is
the de-facto contract between pi-tui and pi-coding-agent.

| Field | Signature | Provided? | Notes |
| ----- | --------- | :---: | ----- |
| `heading` | `(text) => string` | ✓ | |
| `link` | `(text) => string` | ✓ | |
| `linkUrl` | `(text) => string` | ✓ | |
| `code` | `(text) => string` | ✓ | inline code |
| `codeBlock` | `(text) => string` | ✓ | |
| `codeBlockBorder` | `(text) => string` | ✓ | the ` ```lang ` lines |
| `quote` | `(text) => string` | ✓ | |
| `quoteBorder` | `(text) => string` | ✓ | the `│ ` prefix |
| `hr` | `(text) => string` | ✓ | |
| `listBullet` | `(text) => string` | ✓ | |
| `bold` | `(text) => string` | ✓ | via chalk |
| `italic` | `(text) => string` | ✓ | via chalk |
| `underline` | `(text) => string` | ✓ | via chalk |
| `strikethrough` | `(text) => string` | ✓ | via chalk |
| `highlightCode` | `(code, lang?) => string[]` | ✓ | one string per line |
| `codeBlockIndent` | `string` | ✗ | optional; renderer defaults to `"  "` |

**How pimark would break here:**
- A new `this.theme.X` field the renderer starts reading but `getMarkdownTheme`
  doesn't provide → throws or mis-renders.
- `getMarkdownTheme` dropping/renaming a field the renderer still reads → same.
- Additive changes (new optional field, new `options` flag) are safe.

The **canary** in `pimark.mjs` (§7) checks the 15 required fields at startup.

---

## 5. Coupling inventory (the upgrade checklist)

Every pi symbol/path pimark depends on. On a pi upgrade, walk this table.

### Runtime dependencies (npm packages)

| # | What | Package | Pub/Int | Defined at | Breaks how | Detect |
| - | ---- | ------- | :---: | ---------- | ---------- | ------ |
| 1 | `Markdown` export | pi-tui | Pub | `dist/index.js` → `dist/components/markdown.js` | import fails | grep `export { Markdown }` in pi-tui entry |
| 2 | `Markdown` ctor: `(text, paddingX, paddingY, theme, defaultTextStyle?, options?)` | pi-tui | Pub | `dist/components/markdown.js` | wrong padding/style | grep `constructor(` |
| 3 | `Markdown.render(width): string[]` | pi-tui | Pub | same | output shape change | grep `render(width)` |
| 4 | theme fields read by renderer (16, see §4) | pi-tui | Pub(de-facto) | `grep "this.theme\."` in markdown.js | throw or mis-render | re-run that grep, diff vs §4 |
| 5 | `getCapabilities` export | pi-tui | Pub | `dist/index.js` → `dist/terminal-image.js` | truecolor detection breaks (caught → 256color) | grep `getCapabilities` in pi-tui entry |
| 6 | `marked` (transitive via pi-tui) | (pi-tui dep) | — | pi-tui deps | parse behavior change | diff pi-tui `package.json` |
| 7 | `highlight.js` (direct pimark dep) | npm | — | `highlight.mjs` | syntax colors change/absent | — |
| 8 | `chalk` (direct pimark dep) | npm | — | `theme.mjs` | decorations vanish | — |

### Snapshot dependencies (local copies of pi-coding-agent source)

For these, "upgrade" means: diff the local file against the current pi source
and re-apply the documented drops (§3).

| # | pimark file | pi-coding-agent source path | What to diff | Detect drift |
| - | ---------- | --------------------------- | ------------ | ------------ |
| 9 | `theme.mjs` | `dist/modes/interactive/theme/theme.js` | color utils, `Theme`, `createTheme`, `buildCliHighlightTheme`, `getMarkdownTheme`, `getDefaultTheme`/`detectTerminalBackgroundFromEnv` | `diff` local vs pi source (see §7) |
| 10 | `highlight.mjs` | `dist/utils/syntax-highlight.js` + `dist/utils/html.js` (`decodeHtmlEntityAt`) | `highlight`, `supportsLanguage`, `renderHighlightedHtml` + helpers | `diff` |
| 11 | `theme-dark.json` | `dist/modes/interactive/theme/dark.json` | color values | `diff` |
| 12 | `theme-light.json` | `dist/modes/interactive/theme/light.json` | color values | `diff` |

The snapshot is taken from pi-coding-agent **0.83.0**. Record the version here
when re-syncing: ________

---

## 6. Load-time reality

Measured on this machine, `node pimark.mjs --no-pager sample.md`:

**Before extraction (imported pi-coding-agent's theme module):**
```
full run                        1.61 s
  pi-tui Markdown import         0.19 s
  pi-coding-agent theme import   1.31 s   ← typebox + highlight.js + chalk + fs-watch
```

**After extraction (local snapshots, no pi-coding-agent):**
```
full run (end-to-end)      ~0.80 s   (≈ halved)
  pi-tui Markdown import    0.20 s
  theme.mjs import+build    0.24 s   (of which highlight.js ≈ 0.26 s when loaded)
  createTheme + getMarkdownTheme  0.02 s
```

Import-cost breakdown of the new theme.mjs:
```
highlight.js alone          0.26 s   ← now the single biggest cost
theme.mjs (minus hljs)      0.20 s   (chalk, pi-tui getCapabilities, color utils)
```

`typebox` is gone entirely. The remaining costs are highlight.js (262ms),
pi-tui+marked (197ms), and theme.mjs/chalk (203ms). highlight.js was the
dominant cost, so it is now **lazy-loaded**: pimark preloads it via
`preloadHighlight()` only when the document contains a fenced code block, so
plain-text documents skip its ~260ms entirely. (The pi-tui renderer's
`highlightCode` callback is synchronous, so the module must be loaded before
`render()` runs rather than on demand inside the callback; a null-guard falls
back to plain coloring if preload didn't happen.) `node_modules` went from 18
packages to 5.

Current end-to-end startup:
```
doc with no code blocks   ~0.47 s   (highlight.js skipped)
doc with code blocks      ~0.80 s   (highlight.js loaded)
```

---

## 7. How to check a pi upgrade (procedure)

There are now two things to bump: `@earendil-works/pi-tui` (runtime) and the
snapshot of pi-coding-agent source (manual diff).

### A. Bump pi-tui (runtime dep)

1. `npm install @earendil-works/pi-tui@latest`.
2. Run the canary + eyeball: `node pimark.mjs sample.md`.
3. Walk §5 rows 1–6. Cheap automated checks:
   - `grep "this\.theme\." node_modules/@earendil-works/pi-tui/dist/components/markdown.js | sort -u` — diff against §4's 16 fields.
   - `grep -E "export.*(Markdown|getCapabilities)" node_modules/@earendil-works/pi-tui/dist/index.js`
   - diff pi-tui `package.json` `dependencies` (did `marked` change?).

### B. Re-sync the snapshot (compare against pi-coding-agent source)

1. `npm view @earendil-works/pi-coding-agent version` — is it still 0.83.0?
   If yes, nothing to do. If newer, install it somewhere and diff:
   ```sh
   PI=.../path/to/pi-coding-agent   # node_modules or a temp install
   diff <(sed -n '/^function hexToRgb/,/^export function getDefaultTheme/p' $PI/dist/modes/interactive/theme/theme.js) theme.mjs
   diff $PI/dist/utils/syntax-highlight.js <(sed '/^import.*decodeHtmlEntityAt/d' highlight.mjs)
   diff $PI/dist/modes/interactive/theme/dark.json theme-dark.json
   diff $PI/dist/modes/interactive/theme/light.json theme-light.json
   ```
   (The `sed` strips reflect pimark's deliberate drops — see §3. Expect the
   diffs to show: no typebox, no global Proxy, `getMarkdownTheme(theme)`
   takes a parameter. Those are intentional.)
2. If pi changed color utilities, `Theme`, `createTheme`, `buildCliHighlightTheme`,
   `getMarkdownTheme`, or `detectTerminalBackgroundFromEnv` — copy the new
   versions and re-apply the §3 drops.
3. If pi changed the theme JSON color keys (e.g. renamed `mdHeading`), update
   `theme-dark.json`/`theme-light.json` AND check §4 still matches.
4. Update the version record in §5 ("taken from 0.83.0").

### C. Canary (already in pimark.mjs)

At startup, after `getMarkdownTheme(theme)`, pimark asserts the returned object
has all 15 required callbacks:
```js
const REQUIRED = ["heading","link","linkUrl","code","codeBlock","codeBlockBorder",
  "quote","quoteBorder","hr","listBullet","bold","italic","underline",
  "strikethrough","highlightCode"];
const missing = REQUIRED.filter((k) => typeof mdTheme[k] !== "function");
if (missing.length) {
  console.error(`pimark: theme missing fields: ${missing.join(", ")} — see COUPLING.md §4`);
  process.exit(3);
}
```
This catches the most common drift (snapshot out of sync with pi-tui's
renderer) immediately instead of producing garbled output. It does NOT catch
color-value changes in the JSON — those need the §7B diff.
