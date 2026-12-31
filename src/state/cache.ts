// What each page showed last. Coming back to a page shows that at once, and asks the server again
// only when it is a few minutes old or something was watched or changed since.
import type { Item } from '../api/types'

const FRESH_MS = 3 * 60_000
const kept = new Map<string, unknown>(), at = new Map<string, number>()
export const recall = <T>(key: string) => kept.get(key) as T | undefined
export function keep<T>(key: string, v: T): T { kept.set(key, v); at.set(key, Date.now()); return v }
export const fresh = (key: string) => Date.now() - (at.get(key) ?? 0) < FRESH_MS
export const outdateAll = () => at.clear()
export const forgetAll = () => { kept.clear(); at.clear() }

/** The new list, reusing the old objects that did not change: their cards, and the focus, then stay. */
export function steady(old: Item[] | undefined, now: Item[]): Item[] {
  if (!old) return now
  const had = new Map(old.map((i) => [i.Id, i]))
  const out = now.map((i) => { const o = had.get(i.Id); return o && JSON.stringify(o) === JSON.stringify(i) ? o : i })
  return out.length === old.length && out.every((i, n) => i === old[n]) ? old : out
}
