import { createEffect, createMemo, createResource, createSignal, on, Show, untrack, useContext } from 'solid-js'
import type { Item } from '../api/types'
import { focusWhen } from '../App'
import { focusFirst, forget, isOff } from '../nav/focus'
import { libraryVersion, server, stack, toast } from '../state/app'
import { fresh, keep, recall, steady } from '../state/cache'
import { continued, hide, homeRows, homeVersion, isHomeFull, type Mood } from '../state/home'
import { t, type Key } from '../state/i18n'
import { looking, rowsVersion } from '../state/recommend'
import * as art from '../ui/art'
import { Menu, onLeft, Shown } from '../ui/kit'
import { createRows, type Row } from '../ui/Rows'

/** A list that starts as it was last shown, then refreshes: now, and whenever it is out of date while Home shows. */
function shelf(key: string, get: () => Promise<Item[]>) {
  const had = recall<Item[]>(key)
  const [items, { refetch }] = createResource(async () => {
    const old = recall<Item[]>(key)
    if (old && fresh(key)) return old
    try { return keep(key, steady(old, await get())) } catch { return old ?? [] }
  }, had ? { initialValue: had } : {})
  createEffect(on([useContext(Shown), libraryVersion], ([shown]) => { if (shown && !fresh(key)) void refetch() }, { defer: true }))
  return items
}

const MOODS: Record<Mood, Key> = { light: 'moodLight', twisty: 'moodTwisty', tense: 'moodTense', warm: 'moodWarm', short: 'moodShort', family: 'moodFamily' }
const CONTINUE = 'continue'
const note = (i: Item) => [i.SeriesName ? art.episodeTag(i) : '', art.progress(i) ? t('minutesLeft', art.minutesLeft(i)) : i.SeriesName ? t('nextEpisode') : art.runtime(i.RunTimeTicks)].filter(Boolean).join(' · ')
const why = (i: Item) => i.Why && t(i.Why.liked ? 'becauseLiked' : 'becauseWatched', i.Why.name)

export default function Home() {
  let el!: HTMLDivElement
  const shown = useContext(Shown)
  const resume = shelf('resume', () => server().resume()), next = shelf('nextUp', () => server().nextUp())
  // .latest keeps the old cards up while a refresh runs, so nothing blinks after playback.
  // Nothing shows before the first row is known, so what comes later moves nothing.
  const loaded = () => !!resume.latest && !!next.latest
  const going = createMemo(() => continued(resume.latest ?? [], next.latest ?? []))

  const [held, setHeld] = createSignal<Item>()
  const takeOff = (i: Item) => hide(i, true).then(() => toast(t('takenOff')), () => toast(t('failed')))

  const [picks, setPicks] = createSignal(homeRows())
  const rows = createMemo<Row[]>(() => {
    if (!loaded()) return []
    const mine: Row[] = going().length ? [{ key: CONTINUE, title: t('continueWatching'), items: going(), look: 'wide', note, onHold: setHeld }] : []
    return mine.concat(picks().map((r): Row => {
      switch (r.key) {
        case 'forYou': return { key: r.key, title: t('forYou'), items: r.items, why }
        case 'top': return { key: r.key, title: t('topToday', r.items.length), items: r.items, look: 'ranked' }
        case 'added': return { key: r.key, title: t('justAdded'), items: r.items }
        case 'moods': return { key: r.key, title: t('byMood'), items: r.items, tabs: r.moods!.map((m) => ({ key: m.key, name: t(MOODS[m.key]), items: m.items })) }
        case 'saved': return { key: r.key, title: t('saved'), items: r.items }
      }
    }))
  })
  const { Scene, Front, place, reset } = createRows(rows, () => !loaded() || looking())

  // New rows wait until nobody is among the old ones, unless the first are still coming in.
  let stale = false, whole = isHomeFull()
  const renew = () => { stale = false; whole = isHomeFull(); setPicks(homeRows()) }
  createEffect(on([rowsVersion, homeVersion], () => { stale = true }, { defer: true }))
  createEffect(on([rowsVersion, homeVersion, shown, place], () => {
    if (stale && (!shown() || !whole || (place() === 0 && untrack(going).length))) renew()
  }, { defer: true }))

  onLeft(() => { forget(el); reset() })
  focusWhen(() => rows().length, () => el)
  // A refresh can replace the card that has focus.
  createEffect(on(rows, () => queueMicrotask(() => {
    if (!stack().length && document.activeElement === document.body && rows().length && !isOff(el)) focusFirst(el)
  }), { defer: true }))

  return (
    <div class="home" ref={el}>
      <Scene />
      <div class="popular"><Front /></div>
      <Show when={held()} keyed>{(i) => <Menu title={art.title(i)} choices={[{ label: t('takeOff'), pick: () => void takeOff(i) }]} onClose={() => setHeld(undefined)} />}</Show>
    </div>
  )
}
