// The rows on Movies and TV Shows: popular titles by genre, new ones, the best rated, and what goes
// with what was watched last. All of them hold only titles the library has. They are worked out in
// the background and kept, so opening the page never waits for them.
import { createSignal } from 'solid-js'
import { type ChartKind, type Charts, type ChartSource, GENRES, interleave, type ListName, liveCharts, type Lists, type ProviderIds } from '../api/charts'
import { genresOf } from '../api/genres'
import { recommended } from '../api/tmdb'
import type { Item } from '../api/types'
import { byQuality, identity, ids, inOrder, merge, range, resolution } from '../api/versions'
import { server, session, settings } from './app'
import { steady } from './cache'
import { rating, ratingsIn } from './ratings'

export const SHOWN = 24, ENOUGH = 7
const GOOD = 8, SEEDS = 4, TOP = 10
const DAY = 86_400_000, YEAR = 365 * DAY, MATCH_AGAIN = DAY
const DIRECTORS = 2, ACTORS = 3, STORY = 400
const KEY = 'cinder.rows', LISTS_KEY = 'cinder.charts.2', BECAUSE_KEY = 'cinder.because', OLD_KEYS = ['cinder.trending', 'cinder.trending.2', 'cinder.charts']
const KINDS: ChartKind[] = ['Movie', 'Series']

export type Genre = (typeof GENRES)[number] | 'chinese'
/** The genre tabs, in order. */
const TABS: Genre[] = [...GENRES.slice(0, -1), 'chinese', 'Documentary']
type RowName = ListName | 'top'
type Rows = Partial<Record<RowName, Item[]>>
interface Kept { user: string; at: number; full: boolean; rows: Record<ChartKind, Rows> }
interface KeptLists { day: string; tmdb: boolean; charts: Charts }
interface Because { seed: string; name: string; liked: boolean; day: string; tmdb: boolean; items: Item[] }
type KeptBecause = { user: string } & Partial<Record<ChartKind, Because>>

export const user = () => `${session()?.server}|${session()?.userId}`
export const day = () => new Date().toDateString()
export const read = <T>(key: string): T | undefined => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined } catch { return undefined } }
export const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* Full. It is worked out again next time. */ } }

let source: ChartSource = liveCharts
export const useCharts = (s: ChartSource) => { source = s }

// A title is often in several rows, so it is stored once and the rows name it.
type Stored = Omit<Kept, 'rows'> & { rows: Record<ChartKind, { items: Item[]; rows: Partial<Record<RowName, string[]>> }> }
let kept: Kept | undefined, because: KeptBecause | undefined
function load() {
  if (kept?.user !== user()) {
    kept = undefined
    const s = read<Stored>(KEY)
    if (s?.user === user()) {
      const open = (kind: ChartKind) => { const by = new Map(s.rows[kind].items.map((i) => [i.Id, i])); return Object.fromEntries(Object.entries(s.rows[kind].rows).map(([k, l]) => [k, l.flatMap((id) => by.get(id) ?? [])])) as Rows }
      kept = { ...s, rows: { Movie: open('Movie'), Series: open('Series') } }
    }
  }
  if (because?.user !== user()) { const b = read<KeptBecause>(BECAUSE_KEY); because = b?.user === user() ? b : { user: user() } }
  return kept
}
function save(k: Kept) {
  kept = k
  const pack = (kind: ChartKind) => ({ items: [...new Map(Object.values(k.rows[kind]).flat().map((i) => [i.Id, i])).values()], rows: Object.fromEntries(Object.entries(k.rows[kind]).map(([n, l]) => [n, l.map((i) => i.Id)])) })
  OLD_KEYS.forEach((o) => localStorage.removeItem(o))
  write(KEY, { ...k, rows: { Movie: pack('Movie'), Series: pack('Series') } })
  setVersion((n) => n + 1)
}

