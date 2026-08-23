# Only Connect

A local app for hosting a game of *Only Connect* — all four rounds, plus an
editor for writing your own.

```bash
npm install
npm run dev      # opens http://localhost:5173
```

A sample game is bundled, so you can play a full match straight away.

## How it works

One screen, driven by the host. You run the board with the mouse or keyboard;
the teams answer out loud and you press **Correct** or **Wrong**. There is no
server and no network — everything runs in the browser.

### The four rounds

| Round | Rules |
| --- | --- |
| **Connections** | Pick a hieroglyph, up to four clues, name the link. 5 / 3 / 2 / 1 points by how many clues you needed; a miss hands the opposition a bonus point. 40s. |
| **Sequences** | Three clues, name the fourth. 5 / 3 / 2 points. 40s. |
| **Connecting Wall** | Resolve sixteen clues into four groups, then name each connection. Wrong attempts are free until two groups are down, then you have three lives. A point per group, a point per connection, and two more for a perfect wall — 10 max. 2:30. |
| **Missing Vowels** | Vowels removed, letters regrouped. Buzz in: +1 correct, −1 wrong, and the other team gets a look. 90s for the round. |

Clock lengths are adjustable on the setup screen.

### Keyboard

| Key | Does |
| --- | --- |
| `Space` | Reveal the next clue / advance |
| `1`–`6` | Pick a hieroglyph |
| `C` / `X` | Correct / wrong |
| `T` | Start or pause the clock |
| `A` / `L` | Team A / Team B buzzer |
| `F` | Full screen |
| `H` | Hide the host bar for a clean projection |
| `M` | Mute |
| `Esc` | Back to the library |

## Writing a game

**New game** in the library opens the editor. The left rail shows each round
with a count of what is still missing; **Play** unlocks when everything is
green. Work is saved as you type.

A game is a single `.oc.json` file — **Export** to share it, **Import** to load
one. The format is defined in [`src/engine/schema.ts`](src/engine/schema.ts).

Missing Vowels clues are *derived* from the answers: type `SNAKES AND LADDERS`
and the board shows `SNK SNDL DDRS`. The editor previews it live, and you can
override the spacing per clue if the automatic one gives too much away.

## Artwork and sound

Drop your own files into `public/assets/` — see the READMEs in
[`glyphs/`](public/assets/glyphs/) and [`audio/`](public/assets/audio/) for the
exact filenames. Both are optional: without them the app runs silently and
shows hieroglyph names instead of images.

## Development

```bash
npm test         # 91 tests: the rules engine, plus UI smoke tests
npm run typecheck
npm run build    # static output in dist/
npm run preview
```

`node scripts/build-sample.mjs` regenerates the bundled sample game.

See [CLAUDE.md](CLAUDE.md) for how the code is organised.
