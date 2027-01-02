// The rows on Home below Continue Watching: what to watch tonight, films and shows together. They are
// kept from the last time, so Home opens with them.
import { createSignal, untrack } from 'solid-js'
import type { ChartKind } from '../api/charts'
import { certificate, genresOf, type GenreName } from '../api/genres'
import type { Item } from '../api/types'
import { identity, merge } from '../api/versions'
import { server, session, settings } from './app'
import { outdateAll, recall, steady } from './cache'
import { rating, ratingsIn, wellKnown } from './ratings'
import { candidates, day, describe, ENOUGH, isFull, looking, placeOnLists, pool, read, SHOWN, today, user, write } from './recommend'

const KEY = 'cinder.home', KINDS: ChartKind[] = ['Movie', 'Series']
const SEEDS = 3, LIKED_SEEDS = 2, FEW = 5, WORTH = 7, PASSABLE = 6, RECENT = 2 * 365 * 86_400_000, ADDED_AGAIN = 86_400_000
interface Kept { user: string; seeds: string; newAt: number; forYou: Item[]; added: Item[]; saved: Item[] }

let kept: Kept | undefined
const [version, setVersion] = createSignal(0)
export { version as homeVersion }
const load = () => { if (kept?.user !== user()) { const k = read<Kept>(KEY); kept = k?.user === user() ? k : undefined } return kept }
function save(who: string, part: Partial<Kept>) {
  if (who !== user()) return
  const old = load(), now: Kept = { user: user(), seeds: '', newAt: 0, forYou: [], added: [], saved: [], ...old, ...part }
  for (const k of ['forYou', 'added', 'saved'] as const) if (old && part[k]) now[k] = steady(old[k], part[k])
  if (old && (Object.keys(now) as (keyof Kept)[]).every((k) => now[k] === old[k])) return
  kept = now
  write(KEY, now); setVersion((n) => n + 1)
}

const begun = (i: Item) => !!i.UserData?.Played || !!i.UserData?.PlaybackPositionTicks
/** Takes from the lists in turn, each title once. */
function inTurn(lists: Item[][]): Item[] {
  const out: Item[] = []
  for (let n = 0; n < Math.max(0, ...lists.map((l) => l.length)); n++) for (const l of lists) if (l[n]) out.push(l[n])
  return merge(out)
}
/** These titles as the page shows them, in the same order. */
async function shownAs(list: Item[], copies: Item[]): Promise<Item[]> {
  const full = new Map((await Promise.all(KINDS.map(async (k) => { const some = list.filter((i) => i.Type === k); return some.length ? [...await describe(k, some, copies)] : [] }))).flat())
  return list.flatMap((i) => full.get(i.Id) ?? [])
}

/** What was added lately in all libraries and many people know: what is new and good, or, with too little of that, whatever its age and rating. */
async function added() {
  const who = user()
  const all = (await Promise.all(KINDS.map((k) => server().added(k)))).flat().sort((a, b) => Date.parse(b.DateCreated ?? '') - Date.parse(a.DateCreated ?? ''))
  const taken = new Set([...load()?.forYou ?? [], ...today()].map(identity)), listed = placeOnLists()
  const known = merge(all).filter((i) => !begun(i) && !taken.has(identity(i)) && (wellKnown(i) || listed(i) !== undefined))
  const good = known.filter((i) => { const age = Date.now() - Date.parse(i.PremiereDate ?? ''); return age >= 0 && age < RECENT && (rating(i) ?? 0) >= WORTH })
  const list = good.length >= ENOUGH ? good : known
  save(who, { added: list.length < ENOUGH ? [] : await shownAs(list.slice(0, SHOWN), all), newAt: Date.now() })
}

