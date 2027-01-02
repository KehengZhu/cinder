// The rows at the top of one library. They come from the public lists: of the titles on these that the
// server has, it is asked which are in this library. The library itself is never read through, which some
// servers forbid. Once a day is enough. A page that is open keeps the rows it has.
import { createSignal } from 'solid-js'
import type { ChartKind } from '../api/charts'
import { genresOf, type GenreName } from '../api/genres'
import type { Item } from '../api/types'
import { identity, ids, merge } from '../api/versions'
import { server } from './app'
import { bring, confirm, keep, recall } from './cache'
import { BY_ADDED, type Sort, stampOf, types } from './library'
import { rating, ratingsIn } from './ratings'
import { day, ENOUGH, isFull, placeOnLists, pool, SHOWN, user } from './recommend'

const YEAR = 365 * 86_400_000, ASKED = 120, GREAT = 7.5, FRONT = 7, TABS = 7, PER_TAB = 14, MOST = 0.8
const KINDS: ChartKind[] = ['Movie', 'Series']

export interface ShelfRow { key: 'hot' | 'best' | 'fresh' | 'types'; items: Item[]; types?: { key: GenreName; items: Item[] }[] }
/** Hot are the ids of the titles on the lists, most popular first; total is the size of the library. */
export interface Shelves { day: string; done: boolean; rows: ShelfRow[]; hot: string[]; total: number }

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

const age = (i: Item) => (Date.now() - Date.parse(i.PremiereDate ?? '')) / YEAR
const isNew = (i: Item) => age(i) >= 0 && age(i) < 1

async function workOut(v: Item, k: string) {
  const who = user(), full = isFull(), kinds = KINDS.filter((kind) => !v.CollectionType || types(v) === kind), place = placeOnLists()
  await ratingsIn
  const listed = merge(pool()).map((i) => ({ i, n: place(i) ?? Infinity })).sort((a, b) => a.n - b.n).map((x) => x.i)
  const [stamp, ...found] = await Promise.all([stampOf(v), ...kinds.map((kind) => server().find(kind, listed.filter((i) => i.Type === kind).slice(0, ASKED).map((i) => ({ ...ids(i), name: i.Name })), v.Id))])
  const copies = new Map(merge(found.flat()).map((i) => [identity(i), i]))
  // The lists' own titles have all that a row shows. What was found adds the date and whether it was watched.
  const here = listed.flatMap((i): Item[] => { const c = copies.get(identity(i)); return c ? [{ ...i, Id: c.Id, PremiereDate: c.PremiereDate, UserData: c.UserData }] : [] })
  const bare = (l: Item[]) => l.map(({ UserData: _, ...i }): Item => i), unseen = here.filter((i) => !i.UserData?.Played), front = new Set(here.slice(0, FRONT))
  let fresh = here.filter((i) => isNew(i) && !front.has(i))
  if (fresh.length < ENOUGH) {
    const { Items } = await server().library({ parentId: v.Id, types: types(v), start: 0, limit: SHOWN, sortBy: 'PremiereDate,SortName', sortOrder: 'Descending' })
    fresh = merge(Items).filter((i) => isNew(i) && i.BackdropImageTags?.length)
  }
  const best = unseen.filter((i) => (rating(i) ?? 0) >= GREAT).sort((a, b) => rating(b)! - rating(a)!)
  const byGenre = new Map<GenreName, Item[]>()
  for (const i of unseen) for (const g of genresOf(i)) { const l = byGenre.get(g); if (l) l.push(i); else byGenre.set(g, [i]) }
  // A genre nearly everything here has says nothing: animation among anime.
  const tabs = [...byGenre].filter(([, l]) => l.length >= ENOUGH && l.length < MOST * here.length).sort(([, a], [, b]) => b.length - a.length).slice(0, TABS).map(([g, l]) => ({ key: g, items: bare(l.slice(0, PER_TAB)) }))
  const rows = ([['hot', here], ['best', best], ['fresh', fresh]] as const).map(([key, l]): ShelfRow => ({ key, items: l.length < ENOUGH ? [] : bare(l.slice(0, SHOWN)) })).filter((r) => r.items.length)
  if (tabs.length) rows.push({ key: 'types', items: tabs[0].items, types: tabs })
  // Before the lists have been looked for once, this is only a start. Without a day it is worked out again.
  if (who === user()) put(k, { day: full ? day() : '', done: true, rows, hot: here.map((i) => i.Id), total: parseInt(stamp ?? '') || 0 })
}

/** Makes sure this library's rows are there and up to date. What there was stays until then. */
export function openShelves(v: Item): Promise<void> {
  const k = key(v)
  let now = running.get(k)
  if (!now) running.set(k, now = (async () => {
    if (!recall(k)) { await bring([k]); if (recall(k)) setVersion((n) => n + 1) }
    const had = recall<Shelves>(k), none: Shelves = { day: '', done: true, rows: [], hot: [], total: 0 }
    if (had?.done && had.day === day()) return confirm(k)
    if (v.CollectionType && v.CollectionType !== 'movies' && v.CollectionType !== 'tvshows') return put(k, { ...none, day: day() })
    try { await workOut(v, k) } catch { if (!recall(k)) put(k, none) }
  })().finally(() => running.delete(k)))
  return now
}
