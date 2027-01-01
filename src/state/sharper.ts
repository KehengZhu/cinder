// Larger backdrops from TMDB, for titles whose picture on the server is too small for the page. Only with a TMDB key.
import { backdrop } from '../api/tmdb'
import type { Item } from '../api/types'
import { ids } from '../api/versions'
import { W } from '../ui/painter'
import { server, settings } from './app'
import { bring, keep, recall } from './cache'

/** The name these are kept under. Read before the first page, so that a title opens with the larger picture at once. */
export const KEPT = 'sharper'
const MOST = 400, AGAIN_MS = 30 * 86_400_000
/** By title: the address, or nothing when TMDB has no such picture, and when that was found out. */
type Found = Record<string, { src?: string; at: number }>
const titleOf = (i: Item) => i.SeriesId ?? i.Id
const looking = new Map<string, Promise<string | undefined>>()

/** The larger picture, if one was found before. */
export const knownSharper = (i: Item) => (settings().tmdbKey ? recall<Found>(KEPT)?.[titleOf(i)]?.src : undefined)

async function look(i: Item, key: string): Promise<string | undefined> {
  const id = titleOf(i)
  await bring([KEPT])
  const had = recall<Found>(KEPT)?.[id]
  if (had && (had.src || Date.now() - had.at < AGAIN_MS)) return had.src
  // An episode has a number of its own on TMDB, but the picture is that of its show.
  const own = id === i.Id && ids(i).tmdb ? i : await server().item(id), tmdb = ids(own).tmdb
  if (own.Type !== 'Movie' && own.Type !== 'Series') return
  const src = tmdb && await backdrop(own.Type, tmdb, key, W) || undefined
  const all = Object.entries({ ...recall<Found>(KEPT), [id]: { src, at: Date.now() } })
  keep<Found>(KEPT, Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, MOST)))
  return src
}

/** Looks for a larger picture on TMDB, once for each title. Nothing when there is none, or TMDB can't be reached. */
export function sharper(i: Item): Promise<string | undefined> {
  const key = settings().tmdbKey, id = titleOf(i)
  if (!key) return Promise.resolve(undefined)
  let p = looking.get(id)
  if (!p) { looking.set(id, p = look(i, key).catch(() => undefined)); void p.then(() => looking.delete(id)) }
  return p
}
