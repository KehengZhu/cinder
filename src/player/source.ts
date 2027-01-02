// Which file to play when nobody has chosen one.
import type { MediaSource } from '../api/types'
import { byQuality } from '../api/versions'
import { onServer, settings } from '../state/app'
import { limit } from '../state/speed'
import { labeled, languages, unclear } from './subtitles'
import { streamsOf } from './tracks'

const LANGUAGE_RANK = { none: 0, en: 1, zh: 2, dual: 3 }
/** How well a file's subtitles serve this viewer. Languages that may be wrong are still better than one language less. */
const subtitles = (s: MediaSource) => { const all = streamsOf(s, 'Subtitle'); return LANGUAGE_RANK[languages(all)] - (unclear(all) ? 0.5 : 0) }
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

/** Sorts files best first. */
export const better = (a?: MediaSource, b?: MediaSource) => +wasRefused(a) - +wasRefused(b) || byQuality(a, b, settings().preferSdr, subtitles, limit(), labels)
/** Sorts by the picture alone, whatever the line can carry. */
export const sharper = (a?: MediaSource, b?: MediaSource) => byQuality(a, b, false, () => 0)

export const chooseSource = (sources: MediaSource[], wanted?: string): MediaSource | undefined =>
  sources.find((s) => s.Id === wanted) ?? [...sources].sort(better)[0]
