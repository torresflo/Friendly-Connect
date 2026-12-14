import { t, type MessageKey } from '@/i18n'
import type { GameLanguage } from '@/engine/schema'
import {
  LIBRARY_SORTS,
  STATUS_FILTERS,
  type LibraryFilter,
  type LibrarySort,
} from '@/storage/organize'
import styles from './library.module.css'

/** Search, filters and sort for the library list. */
export function LibraryToolbar({
  filter,
  sort,
  languages,
  onFilter,
  onSort,
}: {
  filter: LibraryFilter
  sort: LibrarySort
  /** Languages present in the library; the language filter shows only for two or more. */
  languages: GameLanguage[]
  onFilter: (filter: LibraryFilter) => void
  onSort: (sort: LibrarySort) => void
}) {
  return (
    <div className={styles.toolbar} role="search">
      <label className={`${styles.control} ${styles.search}`}>
        <span className="faint">{t('library.search')}</span>
        <input
          type="search"
          className="input"
          value={filter.query}
          placeholder={t('library.search.placeholder')}
          onChange={(event) => onFilter({ ...filter, query: event.target.value })}
        />
      </label>

      <label className={styles.control}>
        <span className="faint">{t('library.status')}</span>
        <select
          className="input"
          value={filter.status}
          onChange={(event) =>
            onFilter({ ...filter, status: event.target.value as LibraryFilter['status'] })
          }
        >
          {STATUS_FILTERS.map((status) => (
            <option key={status} value={status}>
              {t(`library.status.${status}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>

      {languages.length > 1 && (
        <label className={styles.control}>
          <span className="faint">{t('library.language')}</span>
          <select
            className="input"
            value={filter.language}
            onChange={(event) =>
              onFilter({ ...filter, language: event.target.value as LibraryFilter['language'] })
            }
          >
            <option value="all">{t('library.language.all')}</option>
            {languages.map((language) => (
              <option key={language} value={language}>
                {t(`lang.${language}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className={styles.control}>
        <span className="faint">{t('library.sort')}</span>
        <select
          className="input"
          value={sort}
          onChange={(event) => onSort(event.target.value as LibrarySort)}
        >
          {LIBRARY_SORTS.map((option) => (
            <option key={option} value={option}>
              {t(`library.sort.${option}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