const [version, setVersion] = createSignal(0)
const [lookedFor, setLookedFor] = createSignal('')
/** Changes with the rows. */
export { version as rowsVersion }
/** Whether the first look for rows on this server is still going on. */
export const looking = () => lookedFor() !== user()

/** What the page shows of these titles and no more, since they are kept in localStorage. */
export async function describe(kind: ChartKind, chosen: Item[], copies: Item[]): Promise<Map<string, Item>> {
  const wanted = new Set(chosen.map(identity)), of = copies.filter((c) => wanted.has(identity(c)))
  const full = await server().details(kind, [...new Set([...chosen, ...of].map((i) => i.Id))])
  const byId = new Map(full.map((i) => [i.Id, i])), byTitle = new Map<string, Item[]>()
  for (const i of full) { const k = identity(i), l = byTitle.get(k); if (l) l.push(i); else byTitle.set(k, [i]) }
  return new Map(chosen.flatMap(({ Id }): [string, Item][] => {
    const i = byId.get(Id)
    if (!i) return []
    const best = byTitle.get(identity(i))!.flatMap((c) => c.MediaSources ?? []).sort((a, b) => byQuality(a, b, false, () => 0))[0]
    const people = (type: string, n: number) => (i.People ?? []).filter((x) => x.Type === type).slice(0, n).map((x) => ({ Id: x.Id, Name: x.Name, Type: x.Type }))
    const p = ids(i)
    // Watched marks are left out: they would be out of date by tomorrow. The title's own page has them.
    return [[Id, {
      Id, Name: i.Name, Type: i.Type, Overview: i.Overview?.trim().slice(0, STORY), ProductionYear: i.ProductionYear, OfficialRating: i.OfficialRating, CommunityRating: i.CommunityRating,
      RunTimeTicks: i.RunTimeTicks, RecursiveItemCount: i.RecursiveItemCount, Genres: i.Genres, ImageTags: i.ImageTags, BackdropImageTags: i.BackdropImageTags?.slice(0, 1),
      ProviderIds: { ...(p.imdb && { Imdb: p.imdb }), ...(p.tmdb && { Tmdb: p.tmdb }), ...(p.tvdb && { Tvdb: p.tvdb }) },
      People: [...people('Director', DIRECTORS), ...people('Actor', ACTORS)],
      Quality: resolution(best) ? { resolution: resolution(best), range: range(best) } : undefined,
    }]]
  }))
}

const isNew = (i: Item) => { const age = Date.now() - Date.parse(i.PremiereDate ?? ''); return age >= 0 && age < YEAR }

/** The titles on these lists that the library has, row by row. */
async function match(kind: ChartKind, lists: Lists, old?: Rows): Promise<Rows> {
  const all = interleave(...Object.values(lists)), found = await server().find(kind, all)
  const pick = (list: ProviderIds[], fits: (i: Item) => boolean = () => true) => merge(inOrder(list, found)).filter(fits).slice(0, SHOWN)
  const rows: Rows = {}
  for (const [name, list] of Object.entries(lists) as [ListName, ProviderIds[]][]) {
    const l = pick(list, name === 'new' ? isNew : undefined)
    if (l.length >= (name === 'trending' || name === 'today' ? 1 : ENOUGH)) rows[name] = l
  }
  const top = pick(all, (i) => (rating(i) ?? 0) >= GOOD)
  if (top.length >= ENOUGH) rows.top = top
  const had = [...new Map(Object.values(old ?? {}).flat().map((i) => [i.Id, i])).values()]
  const chosen = [...new Map(Object.values(rows).flat().map((i) => [i.Id, i])).values()]
  const full = await describe(kind, chosen, found), same = new Map(steady(had, [...full.values()]).map((i) => [i.Id, i]))
  // Without its details no title shows. A row of none is no row, so it is looked for again.
  return Object.fromEntries(Object.entries(rows).map(([n, l]) => [n, l.flatMap((i) => same.get(i.Id) ?? [])] as const).filter(([, l]) => l.length)) as Rows
}

