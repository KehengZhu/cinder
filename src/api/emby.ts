import type { ProviderIds } from './charts'
import type { FoundSubtitle, Item, ItemPage, LibraryQuery, MediaServer, MediaSource, PlaybackReport, Session } from './types'
import { deviceProfile } from './profile'
import { identity, ids as idsOf, merge, providerId, type Version } from './versions'

// Some servers only admit clients on a whitelist, keyed on the name in the authorization header.
// Cinder reports a widely recognized player name so those servers accept it; only the name sent
// changes, not how Cinder behaves. Swap to 'Lenna' for a server that lists that one instead.
const CLIENT = 'Infuse'
const VERSION = __VERSION__
/** Items asked for in one request, so that no address gets too long and no answer too large. */
const BATCH = 40, AT_ONCE = 3
/**
 * Some servers that only act like Emby take no notice of the provider ids they are asked for, and answer with just any titles.
 * When the id of every one of these is its TMDB number behind the same few digits, each title can be asked for by itself. That
 * takes a request each, so there are limits: how many at once, how many for a kind, and for the rows of one library how many
 * are asked for, how many are enough, and after how many without a single one it is given up.
 */
const NUMBERED_KEY = 'cinder.numbered', STRANGERS = 5, SINGLES = 4, MOST_SINGLES = 100, MOST_IN_LIBRARY = 60, ENOUGH_IN_LIBRARY = 30, HOPELESS = 24
/** So many looked for and none found: the server has changed its ids. How long what was read stands for the same question. */
const NONE_OF = 20, SAME_MS = 300_000
type Kind = 'Movie' | 'Series'
type Numbered = Partial<Record<Kind, string | null>>
const allNumbered = (): Record<string, Numbered> => { try { return JSON.parse(localStorage.getItem(NUMBERED_KEY) ?? '{}') } catch { return {} } }
/**
 * Some servers list every file of a title but always send the first, whichever is asked for. Kept for each server with the day it was
 * found out, and looked at again after a while. True for a server that does so.
 */
