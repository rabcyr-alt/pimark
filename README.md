# mdcat (prototype)

Render markdown in the terminal using **pi's exact renderer** — same `Markdown`
component, same theme function, same syntax highlighter — not a reimplementation.

## Why

`glow` is fine but its output doesn't match what I like about how `pi` shows
markdown. This prototype proves that pi's look can be reused directly for a
standalone viewer, which is option 3 from the evaluation: **extract the viewer
into its own app** by reusing `@earendil-works/pi-tui`'s public `Markdown`
export rather than reimplementing it.

## What it reuses

| Piece | Source | Surface |
| ----- | ------ | ------- |
| Renderer (tables, fences, quotes, wrapping, links) | `@earendil-works/pi-tui` → `Markdown` | **public export** |
| Markdown color theme (`getMarkdownTheme`) + syntax highlighting | `@earendil-works/pi-coding-agent` → `dist/modes/interactive/theme/theme.js` | **internal path** |

Because `getMarkdownTheme()` and the highlighter are already wired together
inside pi-coding-agent's theme module, importing that one module gives
byte-identical colors *and* code highlighting for free.

## The prototype coupling (and how to remove it)

`pi-coding-agent`'s `package.json` `exports` field only exposes `.` and
`./rpc-entry`, so `@earendil-works/pi-coding-agent/dist/...` subpath imports are
blocked. `mdcat.mjs` works around this by resolving the installed package root
from its main entry and importing the theme module via a `file://` URL.

This is fine for a prototype but is reaching into internals. To make it a real
standalone tool, drop the `pi-coding-agent` dependency by copying ~400 lines
into this repo:

- `dark.json` / `light.json` (color data)
- the `Theme` class + loader (`fgAnsi`, `hexToRgb`, `hexTo256`,
  `resolveVarRefs`, `resolveThemeColors`, `createTheme`) — ~120 lines
- `getMarkdownTheme` — ~40 lines
- `buildCliHighlightTheme` + `renderHighlightedHtml` + helpers — ~100 lines

Then the only runtime deps are `@earendil-works/pi-tui` (public) and
`highlight.js`. Alternatively, contribute a `pi md` subcommand upstream and skip
a separate binary entirely.

## Usage

```sh
npm install
node mdcat.mjs sample.md
node mdcat.mjs --theme light --pad 1 sample.md
cat README.md | node mdcat.mjs --no-pager
```

Options:

- `-t, --theme <dark|light>` — override auto-detection
- `-w, --width <n>` — render width (default: terminal width)
- `-p, --pad <n>` — left/right padding (default: 0; pi uses 1)
- `--no-pager` — write to stdout instead of paging with `less`

## Known limitations

- Reads from pi-coding-agent internals (see above) — a pi-tui bump that changes
  `getMarkdownTheme` or the theme-callback shape will require a small fix.
- No remote fetching / image rendering (pi-tui supports kitty images, but this
  viewer doesn't wire them up beyond what `Markdown` already does).
