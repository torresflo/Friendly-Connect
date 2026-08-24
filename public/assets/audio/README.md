# Audio

Drop the audio files here. There are two kinds: **music**, named after the
number of seconds it runs for, and **cues**, named after what they mark.

## Music

| File | When it plays |
| --- | --- |
| `music45.mp3` | A Connections or Sequences question on a 45s clock |
| `music180.mp3` | The Connecting Wall on a 180s clock |
| `music60.mp3` | Missing Vowels on a 60s clock |

Every round starts its music on the beat that suits it: rounds 1 and 2 on the
first clue of a question, the wall when the tiles go up, Missing Vowels when
the host starts the first category. None of them is stopped by the clock
running out — see **Length** below.

The number in the name is the round's clock, not the round's name — so a
45-second question and a 45-second wall both play `music45.mp3`, and one
file can serve several rounds. Change a round's timer in Setup and it asks for
the file matching the new length instead: retiming Missing Vowels to 90
seconds means supplying `music90.mp3`.

Write the seconds plainly, with no padding and no separators: `music45.mp3`,
not `music045.mp3` or `music_45.mp3`. A length with no file is simply silent.

## Cues

| File | When it plays |
| --- | --- |
| `clue.mp3` | A clue card turns over in Connections or Sequences |
| `clues-complete.mp3` | The last hidden card turns over — the buzz was right, or the opposition is being shown the lot for its bonus point |
| `wall-select.mp3` | A tile is picked on the wall |
| `wall-correct.mp3` | Four tiles go together and the group locks |
| `wall-wrong.mp3` | Four tiles do not go together |
| `wall-solved.mp3` | The wall comes out — all four groups resolved |
| `wall-timer-end.mp3` | The wall's clock reaching zero |
| `vowels-clue.mp3` | A stripped clue goes up on Missing Vowels |
| `vowels-buzzer.mp3` | A team buzzes in on Missing Vowels |
| `vowels-timer-end.mp3` | The Missing Vowels clock reaching zero |
| `buzzer.mp3` | A team buzzes in on Connections or Sequences |

Only rounds 3 and 4 mark the end of their clock, and each has its own sound
for it. A Connections or Sequences question runs out in silence, because its
clock decides nothing on its own: the team can still buzz after the time is
gone, right up until the host passes the question on.

`wall-select.mp3` plays on the fourth tile too, under the sound of the group
resolving or being rejected, so keep it quiet and short.

Until they exist, every sound is a silent no-op — nothing breaks and nothing
is logged.

## Notes

- **Format**: `.mp3` by default. To use `.ogg` or `.m4a` instead, change
  `AUDIO_EXT` in [`src/assets/manifest.ts`](../../../src/assets/manifest.ts).
  That constant is the only place the extension appears, and the `musicXX`
  shape is built there too.
- **Length**: music should run out with the clock, because nothing fades it.
  The clock reaching zero does *not* cut it off, anywhere — a track a little
  short of the timer ends cleanly on its own. What stops it early is the round
  being over rather than the time: a buzz or the question being handed on in
  rounds 1 and 2, and the wall coming out in round 3. A wall that runs out of
  time, or spends its lives, keeps its music through the naming, and round 4 -
  one clock, one track - is never cut off at all.
- **Cues** restart from zero on every play, so they can fire in quick
  succession — the buzzer over the last seconds of the music, for instance.
  Keep them short.
- Browsers block autoplay until the page has been clicked. The first music may
  therefore be silent; everything after it will play. Nothing to fix — it is
  how the browser works.
- `M` mutes and unmutes during play.
