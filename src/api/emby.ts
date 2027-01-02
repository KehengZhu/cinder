import type { FoundSubtitle, Item, ItemPage, LibraryQuery, MediaServer, MediaSource, PlaybackReport, Session } from './types'
import { deviceProfile } from './profile'
import { identity, merge, providerId, type Version } from './versions'

// Some servers only admit clients on a whitelist, keyed on the name in the authorization header.
// Cinder reports a widely recognized player name so those servers accept it; only the name sent
// changes, not how Cinder behaves. Swap to 'Lenna' for a server that lists that one instead.
const CLIENT = 'Infuse'
const VERSION = __VERSION__
/** Items asked for in one request, so that no address gets too long and no answer too large. */
const BATCH = 40, AT_ONCE = 3
/** The part of a title that has to be played for it to count as watched. */
const BEGUN = 0.1
/** How long a server may take to get a subtitle, and how often it is asked whether a new one is there. */
const SAVE_TRIES = 10, SAVE_MS = 1500, SUBTITLE_MS = 40_000
interface RemoteSubtitle { Id: string; Name?: string; Format?: string; Language?: string; ThreeLetterISOLanguageName?: string; DownloadCount?: number; IsHashMatch?: boolean; IsForced?: boolean; IsHearingImpaired?: boolean; Comment?: string }
/** Which Chinese it is stands in the language, or only in the name. */
function languageOf(r: RemoteSubtitle): FoundSubtitle['language'] {
  const l = (r.Language ?? r.ThreeLetterISOLanguageName ?? '').toLowerCase(), s = `${r.Name ?? ''} ${r.Comment ?? ''}`
  if (/^en/.test(l)) return 'en'
  if (/^ze$/.test(l) || /双语|雙語|简英|簡英|中英|\b(chs|sc)\s*[&+_.-]\s*eng?\b/i.test(s)) return 'both'
  if (/^(zh-(tw|hk)|cht|zht)/.test(l) || /繁|\b(cht|big5)\b/i.test(s)) return 'traditional'
  return /^(zh-cn|chs)/.test(l) || /简|簡|\bchs\b/i.test(s) ? 'simplified' : 'zh'
}
const LIGHT_FIELDS = 'ProviderIds,ProductionYear,PremiereDate,CommunityRating'
const CARD_FIELDS = 'BasicSyncInfo,ProductionYear,Overview,Genres,CommunityRating,OfficialRating,RunTimeTicks,PremiereDate,ProviderIds'

export const deviceId = (() => {
  let id = localStorage.getItem('cinder.device')
  if (!id) {
    id = 'cinder-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem('cinder.device', id)
  }
  return id
})()

const authHeader = () => `Emby Client="${CLIENT}", Device="LG TV", DeviceId="${deviceId}", Version="${VERSION}"`

export class HttpError extends Error {
  constructor(public status: number, path: string) { super(`HTTP ${status} for ${path}`) }
}

