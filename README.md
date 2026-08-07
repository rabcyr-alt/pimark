# pimark

Render markdown in the terminal using **pi's exact renderer** — same `Markdown`
component, same theme function, same syntax highlighter — not a reimplementation.

## Why

`glow` is fine but its output doesn't match what I like about how `pi` shows
markdown. This prototype proves that pi's look can be reused directly for a
standalone viewer, which is option 3 from the evaluation: **extract the viewer
into its own app** by reusing `@earendil-works/pi-tui`'s public `Markdown`
export rather than reimplementing it.

## What it reuses

| Piece | Source | How pimark uses it |
| ----- | ------ | ----------------- |
| Renderer (tables, fences, quotes, wrapping, links) | `@earendil-works/pi-tui` → `Markdown` | **runtime import** (public export) |
| Markdown color theme (`getMarkdownTheme`) + syntax highlighting | extracted from `pi-coding-agent` 0.83.0 into `theme.mjs` / `highlight.mjs` | **local snapshot** (no runtime dep on pi-coding-agent) |

The theme + highlight code was copied verbatim from pi-coding-agent 0.83.0
(minus typebox schema validation and global state — pure overhead for a
viewer). This gives byte-identical colors and code highlighting without
importing `pi-coding-agent` at runtime.

Runtime deps: `@earendil-works/pi-tui` (public), `highlight.js`, `chalk`.
`typebox` is gone. Startup dropped from ~1.6s to ~0.8s.

## Keeping it in sync with pi

Because the theme/highlight code is a frozen snapshot, pi improvements to it
don't arrive automatically. `COUPLING.md` documents the exact contract:
which symbols pimark depends on, what was dropped vs. the original, the
theme-callback shape the renderer expects, and a step-by-step upgrade
procedure (bump pi-tui; diff the local snapshots against pi-coding-agent
source; re-apply the documented drops). A startup canary asserts the theme
object has all 15 fields the renderer reads, turning drift into a fast loud
error.

## Usage

```sh
npm install
node pimark.mjs sample.md
node pimark.mjs --theme light --pad 1 sample.md
cat README.md | node pimark.mjs --no-pager
```

Options:

- `-t, --theme <dark|light>` — override auto-detection
- `-w, --width <n>` — render width (default: terminal width)
- `-p, --pad <n>` — left/right padding (default: 0; pi uses 1)
- `--no-pager` — write to stdout instead of paging with `less`

## Known limitations

- The theme/highlight code is a frozen snapshot of pi-coding-agent 0.83.0.
  Re-syncing it is manual but mechanical — see `COUPLING.md` §7 for the diff
  procedure and the startup canary that catches drift.
- No remote fetching / image rendering (pi-tui supports kitty images, but this
  viewer doesn't wire them up beyond what `Markdown` already does).

## License & provenance

pimark is MIT licensed — see [LICENSE](LICENSE).

The following files are **derived from** [`pi-coding-agent`](https://github.com/earendil-works/pi)
(MIT, Copyright (c) Mario Zechner), copied from version 0.83.0 and modified
(typebox schema validation and global theme state dropped — see
`COUPLING.md` §3). The upstream MIT copyright and permission notice are
retained for this code:

| File | pi-coding-agent source (0.83.0) |
| ---- | ------------------------------- |
| `theme.mjs` | `dist/modes/interactive/theme/theme.js` (color utilities, `Theme`, `createTheme`, `buildCliHighlightTheme`, `getMarkdownTheme`, `getDefaultTheme`) |
| `highlight.mjs` | `dist/utils/syntax-highlight.js` + `dist/utils/html.js` (`decodeHtmlEntityAt`) |
| `theme-dark.json` | `dist/modes/interactive/theme/dark.json` |
| `theme-light.json` | `dist/modes/interactive/theme/light.json` |

Runtime dependencies (not copied — imported as packages, under their own
licenses):

| Dependency | License |
| ---------- | ------- |
| `@earendil-works/pi-tui` | MIT (Mario Zechner) |
| `highlight.js` | BSD-3-Clause |
| `chalk` | MIT |
