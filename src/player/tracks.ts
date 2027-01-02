// Naming and matching of a file's tracks.
import type { MediaSource, MediaStream } from '../api/types'
import { lang, t } from '../state/i18n'

// The bibliographic ISO 639-2 codes, which Intl doesn't know.
const BIBLIOGRAPHIC: Record<string, string> = {
  chi: 'zh', fre: 'fr', ger: 'de', dut: 'nl', cze: 'cs', gre: 'el', rum: 'ro', per: 'fa', slo: 'sk', ice: 'is', alb: 'sq', arm: 'hy', baq: 'eu', bur: 'my', geo: 'ka', mac: 'mk', may: 'ms', tib: 'bo', wel: 'cy',
}
const CODECS: Record<string, string> = {
  ac3: 'Dolby Digital', eac3: 'Dolby Digital+', truehd: 'Dolby TrueHD', dts: 'DTS', dca: 'DTS', aac: 'AAC', flac: 'FLAC', opus: 'Opus', vorbis: 'Vorbis', mp3: 'MP3',
  subrip: 'SRT', srt: 'SRT', ass: 'ASS', ssa: 'SSA', vtt: 'VTT', webvtt: 'VTT', mov_text: 'Text', pgssub: 'PGS', hdmv_pgs_subtitle: 'PGS', dvdsub: 'VobSub', dvd_subtitle: 'VobSub', dvbsub: 'DVB', dvb_subtitle: 'DVB',
}
const LAYOUTS: Record<number, string> = { 1: 'Mono', 2: 'Stereo', 6: '5.1', 7: '6.1', 8: '7.1' }

const code = (s: MediaStream) => {
  const c = (s.Language ?? '').toLowerCase()
  return c === 'und' || c === 'mis' || c === 'zxx' ? '' : BIBLIOGRAPHIC[c] ?? c
}
const mayBeChinese = (c: string) => !c || /^(zh|zho|cmn|yue)\b/.test(c)

/**
 * Which Chinese a track is. Both dialects are usually tagged plain "chi" and both flagged default,
 * so the only thing that tells them apart is what the file's author wrote in the track's title.
 */
function variant(s: MediaStream): 'mandarin' | 'cantonese' | 'simplified' | 'traditional' | undefined {
  const c = code(s)
  if (!mayBeChinese(c)) return
  const name = `${s.Title ?? ''} ${s.DisplayTitle ?? ''}`
  if (s.Type === 'Audio') {
    if (c === 'yue' || /粤|粵|广东话|廣東話|港配|cantonese|\byue\b|zh-hk/i.test(name)) return 'cantonese'
    if (c === 'cmn' || /国语|國語|普通话|普通話|国配|國配|台配|mandarin|putonghua|\bcmn\b|zh-(cn|tw)/i.test(name)) return 'mandarin'
  } else {
    if (/简|簡|simplified|\b(chs|gb|sc)\b|hans|zh-cn/i.test(name)) return 'simplified'
    if (/繁|traditional|\b(cht|big5|tc)\b|hant|zh-(tw|hk)/i.test(name)) return 'traditional'
  }
}

/** What a remembered choice is stored as, so the next file can match it. */
export const trackKey = (s: MediaStream) => variant(s) ?? code(s)

function language(s: MediaStream): string {
  const v = variant(s)
  if (v) return t(v)
  const c = code(s)
  if (!c) return ''
  try { return new Intl.DisplayNames([lang() === 'zh' ? 'zh-CN' : 'en'], { type: 'language', fallback: 'none' }).of(c) ?? '' } catch { return '' }
}

export interface Track { stream: MediaStream; label: string; detail: string }

/** Tracks with labels no two of which are alike. */
export function describe(streams: MediaStream[]): Track[] {
  const list = streams.map((stream, i) => {
    const codec = (stream.Codec ?? '').toLowerCase()
    const format = [CODECS[codec] ?? (codec.startsWith('pcm') ? 'PCM' : codec.toUpperCase()), stream.Type === 'Audio' ? LAYOUTS[stream.Channels ?? 0] : ''].filter(Boolean).join(' ')
    const label = language(stream) || stream.Title || t('track', i + 1)
    const note = stream.Title && stream.Title !== label ? stream.Title : ''
    return { stream, label, detail: [note, stream.IsForced ? t('forced') : '', format].filter(Boolean).join(' · ') }
  })
  const like = (x: Track) => list.filter((y) => y.label === x.label && y.detail === x.detail)
  return list.map((x) => { const same = like(x); return same.length > 1 ? { ...x, label: `${x.label} ${same.indexOf(x) + 1}` } : x })
}

// ---- Subtitles chosen by hand ----
// Some files have their languages wrong, so the choice is kept as the very track, for this file alone.
const KEY = 'cinder.tracks', KEEP = 500
const chosen = () => { try { return new Map<string, number>(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { return new Map<string, number>() } }
export const keptTrack = (file: string) => chosen().get(file)
export function keepTrack(file: string, index?: number) {
  const all = chosen()
  all.delete(file)
  if (index !== undefined) all.set(file, index)
  try { localStorage.setItem(KEY, JSON.stringify([...all].slice(-KEEP))) } catch { /* Full. It is chosen again next time. */ }
}

export const streamsOf = (s: MediaSource, type: string) => (s.MediaStreams ?? []).filter((x) => x.Type === type)

export function isHdr(s: MediaSource) {
  const v = streamsOf(s, 'Video')[0]
  return !!v && /hdr|dolby|hlg|hyper|hybrid/i.test(`${v.VideoRange ?? ''} ${v.ExtendedVideoType ?? ''}`)
}