const FIRST_KEY = 'cinder.firstOnly', FIRST_FOR_MS = 7 * 86_400_000, FIRST_ASK_MS = 8000
const allFirst = (): Record<string, [only: boolean, at: number]> => { try { return JSON.parse(localStorage.getItem(FIRST_KEY) ?? '{}') } catch { return {} } }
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
  const withIds = async (ids: string[], Fields: string, single = once) => (oneByOne ? each(ids, single) : inBatches(ids, async (some) => {
    const ask = (path: string) => items(call(`${path}${q({ Ids: some.join(','), Fields })}`)), ours = (l: Item[]) => l.filter((i) => some.includes(i.Id))
    const all = await ask(idsIn), found = ours(all)
    if (found.length || idsIn === '/Items') return found
    const rest = await ask('/Items').catch((e) => { if (isMissing(e)) return; throw e }), other = ours(rest ?? [])
    if (other.length) idsIn = '/Items'
    // Neither place takes notice of them.
    else if (all.length && (!rest || rest.length)) { oneByOne = true; return each(some, single) }
    return other
  }))

  // ---- Titles one by one ----
  const isMissing = (e: unknown) => e instanceof HttpError && e.status === 404
  const alone = (id: string) => call<Item>(`${U}/Items/${id}`).then(had).catch((e): undefined => { if (!isMissing(e)) throw e })
  /** Asks for each of these, until enough are found or there is no hope of any. A few may fail. */
  const each = async <T>(all: T[], get: (x: T) => Promise<Item | undefined>, enough = Infinity, hopeless = Infinity) => {
    const out: (Item | undefined)[] = [], errors: unknown[] = [], may = all.length / 4
    let n = 0, found = 0
    await Promise.all(Array.from({ length: SINGLES }, async () => {
      while (n < all.length && found < enough && (found || n < hopeless) && errors.length <= may) { const at = n++; try { if ((out[at] = await get(all[at]))) found++ } catch (e) { errors.push(e) } }
    }))
    if (errors.length > may) throw errors[0]
    return out.filter((i) => !!i)
  }
  // The rows look for a title and then ask for its details. The answer to the first has both.
  const lately = new Map<string, Item | undefined>()
  /** Found in a library, whose page lists these first. Each is good for one time, since it may be watched after that. */
  const handed = new Map<string, Item>()
  const once = async (id: string) => { const i = handed.get(id); handed.delete(id); return i ?? alone(id) }
  let forget = 0
  const forgetLater = () => { clearTimeout(forget); forget = window.setTimeout(() => { lately.clear(); handed.clear() }, SAME_MS) }
  const known = async (id: string) => {
    forgetLater()
    if (!lately.has(id)) {
      const i = await alone(id), crew = (type: string) => (i?.People ?? []).filter((x) => x.Type === type).slice(0, 5)
      lately.set(id, i && { ...i, People: [...crew('Director'), ...crew('Actor')] })
    }
    return lately.get(id)
  }
  /** What comes before the TMDB number in an id. Null for a server that takes no notice of provider ids and has no such order. */
  const numbered: Numbered = allNumbered()[s.server] ?? {}
  const isBlind = () => numbered.Movie !== undefined || numbered.Series !== undefined
  const obeys = new Set<Kind>()
  let oneByOne = isBlind()
  const learn = (type: Kind, head?: string | null) => {
    if (head === undefined) delete numbered[type]; else numbered[type] = head
    oneByOne ||= isBlind()
    const stays = Object.fromEntries(Object.entries(numbered).filter(([, v]) => v !== null))
    try { localStorage.setItem(NUMBERED_KEY, JSON.stringify({ ...allNumbered(), [s.server]: Object.keys(stays).length ? stays : undefined })) } catch { /* Full. It is learned again next time. */ }
  }
  /** Learns from an answer whether the server took notice of what it was asked for. */
  const judge = (type: Kind, wanted: ProviderIds[], found: Item[]) => {
    const has = (k: 'imdb' | 'tmdb') => new Set(wanted.flatMap((w) => w[k] ?? [])), imdb = has('imdb'), tmdb = has('tmdb')
    const of = found.map((i) => ({ i, p: idsOf(i) })), strangers = of.filter(({ p }) => !imdb.has(p.imdb ?? '') && !tmdb.has(p.tmdb ?? '')).length
    if (strangers < STRANGERS || strangers <= found.length / 2) { if (found.length > strangers) obeys.add(type); return }
    const heads = new Set(of.flatMap(({ i, p }) => (p.tmdb ? [i.Id.endsWith(p.tmdb) ? i.Id.slice(0, -p.tmdb.length) : null] : [])))
    learn(type, heads.size === 1 ? [...heads][0] : null)
  }
  const findAlone = async (type: Kind, wanted: (ProviderIds & { name?: string })[], parentId?: string) => {
    const head = numbered[type], all = wanted.filter((w) => w.tmdb)
    if (typeof head !== 'string') return []
    const fits = (w: ProviderIds) => (i?: Item) => i?.Type === type && idsOf(i).tmdb === w.tmdb
    // Nothing in a title tells which library it is in. A search inside of one does.
    if (parentId) return each(all.filter((w) => w.name).slice(0, MOST_IN_LIBRARY), async (w) => {
      const i = (await items(call(`${U}/Items${q({ ParentId: parentId, SearchTerm: w.name, IncludeItemTypes: type, Recursive: true, Limit: 10, Fields: CARD_FIELDS })}`))).find(fits(w))
      if (i) { handed.set(i.Id, i); forgetLater() }
      return i
    }, ENOUGH_IN_LIBRARY, HOPELESS)
    const some = all.slice(0, MOST_SINGLES), found = await each(some, async (w) => { const i = await known(head + w.tmdb); return fits(w)(i) ? i : undefined })
    if (!found.length && some.length >= NONE_OF) learn(type)
    return found
  }

  // ---- Servers that send the first file only ----
  let firstOnly = allFirst()[s.server], triedFiles = false
  /** An item with the files that can be had. */
  const had = <T extends { MediaSources?: MediaSource[] } | undefined>(i: T): T => (firstOnly?.[0] && (i?.MediaSources?.length ?? 0) > 1 ? { ...i, MediaSources: i!.MediaSources!.slice(0, 1) } : i)
  const streamUrl: MediaServer['streamUrl'] = (itemId, src, playSessionId) => `${s.server}/emby/Videos/${itemId}/stream${q({ Static: true, MediaSourceId: src.Id, DeviceId: deviceId, PlaySessionId: playSessionId, api_key: s.token })}`
  /** Asks for a file that is not the first, and tells by its size which one came. */
  const tryFiles = async (itemId: string, [first, ...rest]: MediaSource[], playSessionId: string) => {
    const other = rest.find((x) => x.Size && first.Size && x.Size !== first.Size)
    if (!other || triedFiles || (firstOnly && Date.now() - firstOnly[1] < FIRST_FOR_MS)) return
    // Once only, so that a server that gives no answer to go by holds up one start and not all.
    triedFiles = true
    const size = await fetch(streamUrl(itemId, other, playSessionId), { cache: 'no-store', headers: { Range: 'bytes=0-1' }, signal: AbortSignal.any([AbortSignal.timeout(FIRST_ASK_MS), left]) })
      .then((r) => { void r.body?.cancel(); return Number(r.headers.get('Content-Range')?.split('/')[1]) }, () => 0)
    if (size !== first.Size && size !== other.Size) return
    firstOnly = [size === first.Size, Date.now()]
    try { localStorage.setItem(FIRST_KEY, JSON.stringify({ ...allFirst(), [s.server]: firstOnly })) } catch { /* Full. It is found out again next time. */ }
  }

  return {
    views: () => items(call(`${U}/Views`)),
    resume: () => titles(call(`${U}/Items/Resume${q({ Limit: 20, MediaTypes: 'Video', Recursive: true, Fields: CARD_FIELDS })}`)),
    nextUp: async (seriesId) => {
      const next = titles(call(`/Shows/NextUp${q({ UserId: s.userId, SeriesId: seriesId, Limit: seriesId ? 1 : 20, Fields: CARD_FIELDS })}`))
      if (seriesId) return next
      const last = items(call(`${U}/Items${q({ IncludeItemTypes: 'Episode', Recursive: true, IsPlayed: true, SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: 60 })}`)).catch(() => [])
      const at = new Map<string, string>(), [shows, seen] = await Promise.all([next, last])
      for (const e of seen) if (e.SeriesId && e.UserData?.LastPlayedDate && !at.has(e.SeriesId)) at.set(e.SeriesId, e.UserData.LastPlayedDate)
      return shows.map((i) => ({ ...i, UserData: { ...i.UserData, LastPlayedDate: at.get(i.SeriesId ?? '') } }))
    },
    added: (type) => items(call(`${U}/Items${q({ IncludeItemTypes: type, Recursive: true, SortBy: 'DateCreated,SortName', SortOrder: 'Descending', Limit: 50, Fields: `${LIGHT_FIELDS},DateCreated` })}`)),
    library: async (l: LibraryQuery) => {
      const ask = (types: string, start = l.start, limit = l.limit) => call<ItemPage>(`${U}/Items${q({ ParentId: l.parentId, Filters: l.favorites ? 'IsFavorite' : undefined, IncludeItemTypes: types, Recursive: true, StartIndex: start, Limit: limit, SortBy: l.sortBy, SortOrder: l.sortOrder, Fields: CARD_FIELDS })}`)
      const r = await ask(l.types), types = l.types.split(',')
      // A server of this sort finds the favorites of one kind only.
      if (!l.favorites || r.TotalRecordCount || types.length < 2 || !isBlind()) return r
      const of = await Promise.all(types.map((x) => ask(x, 0, l.start + l.limit)))
      return { Items: of.flatMap((x) => x.Items).slice(l.start, l.start + l.limit), TotalRecordCount: of.reduce((n, x) => n + x.TotalRecordCount, 0) }
    },
    byIds: async (ids) => { const by = new Map((await withIds(ids, CARD_FIELDS)).map((i) => [i.Id, i])); return ids.flatMap((id) => by.get(id) ?? []) },
    search: (term) => titles(call(`${U}/Items${q({ SearchTerm: term, IncludeItemTypes: 'Movie,Series,Episode', Recursive: true, Limit: 40, Fields: CARD_FIELDS })}`)),
    item: (id) => call<Item>(`${U}/Items/${id}`).then(had),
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
    find: async (type, wanted, parentId) => {
      const ask = (some: ProviderIds[]) => {
        const ids = some.flatMap((w) => [w.imdb && `imdb.${w.imdb}`, w.tmdb && `tmdb.${w.tmdb}`].filter(Boolean))
        return items(call(`${U}/Items${q({ ParentId: parentId, AnyProviderIdEquals: ids.join(','), IncludeItemTypes: type, Recursive: true, Limit: 400, Fields: LIGHT_FIELDS })}`))
      }
      if (numbered[type] !== undefined) return findAlone(type, wanted, parentId)
      if (obeys.has(type) || !wanted.length) return inBatches(wanted, ask)
      // The first answer tells whether the rest is worth asking.
      const some = wanted.slice(0, BATCH), first = await ask(some)
      judge(type, some, first)
      return numbered[type] !== undefined ? findAlone(type, wanted, parentId) : [...first, ...await inBatches(wanted.slice(BATCH), ask)]
    },
    details: (type, ids) => withIds(ids, `${CARD_FIELDS},People,${type === 'Movie' ? 'MediaSources' : 'RecursiveItemCount'}`, known),
    versions: async (item) => {
      const id = isBlind() ? undefined : providerId(item)
      const all = id ? await items(call(`${U}/Items${q({ AnyProviderIdEquals: id, IncludeItemTypes: item.Type, Recursive: true, Limit: 12, Fields: 'ProviderIds,MediaSources,ProductionYear' })}`)).then((l) => l.map(had)) : []
      if (item.Type === 'Movie' || item.Type === 'Series') judge(item.Type, [idsOf(item)], all)
      const found = all.filter((i) => identity(i) === identity(item))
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
      if ((r.MediaSources?.length ?? 0) > 1) await tryFiles(id, r.MediaSources, r.PlaySessionId)
      return { sources: had(r).MediaSources ?? [], playSessionId: r.PlaySessionId }
    },
    // The server never transcodes, so the original file is always what plays.
    streamUrl,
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
