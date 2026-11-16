import { afterEach, describe, expect, it } from 'vitest'
import { deviceView } from '@/companion/view'
import { initMatch } from '@/engine/machine/match'
import { en } from '../messages'
import { fr } from '../fr'
import { getLang, setLang, t, translate } from '../index'
import { prettyPath } from '../issues'
import { roundIntro, roundTitle } from '../names'
import { makeGame } from '@/engine/__tests__/fixture'

afterEach(() => setLang('en', { persist: false }))

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('the dictionaries', () => {
  it('translate exactly the same keys', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort())
  })

  it('use the same placeholders in both languages', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(fr[key]), key).toEqual(placeholders(en[key]))
    }
  })

  it('leave no key empty', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(en[key].trim(), `en ${key}`).not.toBe('')
      expect(fr[key].trim(), `fr ${key}`).not.toBe('')
    }
  })

  it('give every plural both of its forms', () => {
    for (const key of Object.keys(en)) {
      if (key.endsWith('_one')) expect(en, key).toHaveProperty(key.replace(/_one$/, '_other'))
    }
  })
})

describe('translate', () => {
  it('fills placeholders', () => {
    expect(translate('en', 'host.roundOf', { n: 2, total: 4 })).toBe('Round 2 of 4')
    expect(translate('fr', 'host.roundOf', { n: 2, total: 4 })).toBe('Manche 2 sur 4')
  })

  it('chooses a plural by the language’s own rules', () => {
    expect(translate('en', 'play.points', { count: 1 })).toBe('1 Point')
    expect(translate('en', 'play.points', { count: 0 })).toBe('0 Points')
    // French counts zero as singular.
    expect(translate('fr', 'play.points', { count: 0 })).toBe('0 point')
    expect(translate('fr', 'play.points', { count: 2 })).toBe('2 points')
  })

  it('follows the current language through t', () => {
    expect(t('bar.quit')).toBe('Quit')
    setLang('fr', { persist: false })
    expect(getLang()).toBe('fr')
    expect(t('bar.quit')).toBe('Quitter')
  })

  it('titles rounds and reads the clue count from the rulebook', () => {
    expect(roundTitle('wall')).toBe('Connecting Wall')
    expect(roundIntro('connections')).toBe('4 clues, one connection.')
    setLang('fr', { persist: false })
    expect(roundTitle('wall')).toBe('Mur des connexions')
    expect(roundIntro('connections')).toBe('4 indices, une connexion.')
  })

  it('writes a path for a person to read', () => {
    expect(prettyPath('rounds.connections.2.answer')).toBe('connections · #3 · answer')
    setLang('fr', { persist: false })
    expect(prettyPath('rounds.connections.2.answer')).toBe('connexions · #3 · réponse')
  })
})

describe('team devices', () => {
  it('receive the host’s language, and sentences already written in it', () => {
    const state = initMatch(makeGame())
    expect(deviceView(state, 0).lang).toBe('en')
    expect(deviceView(state, 0).roundTitle).toBe('Set up')

    setLang('fr', { persist: false })
    const view = deviceView(state, 0)
    expect(view.lang).toBe('fr')
    expect(view.roundTitle).toBe('Préparation')
  })
})

describe('validation messages', () => {
  it('are all translated, so no half-written game shows an English sentence in French', async () => {
    const { createEmptyGame } = await import('@/storage/file')
    const { validateGame } = await import('@/engine/schema')
    const { issueText } = await import('../issues')

    const issues = validateGame(createEmptyGame())
    expect(issues.length).toBeGreaterThan(0)

    setLang('fr', { persist: false })
    for (const issue of issues) {
      const text = issueText(issue)
      // A key the dictionary does not know comes back as the key itself.
      expect(text, issue.message).not.toMatch(/^issue\./)
      expect(text, issue.message).not.toBe(issue.message)
    }
  })
})
