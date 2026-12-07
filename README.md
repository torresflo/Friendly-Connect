# Friendly Connect

A local app for hosting a game of *Only Connect* — all four rounds, plus an
editor for writing your own.

A sample game is bundled, so you can play a full match straight away.

## Installing on Windows

1. Download `Friendly-Connect-Setup-<version>.exe` from the
   [latest release](https://github.com/torresflo/Friendly-Connect/releases/latest)
   and run it.
2. Windows may say **"Windows protected your PC"**: the app is not signed by a
   paid certificate. Click **More info**, then **Run anyway**. This happens
   once.
3. Choose where to install it. On the last page, tick **Create a desktop
   shortcut** if you want one. No administrator rights are needed.

Then open **Friendly Connect** from the Start menu or the desktop. Everything
runs on your computer; closing the window closes the app.

- **Updates** download by themselves. When one is ready the library says so:
  restart then, or it installs the next time you close the app. A match is
  never interrupted.
- **The projector:** press *Open the player screen*. With a second display
  connected, it opens there in full screen.
- **Phones:** the first time you press *Connect team devices*, Windows Firewall
  asks whether Friendly Connect may use the network. Allow it on **private
  networks**, or phones will not be able to connect. Each phone then shows a
  "connection not private" warning once; tap through it (see
  [Playing with phones](#playing-with-phones)).
- **Your games** are kept by the app between updates. Use **Export** to keep a
  copy of a game, or to send it to someone.

To run it from source instead:

```bash
npm install
npm run dev      # opens http://localhost:5173
```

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
Missing Vowels clue, with a category of its own, goes up with no clock on it —
and the first buzz decides the match. Scored exactly as round 4 is: +1 and the
team that buzzed wins, −1 and the other team is a point clear and wins without
answering. There is no pass and no second buzz.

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

### The desktop app

The Windows app is [Electron](https://www.electronjs.org/) around the same
build: [`electron/main.mjs`](electron/main.mjs) starts
[`server/standalone.mjs`](server/standalone.mjs) — `dist/` and the companion
relay on `https://127.0.0.1:47823`, with a self-signed certificate made on
first run — and opens the host console on it.

```bash
npm run app      # build, then run the desktop app (its own library, "Friendly Connect (dev)")
npm run dist     # build the installer into release/
```

The port is fixed on purpose: the library is IndexedDB, which belongs to one
exact origin. The server listens only on this machine until *Connect team
devices* is pressed, so Windows Firewall only asks people who use phones.

### Releasing

1. Bump `version` in `package.json` and commit.
2. Tag and push: `git tag v1.2.0 && git push origin v1.2.0`.
3. [The release workflow](.github/workflows/release.yml) runs the tests,
   builds the installer and uploads it to a **draft** release.
4. Download the installer from the draft and try it. Then write the notes and
   press **Publish**: installed copies are offered the update from then on,
   never before.

The repository must be public for installed copies to see releases.
Music and glyph images are only in the installer if they are committed.
