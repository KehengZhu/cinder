// Subtitles from the internet, in Chinese and English only. With a key they come straight from OpenSubtitles and stay on
// the TV. Otherwise the server looks for them and keeps them. Only its answer says whether this user may: what it says
// about a user's rights need not be what it goes by.
import { fetchSubtitle, findSubtitles, SubtitleProblem, type Wanted } from '../api/opensubtitles'
import type { FoundSubtitle, Item, MediaSource, MediaStream } from '../api/types'
import { HttpError } from '../api/emby'
import { ids } from '../api/versions'
import { onServer, server, settings } from '../state/app'
import { getCues, readCues } from './subtitles'
import { parseVtt, type Cue } from './vtt'

export type Group = 'zh' | 'en'
export type OnlineProblem = 'subtitleKeyBad' | 'subtitleLimit' | 'subtitleDown' | 'subtitleSetup'
/** A subtitle found online, as a track of the file. */
export interface OnlineTrack { found: FoundSubtitle; from: 'service' | 'server'; stream: MediaStream }

const FIRST_INDEX = -1000
let serial = FIRST_INDEX
const tracks = new WeakMap<MediaStream, OnlineTrack>()
export const onlineTrack = (s: MediaStream) => tracks.get(s)
const TITLES = { both: '简英双语', simplified: '简体', traditional: '繁體', zh: '', en: '' }
function asTrack(found: FoundSubtitle, from: OnlineTrack['from']): OnlineTrack {
  const stream: MediaStream = { Index: serial--, Type: 'Subtitle', Codec: 'srt', Language: found.language === 'en' ? 'eng' : 'chi', Title: TITLES[found.language], IsExternal: true, IsTextSubtitleStream: true }
  const t = { found, from, stream }
  tracks.set(stream, t)
  return t
}

// ---- Choosing ----
const KINDS: [string, RegExp][] = [['web', /\bweb([ .-]?(dl|rip))?\b|\b(nf|amzn|dsnp|hmax|atvp)\b/i], ['disc', /\b(blu-?ray|bdrip|brrip|bdremux|remux|uhd)\b/i], ['tv', /\b(hdtv|pdtv)\b/i], ['dvd', /\bdvd(rip|scr)?\b/i]]
const kind = (s: string) => KINDS.find(([, r]) => r.test(s))?.[0]
const team = (s: string) => s.replace(/\.(mkv|mp4|ts|srt|ass)$/i, '').match(/-([a-z0-9]{2,})(?:\W*(?:en|zh|chs|cht)\W*)?$/i)?.[1].toLowerCase()
/** How far a subtitle can be trusted to be whole and in time with this file. Files cut from the same source run alike. */
export function worth(f: FoundSubtitle, file: string, both: boolean): number {
  const language = f.language === 'both' ? (both ? 6 : 1) : f.language === 'traditional' ? -6 : 0
  const a = kind(file), b = kind(f.name), same = a && b ? (a === b ? 3 : -2) : 0
  const t = team(file), group = t && t === team(f.name) ? 3 : 0
  return (f.exact ? 20 : 0) + language + same + group + (f.trusted ? 2 : 0) - (f.impaired ? 2 : 0) + Math.log10(1 + f.downloads) * 2
}
export const isChinese = (f: FoundSubtitle) => f.language !== 'en'
/** Another episode, or one part of several. */
const wrongPart = (f: FoundSubtitle, i: Item) => {
  const m = i.Type === 'Episode' ? f.name.match(/\bs(\d{1,2})[ .]?e(\d{1,3})\b/i) : null
  return (!!m && (Number(m[1]) !== (i.ParentIndexNumber ?? 1) || Number(m[2]) !== i.IndexNumber)) || /\bcd[1-9]\b/i.test(f.name)
}

