// Text subtitles: choosing the Chinese and English pair, and getting them without holding up the film.
import type { MediaStream } from '../api/types'
import { trackKey } from './tracks'
import { parseVtt, type Cue } from './vtt'

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/
const TWO_IN_ONE = /双语|雙語|简英|簡英|繁英|中英|bilingual|\b(chs|cht|sc|tc)\s*[&+_./ -]\s*eng?\b/i
const BURNED = /内嵌|內嵌|硬字|中字|\bhard-?subs?\b|\bhc\b/i
const name = (s: MediaStream) => `${s.Title ?? ''} ${s.DisplayTitle ?? ''}`

export const isText = (s: MediaStream) => s.IsTextSubtitleStream !== false && !/pgs|dvd|dvb|vob/i.test(s.Codec ?? '')
/** Whether Cinder can show this track of this file: text, or the pictures of a disc, which it reads from a Matroska file itself, see pgs.ts. */
export const shows = (s: MediaStream, container = '') => isText(s) || (/pgs/i.test(s.Codec ?? '') && !s.IsExternal && /mkv|matroska/i.test(container))
export const CHINESE = /^(zh|zho|cmn|yue|simplified|traditional)\b/
const chinese = (s: MediaStream) => CHINESE.test(trackKey(s)) || /中文|chinese/i.test(name(s))
const english = (s: MediaStream) => !chinese(s) && (/^en/.test(trackKey(s)) || /english|英文|英语|英語/i.test(name(s)))

/** Forced tracks hold only a few lines, signs and such. One with both languages is a whole one that was marked wrong. */
export const whole = (s: MediaStream) => !s.IsForced || TWO_IN_ONE.test(name(s))

export interface Pair { main: MediaStream; second?: MediaStream }

/** The plainest full English text. */
export function englishOf(streams: MediaStream[]): MediaStream | undefined {
  const en = streams.filter((s) => isText(s) && english(s) && !s.IsForced && !/comment|评论|評論/i.test(name(s)))
  return en.find((s) => !/sdh|\bcc\b|hearing/i.test(name(s))) ?? en[0]
}

/** Chinese text, Simplified if there is any. */
export function chineseOf(streams: MediaStream[]): MediaStream | undefined {
  const zh = streams.filter((s) => isText(s) && chinese(s) && !s.IsForced)
  return zh.find((s) => trackKey(s) === 'simplified') ?? zh.find((s) => trackKey(s) !== 'traditional') ?? zh[0]
}

/** Chinese over English, when the file has both as text. One track that already holds both counts. */
export function findPair(streams: MediaStream[]): Pair | undefined {
  const text = streams.filter(isText)
  const both = text.find((s) => TWO_IN_ONE.test(name(s)))
  if (both) return { main: both }
  const main = chineseOf(streams)
  const second = englishOf(streams)
  return main && second ? { main, second } : undefined
}

/** What to show when the pair isn't there: Chinese alone, else English. Text first. Both languages in one track come first when wanted. */
export const fallback = (streams: MediaStream[], both = false) => {
  const full = streams.filter(whole), best = (l: MediaStream[]) => (both ? l.find((s) => TWO_IN_ONE.test(name(s)) && !/繁/.test(name(s))) : undefined) ?? l.find((s) => trackKey(s) === 'simplified') ?? l.find(chinese) ?? l.find(english)
  return best(full.filter(isText)) ?? best(full)
}

/** Which of the two languages a file has subtitles in, image subtitles included. */
export function languages(streams: MediaStream[]): 'dual' | 'zh' | 'en' | 'none' {
  const zh = streams.some(chinese), en = streams.some(english)
  return streams.some((s) => TWO_IN_ONE.test(name(s))) || (zh && en) ? 'dual' : zh ? 'zh' : en ? 'en' : 'none'
}

/** The place of a track in the menu: Simplified Chinese, other Chinese, English, then tracks of no known language and the rest. Text comes before pictures. */
export function rank(s: MediaStream): number {
  const k = trackKey(s), n = k === 'simplified' ? 0 : chinese(s) ? (k === 'traditional' ? 2 : 1) : english(s) ? 3 : k ? 5 : 4
  return n + (s.IsForced ? 0.5 : isText(s) ? 0 : 0.3)
}

/**
 * Whether the labels leave open which Chinese track is which. Several with no name are also a sign that the languages were given
 * out wrong: in such files "Chinese" has turned out to be Swedish, and Greek to be Chinese.
 */
export const unclear = (streams: MediaStream[]) => streams.filter((s) => chinese(s) && !s.IsForced && !s.Title?.trim()).length > 1
/**
 * Whether someone who wants subtitles of this kind can follow the film: it has some that can be shown, is spoken in that
 * language, or has them burned into the picture, which only its name tells.
 */
