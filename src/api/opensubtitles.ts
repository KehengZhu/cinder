// OpenSubtitles.com, for users who enter a key of their own (Settings). Without one nothing here is called.
import type { FoundSubtitle } from './types'

const TIMEOUT_MS = 15_000, API = 'https://api.opensubtitles.com/api/v1', TOKEN_KEY = 'cinder.subtitleToken', TOKEN_MS = 20 * 3_600_000
export const looksLikeKey = (s: string) => /^[A-Za-z0-9]{32}$/.test(s)

/** What a subtitle is wanted for. Parent ids are those of the show an episode belongs to. */
export interface Wanted { imdb?: string; tmdb?: string; parentImdb?: string; parentTmdb?: string; season?: number; episode?: number }
export class SubtitleProblem extends Error { constructor(public kind: 'key' | 'limit' | 'down') { super(kind) } }

/** Someone's account there. Signed in, it allows more downloads in a day than the key alone. */
export interface Account { user: string; password: string }

const send = async (path: string, key: string, init: RequestInit = {}) => {
  try { return await fetch(`${API}/${path}`, { ...init, headers: { Accept: 'application/json', 'Api-Key': key, ...init.headers }, signal: AbortSignal.timeout(TIMEOUT_MS) }) } catch { throw new SubtitleProblem('down') }
}
async function ask<T>(path: string, key: string, init: RequestInit = {}): Promise<T> {
  const r = await send(path, key, init)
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

const json = (body: unknown, token?: string): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })
/** The service asks not to send again what it turned down. */
let refused = ''
/** A token for this account, which is good for a day. Nothing when there is none to be had: the key alone still works. */
async function tokenOf(a: Account, key: string): Promise<string | undefined> {
  const who = JSON.stringify([key, a.user, a.password])
  if (who === refused) return
  try {
    const kept = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as { user: string; token: string; at: number } | null
    if (kept?.user === a.user && Date.now() - kept.at < TOKEN_MS) return kept.token
  } catch { /* Signs in again. */ }
  const r = await send('login', key, json({ username: a.user, password: a.password })).catch(() => undefined)
  if (r?.status === 401) refused = who
  if (!r?.ok) return
  const { token } = await r.json() as { token?: string }
  if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify({ user: a.user, token, at: Date.now() }))
  return token
}
export const signOut = () => localStorage.removeItem(TOKEN_KEY)

/** The text of a subtitle. Each one counts toward the number the service allows in a day. */
export async function fetchSubtitle(id: string, key: string, account?: Account): Promise<string> {
  const get = (token?: string) => ask<{ link?: string }>('download', key, json({ file_id: Number(id), sub_format: 'srt' }, token))
  const token = account && await tokenOf(account, key)
  const { link } = await get(token).catch((e) => {
    // The token may have run out early.
    if (!token || !(e instanceof SubtitleProblem && e.kind === 'key')) throw e
    signOut()
    return get()
  })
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
