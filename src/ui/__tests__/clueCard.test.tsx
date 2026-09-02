// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, within } from '@testing-library/react'
import { AUDIO_CLUE_IMAGE } from '@/assets/manifest'
import { ClueCard } from '../components/ClueCard'
import { fitFontSize } from '../components/FitText'

/**
 * A clue card is a fixed box that clips, so how a clue is *sized* is part of
 * whether the room can read it - and the rule is that the size gives way and
 * the words never do.
 *
 * jsdom computes no layout, so the measuring half cannot be exercised here.
 * What can is the search that drives it, which is where the interesting way to
 * be wrong lives: returning a size that was never measured, or one measured
 * and rejected. `fits` below stands in for the browser.
 */

afterEach(cleanup)

describe('fitFontSize', () => {
  /** A card that takes anything up to `limit`px of font. */
  function upTo(limit: number) {
    const probes: number[] = []
    const fits = (size: number) => {
      probes.push(size)
      return size <= limit
    }
    return { fits, probes }
  }

  it('leaves a clue that already fits at the ceiling', () => {
    const card = upTo(40)
    expect(fitFontSize(16, 40, card.fits)).toBe(40)
    // One probe: a clue that fits must not cost a search.
    expect(card.probes).toEqual([40])
  })

  it('shrinks a clue that does not fit until it does', () => {
    const size = fitFontSize(16, 40, upTo(25).fits)
    expect(size).toBeLessThanOrEqual(25)
    expect(size).toBeGreaterThan(24.5)
  })

  it('only ever returns a size it measured as fitting', () => {
    for (const limit of [16, 17.3, 20, 25, 31.9, 39, 40, 100]) {
      const card = upTo(limit)
      const size = fitFontSize(16, 40, card.fits)
      expect(card.probes).toContain(size)
      expect(size).toBeLessThanOrEqual(Math.max(limit, 16))
    }
  })

  /* Below the floor a clue is too long for the board, and shrinking further
     would only trade a clipped clue for an unreadable one. */
  it('stops at the floor when even that will not fit', () => {
    expect(fitFontSize(16, 40, upTo(4).fits)).toBe(16)
  })

  it('converges rather than searching a size at a time', () => {
    const card = upTo(25)
    fitFontSize(16, 40, card.fits)
    expect(card.probes.length).toBeLessThan(12)
  })
})

describe('ClueCard', () => {
  it('shows a text clue whole, however long', () => {
    const clue = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch'
    const view = render(<ClueCard clue={{ kind: 'text', text: clue }} state="shown" stagger={0} />)
    expect(within(view.container).getByText(clue)).toBeDefined()
  })

  /* Fitting is for text. An image is capped by --clue-media-max-h instead, and
     must not have a font size put on it. */
  it('leaves image clues alone', () => {
    const view = render(
      <ClueCard
        clue={{ kind: 'image', dataUrl: 'data:image/png;base64,', caption: 'Venus' }}
        state="shown"
        stagger={0}
      />,
    )
    const image = view.container.querySelector('img')
    expect(image?.style.fontSize).toBe('')
  })

  /*
   * The picture *is* the question, so nothing in the markup may say what it is
   * while it is still being asked - an alt describing it would hand it over to
   * anything reading the page, and the caption is the answer in so many words.
   */
  it('names a picture nowhere until the answer is up', () => {
    const clue = { kind: 'image', dataUrl: 'data:image/png;base64,', caption: 'Venus' } as const
    const view = render(<ClueCard clue={clue} state="shown" stagger={0} />)
    expect(view.container.querySelector('img')?.getAttribute('alt')).toBe('')
    expect(view.container.textContent).not.toContain('Venus')
    expect(view.container.innerHTML).not.toContain('Venus')

    cleanup()
    const revealed = render(<ClueCard clue={clue} state="shown" stagger={0} explain />)
    expect(within(revealed.container).getByText('Venus')).toBeDefined()
  })

  /* The caption has to be read over the clue, so the clue gives way to it. */
  it('softens the media it is captioning, and only then', () => {
    const clue = { kind: 'image', dataUrl: 'data:image/png;base64,', caption: 'Venus' } as const
    const plain = render(<ClueCard clue={clue} state="shown" stagger={0} />)
    expect(plain.container.querySelector('img')?.hasAttribute('data-soft')).toBe(false)

    cleanup()
    const explained = render(<ClueCard clue={clue} state="shown" stagger={0} explain />)
    expect(explained.container.querySelector('img')?.hasAttribute('data-soft')).toBe(true)
  })

  /* Nothing to say, nothing to blur: an uncaptioned picture is left as it is
     rather than going soft behind an empty plate. */
  it('leaves an uncaptioned clue alone at the answer', () => {
    const view = render(
      <ClueCard
        clue={{ kind: 'image', dataUrl: 'data:image/png;base64,' }}
        state="shown"
        stagger={0}
        explain
      />,
    )
    expect(view.container.querySelector('img')?.hasAttribute('data-soft')).toBe(false)
  })

  /* A word clue was read to be got, so there is nothing left to explain. */
  it('never captions a text clue', () => {
    const view = render(
      <ClueCard clue={{ kind: 'text', text: 'Vesta' }} state="shown" stagger={0} explain />,
    )
    expect(view.container.textContent).toBe('Vesta')
  })

  /*
   * A music clue is one picture and never a player. The board it is drawn on
   * is projected at the room and nothing on it may be pressed, and playback
   * belongs to the host's window - a second place it could be started from is
   * exactly what this replaced.
   */
  it('draws a music clue as the one picture, with no player on it', () => {
    const clue = {
      kind: 'audio',
      dataUrl: 'data:audio/mpeg;base64,',
      caption: 'The Blue Danube',
    } as const
    const view = render(<ClueCard clue={clue} state="shown" stagger={0} />)
    const image = view.container.querySelector('img')
    expect(image?.getAttribute('src')).toBe(AUDIO_CLUE_IMAGE)
    expect(view.container.querySelector('audio')).toBeNull()
    // The picture is the same on every music clue; which track it was is the
    // caption, and that waits for the answer exactly as a picture's does.
    expect(view.container.textContent).not.toContain('The Blue Danube')

    cleanup()
    const explained = render(<ClueCard clue={clue} state="shown" stagger={0} explain />)
    expect(within(explained.container).getByText('The Blue Danube')).toBeDefined()
  })

  /*
   * A clue is written to be read, so the lines it was written in are part of
   * it: the card keeps them rather than reflowing the clue into a paragraph,
   * and the fit deals with the extra height. `pre-line` is what draws them, so
   * what this can check is that the newlines are still in the text - the CSS
   * cannot break what is not there.
   */
  it('keeps a clue written over several lines in the lines it was written in', () => {
    const clue = 'Roses are red\nViolets are blue'
    const view = render(<ClueCard clue={{ kind: 'text', text: clue }} state="shown" stagger={0} />)
    expect(view.container.textContent).toBe(clue)
  })

  /* With no layout to measure, the fitter has to leave the stylesheet's size
     in place rather than fall through to something arbitrary. */
  it('sets no size of its own when there is nothing to measure', () => {
    const view = render(<ClueCard clue={{ kind: 'text', text: 'Vesta' }} state="shown" stagger={0} />)
    expect(within(view.container).getByText('Vesta').style.fontSize).toBe('')
  })
})
