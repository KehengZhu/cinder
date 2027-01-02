// A sharp file often has no subtitles that can be shown, and a smaller one of the same film does. The film then plays
// from the one and the subtitles are read from the other, a few kilobytes at a time.
import type { MediaSource, MediaStream } from '../api/types'
import { onServer } from '../state/app'
import { labeled, rank, shows, whole } from './subtitles'
import { streamsOf } from './tracks'

// ---- Files with no index of their subtitles ----
// The server does not tell, so it is found out by trying, and kept.
const KEY = 'cinder.unindexed', KEEP = 300
let list: string[]
try { list = JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { list = [] }
const unindexed = new Set(list)
export function keepUnindexed(s: MediaSource) {
  unindexed.add(onServer(s.Id))
  try { localStorage.setItem(KEY, JSON.stringify([...unindexed].slice(-KEEP))) } catch { /* Full. It is found out again next time. */ }
}
/** What kind of file this is as far as its subtitles go: nothing for one they cannot be read from. */
export const containerOf = (s: MediaSource) => (unindexed.has(onServer(s.Id)) ? '' : s.Container)

// ---- Lending ----
/** Two files of a film are cut alike when they are equally long, to so many seconds. */
const ALIKE_S = 1.5
const seconds = (s: MediaSource) => (s.RunTimeTicks ?? 0) / 1e7
const inChinese = (x: MediaStream) => rank(x) < 3 && whole(x)
const readable = (s: MediaSource) => (/mkv|matroska/i.test(containerOf(s) ?? '') ? streamsOf(s, 'Subtitle').filter((x) => inChinese(x) && !x.IsExternal && /pgs|subrip|srt|ass|ssa|utf-?8/i.test(x.Codec ?? '')) : [])
/** Whether the first file has Chinese subtitles that show. */
const hasOwn = (s: MediaSource) => streamsOf(s, 'Subtitle').some((x) => inChinese(x) && shows(x, containerOf(s)))
/** Whether the second file can give the first its Chinese subtitles. */
export const canLend = (to: MediaSource, from: MediaSource) => from.Id !== to.Id && !hasOwn(to) && seconds(to) > 0 && Math.abs(seconds(to) - seconds(from)) < ALIKE_S && readable(from).length > 0

/** The file a track is read from, and its place among the subtitles in there. */
export interface Loan { source: MediaSource; nth: number }
const loans = new WeakMap<MediaStream, Loan>()
export const loanOf = (s: MediaStream) => loans.get(s)
const FIRST_INDEX = -2000
/** Chinese subtitles for a file that has none to show, from the one of the others whose labels say most. */
export function lend(to: MediaSource, others: MediaSource[]): MediaStream[] {
  const says = (s: MediaSource) => labeled(streamsOf(s, 'Subtitle')), source = others.filter((o) => canLend(to, o)).sort((a, b) => says(b) - says(a))[0]
  if (!source) return []
  const inside = streamsOf(source, 'Subtitle').filter((x) => !x.IsExternal)
  return readable(source).map((x, n) => { const s = { ...x, Index: FIRST_INDEX - n, IsDefault: false }; loans.set(s, { source, nth: inside.indexOf(x) }); return s })
}
