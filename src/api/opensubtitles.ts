// OpenSubtitles.com, for users who enter a key of their own (Settings). Without one nothing here is called.
import type { FoundSubtitle } from './types'

const TIMEOUT_MS = 15_000, API = 'https://api.opensubtitles.com/api/v1'
export const looksLikeKey = (s: string) => /^[A-Za-z0-9]{32}$/.test(s)

/** What a subtitle is wanted for. Parent ids are those of the show an episode belongs to. */
export interface Wanted { imdb?: string; tmdb?: string; parentImdb?: string; parentTmdb?: string; season?: number; episode?: number }
export class SubtitleProblem extends Error { constructor(public kind: 'key' | 'limit' | 'down') { super(kind) } }

async function ask<T>(path: string, key: string, init: RequestInit = {}): Promise<T> {
  let r: Response
  try { r = await fetch(`${API}/${path}`, { ...init, headers: { Accept: 'application/json', 'Api-Key': key, ...init.headers }, signal: AbortSignal.timeout(TIMEOUT_MS) }) } catch { throw new SubtitleProblem('down') }
  if (r.ok) return await r.json() as T
  throw new SubtitleProblem(r.status === 401 || r.status === 403 ? 'key' : r.status === 406 || r.status === 429 ? 'limit' : 'down')
}

interface Answer {
  data?: { attributes: {
    language: string; release?: string; download_count?: number; from_trusted?: boolean | null; hearing_impaired?: boolean; foreign_parts_only?: boolean
    ai_translated?: boolean; machine_translated?: boolean; ratings?: number; nb_cd?: number; files?: { file_id: number; file_name?: string | null }[]
  } }[]
}
const number = (imdb: string) => String(parseInt(imdb.replace(/\D/g, ''), 10))

/** The service answers a request only with its parameters in alphabetical order, and redirects any other. */
const search = (params: Record<string, string>, key: string) => ask<Answer>(`subtitles?${new URLSearchParams(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)))}`, key)

/** Languages are the service's own codes. Chinese and English together in one file is "ze". */
export async function findSubtitles(w: Wanted, languages: string, key: string): Promise<FoundSubtitle[]> {
  const which: Record<string, string> = w.episode !== undefined
    ? { ...(w.parentImdb ? { parent_imdb_id: number(w.parentImdb) } : w.parentTmdb ? { parent_tmdb_id: w.parentTmdb } : {}), season_number: String(w.season ?? 1), episode_number: String(w.episode) }
    : w.imdb ? { imdb_id: number(w.imdb) } : w.tmdb ? { tmdb_id: w.tmdb } : {}
  // A season and episode alone would find those of any show.
  if (!which.parent_imdb_id && !which.parent_tmdb_id && !which.imdb_id && !which.tmdb_id) return []
  const r = await search({ ...which, languages, ai_translated: 'exclude', machine_translated: 'exclude', order_by: 'download_count' }, key)
  return (r.data ?? []).flatMap(({ attributes: a }): FoundSubtitle[] => {
    const file = a.files?.[0]
    if (!file || (a.nb_cd ?? 1) > 1 || a.files!.length > 1 || a.ai_translated || a.machine_translated || a.foreign_parts_only) return []
    const language = a.language.toLowerCase()
    return [{
      id: String(file.file_id), name: a.release || file.file_name || '', downloads: a.download_count ?? 0, trusted: !!a.from_trusted, impaired: !!a.hearing_impaired,
      language: language === 'ze' ? 'both' : language === 'zh-tw' ? 'traditional' : language.startsWith('zh') ? 'simplified' : 'en',
    }]
  })
}

/** The text of a subtitle. Each one counts toward the number the service allows in a day. */
export async function fetchSubtitle(id: string, key: string): Promise<string> {
  const { link } = await ask<{ link?: string }>('download', key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: Number(id), sub_format: 'srt' }) })
  if (!link) throw new SubtitleProblem('down')
  let bytes: ArrayBuffer
  try { const r = await fetch(link, { signal: AbortSignal.timeout(TIMEOUT_MS) }); if (!r.ok) throw new Error(); bytes = await r.arrayBuffer() } catch { throw new SubtitleProblem('down') }
  // Some old Chinese files are not in UTF-8.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('gb18030').decode(bytes) }
}

/** Whether the service takes this key. Fails when it can't be reached, which says nothing about the key. */
export async function accepts(key: string): Promise<boolean> {
  try { await search({ imdb_id: '133093', languages: 'en' }, key); return true } catch (e) { if (e instanceof SubtitleProblem && e.kind === 'key') return false; throw e }
}