let running: Promise<void> | undefined, runningFor = ''
/** Reads the lists once a day, and looks for their titles in the library as often. What was there stays up when it fails. */
export function refreshRows(): Promise<void> {
  // One for the server that was just left finds nothing for this one, so another follows it.
  if (running && runningFor !== user()) return running.then(refreshRows)
  const who = runningFor = user()
  return (running ??= (async () => {
    await ratingsIn
    const tmdb = settings().tmdbKey || undefined, had = load()
    let lists = read<KeptLists>(LISTS_KEY)
    const matchAll = async (charts: Charts, full: boolean) => {
      if (who !== user()) return
      const Movie = await match('Movie', charts.Movie, kept?.rows.Movie), Series = await match('Series', charts.Series, kept?.rows.Series)
      if (who === user() && Object.keys(Movie).length + Object.keys(Series).length) save({ user: who, at: Date.now(), full, rows: { Movie, Series } })
    }
    const due = lists?.day !== day() || lists.tmdb !== !!tmdb
    if (due) {
      const popular = await source.popular(tmdb)
      // The very first time, what is popular shows as soon as it is known.
      if (!had) await matchAll(popular, false)
      const others = await source.others(tmdb), was = lists?.charts
      const of = (kind: ChartKind): Lists => { const l = { ...was?.[kind], ...others[kind], ...popular[kind] }; if (!tmdb) { delete l.chinese; delete l.today } return l }
      if (KINDS.some((k) => Object.keys(popular[k]).length + Object.keys(others[k]).length)) {
        lists = { day: day(), tmdb: !!tmdb, charts: { Movie: of('Movie'), Series: of('Series') } }
        write(LISTS_KEY, lists)
      }
    }
    if (lists && (due || !kept?.full || Date.now() - kept.at > MATCH_AGAIN)) await matchAll(lists.charts, true)
  })().catch(() => {}).then(refreshBecause).finally(() => { running = undefined; setLookedFor(who) }))
}

/** For a new TMDB key. A look that is under way still used the old one, so another follows it. */
export function keyChanged() { setVersion((n) => n + 1); return refreshRows().then(refreshRows) }

// ---- Because you watched ----
/** The server's own similar titles, with those that share more genres and are better rated moved up. */
async function alike(seed: Item): Promise<Item[]> {
  const mine = genresOf(seed), list = await server().similar(seed.Id, 48)
  const score = (i: Item, n: number) => { const g = genresOf(i), both = [...g].filter((x) => mine.has(x)).length; return both / (new Set([...g, ...mine]).size || 1) + (rating(i) ?? 6) / 20 - n / list.length / 2 }
  return list.map((i, n) => ({ i, s: score(i, n) })).sort((a, b) => b.s - a.s).map((x) => x.i)
}

/** Titles that go with this one, best first and unseen, and the copies found of them. */
export async function candidates(kind: ChartKind, seed: Item): Promise<{ list: Item[]; copies: Item[] }> {
  const key = settings().tmdbKey, id = ids(seed).tmdb
  const unseen = (l: Item[]) => merge(l).filter((i) => identity(i) !== identity(seed) && !i.UserData?.Played)
  let copies: Item[] = [], list: Item[] = []
  if (key && id) try { const wanted = await recommended(kind, id, key); copies = await server().find(kind, wanted); list = unseen(inOrder(wanted, copies)) } catch { /* The server's own, then. */ }
  if (list.length < ENOUGH) list = unseen([...list, ...await alike(seed).catch(() => [])])
  return { list: list.slice(0, SHOWN), copies }
}

async function goesWith(kind: ChartKind, seed: Item): Promise<Item[]> {
  const { list, copies } = await candidates(kind, seed)
  if (list.length < ENOUGH) return []
  const full = await describe(kind, list, copies)
  return list.flatMap((i) => full.get(i.Id) ?? [])
}

