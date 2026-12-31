// The same film or show is often on the server several times, once per quality. These are shown as
// one title with a choice of version. Nothing changes on the server.
import type { ProviderIds } from './charts'
import type { Item, MediaSource } from './types'

/** TMDB ids sometimes come with a slug: "171802-blade-runner-2099". Key case varies too. */
export function ids(i: Item) {
  const p = Object.fromEntries(Object.entries(i.ProviderIds ?? {}).map(([k, v]) => [k.toLowerCase(), String(v ?? '')]))
  return { tmdb: p.tmdb?.match(/^\d+/)?.[0], imdb: p.imdb?.match(/^tt\d+/)?.[0], tvdb: p.tvdb }
}

/** The provider id that names a title. */
export function providerId(i: Item): string | undefined {
  const p = ids(i)
  return p.tmdb ? `tmdb.${p.tmdb}` : p.imdb ? `imdb.${p.imdb}` : p.tvdb ? `tvdb.${p.tvdb}` : undefined
}

/** Puts found items in the order of the wanted ids. IMDb ids that disagree rule a match out. */
export function inOrder(wanted: ProviderIds[], found: Item[]): Item[] {
  const byImdb = new Map<string, number>(), byTmdb = new Map<string, number>()
  wanted.forEach((w, n) => { if (w.imdb) byImdb.set(w.imdb, n); if (w.tmdb) byTmdb.set(w.tmdb, n) })
  const placed = found.flatMap((item) => {
    const p = ids(item)
    let n = p.imdb ? byImdb.get(p.imdb) : undefined
    if (n === undefined && p.tmdb) { n = byTmdb.get(p.tmdb); if (n !== undefined && p.imdb && wanted[n].imdb) n = undefined }
    return n === undefined ? [] : [{ n, item }]
  })
  return placed.sort((a, b) => a.n - b.n).map((x) => x.item)
}

/** Equal for copies of one title. Remakes share a name but not a provider id or a year. */
export function identity(i: Item): string {
  if (i.Type === 'Episode' && i.SeriesName && i.IndexNumber != null) return `Episode:${i.SeriesName}|${i.ParentIndexNumber}|${i.IndexNumber}`
  if (i.Type !== 'Movie' && i.Type !== 'Series') return i.Id
  return `${i.Type}:${providerId(i) ?? `${i.Name}|${i.ProductionYear}`}`
}

// ---- The version last watched ----
const KEY = 'cinder.versions', KEEP = 500
/** By hand is a choice made in the version menu, which stands. Otherwise it is only what played last. */
export interface Pick { item: string; source?: string; byHand?: boolean }
let picks: Map<string, Pick>
try { picks = new Map(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { picks = new Map() }
export const remembered = (i: Item) => picks.get(identity(i))
export function remember(i: Item, pick: Pick) {
  const k = identity(i), had = picks.get(k)
  if (had && had.item === pick.item && had.source === pick.source && (had.byHand || !pick.byHand)) return
  picks.delete(k); picks.set(k, pick)
  while (picks.size > KEEP) picks.delete(picks.keys().next().value!)
  localStorage.setItem(KEY, JSON.stringify([...picks]))
}

/** One entry per title, in the place of its first copy: the copy last watched, else the first. */
export function merge(items: Item[]): Item[] {
  const at = new Map<string, number>(), out: Item[] = []
  for (const i of items) {
    const k = identity(i), n = at.get(k)
    if (n === undefined) { at.set(k, out.length); out.push(i) } else if (picks.get(k)?.item === i.Id) out[n] = i
  }
  return out
}

// ---- Versions ----
/** One playable version. For a show, item is that copy of the show and source stands for its episodes. */
export interface Version { key: string; item: Item; source?: MediaSource; episodes?: number }

const video = (s?: MediaSource) => s?.MediaStreams?.find((m) => m.Type === 'Video')
export function resolution(s?: MediaSource): string {
  const v = video(s), w = v?.Width ?? 0
  return w >= 3000 ? '4K' : w >= 1800 ? '1080p' : w >= 1200 ? '720p' : v?.Height ? `${v.Height}p` : ''
}
export function range(s?: MediaSource): 'SDR' | 'HDR' | 'Dolby Vision' {
  const v = video(s), x = `${v?.VideoRange ?? ''} ${v?.ExtendedVideoType ?? ''}`
  return /dolby/i.test(x) ? 'Dolby Vision' : /hdr|hlg|hyper|hybrid/i.test(x) ? 'HDR' : 'SDR'
}

/** Orders files best first: the sharpest, then SDR when that is preferred, then the best subtitled, then the largest. */
export function byQuality(a: MediaSource | undefined, b: MediaSource | undefined, preferSdr: boolean, subtitles: (s: MediaSource) => number): number {
  const rank = (s?: MediaSource) => [['720p', '1080p', '4K'].indexOf(resolution(s)), preferSdr && range(s) === 'SDR' ? 1 : 0, s ? subtitles(s) : 0, s?.Size ?? 0]
  const x = rank(a), y = rank(b), i = x.findIndex((v, k) => v !== y[k])
  return i < 0 ? 0 : y[i] - x[i]
}
