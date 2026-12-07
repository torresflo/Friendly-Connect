import { useEffect, useState } from 'react'
import { desktop } from '@/desktop'

/**
 * The version of a downloaded update waiting to be installed, or null. Always
 * null in a browser, where there is nothing to update.
 */
export function useUpdateReady(): string | null {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => desktop()?.onUpdateReady(setVersion), [])
  return version
}