export function readable(streams: MediaStream[], want: string, container = '', file = ''): boolean {
  if (want === 'off') return true
  const some = streams.filter((s) => s.Type === 'Subtitle' && shows(s, container) && whole(s)), sound = streams.filter((s) => s.Type === 'Audio'), first = sound.find((s) => s.IsDefault) ?? sound[0]
  const fits = (s: MediaStream) => (want === 'dual' || CHINESE.test(want) ? chinese(s) : /^en/.test(want) ? english(s) : trackKey(s) === want)
  const spoken = !!first && (want === 'dual' || CHINESE.test(want) ? /^(zh|zho|cmn|yue|mandarin|cantonese)\b/.test(trackKey(first)) : fits(first))
  return some.some(fits) || spoken || ((want === 'dual' || CHINESE.test(want)) && BURNED.test(file))
}
/** How many of the Chinese and English tracks say what they are, from 0 to 1. */
export function labeled(streams: MediaStream[]): number {
  const ours = streams.filter((s) => rank(s) < 4)
  return ours.length ? ours.filter((s) => s.Title?.trim()).length / ours.length : 0
}

const mixed = (text: string) => { const l = text.split('\n'); return l.some((x) => CJK.test(x)) && l.some((x) => /[a-z]{2}/i.test(x) && !CJK.test(x)) }

/** True when a track turns out to carry both languages itself, whatever it is called. */
export function isBilingual(cues: Cue[]) {
  const some = cues.slice(0, 300)
  return some.length > 5 && some.filter((c) => mixed(c.text)).length > some.length * 0.4
}

export interface Line { text: string; small: boolean }

/** Lines to draw, top to bottom. English under Chinese is set smaller, from one track or from two. */
export function layout(main: string, second: string): Line[] {
  const small = mixed(main)
  const out = main ? main.split('\n').map((text) => ({ text, small: small && !CJK.test(text) })) : []
  if (second) out.push({ text: second.replace(/\s*\n\s*/g, ' '), small: true })
  return out
}

// ---- Loading ----
// The server reads the whole file to pull out an embedded track, which can take minutes the first
// time. So each track is asked for once, early, never given up on while wanted, and kept on the TV.
const KEEP = 120
const loading = new Map<string, Promise<Cue[]>>()

const db = new Promise<IDBDatabase | null>((resolve) => {
  try {
    const r = indexedDB.open('cinder', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('subtitles').createIndex('at', 'at')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => resolve(null)
  } catch { resolve(null) }
})

async function stored(key: string): Promise<Cue[] | undefined> {
  const d = await db
  if (!d) return
  return new Promise((resolve) => {
    const r = d.transaction('subtitles').objectStore('subtitles').get(key)
    r.onsuccess = () => resolve(r.result?.cues)
    r.onerror = () => resolve(undefined)
  })
}

async function store(key: string, cues: Cue[]) {
  const d = await db
  if (!d) return
  const s = d.transaction('subtitles', 'readwrite').objectStore('subtitles')
  s.put({ at: Date.now(), cues }, key)
  const count = s.count()
  count.onsuccess = () => {
    let extra = count.result - KEEP
    if (extra <= 0) return
    s.index('at').openKeyCursor().onsuccess = (e) => {
      const c = (e.target as IDBRequest<IDBCursor | null>).result
      if (c && extra-- > 0) { s.delete(c.primaryKey); c.continue() }
    }
  }
}

/** Reads cues from an address of the server. */
export async function readCues(url: string): Promise<Cue[]> {
  for (let tries = 0; ; tries++) {
    try {
      const res = await fetch(url)
      if (res.ok) return parseVtt(await res.text())
      // A proxy in front of the server may give up on a slow extraction that still finishes behind it.
      if (res.status < 500 || tries >= 4) throw new Error(`HTTP ${res.status}`)
    } catch (e) { if (tries >= 4 || /HTTP 4/.test(String(e))) throw e }
    await new Promise((r) => setTimeout(r, 3000 * (tries + 1)))
  }
}

/** Cues of one track, from the TV if it has them. Asking again joins the request already under way. */
export function getCues(key: string, get: () => Promise<Cue[]>): Promise<Cue[]> {
  const had = loading.get(key)
  if (had) return had
  const job = (async () => {
    const kept = await stored(key)
    if (kept?.length) return kept
    const cues = await get()
    if (cues.length) void store(key, cues)
    return cues
  })()
  loading.set(key, job)
  job.then((c) => { if (!c.length) loading.delete(key) }, () => loading.delete(key))
  if (loading.size > 12) loading.delete(loading.keys().next().value!)
  return job
}
export const loadCues = (key: string, url: string) => getCues(key, () => readCues(url))
