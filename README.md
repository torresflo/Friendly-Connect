![GitHub license](https://img.shields.io/github/license/torresflo/Friendly-Connect.svg)
![GitHub release](https://img.shields.io/github/v/release/torresflo/Friendly-Connect.svg)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](http://makeapullrequest.com)
![GitHub contributors](https://img.shields.io/github/contributors/torresflo/Friendly-Connect.svg)
![GitHub issues](https://img.shields.io/github/issues/torresflo/Friendly-Connect.svg)

<p align="center">
  <h1 align="center">Friendly Connect</h1>

  <p align="center">
    A local app for hosting a game of <i>Only Connect</i>: all four rounds, plus an editor for writing your own
    <br/>
    Runs entirely on your computer, with optional buzzers on the teams' phones
    <br/>
    <a href="https://github.com/torresflo/Friendly-Connect/releases/latest">Download the latest release</a>
    ·
    <a href="https://github.com/torresflo/Friendly-Connect/issues">Report a bug or request a feature</a>
  </p>
</p>

## Table of Contents

* [Introduction](#introduction)
  * [Game rules](#game-rules)
* [Getting Started](#getting-started)
  * [Installing on Windows](#installing-on-windows)
  * [Running from source](#running-from-source)
* [Usage](#usage)
  * [Hosting a match](#hosting-a-match)
  * [Writing a game](#writing-a-game)
  * [Artwork and sound](#artwork-and-sound)
  * [Playing with phones](#playing-with-phones)
* [Development](#development)
  * [The desktop app](#the-desktop-app)
  * [Releasing](#releasing)
* [Contributing](#contributing)

## Introduction

**Friendly Connect** is an app that allows to create and play games of **Only Connect**, the famous TV quiz show of the BBC.
One host runs the board and animates. Two teams buzz on their phone and answer out loud.
There is no server and no network: everything runs in the browser.
The app is available in English and French.

> [!NOTE]
> This app has been mostly vibe coded for the purpose of playing games of **Only Connect** with friends.

![Player screen during a question](docs/screenshots/3.png)

### Game Rules

| Round | Rules |
| --- | --- |
| **Connections** | Pick a hieroglyph, up to four clues, name the link. 5 / 3 / 2 / 1 points by how many clues you needed; a miss hands the opposition a bonus point. 45s. |
| **Sequences** | Three clues, name the fourth. 5 / 3 / 2 points. 45s. |
| **Connecting Wall** | Resolve sixteen clues into four groups, then name each connection. Wrong attempts are free until two groups are down, then you have three lives. A point per group, a point per connection, and two more for a perfect wall: 10 max. 3:00. |
| **Missing Vowels** | Vowels removed, letters regrouped. Buzz in: +1 correct, −1 wrong, and the clue passes straight to the other team, who answer with no buzz of their own. 3:00 for the round, on one clock that never stops. |

Like in the TV show, questions in the first two rounds can be pictures or music instead of text.

Clock lengths are adjustable on the setup screen if needed.

If the scores are level after Missing Vowels the match does not end: one spare Missing Vowels clue, with a category of its own, goes up with no clock on it, and the first buzz decides the match.

## Getting Started

### Installing on Windows

1. Download `Friendly-Connect-Setup-<version>.exe` from the [latest release](https://github.com/torresflo/Friendly-Connect/releases/latest) and run it.
2. Choose where to install it. On the last page, tick **Create a desktop shortcut** if you want one. No administrator rights are needed.
3. Open **Friendly Connect** from the Start menu or the desktop. Everything runs on your computer; closing the window closes the app.

> [!TIP]
> Windows may say **"Windows protected your PC"**: the app is not signed by a paid certificate. Click **More info**, then **Run anyway**. This happens once.

- **Updates** download by themselves. When one is ready the library says so: restart then, or it installs the next time you close the app. A match is never interrupted.
- **Your games** are kept by the app between updates. Use **Export** to keep a copy of a game, or to send it to someone.

### Running from source

You need [Node.js](https://nodejs.org/) and npm. Clone the repo (`git clone https://github.com/torresflo/Friendly-Connect.git`), then:

```bash
npm install
npm run dev      # opens http://localhost:5173
```

Done! The library opens with a sample game ready to play.

## Usage

### Hosting a match

**The projector.** Press *Open the player screen*. With a second display connected, it opens there in full screen. The teams see the board on the projector, while the host console shows the answers and notes. On the setup screen, *Play a test sound* lets you check the speakers before starting.

| Player screen | Host console |
| --- | --- |
| ![Player screen: a team picks a hieroglyph](docs/screenshots/1.png) | ![Host console: the answer behind each hieroglyph](docs/screenshots/2.png) |

**Keyboard.** Everything on the board can be driven from the keyboard:

| Key | Does |
| --- | --- |
| `Space` | Reveal the next clue / put the wall up / advance |
| `1`–`6` | Pick a hieroglyph |
| `C` / `X` | Correct / wrong |
| `A` / `L` | Team A / Team B buzzer |
| `F` | Full screen |
| `H` | Hide the host bar for a clean projection |
| `T` | Pause / resume the clock, for emergencies |
| `M` | Mute |
| `Esc` | Back to the library |

### Writing a game

**Open the editor.** **New game** in the library opens the editor. The left rail shows each round with a count of what is still missing; **Play** unlocks when everything is green. Work is saved as you type.

![The game editor](docs/screenshots/4.png)

**Pictures and music.** In Connections and Sequences, each question can be *Text*, *Pictures* or *Music*. Media clues are embedded in the game file and can carry a caption (what the picture is, or the track), shown only with the answer.

**Copy and paste.** In the first three rounds, every question has small **Copy** and **Paste** buttons. The text is plain, so it can be written or edited in any text editor, and pasted into any of the three rounds: four clues, one per line, then the answer, then the notes, with a blank line between each. Indent a line to continue the clue above it. On picture and music questions, the clues are the captions. **Clear** next to them empties the whole question, pictures and music included.

**Share it.** A game is a single `.oc.json` file: **Export** to share it, **Import** to load one. The format is defined in [`src/engine/schema.ts`](src/engine/schema.ts).

**Organise them.** **New season** groups games into a season with numbered episodes: file a game with its *Season* menu, drag episodes into order, fold a season away. Search, filter (ready or draft, question language) and sort the library from the bar above the list. **Export season** saves a whole season as one `.ocs.json` file, which **Import** also takes. Games made before seasons existed simply start under *Unsorted*.

**Missing Vowels (and tiebreak).** Clues are *derived* from the answers: type `SNAKES AND LADDERS` and the board shows `SNK SNDL DDRS`. The editor previews it live, and you can override the spacing per clue if the automatic one gives too much away. Four categories of four are the minimum; add as many more as you like and the round plays through them until the clock runs out.

### Artwork and sound

Drop your own files into `public/assets/`; see the READMEs in [`glyphs/`](public/assets/glyphs/) and [`audio/`](public/assets/audio/) for the exact filenames.

> [!NOTE]
> Both are optional: without them the app runs silently and shows hieroglyph names instead of images.

### Playing with phones

Optional (but highly recommended). Each team can buzz in from their own phone, and play the Connecting Wall on it directly. Nothing about hosting changes if you skip this: with no phones connected the app makes no network calls at all.

**Start the server.** Done automatically in the desktop app.

From source, run:

```bash
npm run dev:phones     # serves on your LAN over https
```

**Connect the teams.** On the setup screen, press **Connect team devices**. Each team gets its own QR code; scanning it adds a phone to that team. The room code is shown underneath for anyone whose camera will not cooperate.

**Play.** During a match a phone shows a buzzer, except on the wall, where the team whose wall it is gets the tiles and the other team gets a spectator screen. The host screen keeps working exactly as before: the phones are an extra way in, never the only one, and the host still marks every answer.

> [!IMPORTANT]
> **In the desktop app**, the first time you press *Connect team devices*, Windows Firewall asks whether Friendly Connect may use the network. Allow it on **private networks**, or phones will not be able to connect.
>
> **From source**, the first run of `dev:phones` installs a certificate. It uses https because the browser API that stops a phone dimming mid-question only works on a secure page. Setting that up creates a local certificate authority, which on Windows raises a UAC prompt the first time: accept it once and it is done.
>
> Either way, each phone may show a "connection not private" warning on first connect; tap through it.

Two things worth knowing:
- Both the host and the phones must be on the **same network**. If the QR points somewhere unreachable (a VPN or a virtual adapter), use the *Different network?* picker under the codes.
- Wake Lock needs iOS 16.4+ and is refused in Low Power Mode. The buzzer still works; the screen just dims as usual.

## Development

```bash
npm test             # the rules engine, the companion protocol, plus UI smoke tests
npm run typecheck
npm run build        # static output in dist/
npm run preview
npm run dev:phones   # LAN + https, for team devices
```

`node scripts/build-sample.mjs` regenerates the bundled sample game.

### The desktop app

The Windows app is [Electron](https://www.electronjs.org/) around the same build: [`electron/main.mjs`](electron/main.mjs) starts [`server/standalone.mjs`](server/standalone.mjs) (`dist/` and the companion relay on `https://127.0.0.1:47823`, with a self-signed certificate made on first run) and opens the host console on it.

```bash
npm run app      # build, then run the desktop app (its own library, "Friendly Connect (dev)")
npm run dist     # build the installer into release/
```

> [!NOTE]
> The port is fixed on purpose: the library is IndexedDB, which belongs to one exact origin. The server listens only on this machine until *Connect team devices* is pressed, so Windows Firewall only asks people who use phones.

### Releasing

1. Bump `version` in `package.json` and commit.
2. Tag and push: `git tag v1.2.0 && git push origin v1.2.0`.
3. [A release workflow](.github/workflows/release.yml) runs the tests, builds the installer and uploads it to a **draft** release.
4. Download the installer from the draft and try it. Then write the notes and press **Publish**: installed copies are offered the update from then on, never before.

To rebuild an existing tag (a failed run, say), open **Actions → Release → Run workflow**, leave *Use workflow from* on `main` and type the tag (`v1.2.0`). It uploads into that tag's draft, and refuses a tag whose release is already published.

> [!IMPORTANT]
> The repository must be public for installed copies to see releases.

## Contributing

Contributions are what make the open source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request
