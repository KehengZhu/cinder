import type { Item, LibraryQuery } from '../api/types'
import { merge } from '../api/versions'
import { server } from './app'
import { fresh, keep, recall, steady } from './cache'

export const FAVORITES = 'Favorites', PAGE = 84
export type Sort = Pick<LibraryQuery, 'sortBy' | 'sortOrder'>
export const BY_ADDED: Sort = { sortBy: 'DateCreated,SortName', sortOrder: 'Descending' }
export interface FirstPage { items: Item[]; got: number; total: number }

const types = (v: Item) => (v.Type === FAVORITES ? 'Movie,Series' : v.CollectionType === 'movies' ? 'Movie' : v.CollectionType === 'tvshows' ? 'Series' : v.CollectionType === 'boxsets' ? 'BoxSet' : 'Movie,Series,Video,MusicVideo')
export const ask = (v: Item, sort: Sort, start: number, limit: number) => server().library({ parentId: v.Id || undefined, favorites: v.Type === FAVORITES || undefined, types: types(v), start, limit, ...sort })

const key = (v: Item, s: Sort) => `library:${v.Id}|${v.Type}|${types(v)}|${s.sortBy}`
export const lastPage = (v: Item, s: Sort) => recall<FirstPage>(key(v, s))
export const isFresh = (v: Item, s: Sort) => fresh(key(v, s))
export async function firstPage(v: Item, s: Sort): Promise<FirstPage> {
  const r = await ask(v, s, 0, PAGE), got = r.Items.length
  return keep(key(v, s), { items: steady(lastPage(v, s)?.items, merge(r.Items)), got, total: got ? r.TotalRecordCount : 0 })
}
