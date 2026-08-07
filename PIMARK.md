## What's in `/root/git/pi/pimark/`

| File | Purpose |
|---|---|
| `pimark.mjs` | ~108 lines of glue — the whole viewer |
| `package.json` | deps: `@earendil-works/pi-tui` + `@earendil-works/pi-coding-agent` |
| `sample.md` | exercises tables, fenced code, blockquotes, lists, links |
| `README.md` | documents the coupling + the hardening path |

## How it reuses pi

- **`Markdown` from `@earendil-works/pi-tui`** (public export) — the renderer that owns pi's structure: box-drawing tables, ` ```lang ` fenced-code borders, `│ ` blockquote borders, ANSI-aware wrapping, list continuation indentation, OSC 8 hyperlinks.
- **pi-coding-agent's theme module** — `getMarkdownTheme()` + the syntax highlighter are already wired together there, so one import gives byte-identical colors *and* code highlighting. It reaches this via a `file://` URL (worked around the `exports` restriction) — this is the one prototype coupling, documented in the README with the ~400-line copy path to drop the `pi-coding-agent` dep entirely.

## Two bugs I hit and fixed

1. **Off-by-one in URL resolution** — `new URL("../", main)` (not `../../`) lands on the package root, because URL resolution drops the filename first.
2. **chalk dropped bold/italic when piped** — pi's heading/code *colors* are manual ANSI (always on), but bold/italic/strikethrough go through chalk, which auto-disables off-TTY. Set `FORCE_COLOR=3` before the dynamic imports so output is consistent whether paging through `less` or piping.

## Usage

```sh
cd /root/git/pi/pimark && npm install
node pimark.mjs sample.md                       # paged through less (TTY)
node pimark.mjs --theme light --pad 1 sample.md # match pi's padding
cat README.md | node pimark.mjs --no-pager      # stdin, straight to stdout
```

Options: `-t/--theme`, `-w/--width`, `-p/--pad`, `--no-pager`, `-h`.

## Verdict from the prototype

Option 3 is confirmed viable and cheap. You get **exact** pi fidelity because you're using the literal same renderer — not a port. The entire "app" is ~100 lines; the only real work to make it production-clean is the documented ~400-line extraction (copy the theme data + `Theme` class + `getMarkdownTheme` + highlight helpers) so the sole runtime dep is the public `@earendil-works/pi-tui`. That, or contribute `pi md` upstream and skip a separate binary.

Try it against a few of your own files — if the output matches your taste, the next step is either the extraction or the upstream PR.
