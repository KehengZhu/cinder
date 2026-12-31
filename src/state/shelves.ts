// The rows at the top of one library, made only of its own titles. The library is looked through once,
// which takes about a second. The result is kept, and worked out again in the background once a day or
// when the library has changed. A page that is open keeps the rows it has.
import { createSignal } from 'solid-js'
import type { ChartKind } from '../api/charts'
import { genresOf, type GenreName } from '../api/genres'
import type { Item } from '../api/types'
import { identity } from '../api/versions'
import { server } from './app'
import { rating, ratingsIn, wellKnown } from './ratings'
import { day, describe, ENOUGH, SHOWN, placeOnLists } from './recommend'
import { bring, confirm, fresh, keep, recall } from './cache'
import { BY_ADDED, type Sort, stampOf, types } from './library'

const PAGE = 500, AT_ONCE = 3, SLICE_MS = 6, WHOLE = 3000, LATEST = 2000, FRESH_MS = 15 * 60_000, YEAR = 365 * 86_400_000
const GREAT = 7.5, FRONT = 7, TABS = 7, PER_TAB = 14, MOST = 0.8, HOT = 500
const KINDS: ChartKind[] = ['Movie', 'Series']

export interface ShelfRow { key: 'hot' | 'best' | 'fresh' | 'types'; items: Item[]; types?: { key: GenreName; items: Item[] }[] }
/** Hot are the ids of the titles many people know, best known first; total is the size of the library. Not done means more rows follow within moments. */
export interface Shelves { stamp?: string; day: string; done: boolean; rows: ShelfRow[]; hot: string[]; total: number }

const running = new Map<string, Promise<void>>()
const [version, setVersion] = createSignal(0)
const key = (v: Item) => `shelves:${v.Id}`
/** The rows of this library, or nothing while they are worked out. */
export const shelvesOf = (v: Item) => { version(); return recall<Shelves>(key(v)) }
const put = (k: string, s: Shelves) => { keep(k, s); setVersion((n) => n + 1) }
const orders = new WeakMap<Shelves, Sort>()
/** Popular titles first. Emby has no such order. Nothing for a library with hardly any. */
export function hotOrder(s: Shelves): Sort | undefined {
  if (s.hot.length < ENOUGH) return
  let o = orders.get(s)
  if (!o) orders.set(s, o = { ...BY_ADDED, key: 'sortHot', first: { ids: s.hot, total: s.total } })
  return o
}

/** Lets the remote and the picture have their turn. */
const pause = () => new Promise<void>((r) => setTimeout(r))
/** Goes through a long list in short stretches, so that nothing on screen waits for it. */
async function each<T>(list: T[], work: (x: T) => void) {
  let since = performance.now()
  for (const x of list) { work(x); if (performance.now() - since > SLICE_MS) { await pause(); since = performance.now() } }
}

/** Everything in the library. Of a very large one, what is latest and what is well rated. */
async function lookThrough(v: Item): Promise<{ items: Item[]; total: number }> {
  const of = (start: number, sortBy: string, minRating?: number) => server().scan({ parentId: v.Id, types: v.CollectionType ? types(v) : 'Movie,Series', start, limit: PAGE, sortBy, sortOrder: 'Descending', minRating })
  const pages = (from: number, to: number) => Array.from({ length: Math.max(0, Math.ceil((to - from) / PAGE)) }, (_, n) => from + n * PAGE)
  const first = await of(0, 'PremiereDate,SortName'), total = first.TotalRecordCount, found = new Map(first.Items.map((i) => [i.Id, i]))
  const jobs = pages(PAGE, total > WHOLE ? LATEST : total).map((n) => () => of(n, 'PremiereDate,SortName'))
  if (total > WHOLE) jobs.push(...pages(0, WHOLE).map((n) => () => of(n, 'CommunityRating,SortName', GREAT)))
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let j; (j = jobs.shift());) for (const i of (await j()).Items) found.set(i.Id, i) }))
  return { items: [...found.values()], total }
}

