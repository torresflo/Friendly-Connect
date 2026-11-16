import { setLang } from '@/i18n'

/**
 * Tests read the interface in English whatever the machine's locale is, and
 * without writing a preference to storage that the next test would inherit.
 * A test of another language calls `setLang('fr', { persist: false })` itself.
 */
setLang('en', { persist: false })
