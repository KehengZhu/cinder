// Popular titles the library has. The charts and what the library has of them are looked up once a
// day and kept, so opening Movies or TV Shows never waits for either.
import { charts, type ChartKind } from '../api/charts'
import type { Item } from '../api/types'
import { byQuality, identity, merge, range, resolution } from '../api/versions'
import { server, session } from './app'
import { keep, recall } from './cache'

const SHOWN = 24, KEY = 'cinder.trending.2', OLD_KEY = 'cinder.trending'
const DIRECTORS = 2, ACTORS = 3
interface Kept { day: string; user: string; items: Record<ChartKind, Item[]> }
const user = () => `${session()?.server}|${session()?.userId}`
const today = () => new Date().toDateString()

function stored(): Kept | undefined {
  const had = recall<Kept>(KEY)
  if (had) return had
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null
    return k?.user === user() ? keep(KEY, k) : undefined
  } catch { return undefined }
}

/** One entry per title, cut down to what the page shows of it: the list is kept in localStorage. */
function brief(copies: Item[]): Item[] {
  return merge(copies).slice(0, SHOWN).map((i) => {
    const best = copies.filter((c) => identity(c) === identity(i)).flatMap((c) => c.MediaSources ?? []).sort((a, b) => byQuality(a, b, false, () => 0))[0]
    const people = (type: string, n: number) => (i.People ?? []).filter((x) => x.Type === type).slice(0, n)
    return {
      ...i, MediaSources: undefined, People: [...people('Director', DIRECTORS), ...people('Actor', ACTORS)],
      Quality: resolution(best) ? { resolution: resolution(best), range: range(best) } : undefined,
      // Watched marks would be out of date by tomorrow. The title's own page has them.
      UserData: undefined,
    }
  })
}

let running: Promise<void> | undefined
/** Looks today's titles up unless that is done. Yesterday's stay up when it fails. */
export function refreshTrending(): Promise<void> {
  if (stored()?.day === today()) return Promise.resolve()
  const who = user()
  return (running ??= (async () => {
    const c = await charts()
    const of = async (kind: ChartKind) => brief(await server().byProviderIds(kind, c[kind]))
    const [Movie, Series] = await Promise.all([of('Movie'), of('Series')])
    if (who !== user() || !(Movie.length + Series.length)) return
    const now = keep<Kept>(KEY, { day: today(), user: who, items: { Movie, Series } })
    localStorage.removeItem(OLD_KEY)
    localStorage.setItem(KEY, JSON.stringify(now))
  })().catch(() => {}).finally(() => { running = undefined }))
}

export const lastTrending = (kind: ChartKind) => stored()?.items[kind]
export async function trending(kind: ChartKind): Promise<Item[]> {
  const had = lastTrending(kind)
  if (had) return had
  await refreshTrending()
  return lastTrending(kind) ?? []
}
