/**
 * An in-memory stand-in for `idb-keyval`, which needs IndexedDB that neither
 * node nor jsdom has. Use it with
 * `vi.mock('idb-keyval', () => import('@/storage/__tests__/memoryIdb'))`
 * and reset `store` between tests. Values are cloned on the way in and out,
 * as IndexedDB does, so a test cannot pass by sharing an object.
 */
export const store = new Map<string, unknown>()

export async function get(key: string): Promise<unknown> {
  const value = store.get(key)
  return value === undefined ? undefined : structuredClone(value)
}

export async function set(key: string, value: unknown): Promise<void> {
  store.set(key, structuredClone(value))
}

export async function del(key: string): Promise<void> {
  store.delete(key)
}

export async function keys(): Promise<string[]> {
  return [...store.keys()]
}
