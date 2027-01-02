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

const PICTURES = 'https://image.tmdb.org/t/p', SIZES = [185, 342, 500, 780, 1280], NEARLY = 0.85
/** Whether a server's tag for a picture is the name TMDB has for it. Emby's own tags have no capitals. */
export const isPicture = (tag: string) => /^(?=.*[A-Z])[A-Za-z0-9]{24,28}$/.test(tag)
/** The address of a picture, in the smallest size that will do. */
export const picture = (tag: string, width: number, type: 'jpg' | 'png') => { const w = SIZES.find((x) => x >= width * NEARLY); return `${PICTURES}/${w ? `w${w}` : 'original'}/${tag}.${type}` }

/** A backdrop at least this wide and without words on it, or nothing when TMDB has none. */
export async function backdrop(kind: ChartKind, tmdbId: string, key: string, width: number): Promise<string | undefined> {
  const r = await ask(`${path(kind)}/${tmdbId}/images`, key, { include_image_language: 'null' })
  // A title TMDB doesn't know has no pictures there either.
  if (r.status === 404) return
  if (!r.ok) throw new Error(`HTTP ${r.status} from TMDB`)
  // TMDB puts the best rated first.
  const best = ((await r.json()) as { backdrops?: { file_path: string; width: number; height: number; iso_639_1: string | null }[] }).backdrops?.find((b) => !b.iso_639_1 && b.width >= width && Math.abs(b.width / b.height - 16 / 9) < 0.1)
  return best && `${PICTURES}/original${best.file_path}`
}
