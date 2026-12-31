// TMDB, for users who enter a key of their own (Settings). Without one nothing here is called.
import type { ChartKind, ProviderIds } from './charts'

const TIMEOUT_MS = 12_000, PAGES = 3
const path = (kind: ChartKind) => (kind === 'Movie' ? 'movie' : 'tv')
export const looksLikeKey = (s: string) => /^[0-9a-f]{32}$/i.test(s)

const ask = (what: string, key: string, params: Record<string, string | number> = {}) =>
  fetch(`https://api.themoviedb.org/3/${what}?${new URLSearchParams({ ...params, api_key: key })}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })

async function list(what: string, key: string, pages: number, params: Record<string, string> = {}): Promise<ProviderIds[]> {
  const out: ProviderIds[] = []
  for (let page = 1; page <= pages; page++) {
    const r = await ask(what, key, { ...params, page })
    if (!r.ok) throw new Error(`HTTP ${r.status} from TMDB`)
    const p = await r.json() as { results?: { id: number }[]; total_pages?: number }
    out.push(...(p.results ?? []).map((x) => ({ tmdb: String(x.id) })))
    if (page >= (p.total_pages ?? 1)) break
  }
  return out
}

/** Whether TMDB takes this key. Fails when TMDB can't be reached, which says nothing about the key. */
export async function accepts(key: string): Promise<boolean> {
  const r = await ask('configuration', key)
  if (r.ok || r.status === 401) return r.ok
  throw new Error(`HTTP ${r.status} from TMDB`)
}

/** Titles made in Mandarin (zh) or Cantonese (cn). For shows, news, reality and talk shows are left out. */
const chinese = (kind: ChartKind, key: string, pages: number, sort_by: string, more: Record<string, string> = {}) =>
  list(`discover/${path(kind)}`, key, pages, { with_original_language: 'zh|cn', sort_by, ...(kind === 'Series' && { without_genres: '10763,10764,10767' }), ...more })

/** What is popular now, then what most people know. */
export const inChinese = async (kind: ChartKind, key: string) => [...await chinese(kind, key, PAGES, 'popularity.desc'), ...await chinese(kind, key, 1, 'vote_count.desc')]

/** What came out within a year, most popular first. */
export function newInChinese(kind: ChartKind, key: string) {
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10), date = kind === 'Movie' ? 'primary_release_date' : 'first_air_date'
  return chinese(kind, key, 2, 'popularity.desc', { [`${date}.gte`]: day(365), [`${date}.lte`]: day(0) })
}

/** The films and shows most looked at today, ranked together. */
export async function trendingToday(key: string): Promise<Record<ChartKind, ProviderIds[]>> {
  const out: Record<ChartKind, ProviderIds[]> = { Movie: [], Series: [] }
  for (let page = 1, rank = 0; page <= PAGES; page++) {
    const r = await ask('trending/all/day', key, { page })
    if (!r.ok) throw new Error(`HTTP ${r.status} from TMDB`)
    for (const x of ((await r.json()) as { results?: { id: number; media_type: string }[] }).results ?? []) {
      const kind = x.media_type === 'movie' ? 'Movie' : x.media_type === 'tv' ? 'Series' : undefined
      if (kind) out[kind].push({ tmdb: String(x.id), rank: rank++ })
    }
  }
  return out
}

/** What people who liked this title like too. */
export const recommended = (kind: ChartKind, tmdbId: string, key: string) => list(`${path(kind)}/${tmdbId}/recommendations`, key, 2)
