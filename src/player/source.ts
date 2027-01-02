// Which file to play when nobody has chosen one.
import type { MediaSource } from '../api/types'
import { byQuality } from '../api/versions'
import { settings } from '../state/app'
import { limit } from '../state/speed'
import { languages } from './subtitles'
import { streamsOf } from './tracks'

const LANGUAGE_RANK = { none: 0, en: 1, zh: 2, dual: 3 }
/** How well a file's subtitles serve this viewer. */
const subtitles = (s: MediaSource) => LANGUAGE_RANK[languages(streamsOf(s, 'Subtitle'))]

/** Sorts files best first. */
export const better = (a?: MediaSource, b?: MediaSource) => byQuality(a, b, settings().preferSdr, subtitles, limit())
/** Sorts by the picture alone, whatever the line can carry. */
export const sharper = (a?: MediaSource, b?: MediaSource) => byQuality(a, b, false, () => 0)

export const chooseSource = (sources: MediaSource[], wanted?: string): MediaSource | undefined =>
  sources.find((s) => s.Id === wanted) ?? [...sources].sort(better)[0]
