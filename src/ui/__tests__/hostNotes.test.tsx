// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HostNotes, notesBlocks } from '../host/HostNotes'

/**
 * A note is one string in the file and a list of lines on the screen. Nothing
 * about the shape is stored, so this is the only place it exists - and the
 * thing worth pinning is that the shape never costs the host a word: every
 * line the host typed comes back out.
 */

afterEach(cleanup)

describe('notesBlocks', () => {
  it('keeps a one-line note as one line', () => {
    expect(notesBlocks('Accept "ways of tying"')).toEqual([
      { kind: 'line', lines: ['Accept "ways of tying"'] },
    ])
  })

  it('gathers consecutive dashes into one list', () => {
    expect(notesBlocks('Accept:\n- a knot\n- a bend\n\nReject a hitch')).toEqual([
      { kind: 'line', lines: ['Accept:'] },
      { kind: 'list', lines: ['a knot', 'a bend'] },
      { kind: 'line', lines: ['Reject a hitch'] },
    ])
  })

  it('has nothing to say about a note that is missing or blank', () => {
    expect(notesBlocks(undefined)).toEqual([])
    expect(notesBlocks('   \n\n  ')).toEqual([])
  })
})

describe('HostNotes', () => {
  it('renders every line the host wrote, bullets as a list', () => {
    render(<HostNotes notes={'Accept:\n- a knot\n* a bend\nReject a hitch'} />)

    expect(screen.getByText('Accept:')).toBeDefined()
    expect(screen.getByText('Reject a hitch')).toBeDefined()

    // Both bullet markers land in the same list; the marker itself is CSS, so
    // the text is the clue text alone.
    const items = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(items).toEqual(['a knot', 'a bend'])
    expect(screen.getAllByRole('list')).toHaveLength(1)
  })

  it('draws nothing at all without a note', () => {
    const { container } = render(<HostNotes notes={undefined} />)
    expect(container.firstChild).toBeNull()
  })
})
