import { app } from 'electron'

/**
 * The few sentences the desktop shell says itself, before any page has
 * loaded - so before the app's own language preference (`oc-lang`, which
 * lives in the page's storage) can be read. They follow the system language
 * instead. Everything said inside the app goes through `src/i18n`.
 */
const MESSAGES = {
  en: {
    'startFailed.title': 'Friendly Connect could not start',
    'startFailed.portBusy':
      'Port {port} is already in use, probably by another copy of Friendly Connect or a development server. Close it and try again.',
  },
  fr: {
    'startFailed.title': 'Friendly Connect n’a pas pu démarrer',
    'startFailed.portBusy':
      'Le port {port} est déjà utilisé, sans doute par une autre copie de Friendly Connect ou un serveur de développement. Fermez-le et réessayez.',
  },
}

export function message(key, params = {}) {
  const lang = app.getLocale().toLowerCase().startsWith('fr') ? 'fr' : 'en'
  const text = MESSAGES[lang][key] ?? MESSAGES.en[key] ?? key
  return text.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole))
}
