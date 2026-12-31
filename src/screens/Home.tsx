import { createEffect, createMemo, createResource, createSignal, For, on, Show, useContext } from 'solid-js'
import type { Item } from '../api/types'
import { remembered } from '../api/versions'
import { focusWhen } from '../App'
import { focusFirst, forget } from '../nav/focus'
import { libraryVersion, push, server, stack } from '../state/app'
import { fresh, keep, recall, steady } from '../state/cache'
import { t } from '../state/i18n'
import * as art from '../ui/art'
import { ART_REST_MS, Backdrop, Facts, onLeft, Scroller, settled, Shelf, Shown, TEXT_REST_MS, Title } from '../ui/kit'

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

const AHEAD = 2

export default function Home(p: { views?: Item[]; onScroll: (y: number) => void }) {
  let el!: HTMLDivElement
  const [picked, setPicked] = createSignal<Item>()
  const resume = shelf('resume', () => server().resume())
  const next = shelf('nextUp', () => server().nextUp())

  // How many library shelves exist. Each asks for the ones after it once focus gets near, and an
  // empty one passes its turn on, so a server with dozens of libraries opens as fast as a small one.
  const [reach, setReach] = createSignal(AHEAD)
  // New shelves are built only while focus rests, never in the middle of a move.
  let nearTimer = 0
  const near = (index: number) => { clearTimeout(nearTimer); nearTimer = window.setTimeout(() => setReach((n) => Math.max(n, index + 1 + AHEAD)), ART_REST_MS) }
  const [first, setFirst] = createSignal<Item>()

  // .latest keeps the old shelves up while a refresh runs, so nothing blinks after playback.
  // Ready once the topmost shelf is known: what loads after that goes below it and moves nothing.
  const loaded = () => resume.latest && (resume.latest.length || (next.latest && (next.latest.length || first() || (p.views && !p.views.length))))
  const current = createMemo(() => picked() ?? (loaded() ? resume.latest?.[0] ?? next.latest?.[0] ?? first() : undefined))
  const text = settled(current, TEXT_REST_MS), picture = settled(current, ART_REST_MS)
  onLeft(() => { forget(el); setPicked(undefined) })
  focusWhen(loaded, () => el)
  // A refresh can replace the card that has focus.
  createEffect(on([() => resume.latest, () => next.latest], () => queueMicrotask(() => {
    if (!stack().length && document.activeElement === document.body && loaded()) focusFirst(el)
  }), { defer: true }))

  const detail = (item: Item) => push({ name: 'detail', item })
  const play = (item: Item) => push({ name: 'player', item, start: art.seconds(item.UserData?.PlaybackPositionTicks), sourceId: remembered(item)?.source })

  const Latest = (q: { view: Item; index: number }) => {
    const items = shelf(`latest:${q.view.Id}`, () => server().latest(q.view.Id))
    createEffect(() => {
      const l = items()
      if (!l) return
      if (l.length) { if (!first()) setFirst(l[0]) } else setReach((n) => n + 1)
    })
    return <Show when={items()?.length}><Shelf title={t('latestIn', q.view.Name)} items={items()!} kind="poster" onPress={detail} onFocus={(i) => { setPicked(i); near(q.index) }} /></Show>
  }

  return (
    <div class="home" ref={el}>
      <Backdrop item={picture()} />
      <Show when={text()} keyed>{(it) => (
        <div class="billboard">
          <Title item={it} />
          <Show when={it.Type === 'Episode'}><p class="episode-name">{it.Name}</p></Show>
          <Facts item={it} />
          <Show when={art.progress(it)} fallback={<p class="overview">{art.overview(it)}</p>}><p class="overview">{t('minutesLeft', art.minutesLeft(it))}</p></Show>
        </div>
      )}</Show>
      <Scroller anchor={16} class="below" onScroll={p.onScroll}>
        <Shelf title={t('continueWatching')} items={resume.latest ?? []} kind="wide" caption onPress={detail} onFocus={setPicked} />
        <Shelf title={t('nextUp')} items={next.latest ?? []} kind="wide" caption onPress={play} onHold={detail} onFocus={setPicked} />
        <For each={(p.views ?? []).slice(0, reach())}>{(v, i) => <Latest view={v} index={i()} />}</For>
      </Scroller>
    </div>
  )
}
