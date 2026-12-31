// The lists behind the recommendations, from open sources that let a web page read them.
// Titles come as provider ids, never as names: names are translated, reused and remade.
//   Cinemeta, Stremio's public catalog: what is popular worldwide, by genre and by year
//   TMDB, only with a key of the user's own: what is popular in Chinese (see tmdb.ts)
// Nothing about the user or the library is sent to any of them.
import { inChinese, newInChinese, trendingToday } from './tmdb'

/** Rank is a place on a list that films and shows share. */
export interface ProviderIds { imdb?: string; tmdb?: string; rank?: number }
export type ChartKind = 'Movie' | 'Series'
export const GENRES = ['Sci-Fi', 'Action', 'Crime', 'Comedy', 'Animation', 'Horror', 'Romance', 'Documentary'] as const
/** Every list there is: a genre's under its name, and these four. */
export type ListName = 'trending' | 'today' | 'chinese' | 'new' | (typeof GENRES)[number]
export type Lists = Partial<Record<ListName, ProviderIds[]>>
export type Charts = Record<ChartKind, Lists>
export interface ChartSource { popular(tmdbKey?: string): Promise<Charts>; others(tmdbKey?: string): Promise<Charts> }

const TIMEOUT_MS = 12_000, AT_ONCE = 2
const KINDS: ChartKind[] = ['Movie', 'Series']

/** One page of about 50 titles. */
async function cinemeta(kind: ChartKind, list: string): Promise<ProviderIds[]> {
  const res = await fetch(`https://v3-cinemeta.strem.io/catalog/${kind === 'Movie' ? 'movie' : 'series'}/${list}.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status} from Cinemeta`)
  const r = await res.json() as { metas?: { imdb_id?: string; moviedb_id?: number | string }[] }
  return (r.metas ?? []).map((m) => ({ imdb: m.imdb_id, tmdb: m.moviedb_id ? String(m.moviedb_id) : undefined }))
}

/** Takes from the lists in turn, each title once. */
export function interleave(...lists: ProviderIds[][]): ProviderIds[] {
  const seen = new Set<string>(), out: ProviderIds[] = []
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) {
    const x = l[i], ids = x ? [x.imdb, x.tmdb].filter((v): v is string => !!v) : []
    if (!ids.length || ids.some((v) => seen.has(v))) continue
    ids.forEach((v) => seen.add(v)); out.push(x)
  }
  return out
}

/** The live lists. One that can't be read is left out, so that yesterday's can stand in for it. */
export const liveCharts: ChartSource = {
  /** What is popular today, with new titles in Chinese in between for those who have a TMDB key. */
  async popular(tmdbKey) {
    const ranked = tmdbKey ? trendingToday(tmdbKey).catch(() => undefined) : undefined
    const of = async (kind: ChartKind): Promise<Lists> => {
      const lists = await Promise.all([cinemeta(kind, 'top'), tmdbKey ? newInChinese(kind, tmdbKey) : []].map((l) => Promise.resolve(l).catch((): ProviderIds[] => [])))
      const trending = interleave(...lists)
      const today = (await ranked)?.[kind]
      return { ...(trending.length && { trending }), ...(today && { today }) }
    }
    const [Movie, Series] = await Promise.all([of('Movie'), of('Series')])
    return { Movie, Series }
  },

  /** The other lists, a few at a time: they are wanted later and must not hold up the interface. */
  async others(tmdbKey) {
    const out: Charts = { Movie: {}, Series: {} }, year = new Date().getFullYear()
    const jobs: (() => Promise<unknown>)[] = KINDS.flatMap((kind) => [
      ...GENRES.map((g) => async () => { out[kind][g] = await cinemeta(kind, `top/genre=${g}`) }),
      // Early in a year most of what is new is from the last one.
      async () => { out[kind].new = [...await cinemeta(kind, `year/genre=${year}`), ...await cinemeta(kind, `year/genre=${year - 1}`)] },
      ...(tmdbKey ? [async () => { out[kind].chinese = interleave(await inChinese(kind, tmdbKey)) }] : []),
    ])
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let j; (j = jobs.shift());) await j().catch(() => {}) }))
    return out
  },
}