/** What goes with several of the titles last watched, and with some favorites, each with its reason. */
async function forYou(liked: Item[]) {
  const who = user(), played = await Promise.all(KINDS.map((k) => server().played(k)))
  const watched = new Set([...played.flat(), ...liked].map(identity))
  const seeds = merge([...inTurn(played.map((l) => l.slice(0, SEEDS))), ...liked.slice(0, LIKED_SEEDS)])
  const key = [day(), !!settings().tmdbKey, ...seeds.map(identity)].join('|')
  if (load()?.seeds === key) return
  const lists: Item[][] = [], copies: Item[] = [], why = new Map<string, Item['Why']>()
  for (const seed of seeds) {
    const c = await candidates(seed.Type as ChartKind, seed).catch(() => undefined)
    if (!c) continue
    const list = c.list.filter((i) => !begun(i) && !watched.has(identity(i)) && (rating(i) || PASSABLE) >= PASSABLE)
    copies.push(...c.copies); lists.push(list)
    for (const i of list) if (!why.has(identity(i))) why.set(identity(i), { name: seed.Name, liked: liked.includes(seed) })
  }
  const list = inTurn(lists).slice(0, SHOWN)
  // Nothing at all for titles that were watched means the server did not answer.
  if (seeds.length && !list.length) return
  save(who, { seeds: key, forYou: list.length < ENOUGH ? [] : (await shownAs(list, copies)).map((i) => ({ ...i, Why: why.get(identity(i)) })) })
}

let running: Promise<void> | undefined, runningFor = ''
/** Looks at each row again if it is due. One that fails stays as it was. */
export function refreshHome(): Promise<void> {
  // One for the server that was just left does nothing for this one, so another follows it.
  if (running && runningFor !== user()) return running.then(refreshHome)
  runningFor = user()
  return (running ??= (async () => {
    if (!session()) return
    await ratingsIn
    const who = user(), same = () => who === user(), quietly = (f: () => Promise<unknown>) => (same() ? f().catch(() => {}) : undefined)
    let liked: Item[] = []
    await quietly(async () => {
      liked = merge((await server().library({ favorites: true, types: 'Movie,Series', start: 0, limit: 60, sortBy: 'DateCreated,SortName', sortOrder: 'Descending' })).Items)
      const waiting = liked.filter((i) => !begun(i)).slice(0, SHOWN)
      if (same()) save(who, { saved: waiting.length < FEW ? [] : await shownAs(waiting, []) })
    })
    await quietly(() => forYou(liked))
    // This one needs the popular lists, so the very first time it waits for them.
    if (!looking() && Date.now() - (load()?.newAt ?? 0) > ADDED_AGAIN) await quietly(added)
  })().finally(() => { running = undefined }))
}

// ---- By mood ----
const MINUTE = 600_000_000
const FOR_ALL = /^(G|PG|TV-Y7?|TV-G|TV-PG|U|0\+?|6\+?)$/i
type Fits = (g: Set<GenreName>, i: Item) => boolean
const any = (g: Set<GenreName>, ...names: GenreName[]) => names.some((n) => g.has(n))
const MOODS = {
  light: (g) => g.has('comedy') && !any(g, 'horror', 'thriller', 'crime', 'war', 'drama'),
  twisty: (g) => g.has('mystery') || (g.has('sciFi') && g.has('thriller')),
  tense: (g) => any(g, 'action', 'thriller', 'horror') && !any(g, 'comedy', 'animation', 'family'),
  warm: (g) => (any(g, 'romance', 'family') || (g.has('drama') && g.has('comedy'))) && !any(g, 'crime', 'thriller', 'horror', 'war', 'action', 'mystery'),
  short: (_, i) => i.Type === 'Movie' && (i.RunTimeTicks ?? 0) > 60 * MINUTE && (i.RunTimeTicks ?? 0) <= 100 * MINUTE,
  family: (g, i) => any(g, 'family', 'animation', 'kids') && FOR_ALL.test(certificate(i) ?? ''),
} satisfies Record<string, Fits>
export type Mood = keyof typeof MOODS