const fileName = (s: MediaSource) => s.Name ?? ''
async function wantedOf(i: Item): Promise<Wanted> {
  if (i.Type !== 'Episode' || !i.SeriesId) return ids(i)
  const show = ids(await server().item(i.SeriesId))
  return { parentImdb: show.imdb, parentTmdb: show.tmdb, season: i.ParentIndexNumber, episode: i.IndexNumber }
}

/** The best first, for each language. */
export async function findOnline(i: Item, s: MediaSource): Promise<Record<Group, OnlineTrack[]>> {
  const key = settings().subtitleKey, from = key ? 'service' : 'server'
  let get: (g: Group) => Promise<FoundSubtitle[]>
  if (key) { const w = await wantedOf(i); get = (g) => findSubtitles(w, g === 'zh' ? 'ze,zh-cn,zh-tw' : 'en', key) }
  else get = (g) => server().findSubtitles(i.Id, s.Id, g)
  const got = await Promise.allSettled([get('zh'), get('en')])
  // One language is worth showing when the other fails.
  if (got.every((r) => r.status === 'rejected')) throw (got[0] as PromiseRejectedResult).reason
  const file = fileName(s), both = settings().subtitleLang === 'dual'
  const order = (r: PromiseSettledResult<FoundSubtitle[]>) => (r.status === 'fulfilled' ? r.value : []).filter((f) => !wrongPart(f, i)).map((f) => ({ f, n: worth(f, file, both) })).sort((a, b) => b.n - a.n).map(({ f }) => asTrack(f, from))
  return { zh: order(got[0]), en: order(got[1]) }
}

export function problemOf(e: unknown): OnlineProblem {
  const k = e instanceof SubtitleProblem ? e.kind : e instanceof HttpError && (e.status === 401 || e.status === 403) ? 'key' : 'down'
  return k === 'limit' ? 'subtitleLimit' : k === 'key' ? (settings().subtitleKey ? 'subtitleKeyBad' : 'subtitleSetup') : 'subtitleDown'
}

// ---- Loading ----
const AD = /opensubtitles|osdb\.link|subscene|yts\.|advertise your product|support us and become/i
const clean = (c: Cue[]) => c.filter((x) => !AD.test(x.text))
/** Cues of a track found online. Once read they are on the TV, and no longer count toward the day's limit. */
export function onlineCues(t: OnlineTrack, itemId: string, sourceId: string): Promise<Cue[]> {
  const { id } = t.found
  return getCues(`online:${t.from}:${id}`, async () => {
    if (t.from === 'service') return clean(parseVtt(await fetchSubtitle(id, settings().subtitleKey, account())))
    const index = await server().saveSubtitle(itemId, sourceId, id)
    return clean(await readCues(server().subtitleUrl(itemId, sourceId, index)))
  })
}
const account = () => { const { subtitleUser: user, subtitlePassword: password } = settings(); return user ? { user, password } : undefined }
const WHOLE = 0.7
/** Whether the lines go on for nearly as long as the film. */
export const isWhole = (c: Cue[], seconds: number) => c.length > 0 && (!seconds || c.at(-1)!.end > seconds * WHOLE)

// ---- What was chosen for a title ----
const KEY = 'cinder.online', KEEP = 200
type Kept = Record<string, { at: number; list: { found: FoundSubtitle; from: OnlineTrack['from'] }[] }>
const read = (): Kept => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
/** Keeps what was chosen for this file, in the order it is shown. Nothing forgets it. */
export function keepOnline(sourceId: string, list: OnlineTrack[]) {
  const all = read()
  delete all[sourceId]; delete all[onServer(sourceId)]
  if (list.length) all[onServer(sourceId)] = { at: Date.now(), list: list.map(({ found, from }) => ({ found, from })) }
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).sort(([, a], [, b]) => b.at - a.at).slice(0, KEEP))))
}
export const keptOnline = (sourceId: string) => ((read()[onServer(sourceId)] ?? read()[sourceId])?.list ?? []).map((x) => asTrack(x.found, x.from))
