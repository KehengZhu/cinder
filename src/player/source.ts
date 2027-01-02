// Which file to play when nobody has chosen one.
import type { MediaSource } from '../api/types'
import { byQuality } from '../api/versions'
import { onServer, settings } from '../state/app'
import { limit } from '../state/speed'
import { canLend, containerOf } from './lend'
import { CHINESE, labeled, languages, readable, shows, unclear } from './subtitles'
import { streamsOf } from './tracks'

const LANGUAGE_RANK = { none: 0, en: 1, zh: 2, dual: 3 }
/** How well a file's subtitles serve this viewer. Languages that may be wrong are still better than one language less, and those that may not show than nothing. */
const subtitles = (s: MediaSource) => { const all = streamsOf(s, 'Subtitle'); return LANGUAGE_RANK[languages(all.filter((x) => shows(x, containerOf(s))))] - (unclear(all) ? 0.5 : 0) + LANGUAGE_RANK[languages(all)] / 10 }
const follows = (s: MediaSource) => readable(s.MediaStreams ?? [], settings().subtitleLang, containerOf(s), s.Name)
const labels = (s: MediaSource) => labeled(streamsOf(s, 'Subtitle'))

// ---- Files the TV refused ----
// What the server says about a file can be wrong, what the TV did with it is not. Kept only once another file of the same
// title has played, since until then the line may be at fault, and not forever, since the file may be replaced.
const KEY = 'cinder.refused', KEEP = 300, FOR_MS = 30 * 86_400_000
let bad: Map<string, number>
try { bad = new Map(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { bad = new Map() }
const wasRefused = (s?: MediaSource) => !!s && Date.now() - (bad.get(onServer(s.Id)) ?? 0) < FOR_MS
export function keepRefused(files: Iterable<string>) {
  for (const f of files) { bad.delete(onServer(f)); bad.set(onServer(f), Date.now()) }
  try { localStorage.setItem(KEY, JSON.stringify([...bad].slice(-KEEP))) } catch { /* Full. It is tried again next time. */ }
}

/** How to sort the files of one title best first, given those of each of its items. One that has no subtitles to show may get them from another of the same item. */
export function better(...items: MediaSource[][]): (a?: MediaSource, b?: MediaSource) => number {
  const zh = CHINESE.test(settings().subtitleLang) || settings().subtitleLang === 'dual'
  const followed = new Set(items.flatMap((list) => list.filter((s) => follows(s) || (zh && list.some((x) => canLend(s, x))))))
  return (a, b) => +wasRefused(a) - +wasRefused(b) || byQuality(a, b, settings().preferSdr, subtitles, limit(), labels, (s) => followed.has(s))
}
/** Sorts by the picture alone, whatever the line can carry. */
export const sharper = (a?: MediaSource, b?: MediaSource) => byQuality(a, b, false, () => 0)

export const chooseSource = (sources: MediaSource[], wanted?: string): MediaSource | undefined =>
  sources.find((s) => s.Id === wanted) ?? [...sources].sort(better(sources))[0]
