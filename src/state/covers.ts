// A picture for each library, from a title added to it lately. The server's own covers often have a name
// drawn into them, in one language only. They change once a week, since every library has to be asked.
import { createSignal } from 'solid-js'
import type { Item } from '../api/types'
import { identity } from '../api/versions'
import { ask, BY_ADDED } from './library'
import { rating } from './ratings'
import { day, read, user, write } from './recommend'

const KEY = 'cinder.covers', LOOK_AT = 12, AT_ONCE = 4, ODD = 9.6, WEEK = 7 * 86_400_000
type Cover = Pick<Item, 'ParentBackdropItemId' | 'ParentBackdropImageTags'>
interface Kept { user: string; day: string; covers: Record<string, Cover> }
const [covers, setCovers] = createSignal<Kept>()

/** This library as a card shows it. */
export const covered = (v: Item): Item => ({ Id: v.Id, Name: v.Name, Type: v.Type, ...(covers()?.user === user() && covers()!.covers[v.Id]) })

let running = false
export async function refreshCovers(views: Item[]): Promise<void> {
  const who = user(), had = covers() ?? read<Kept>(KEY), old = had?.user === who ? had : undefined
  if (old && !covers()) setCovers(old)
  if (running || !views.length || (old && Date.now() - Date.parse(old.day) < WEEK && views.every((v) => old.covers[v.Id]))) return
  running = true
  try {
    const recent = new Map<string, Item[]>()
    for (let i = 0; i < views.length; i += AT_ONCE) await Promise.all(views.slice(i, i + AT_ONCE).map(async (v) => { try { recent.set(v.Id, (await ask(v, BY_ADDED, 0, LOOK_AT)).Items) } catch { /* Keeps its old picture. */ } }))
    // Libraries overlap, and two with the same picture would look like one.
    const taken = new Set<string>(), now: Kept = { user: who, day: day(), covers: {} }
    for (const v of views) {
      const good = (i: Item) => { const r = rating(i) ?? 0; return r < ODD ? r : 0 }
      const best = (recent.get(v.Id) ?? []).filter((i) => i.BackdropImageTags?.length && !taken.has(identity(i))).sort((a, b) => good(b) - good(a))[0]
      if (best) taken.add(identity(best))
      now.covers[v.Id] = best ? { ParentBackdropItemId: best.Id, ParentBackdropImageTags: best.BackdropImageTags!.slice(0, 1) } : old?.covers[v.Id] ?? {}
    }
    if (who === user() && recent.size) { setCovers(now); write(KEY, now) }
  } finally { running = false }
}
