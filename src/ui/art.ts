import { genresOf } from '../api/genres'
import type { Item } from '../api/types'
import { server } from '../state/app'
import { t } from '../state/i18n'

export const poster = (i: Item, w = 320) =>
  i.Type === 'Episode' && i.SeriesId && i.SeriesPrimaryImageTag ? server().image(i.SeriesId, 'Primary', i.SeriesPrimaryImageTag, w)
    : i.ImageTags?.Primary ? server().image(i.Id, 'Primary', i.ImageTags.Primary, w) : undefined

export const backdrop = (i: Item, w = 1920) =>
  i.BackdropImageTags?.length ? server().image(i.Id, 'Backdrop', i.BackdropImageTags[0], w)
    : i.ParentBackdropItemId && i.ParentBackdropImageTags?.length ? server().image(i.ParentBackdropItemId, 'Backdrop', i.ParentBackdropImageTags[0], w) : undefined

export const wide = (i: Item, w = 560) =>
  i.Type === 'Episode' && i.ImageTags?.Primary ? server().image(i.Id, 'Primary', i.ImageTags.Primary, w)
    : i.ImageTags?.Thumb ? server().image(i.Id, 'Thumb', i.ImageTags.Thumb, w) : backdrop(i, w) ?? poster(i, w)

export const logo = (i: Item, w = 640) =>
  i.ImageTags?.Logo ? server().image(i.Id, 'Logo', i.ImageTags.Logo, w)
    : i.ParentLogoItemId && i.ParentLogoImageTag ? server().image(i.ParentLogoItemId, 'Logo', i.ParentLogoImageTag, w) : undefined

export const TICKS = 10_000_000
export const seconds = (ticks?: number) => (ticks ?? 0) / TICKS
export const title = (i: Item) => i.SeriesName ?? i.Name

/** Without the indent some descriptions start with. */
export const overview = (i: Item) => i.Overview?.trim()

export function runtime(ticks?: number) {
  const m = Math.round(seconds(ticks) / 60)
  if (!m) return ''
  return m >= 60 ? t('hoursMinutes', Math.floor(m / 60), m % 60) : t('minutes', m)
}
export const episodeTag = (i: Item) => (i.Type === 'Episode' && i.IndexNumber != null ? t('episodeShort', i.ParentIndexNumber ?? 1, i.IndexNumber) : '')
/** Real genres only. Some files carry encoder names and web addresses in that tag, and the server passes them on. */
const genres = (i: Item) => (i.Genres ?? []).filter((g) => g.length <= 24 && !/[[\]=()]|https?:|www\.|\w\.(com|cc|net|org|cn|tv|me)\b|\b(codec|coding|encod|hevc|avc|aac|x26[45]|h\.?26[45])/i.test(g))
/** Its genres in the language of the interface. Those Cinder has no word for show only when there are no others. */
export const genreNames = (i: Item) => {
  const known = [...genresOf({ Genres: genres(i) })].map((g) => t(g))
  return known.length ? known : genres(i)
}
/** Room a title takes in Latin letters. Chinese, Japanese and Korean characters are twice as wide. */
export const breadth = (s: string) => [...s].reduce((n, c) => n + (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(c) ? 2 : 1), 0)
export const quality = (i: Item) => (i.Quality ? [i.Quality.resolution, i.Quality.range === 'Dolby Vision' ? t('dolbyVision') : i.Quality.range === 'HDR' ? 'HDR' : ''].filter(Boolean).join(' ') : '')
export const progress = (i: Item) => {
  const p = i.UserData?.PlaybackPositionTicks, r = i.RunTimeTicks
  return p && r ? Math.min(1, p / r) : 0
}
export const minutesLeft = (i: Item) => Math.max(1, Math.round((seconds(i.RunTimeTicks) - seconds(i.UserData?.PlaybackPositionTicks)) / 60))
export const clock = (s: number) => {
  s = Math.max(0, Math.floor(s))
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`
}