async function workOut(v: Item, k: string, stamp: string | undefined) {
  const had = recall<Shelves>(k)
  await ratingsIn
  const { items: all, total } = await lookThrough(v), place = placeOnLists(), now = Date.now()
  interface T { i: Item; copies: Item[]; genres: Set<GenreName>; at?: number; age: number; r: number; known: boolean; watched: boolean }
  const byId = new Map<string, T>()
  await each(all, (i) => {
    const id = identity(i), had = byId.get(id)
    if (had) return void had.copies.push(i)
    const at = place(i)
    byId.set(id, { i, copies: [i], genres: genresOf(i), at, age: (now - Date.parse(i.PremiereDate ?? '')) / YEAR, r: rating(i) ?? 0, known: at !== undefined || wellKnown(i), watched: !!i.UserData?.Played })
  })
  const titles = [...byId.values()]
  const by = (f: (x: T) => number) => (a: T, b: T) => f(b) - f(a)
  const listed = titles.filter((x) => x.at !== undefined).sort((a, b) => a.at! - b.at!)
  const known = titles.filter((x) => x.at === undefined && x.known).sort(by((x) => x.r - Math.min(x.age || 20, 20) / 10))
  const best = titles.filter((x) => x.known && !x.watched && x.r >= GREAT).sort(by((x) => x.r))
  // What is at the front of the first row need not be at the front of another.
  const front = new Set(listed.slice(0, FRONT)), recent = titles.filter((x) => x.age >= 0 && x.age < 1).sort((a, b) => Number(b.known) - Number(a.known) || a.age - b.age)
  const other = recent.filter((x) => !front.has(x)), fresh = other.length >= ENOUGH ? other : recent

  const byGenre = new Map<GenreName, T[]>()
  for (const x of titles) if (!x.watched) for (const g of x.genres) { const l = byGenre.get(g); if (l) l.push(x); else byGenre.set(g, [x]) }
  const count = (l: T[]) => l.filter((x) => x.known).length
  // A genre nearly everything here has says nothing: animation among anime.
  const tabs = [...byGenre].filter(([, l]) => l.length >= ENOUGH && l.length < MOST * titles.length).sort(([, a], [, b]) => count(b) - count(a) || b.length - a.length).slice(0, TABS)
    .map(([g, l]) => ({ key: g, list: l.sort(by((x) => (x.known ? 3 : 0) + (x.at !== undefined ? 1 : 0) + x.r / 2)).slice(0, PER_TAB) }))

  /** These titles as the page shows them. */
  const show = async (lists: T[][]) => {
    const chosen = [...new Set(lists.flat())], some = chosen.map((x) => x.i), copies = chosen.flatMap((x) => x.copies)
    await pause()
    const full = new Map((await Promise.all(KINDS.map(async (kind) => { const l = some.filter((i) => i.Type === kind); return l.length ? [...await describe(kind, l, copies)] : [] }))).flat())
    return lists.map((l) => l.flatMap((x) => full.get(x.i.Id) ?? []))
  }
  const hot = [...listed, ...known].slice(0, HOT).map((x) => x.i.Id)
  const names = ['hot', 'best', 'fresh'] as const
  const top = (await show([listed, best, fresh].map((l) => (l.length < ENOUGH ? [] : l.slice(0, SHOWN))))).map((items, n): ShelfRow => ({ key: names[n], items })).filter((r) => r.items.length)
  const base = { stamp, day: day(), hot, total }
  if (!tabs.length) return put(k, { ...base, done: true, rows: top })
  if (!had?.done) put(k, { ...base, done: false, rows: top })
  const shown = await show(tabs.map((x) => x.list)), sorted = tabs.map((x, n) => ({ key: x.key, items: shown[n] })).filter((x) => x.items.length)
  put(k, { ...base, done: true, rows: sorted.length ? [...top, { key: 'types', items: sorted[0].items, types: sorted }] : top })
}

/** Makes sure this library's rows are there and up to date. What there was stays until then. */
export function openShelves(v: Item): Promise<void> {
  const k = key(v)
  let now = running.get(k)
  if (!now) running.set(k, now = (async () => {
    if (!recall(k)) { await bring([k]); if (recall(k)) setVersion((n) => n + 1) }
    const had = recall<Shelves>(k), none: Shelves = { day: '', done: true, rows: [], hot: [], total: 0 }
    if (had?.done && had.day && fresh(k, FRESH_MS)) return
    if (v.CollectionType && v.CollectionType !== 'movies' && v.CollectionType !== 'tvshows') return put(k, { ...none, day: day() })
    try {
      const stamp = await stampOf(v)
      if (had?.done && had.stamp === stamp && had.day === day()) return confirm(k)
      await workOut(v, k, stamp)
    } catch { if (!recall(k)) put(k, none) }
  })().finally(() => running.delete(k)))
  return now
}
