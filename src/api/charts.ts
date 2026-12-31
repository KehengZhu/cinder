// What people are watching now, from two open sources that need no key and let a web page read them.
// Titles come as provider ids, never as names: names are translated, reused and remade.
//   Cinemeta, Stremio's public catalog: what is popular worldwide, mostly in English
//   Chinese Wikipedia's most read pages, turned into ids by Wikidata: what is popular in Chinese
// Nothing about the user or the library is sent to either.
export interface ProviderIds { imdb?: string; tmdb?: string }
export type ChartKind = 'Movie' | 'Series'
type Charts = Record<ChartKind, ProviderIds[]>

const TIMEOUT_MS = 12_000, FROM_EACH = 45, PAGES = 600, DAY = 86_400_000

async function json<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${new URL(url).host}`)
  return r.json()
}

async function cinemeta(kind: ChartKind): Promise<ProviderIds[]> {
  const r = await json<{ metas?: { imdb_id?: string; moviedb_id?: number | string }[] }>(`https://v3-cinemeta.strem.io/catalog/${kind === 'Movie' ? 'movie' : 'series'}/top.json`)
  return (r.metas ?? []).map((m) => ({ imdb: m.imdb_id, tmdb: m.moviedb_id ? String(m.moviedb_id) : undefined }))
}

async function mostRead(): Promise<string[]> {
  // A day's list is published some hours after that day ends.
  for (const back of [1, 2]) {
    const day = new Date(Date.now() - back * DAY).toISOString().slice(0, 10).replaceAll('-', '/')
    try {
      const r = await json<{ items: { articles: { article: string }[] }[] }>(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/zh.wikipedia/all-access/${day}`)
      return r.items[0].articles.slice(0, PAGES).map((a) => a.article.replaceAll('_', ' '))
    } catch { /* The day before, then. */ }
  }
  return []
}

async function wikipedia(): Promise<Charts> {
  const pages = await mostRead()
  if (!pages.length) return { Movie: [], Series: [] }
  // P345 is the IMDb id, P4947 a film's TMDB id and P4983 a show's.
  const query = `SELECT ?n ?imdb ?film ?show WHERE { VALUES ?n { ${pages.map((p) => `${JSON.stringify(p)}@zh`).join(' ')} } ?a schema:name ?n; schema:isPartOf <https://zh.wikipedia.org/>; schema:about ?i. OPTIONAL { ?i wdt:P345 ?imdb } OPTIONAL { ?i wdt:P4947 ?film } OPTIONAL { ?i wdt:P4983 ?show } FILTER(BOUND(?film) || BOUND(?show) || STRSTARTS(?imdb, "tt")) }`
  type Row = Partial<Record<'n' | 'imdb' | 'film' | 'show', { value: string }>>
  const r = await json<{ results: { bindings: Row[] } }>('https://query.wikidata.org/sparql?format=json', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `query=${encodeURIComponent(query)}` })
  const place = new Map(pages.map((p, i) => [p, i]))
  const rows = r.results.bindings.sort((a, b) => (place.get(a.n!.value) ?? PAGES) - (place.get(b.n!.value) ?? PAGES))
  const out: Charts = { Movie: [], Series: [] }
  for (const x of rows) {
    const imdb = x.imdb?.value.startsWith('tt') ? x.imdb.value : undefined
    // Without a TMDB id the kind is unknown. The library search looks for one kind, which settles it.
    if (x.film || !x.show) out.Movie.push({ imdb, tmdb: x.film?.value })
    if (x.show || !x.film) out.Series.push({ imdb, tmdb: x.show?.value })
  }
  return out
}

/** Takes from the lists in turn, each title once. */
export function interleave(...lists: ProviderIds[][]): ProviderIds[] {
  const seen = new Set<string>(), out: ProviderIds[] = []
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) {
    const x = l[i], ids = x ? [x.imdb, x.tmdb].filter((v): v is string => !!v) : []
    if (!ids.length || ids.some((v) => seen.has(v))) continue
    ids.forEach((v) => seen.add(v)); out.push(x)
  }
  return out
}

/** Today's charts, most popular first. When a source is down the other fills in. */
export async function charts(): Promise<Charts> {
  const [films, shows, wiki] = await Promise.allSettled([cinemeta('Movie'), cinemeta('Series'), wikipedia()])
  const of = (r: PromiseSettledResult<ProviderIds[]>) => (r.status === 'fulfilled' ? r.value : []).slice(0, FROM_EACH)
  const read = wiki.status === 'fulfilled' ? wiki.value : { Movie: [], Series: [] }
  return { Movie: interleave(of(films), read.Movie.slice(0, FROM_EACH)), Series: interleave(of(shows), read.Series.slice(0, FROM_EACH)) }
}