/** Looks at what was played last, and works its row out again when that changed. */
export async function refreshBecause(): Promise<void> {
  const who = user(), tmdb = !!settings().tmdbKey
  if (!session()) return
  load()
  for (const kind of KINDS) {
    try {
      const played = await server().played(kind)
      // Someone who has watched nothing yet may still have favorites.
      const liked = !played.length, seeds = liked ? (await server().library({ favorites: true, types: kind, start: 0, limit: SEEDS, sortBy: 'DateCreated,SortName', sortOrder: 'Descending' })).Items : played
      let row: Because | undefined
      for (const seed of seeds.slice(0, SEEDS)) {
        const had = because?.[kind]
        if (had && had.seed === identity(seed) && had.day === day() && had.tmdb === tmdb) { row = had; break }
        const items = await goesWith(kind, seed)
        if (items.length) { row = { seed: identity(seed), name: seed.Name, liked, day: day(), tmdb, items: steady(had?.items, items) }; break }
      }
      if (who !== user()) return
      if (row === because?.[kind]) continue
      because = { ...because, user: who, [kind]: row }
      write(BECAUSE_KEY, because); setVersion((n) => n + 1)
    } catch { /* The row stays as it was. */ }
  }
}

// ---- For the page ----
export interface Row { key: 'trending' | 'because' | 'genres' | 'new' | 'top'; items: Item[]; because?: { name: string; liked: boolean }; genres?: { key: Genre; items: Item[] }[] }
/** The rows as they are now, from the top. What needs TMDB shows only while there is a key. */
export function rowsFor(kind: ChartKind): Row[] {
  const r = load()?.rows[kind] ?? {}, b = because?.[kind]
  const genres = TABS.flatMap((key) => { const items = key === 'chinese' && !settings().tmdbKey ? undefined : r[key]; return items ? [{ key, items }] : [] })
  const rows: Row[] = [
    { key: 'trending', items: r.trending ?? [] },
    { key: 'because', items: b?.items ?? [], because: b },
    { key: 'genres', items: genres[0]?.items ?? [], genres },
    { key: 'new', items: r.new ?? [] },
    { key: 'top', items: r.top ?? [] },
  ]
  return rows.filter((x) => x.items.length)
}
/** Every title in the rows. */
export const pool = () => { const r = load()?.rows; return r ? KINDS.flatMap((k) => Object.values(r[k]).flat()) : [] }
/** The ten most popular films and shows together: in TMDB's order when there is a key, else in turn from both lists. */
export function today(): Item[] {
  const r = load()?.rows, charts = settings().tmdbKey ? read<KeptLists>(LISTS_KEY)?.charts : undefined
  if (!r) return []
  const ranked = charts ? KINDS.flatMap((k) => { const at = new Map(charts[k].today?.map((x) => [x.tmdb, x.rank ?? 0])); return (r[k].today ?? []).map((i) => ({ i, n: at.get(ids(i).tmdb) ?? 999 })) }).sort((a, b) => a.n - b.n).map((x) => x.i) : []
  const [films, shows] = KINDS.map((k) => r[k].trending ?? [])
  return merge(ranked.length >= TOP ? ranked : Array.from({ length: SHOWN }, (_, n) => [films[n], shows[n]]).flat().filter(Boolean)).slice(0, TOP)
}
/** Says of a title how high up it is on any of the lists, 0 being the top. Nothing for one that is on none. */
export function placeOnLists(): (i: Item) => number | undefined {
  const charts = read<KeptLists>(LISTS_KEY)?.charts, known = (kind: ChartKind) => new Map(interleave(...Object.values(charts?.[kind] ?? {})).flatMap((x, n) => [x.imdb, x.tmdb && `tmdb.${x.tmdb}`].flatMap((id): [string, number][] => (id ? [[id, n]] : []))))
  const by = { Movie: known('Movie'), Series: known('Series') }
  return (i) => { const p = ids(i), s = by[i.Type as ChartKind]; return s?.get(p.imdb ?? '') ?? s?.get(`tmdb.${p.tmdb}`) }
}
/** Whether all rows have been worked out once. Until then more may follow within moments. */
export const isFull = () => !!load()?.full