/** Another number for a title every day, from 0 to 1, so that each day has other titles up front. */
const luck = (i: Item) => { let h = 7; for (const c of i.Id + day()) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return (h % 1000) / 1000 }
function moods() {
  const all = merge(pool()).map((i) => ({ i, g: genresOf(i), s: (rating(i) ?? 5.5) + 2 * luck(i) })).sort((a, b) => b.s - a.s)
  return (Object.entries(MOODS) as [Mood, Fits][]).map(([key, fits]) => ({ key, items: all.filter((x) => fits(x.g, x.i)).slice(0, SHOWN).map((x) => x.i) })).filter((m) => m.items.length >= ENOUGH)
}

// ---- Continue Watching ----
const when = (i: Item) => Date.parse(i.UserData?.LastPlayedDate ?? '') || 0
/** Copies of one title do not always have the same provider ids, so its name counts too. */
const names = (i: Item) => (i.SeriesName || i.Type === 'Series' ? [`Series:${i.SeriesName ?? i.Name}`] : [identity(i), `${i.Type}:${i.Name}|${i.ProductionYear}`])

// The server hides one file only: the next episode, or another copy, would take its place. So the whole title is
// left out here as well, until it has been played after the time noted with it.
const HIDDEN = 'cinder.hidden', HIDDEN_MOST = 300
interface Hidden { user: string; titles: [name: string, played: number][] }
const [hidden, setHidden] = createSignal([read<Hidden | Hidden[]>(HIDDEN) ?? []].flat())
const hiddenTitles = () => new Map(hidden().find((h) => h.user === user())?.titles)
export const isHidden = (i: Item) => { const h = hiddenTitles(); return names(i).some((x) => when(i) <= (h.get(x) ?? -1)) }
function note(i: Item, on: boolean) {
  const h = hiddenTitles()
  for (const x of names(i)) { h.delete(x); if (on) h.set(x, when(i)) }
  const now: Hidden[] = [...hidden().filter((x) => x.user !== user()), { user: user(), titles: [...h].slice(-HIDDEN_MOST) }]
  write(HIDDEN, now); setHidden(now)
}
/** Takes a title off Continue Watching, or puts it back. It is the film or episode that stands for it there. */
export async function hide(i: Item, on: boolean): Promise<void> {
  note(i, on)
  try { await server().setHidden(i.Id, on) } catch (e) { note(i, !on); throw e }
  // The server may have left it out of its list meanwhile.
  if (!on) outdateAll()
}
/** Says that a title is played, which puts it back. */
export const unhide = (i: Item) => { if (isHidden(i)) note(i, false) }

/** What is under way and what comes next in the shows being watched, last watched first and each title once. */
function underWay(resume: Item[], next: Item[]): Item[] {
  const seen = new Set<string>()
  return [...resume, ...next].sort((a, b) => when(b) - when(a)).filter((i) => { const n = names(i), had = n.some((x) => seen.has(x)); n.forEach((x) => seen.add(x)); return !had })
}
/** The same without what was taken off. */
export const continued = (resume: Item[], next: Item[]) => underWay(resume, next).filter((i) => !isHidden(i))
/** The film or episode that stands for this title on Continue Watching, even if it was taken off. */
export const standsFor = (i: Item) => { const n = names(i); return underWay(recall<Item[]>('resume') ?? [], recall<Item[]>('nextUp') ?? []).find((x) => names(x).some((y) => n.includes(y))) }

/** Whether every row has been worked out once. Until then more may follow within moments. */
export const isHomeFull = () => { const k = load(); return isFull() && !!k?.seeds && !!k.newAt }
export interface HomeRow { key: 'forYou' | 'top' | 'added' | 'moods' | 'saved'; items: Item[]; moods?: { key: Mood; items: Item[] }[] }
/** The rows as they are now, from the top. */
export const homeRows = (): HomeRow[] => untrack(() => {
  const k = load(), m = moods(), top = today()
  const rows: HomeRow[] = [
    { key: 'forYou', items: k?.forYou ?? [] },
    { key: 'top', items: top.length < FEW ? [] : top },
    { key: 'added', items: k?.added ?? [] },
    { key: 'moods', items: m[0]?.items ?? [], moods: m },
    { key: 'saved', items: k?.saved ?? [] },
  ]
  return rows.filter((r) => r.items.length)
})
