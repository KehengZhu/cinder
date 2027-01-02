// The same film or show is often on the server several times, once per quality. These are shown as
// one title with a choice of version. Nothing changes on the server.
import type { ProviderIds } from './charts'
import type { Item, MediaSource } from './types'
import { dolbyVision } from '../platform/webos'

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
/** The file of this film or episode that was chosen by hand. */
export const handPicked = (i: Item) => { const p = remembered(i); return p?.byHand && p.item === i.Id ? p.source : undefined }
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
/**
 * Dolby Vision profile 5, which has no picture for other screens. Some servers call it SDR. What gives it away is that
 * nothing is said about its colors: a 4K film in 10 bits that really is SDR or HDR says which. An LG set without Dolby Vision refuses it in any container.
 */
function isProfile5(s?: MediaSource): boolean {
  const v = video(s)
  if (/profile_?5/i.test(v?.ExtendedVideoSubType ?? '')) return true
  return v?.Codec?.toLowerCase() === 'hevc' && /10/.test(v.Profile ?? '') && (v.Width ?? 0) >= 3000 && !v.ColorTransfer && !v.ColorPrimaries && !/hdr|hlg|dolby/i.test(`${v.VideoRange} ${v.ExtendedVideoType}`)
}
/** Whether the TV can open this file, as far as the server's answer tells. It opens no disc images. */
export const opens = (s?: MediaSource) => !/iso|bdmv|dvd/i.test(s?.Container ?? '') && (dolbyVision() || !isProfile5(s))
export function range(s?: MediaSource): 'SDR' | 'HDR' | 'Dolby Vision' {
  const v = video(s), x = `${v?.VideoRange ?? ''} ${v?.ExtendedVideoType ?? ''}`
  return /dolby/i.test(x) || isProfile5(s) ? 'Dolby Vision' : /hdr|hlg|hyper|hybrid/i.test(x) ? 'HDR' : 'SDR'
}

// ---- Sharpness ----
// Resolution alone says little: a 4K file with the bits of a 1080p one has lost the detail that 4K
// is for. So the picture is judged by the bits it has for its size. What a file was made from, such
// as 4K enlarged from a 2K master, is not something the server knows.

/** How far a codec's bits go, next to HEVC's. */
const EFFICIENCY: Record<string, number> = { av1: 1.25, hevc: 1, vp9: 0.9, h264: 0.6, vc1: 0.5, mpeg4: 0.4, mpeg2video: 0.3 }
/** HEVC bits a second that a 1080p film at 24 frames a second needs to keep its detail. */
const ENOUGH = 5_000_000
/** Bits beyond enough still add a little, up to this many times as much. */
const PLENTY = 4

/** No film is outside of these. A server that has the length or the size of a file wrong works out a rate that is. */
const LEAST_BITS = 50_000, MOST_BITS = 200_000_000
const likely = (bits = 0) => (bits > LEAST_BITS && bits < MOST_BITS ? bits : undefined)
/** Bits a second of the whole file. */
export const fileBitrate = (s?: MediaSource) => likely(s?.Bitrate) ?? (s?.Size && s.RunTimeTicks ? likely((s.Size * 8) / (s.RunTimeTicks / 1e7)) : undefined)
/** Bits a second of the picture alone. Servers often give the whole file's rate as the picture's. */
export function videoBitrate(s?: MediaSource): number | undefined {
  const own = likely(video(s)?.BitRate), whole = fileBitrate(s)
  if (own && (!whole || own < whole)) return own
  if (!whole) return undefined
  const sound = (s?.MediaStreams ?? []).reduce((n, m) => n + (m.Type === 'Audio' && !m.IsExternal ? m.BitRate ?? 0 : 0), 0)
  return Math.max(whole - sound, whole / 2)
}

/** The detail a file can show, where 1 is a 1080p film with enough bits and 4 is the same in 4K. */
export function sharpness(s?: MediaSource): number {
  const v = video(s)
  // Black bars, whether cut off or left in, and narrow pictures make no difference to the scale.
  const width = Math.max(v?.Width ?? 0, ((v?.Height ?? 0) * 16) / 9), size = (width / 1920) ** 2
  const bits = videoBitrate(s)
  if (!size || !bits) return size
  const fps = v?.RealFrameRate || v?.AverageFrameRate || 24
  const fed = (bits * (EFFICIENCY[v?.Codec?.toLowerCase() ?? ''] ?? 1)) / (ENOUGH * size * Math.sqrt(Math.max(fps, 24) / 24))
  // Too few bits cost more than fewer pixels would: the codec smears what it cannot afford. Squared, 4K
  // needs twice the bits of 1080p to be as sharp. Measured on films that had 1.6 times and were softer.
  return size * (fed < 1 ? fed ** 2 : Math.min(fed, PLENTY) ** 0.25)
}

/** The best that SD, 720p and 1080p files reach. A file counts as the resolution whose lesser it beats. */
const BEST = [854, 1280, 1920].map((w) => (w / 1920) ** 2 * PLENTY ** 0.25)
const level = (s?: MediaSource) => BEST.filter((x) => sharpness(s) > x).length

/** Files whose sharpness differs by less than this many times look the same. */
const VISIBLE = 1.15
/**
 * Orders files best first: those the TV can open and the server knows, then those of no more than so many bits a second or as little
 * above as can be, then those the viewer can follow, of these the sharpest, then among those about as sharp SDR when that is preferred, then the best subtitled, then
 * the sharper again as far as it can be seen, then the best labeled.
 */
export function byQuality(a: MediaSource | undefined, b: MediaSource | undefined, preferSdr: boolean, subtitles: (s: MediaSource) => number, most = Infinity, labels: (s: MediaSource) => number = () => 0, follows: (s: MediaSource) => boolean = () => true): number {
  const rank = (s?: MediaSource) => [opens(s) ? 1 : 0, video(s) ? 1 : 0, -Math.max(0, (fileBitrate(s) ?? 0) - most) || 0, s && follows(s) ? 1 : 0, level(s), preferSdr && range(s) === 'SDR' ? 1 : 0, s ? subtitles(s) : 0, Math.round(Math.log(sharpness(s) || 0.01) / Math.log(VISIBLE)), s ? labels(s) : 0, sharpness(s), s?.Size ?? 0]
  const x = rank(a), y = rank(b), i = x.findIndex((v, k) => v !== y[k])
  return i < 0 ? 0 : y[i] - x[i]
}
