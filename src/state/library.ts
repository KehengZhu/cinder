import type { Item, ItemPage, LibraryQuery } from '../api/types'
import { merge } from '../api/versions'
import { server } from './app'
import { bring, confirm, fresh, holds, keep, recall, steady } from './cache'
import type { Key } from './i18n'

export const FAVORITES = 'Favorites', PAGE = 84
const FRESH_MS = 15 * 60_000, DAY = 86_400_000
/** First are the ids of titles that go before the rest, out of so many in all. */
export type Sort = Pick<LibraryQuery, 'sortBy' | 'sortOrder'> & { key: Key; first?: { ids: string[]; total: number } }
export const BY_ADDED: Sort = { key: 'sortAdded', sortBy: 'DateCreated,SortName', sortOrder: 'Descending' }
export const SORTS: Sort[] = [
  BY_ADDED, { key: 'sortName', sortBy: 'SortName', sortOrder: 'Ascending' },
  { key: 'sortYear', sortBy: 'PremiereDate,SortName', sortOrder: 'Descending' }, { key: 'sortRating', sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' },
]
/** Stamp is the state the library was in, front the titles that were to go first, read when all this came from the server. */
export interface FirstPage { items: Item[]; got: number; total: number; stamp?: string; front?: string; read: number }

export const types = (v: Item) => (v.Type === FAVORITES ? 'Movie,Series' : v.CollectionType === 'movies' ? 'Movie' : v.CollectionType === 'tvshows' ? 'Series' : v.CollectionType === 'boxsets' ? 'BoxSet' : 'Movie,Series,Video,MusicVideo')
/** Got says how far the answer reaches. After the first titles comes the whole list, so these come twice, and merge() leaves out the second. */
export async function ask(v: Item, { sortBy, sortOrder, first }: Sort, start: number, limit: number): Promise<ItemPage & { got: number }> {
  const before = first?.ids.length ?? 0
  if (first && start < before) { const some = first.ids.slice(start, start + limit); return { Items: await server().byIds(some), TotalRecordCount: before + first.total, got: start + some.length } }
  const r = await server().library({ parentId: v.Id || undefined, favorites: v.Type === FAVORITES || undefined, types: types(v), start: start - before, limit, sortBy, sortOrder })
  return { Items: r.Items, TotalRecordCount: before + r.TotalRecordCount, got: start + r.Items.length }
}

/** Libraries with something to play. Some servers have one of notices and pictures only. */
export async function playable(views: Item[]): Promise<Item[]> {
  const has = await Promise.all(views.map(async (v) => {
    if (v.CollectionType === 'movies' || v.CollectionType === 'tvshows') return true
    try { return (await ask(v, BY_ADDED, 0, 1)).Items.length > 0 } catch { return true }
  }))
  return views.filter((_, n) => has[n])
}

const asking = new Map<string, Promise<string | undefined>>()
/** Changes when titles are added to the library or leave it. One small question then stands for reading every order again. */
export function stampOf(v: Item): Promise<string | undefined> {
  const k = `stamp:${v.Id}|${types(v)}`
  // Favorites can change without either of the two.
  if (v.Type === FAVORITES) return Promise.resolve(undefined)
  if (fresh(k, FRESH_MS)) return Promise.resolve(recall<string>(k))
  let now = asking.get(k)
  if (!now) asking.set(k, now = ask(v, BY_ADDED, 0, 1).then((r) => keep(k, `${r.TotalRecordCount}|${r.Items[0]?.Id}`)).finally(() => asking.delete(k)))
  return now
}

const key = (v: Item, s: Sort) => `library:${v.Id}|${v.Type}|${types(v)}|${s.key}`
export const lastPage = (v: Item, s: Sort) => recall<FirstPage>(key(v, s))
export const isFresh = (v: Item, s: Sort) => fresh(key(v, s), FRESH_MS)
export const bringPage = (v: Item, s: Sort) => bring([key(v, s)])
export async function firstPage(v: Item, s: Sort): Promise<FirstPage> {
  const k = key(v, s)
  await bring([k])
  const old = recall<FirstPage>(k), stamp = await stampOf(v), front = s.first?.ids.slice(0, PAGE).join()
  if (old && stamp && old.stamp === stamp && old.front === front && holds(k) && Date.now() - old.read < DAY) { confirm(k); return old }
  const r = await ask(v, s, 0, PAGE)
  return keep(k, { items: steady(old?.items, merge(r.Items)), got: r.got, total: r.Items.length ? r.TotalRecordCount : 0, stamp, front, read: Date.now() })
}
