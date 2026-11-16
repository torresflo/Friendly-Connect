import { useSyncExternalStore } from 'react'
import { en, type MessageKey, type PluralBase } from './messages'
import { fr } from './fr'

/**
 * Interface language: French or English, nothing else.
 *
 * Only the app's own words are translated - buttons, labels, rules cards,
 * validation messages. Anything a game's author wrote (clues, answers, notes,
 * captions, audio) is theirs and crosses every screen untouched.
 *
 * The language is a per-browser preference, never part of `MatchState`.
 * Changing it is an edit-mode act (the menu), so a match never has to react to
 * a change: the host and the player window read it once when they load, and
 * the player window also follows the `storage` event so a reload is never
 * needed. Team phones are different browsers with their own storage, so the
 * host tells them which language to use (`DeviceView.lang`) and they adopt it
 * without persisting it.
 *
 * `t` is a plain function over module state rather than a hook. Whatever
 * changes the language also re-renders the root of that screen (see `useLang`),
 * and every component below a root that re-renders calls `t` again.
 */

export type Lang = 'fr' | 'en'
export const LANGS: readonly Lang[] = ['fr', 'en']
export const STORAGE_KEY = 'oc-lang'

export function isLang(value: unknown): value is Lang {
  return value === 'fr' || value === 'en'
}

function readStored(): Lang | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return isLang(value) ? value : null
  } catch {
    // Blocked storage, a private window, node: fall through to the browser's own.
    return null
  }
}

function detect(): Lang {
  const stored = readStored()
  if (stored) return stored
  const nav = typeof navigator === 'undefined' ? '' : (navigator.language ?? '')
  return nav.toLowerCase().startsWith('fr') ? 'fr' : 'en'
}

let current: Lang = detect()
const listeners = new Set<() => void>()
if (typeof document !== 'undefined') document.documentElement.lang = current

function reflect() {
  // Screen readers and hyphenation follow the page's declared language.
  if (typeof document !== 'undefined') document.documentElement.lang = current
}

function emit() {
  reflect()
  for (const listener of listeners) listener()
}

export function getLang(): Lang {
  return current
}

/**
 * `persist: false` is for a phone adopting the host's language: it must not
 * overwrite what that phone's own owner picked on this browser.
 */
export function setLang(lang: Lang, options: { persist?: boolean } = {}): void {
  if (lang === current) return
  current = lang
  if (options.persist !== false) {
    try {
      localStorage.setItem(STORAGE_KEY, lang)
    } catch {
      // The choice still holds for this page; it just will not outlive it.
    }
  }
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Another window of the same browser changed the preference.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && isLang(event.newValue) && event.newValue !== current) {
      current = event.newValue
      emit()
    }
  })
}

/** Subscribes the calling component (a screen's root) to language changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang)
}

export type Params = Record<string, string | number>

const dictionaries: Record<Lang, Record<string, string>> = { en, fr }

function fill(template: string, params: Params | undefined): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  )
}

/**
 * Looks a message up in the current language.
 *
 * A key that has `_one` / `_other` variants is a plural: pass `count` and the
 * variant is chosen by the language's own rules (French counts 0 as singular,
 * English does not). `{count}` is available in the text without being passed
 * twice.
 */
export function translate(
  lang: Lang,
  key: MessageKey | PluralBase,
  params?: Params,
): string {
  const dictionary = dictionaries[lang]
  let resolved: string = key
  if (params && typeof params.count === 'number') {
    const category = new Intl.PluralRules(lang).select(params.count)
    const variant = `${key}_${category === 'one' ? 'one' : 'other'}`
    if (variant in dictionary) resolved = variant
  }
  const template = dictionary[resolved] ?? dictionaries.en[resolved] ?? key
  return fill(template, params)
}

export function t(key: MessageKey | PluralBase, params?: Params): string {
  return translate(current, key, params)
}

/** The locale tag for `toLocaleDateString` and friends. */
export function locale(): string {
  return current === 'fr' ? 'fr-FR' : 'en-GB'
}

export type { MessageKey }
