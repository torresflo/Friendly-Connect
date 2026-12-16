# Audio

Drop the audio files here. There are two kinds: **music**, named after the
number of seconds it runs for, and **cues**, named after what they mark.

## Music

| File | When it plays |
| --- | --- |
| `music45.mp3` | A Connections or Sequences question on a 45s clock, and the sound test on the setup screen (looped) |
| `music180.mp3` | The Connecting Wall on a 180s clock |
| `music60.mp3` | Missing Vowels on a 60s clock |
| `tiebreak.mp3` | The sudden-death clue, if the match ends level |

Every round starts its music on the beat that suits it: rounds 1 and 2 on the
first clue of a question, the wall when the tiles go up, Missing Vowels when
the host starts the first category. None of them is stopped by the clock
running out — see **Length** below.

`tiebreak.mp3` is the one exception to the naming, because sudden death is the
one round with no clock: nobody knows how long the clue will be up, so it is
named after the round instead and **loops** until the host marks the answer.
Length does not matter for this one — write something that comes round cleanly.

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
| `tiebreak-end.mp3` | The sudden-death verdict — the match has a winner |
| `buzzer.mp3` | A team buzzes in on Connections or Sequences |

The sudden-death clue reuses `vowels-clue.mp3` and `vowels-buzzer.mp3`, because
to the room it is one more Missing Vowels question.

Only rounds 3 and 4 mark the end of their clock, and each has its own sound
for it. A Connections or Sequences question runs out in silence - the buzz
closing is already plain on screen, and what happens next is the host's move.
`tiebreak-end.mp3` is not a clock ending: sudden death has no clock, and what
it marks is the verdict that wins the match — right or wrong, it is the same
moment to the room.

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
  one clock, one track - is never cut off at all. Sudden death is the one that
  loops rather than running out, and the verdict cuts it.
- **Cues** restart from zero on every play, so they can fire in quick
  succession — the buzzer over the last seconds of the music, for instance.
  Keep them short.
- Browsers block autoplay until the page has been clicked. The first music may
  therefore be silent; everything after it will play. Nothing to fix — it is
  how the browser works.
- `M` mutes and unmutes during play.
