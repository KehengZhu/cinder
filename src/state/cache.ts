// What each page showed last, in memory and on the TV itself (IndexedDB). Libraries change rarely, so a
// page always opens with what is here, even right after the app starts. The server is asked again only
// when that is some minutes old or something was watched or changed since. Both places have a limit: memory
// holds what was used last, and the TV forgets what has not been written for a month.
import type { Item } from '../api/types'

const FRESH_MS = 3 * 60_000, WRITE_MS = 800
const OUTDATED = 'cinder.outdated', NAME = 'cinder.pages', STORE = 'pages', OPEN_MS = 1500
const IN_MEMORY = 60, ON_TV = 150, MONTH = 30 * 86_400_000, TIDY_MS = 60_000
interface Entry { v: unknown; at: number }
const kept = new Map<string, Entry>(), toWrite = new Set<string>()
let outdated = Number(localStorage.getItem(OUTDATED) ?? 0)

/** Puts an entry last in line to be dropped, and drops the first ones beyond the limit. The TV still has it, and a page that shows it has its own hold on it. */
function use(key: string, e: Entry) {
  kept.delete(key); kept.set(key, e)
  for (const k of kept.keys()) { if (kept.size <= IN_MEMORY) break; if (!toWrite.has(k)) kept.delete(k) }
}
export function recall<T>(key: string): T | undefined { const e = kept.get(key); if (e) use(key, e); return e?.v as T | undefined }
export function keep<T>(key: string, v: T): T { toWrite.add(key); use(key, { v, at: Date.now() }); writeSoon(); return v }
/** Says that what is here was found to be right just now. */
export const confirm = (key: string) => { const e = kept.get(key); if (e) e.at = Date.now() }
/** Whether nothing was watched or changed since this was read. */
export const holds = (key: string) => (kept.get(key)?.at ?? 0) > outdated
export const fresh = (key: string, ms = FRESH_MS) => holds(key) && Date.now() - kept.get(key)!.at < ms
export const outdateAll = () => { outdated = Date.now(); localStorage.setItem(OUTDATED, String(outdated)) }
let era = 0
export function forgetAll() {
  era++
  kept.clear(); toWrite.clear()
  void store('readwrite', (s) => s.clear())
}

// ---- On the TV ----
let db: Promise<IDBDatabase | undefined> | undefined
const open = () => (db ??= new Promise((done) => {
  try {
    const q = indexedDB.open(NAME, 2)
    q.onupgradeneeded = () => { if (q.result.objectStoreNames.contains(STORE)) q.result.deleteObjectStore(STORE); q.result.createObjectStore(STORE).createIndex('at', 'at') }
    q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); done(q.result); db = Promise.resolve(q.result) }
    q.onerror = q.onblocked = () => done(undefined)
    // One that is stuck must not hold up the pages. If it opens after all, it is used from then on.
    setTimeout(() => done(undefined), OPEN_MS)
  } catch { done(undefined) }
}))
/** Does something with the stored pages. Without a store, or when it fails, the app works from memory alone. */
async function store(mode: IDBTransactionMode, work: (s: IDBObjectStore) => void): Promise<void> {
  const d = await open()
  if (d) await new Promise<void>((done) => {
    try { const x = d.transaction(STORE, mode); x.oncomplete = x.onerror = x.onabort = () => done(); work(x.objectStore(STORE)) } catch { done() }
  })
}

let writing = 0
function writeSoon() {
  clearTimeout(writing)
  writing = window.setTimeout(() => {
    const some = [...toWrite].map((k) => [k, kept.get(k)] as const)
    toWrite.clear()
    void store('readwrite', (s) => { for (const [k, e] of some) if (e) s.put(e, k) })
  }, WRITE_MS)
}
/** Gets these from the TV's storage unless they are in memory already. */
export async function bring(keys: string[]): Promise<void> {
  const some = keys.filter((k) => !kept.has(k)), now = era
  if (some.length) await store('readonly', (s) => { for (const k of some) { const q = s.get(k); q.onsuccess = () => { if (q.result && now === era && !kept.has(k)) use(k, q.result as Entry) } } })
}

/** Removes from the TV what is old or beyond the limit, such as pages of libraries that are gone. It reads only names and dates. */
const tidy = () => store('readwrite', (s) => {
  let n = 0
  const q = s.index('at').openKeyCursor(null, 'prev')
  q.onsuccess = () => {
    const c = q.result
    if (!c) return
    if (++n > ON_TV || Date.now() - Number(c.key) > MONTH) s.delete(c.primaryKey)
    c.continue()
  }
})
setTimeout(() => void tidy(), TIDY_MS)

/** The new list, reusing the old objects that did not change: their cards, and the focus, then stay. */
export function steady(old: Item[] | undefined, now: Item[]): Item[] {
  if (!old) return now
  const had = new Map(old.map((i) => [i.Id, i]))
  const out = now.map((i) => { const o = had.get(i.Id); return o && JSON.stringify(o) === JSON.stringify(i) ? o : i })
  return out.length === old.length && out.every((i, n) => i === old[n]) ? old : out
}