async function request<T>(server: string, path: string, init: { method?: string; body?: unknown; token?: string; timeout?: number; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Emby-Authorization': authHeader(), Accept: 'application/json' }
  if (init.token) headers['X-Emby-Token'] = init.token
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${server}/emby${path}`, {
    method: init.method ?? 'GET', headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.any([AbortSignal.timeout(init.timeout ?? 20000), ...(init.signal ? [init.signal] : [])]),
  })
  if (!res.ok) throw new HttpError(res.status, path.split('?')[0])
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** Addresses to try, in order, for what the user typed. */
export function serverCandidates(input: string): string[] {
  const s = input.trim().replace(/\/+$/, '').replace(/\/(emby|web.*)$/i, '')
  const hasPort = /:\d+$/.test(s)
  if (/^https?:\/\//i.test(s)) return hasPort ? [s] : [s, `${s}:${/^https/i.test(s) ? 8920 : 8096}`]
  return hasPort ? [`http://${s}`, `https://${s}`] : [`https://${s}`, `http://${s}:8096`, `http://${s}`]
}

export async function signIn(input: string, user: string, password: string): Promise<Session> {
  let last: unknown = new Error('No address')
  for (const server of serverCandidates(input)) {
    let info: { ServerName?: string; Id?: string }
    try {
      // Port 80 is often a web server that redirects elsewhere. A redirect would turn the sign-in
      // POST into a GET, so only an address that answers for itself counts.
      const res = await fetch(`${server}/emby/System/Info/Public`, { redirect: 'error', signal: AbortSignal.timeout(6000) })
      info = await res.json()
      if (!info.Id) throw new Error('Not an Emby server')
    } catch (e) { last = e; continue }
    const r = await request<{ User: { Id: string; Name: string }; AccessToken: string }>(server, '/Users/AuthenticateByName', { method: 'POST', body: { Username: user, Pw: password } })
    return { server, token: r.AccessToken, userId: r.User.Id, userName: r.User.Name, serverName: info.ServerName ?? server }
  }
  throw last
}

/** Left ends what is being read, so that nothing of this server turns up once another is in use. What was to change on it still gets there. */
export function createEmby(s: Session, onExpired: () => void, left: AbortSignal): MediaServer {
  const until = (method: string) => (method === 'GET' ? left : undefined)
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    try { return await request<T>(s.server, path, { method, body, token: s.token, signal: until(method) }) } catch (e) {
      if (e instanceof HttpError && e.status === 401) onExpired()
      throw e
    }
  }
  /** For what a server may forbid this user. It can answer that as it answers a sign-in that ran out, which must not sign them out. */
  const allowed = <T>(path: string, method = 'GET') => request<T>(s.server, path, { method, token: s.token, timeout: SUBTITLE_MS, signal: until(method) })
  const q = (o: Record<string, string | number | boolean | undefined>) =>
    '?' + Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
  const items = (p: Promise<ItemPage>) => p.then((r) => r.Items)
  const titles = (p: Promise<ItemPage>) => items(p).then(merge)
  const U = `/Users/${s.userId}`
  const inBatches = async <T>(all: T[], get: (some: T[]) => Promise<Item[]>) => {
    const out: Item[][] = [], starts = Array.from({ length: Math.ceil(all.length / BATCH) }, (_, n) => n)
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let n; (n = starts.shift()) !== undefined;) out[n] = await get(all.slice(n * BATCH, (n + 1) * BATCH)) }))
    return out.flat()
  }
  // Some servers that only act like Emby take no notice of Ids in a user's items, and answer with their libraries. In the items of all they do.
  let idsIn = `${U}/Items`
  const withIds = (ids: string[], Fields: string) => inBatches(ids, async (some) => {
    const ask = async (path: string) => (await items(call(`${path}${q({ Ids: some.join(','), Fields })}`))).filter((i) => some.includes(i.Id))
    const found = await ask(idsIn)
    if (found.length || idsIn === '/Items') return found
    const other = await ask('/Items')
    if (other.length) idsIn = '/Items'
    return other
  })

  return {
    views: () => items(call(`${U}/Views`)),
    resume: () => titles(call(`${U}/Items/Resume${q({ Limit: 20, MediaTypes: 'Video', Recursive: true, Fields: CARD_FIELDS })}`)),
    nextUp: async (seriesId) => {
      const next = titles(call(`/Shows/NextUp${q({ UserId: s.userId, SeriesId: seriesId, Limit: seriesId ? 1 : 20, Fields: CARD_FIELDS })}`))
      if (seriesId) return next
      const last = items(call(`${U}/Items${q({ IncludeItemTypes: 'Episode', Recursive: true, IsPlayed: true, SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: 60 })}`)).catch(() => [])
      const at = new Map<string, string>()
      for (const e of await last) if (e.SeriesId && e.UserData?.LastPlayedDate && !at.has(e.SeriesId)) at.set(e.SeriesId, e.UserData.LastPlayedDate)
      return (await next).map((i) => ({ ...i, UserData: { ...i.UserData, LastPlayedDate: at.get(i.SeriesId ?? '') } }))
    },
    added: (type) => items(call(`${U}/Items${q({ IncludeItemTypes: type, Recursive: true, SortBy: 'DateCreated,SortName', SortOrder: 'Descending', Limit: 50, Fields: `${LIGHT_FIELDS},DateCreated` })}`)),
    library: (l: LibraryQuery) => call(`${U}/Items${q({ ParentId: l.parentId, Filters: l.favorites ? 'IsFavorite' : undefined, IncludeItemTypes: l.types, Recursive: true, StartIndex: l.start, Limit: l.limit, SortBy: l.sortBy, SortOrder: l.sortOrder, Fields: CARD_FIELDS })}`),
    byIds: async (ids) => { const by = new Map((await withIds(ids, CARD_FIELDS)).map((i) => [i.Id, i])); return ids.flatMap((id) => by.get(id) ?? []) },
    search: (term) => titles(call(`${U}/Items${q({ SearchTerm: term, IncludeItemTypes: 'Movie,Series,Episode', Recursive: true, Limit: 40, Fields: CARD_FIELDS })}`)),
    item: (id) => call(`${U}/Items/${id}`),
    seasons: (id) => items(call(`/Shows/${id}/Seasons${q({ UserId: s.userId })}`)),
    episodes: (id, seasonId) => items(call(`/Shows/${id}/Episodes${q({ UserId: s.userId, SeasonId: seasonId, Fields: CARD_FIELDS })}`)),
    similar: (id, limit = 16) => titles(call(`/Items/${id}/Similar${q({ UserId: s.userId, Limit: limit, Fields: CARD_FIELDS })}`)),
    played: async (type) => {
      const last = (await items(call(`${U}/Items${q({ IncludeItemTypes: type === 'Movie' ? 'Movie' : 'Episode', Recursive: true, SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: type === 'Movie' ? 12 : 40, Fields: CARD_FIELDS })}`)))
        .filter((i) => i.UserData?.Played || (i.UserData?.PlaybackPositionTicks ?? 0) > BEGUN * (i.RunTimeTicks ?? Infinity))
      if (type === 'Movie') return merge(last)
      const shows = [...new Set(last.flatMap((e) => e.SeriesId ?? []))].slice(0, 6)
      const found = await withIds(shows, CARD_FIELDS)
      return merge(shows.flatMap((id) => found.find((i) => i.Id === id) ?? []))
    },
    find: (type, wanted, parentId) => inBatches(wanted, (some) => {
      const ids = some.flatMap((w) => [w.imdb && `imdb.${w.imdb}`, w.tmdb && `tmdb.${w.tmdb}`].filter(Boolean))
      return items(call(`${U}/Items${q({ ParentId: parentId, AnyProviderIdEquals: ids.join(','), IncludeItemTypes: type, Recursive: true, Limit: 400, Fields: LIGHT_FIELDS })}`))
    }),
    details: (type, ids) => withIds(ids, `${CARD_FIELDS},People,${type === 'Movie' ? 'MediaSources' : 'RecursiveItemCount'}`),
    versions: async (item) => {
      const id = providerId(item)
      const found = id ? (await items(call(`${U}/Items${q({ AnyProviderIdEquals: id, IncludeItemTypes: item.Type, Recursive: true, Limit: 12, Fields: 'ProviderIds,MediaSources,ProductionYear' })}`))).filter((i) => identity(i) === identity(item)) : []
      const copies = found.some((i) => i.Id === item.Id) ? found : [item, ...found]
      if (item.Type !== 'Series') return copies.flatMap((i): Version[] => (i.MediaSources ?? []).map((source) => ({ key: `${i.Id}:${source.Id}`, item: i, source })))
      if (copies.length < 2) return [{ key: item.Id, item }]
      return Promise.all(copies.map(async (i): Promise<Version> => {
        const page = await call<ItemPage>(`/Shows/${i.Id}/Episodes${q({ UserId: s.userId, Limit: 1, Fields: 'MediaSources' })}`).catch(() => undefined)
        return { key: i.Id, item: i, source: page?.Items[0]?.MediaSources?.[0], episodes: page?.TotalRecordCount }
      }))
    },
    setFavorite: (id, on) => call(`${U}/FavoriteItems/${id}`, on ? 'POST' : 'DELETE'),
    setPlayed: (id, on) => call(`${U}/PlayedItems/${id}`, on ? 'POST' : 'DELETE'),
    setHidden: (id, on) => call(`${U}/Items/${id}/HideFromResume${q({ Hide: on })}`, 'POST'),
    playback: async (id) => {
      const r = await call<{ MediaSources: MediaSource[]; PlaySessionId: string }>(`/Items/${id}/PlaybackInfo${q({ UserId: s.userId, IsPlayback: true, AutoOpenLiveStream: false })}`, 'POST', { DeviceProfile: deviceProfile })
      return { sources: r.MediaSources ?? [], playSessionId: r.PlaySessionId }
    },
    // The server never transcodes, so the original file is always what plays.
    streamUrl: (itemId, src, playSessionId) => `${s.server}/emby/Videos/${itemId}/stream${q({ Static: true, MediaSourceId: src.Id, DeviceId: deviceId, PlaySessionId: playSessionId, api_key: s.token })}`,
    subtitleUrl: (itemId, sourceId, index) => `${s.server}/emby/Videos/${itemId}/${sourceId}/Subtitles/${index}/Stream.vtt${q({ api_key: s.token })}`,
    findSubtitles: async (itemId, sourceId, language) => {
      const ask = (code: string) => allowed<RemoteSubtitle[]>(`/Items/${itemId}/RemoteSearch/Subtitles/${code}${q({ MediaSourceId: sourceId })}`)
      let found: RemoteSubtitle[] = []
      // Which code for Chinese a provider knows differs.
      for (const code of language === 'en' ? ['en'] : ['zh-CN', 'zh']) if ((found = await ask(code) ?? []).length) break
      return found.filter((r) => !r.IsForced && !/pgs|sup|sub$|idx/i.test(r.Format ?? '')).map((r) => ({ id: r.Id, name: r.Name ?? '', language: languageOf(r), downloads: r.DownloadCount ?? 0, impaired: r.IsHearingImpaired, exact: r.IsHashMatch }))
    },
    saveSubtitle: async (itemId, sourceId, id) => {
      const tracks = async () => ((await call<Item>(`${U}/Items/${itemId}`)).MediaSources?.find((x) => x.Id === sourceId)?.MediaStreams ?? []).filter((x) => x.Type === 'Subtitle' && x.IsExternal).map((x) => x.Index)
      const had = await tracks()
      const r = await allowed<{ NewIndex?: number } | undefined>(`/Items/${itemId}/RemoteSearch/Subtitles/${encodeURIComponent(id)}${q({ MediaSourceId: sourceId })}`, 'POST')
      if (r?.NewIndex !== undefined && r.NewIndex >= 0) return r.NewIndex
      // Older servers don't say. A new one shows up among the tracks after a while.
      for (let n = 0; n < SAVE_TRIES; n++) {
        await new Promise((done) => setTimeout(done, SAVE_MS))
        const now = (await tracks()).filter((x) => !had.includes(x))
        if (now.length) return now.at(-1)!
      }
      throw new Error('The new subtitle did not show up')
    },
    report: (kind, r: PlaybackReport) => call(`/Sessions/Playing${kind === 'start' ? '' : kind === 'progress' ? '/Progress' : '/Stopped'}`, 'POST', {
      ItemId: r.itemId, MediaSourceId: r.sourceId, PlaySessionId: r.playSessionId, PositionTicks: Math.round(r.positionTicks),
      IsPaused: r.paused, PlaybackRate: r.rate, AudioStreamIndex: r.audioIndex, SubtitleStreamIndex: r.subtitleIndex, PlayMethod: 'DirectStream', CanSeek: true,
      EventName: kind === 'progress' ? 'timeupdate' : undefined,
    }),
    image: (id, kind, tag, width) => `${s.server}/emby/Items/${id}/Images/${kind}${q({ maxWidth: width, quality: kind === 'Logo' ? undefined : 88, format: kind === 'Logo' ? undefined : 'jpg', tag })}`,
  }
}
