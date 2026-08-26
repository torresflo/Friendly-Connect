# Friendly Connect

A local app for hosting a game of *Friendly Connect* — all four rounds, plus an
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
| **Missing Vowels** | Vowels removed, letters regrouped. Buzz in: +1 correct, −1 wrong — and the clue passes straight to the other team, who answer with no buzz of their own. 90s for the round, on one clock that never stops. |

Clock lengths are adjustable on the setup screen.

If the scores are level after Missing Vowels the match does not end: one spare
Missing Vowels clue, with a category of its own, goes up and is played until a
team takes it. There is no clock on it and a miss costs nothing — the clue is
simply handed to the other team, and if they miss it too it reopens to both.
A correct answer is worth a point, which is all it takes to separate them.

### Keyboard

| Key | Does |
| --- | --- |
| `Space` | Reveal the next clue / put the wall up / advance |
| `1`–`6` | Pick a hieroglyph |
| `C` / `X` | Correct / wrong |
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
override the spacing per clue if the automatic one gives too much away. Four
categories of four are the minimum; add as many more as you like and the round
plays through them until the clock runs out. The tiebreak clue is written in the
same section — one clue with a category of its own, and the editor will not call
a game playable without it.

## Artwork and sound

Drop your own files into `public/assets/` — see the READMEs in
[`glyphs/`](public/assets/glyphs/) and [`audio/`](public/assets/audio/) for the
exact filenames. Both are optional: without them the app runs silently and
shows hieroglyph names instead of images.

## Playing with phones

Optional. Each team can buzz in from their own phone, and play the Connecting
Wall on it directly. Nothing about hosting changes if you skip this — with no
phones connected the app makes no network calls at all.

```bash
npm run dev:phones     # serves on your LAN over https
```

On the setup screen, press **Connect team devices**. Each team gets its own QR
code; scanning it claims that team, and re-scanning from a different phone
moves the team over. The room code is shown underneath for anyone whose camera
will not cooperate.

During a match a phone shows a buzzer, except on the wall, where the team whose
wall it is gets the tiles and the other team gets a spectator screen. The host
screen keeps working exactly as before — the phones are an extra way in, never
the only one, and the host still marks every answer.

**The first run installs a certificate.** `dev:phones` uses https because the
browser API that stops a phone dimming mid-question only works on a secure
page. Setting that up creates a local certificate authority, which on Windows
raises a UAC prompt the first time — accept it once and it is done. Phones may
still show a "not private" warning on first connect; tap through it.

Two things worth knowing:

- Both the host and the phones must be on the **same network**. If the QR
  points somewhere unreachable — a VPN or a virtual adapter — use the
  *Different network?* picker under the codes.
- Wake Lock needs iOS 16.4+ and is refused in Low Power Mode. The buzzer still
  works; the screen just dims as usual.

## Development

```bash
npm test         # the rules engine, the companion protocol, plus UI smoke tests
npm run typecheck
npm run build    # static output in dist/
npm run preview
npm run dev:phones   # LAN + https, for team devices
```

`node scripts/build-sample.mjs` regenerates the bundled sample game.
