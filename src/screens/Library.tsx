import { createEffect, createMemo, createResource, createSignal, For, on, Show, useContext } from 'solid-js'
import type { Item } from '../api/types'
import { merge } from '../api/versions'
import { focusWhen } from '../App'
import { forget, recover } from '../nav/focus'
import { favoritesVersion, push } from '../state/app'
import { ask, BY_ADDED, FAVORITES, type FirstPage, firstPage, isFresh, lastPage, PAGE, type Sort } from '../state/library'
import { t, type Key } from '../state/i18n'
import { lastTrending, trending } from '../state/trending'
import * as art from '../ui/art'
import { ART_REST_MS, Backdrop, Card, Credits, Facts, onLeft, Press, settled, Shelf, Shown, TEXT_REST_MS, Title } from '../ui/kit'

const COLS = 7, ROW = 392, TOP = 268, TREND = 854
const SORTS: (Sort & { key: Key })[] = [
  { key: 'sortAdded', ...BY_ADDED }, { key: 'sortName', sortBy: 'SortName', sortOrder: 'Ascending' },
  { key: 'sortYear', sortBy: 'PremiereDate,SortName', sortOrder: 'Descending' }, { key: 'sortRating', sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' },
]

export default function Library(p: { view: Item; onScroll?: (y: number) => void }) {
  let el!: HTMLDivElement
  const [sort, setSort] = createSignal(SORTS[0])
  const [items, setItems] = createSignal<Item[]>([])
  const [total, setTotal] = createSignal(-1)
  const [failed, setFailed] = createSignal(false)
  const [row, setRow] = createSignal(0)
  let busy = false, job = 0, got = 0
  const shown = useContext(Shown)

  // Movies and shows open with what is popular right now. Its place is held while it loads.
  const kind = p.view.CollectionType === 'movies' ? 'Movie' : p.view.CollectionType === 'tvshows' ? 'Series' : undefined
  const had = kind && lastTrending(kind)
  const [popular, { refetch }] = createResource(() => (kind ? trending(kind) : []), had ? { initialValue: had } : {})
  const trend = () => (!kind || popular.latest?.length === 0 ? 0 : TREND)
  const [below, setBelow] = createSignal(false)
  // What is popular fills the first screen: the focused title's picture and facts, over the row of posters.
  const [picked, setPicked] = createSignal<Item>()
  const current = createMemo(() => picked() ?? popular.latest?.[0])
  const text = settled(current, TEXT_REST_MS), picture = settled(current, ART_REST_MS)

  const query = (start: number, limit: number) => ask(p.view, sort(), start, limit)
  const more = async () => {
    if (busy || (total() >= 0 && got >= total())) return
    busy = true
    const n = job
    try {
      const r = await query(got, PAGE)
      if (n !== job) return
      got += r.Items.length
      setItems((l) => merge(l.concat(r.Items))); setTotal(r.Items.length ? r.TotalRecordCount : got); setFailed(false)
    } catch { if (n === job) setFailed(true) } finally { if (n === job) busy = false }
  }
  const show = (f: FirstPage) => { got = f.got; setItems(f.items); setTotal(f.total); setFailed(false) }
  const load = async (s: Sort) => {
    const n = ++job, old = lastPage(p.view, s)
    setRow(0)
    if (old) show(old); else { got = 0; setItems([]); setTotal(-1) }
    busy = !old
    if (old && (!shown() || isFresh(p.view, s))) return
    try {
      const now = await firstPage(p.view, s)
      // Once more has loaded below, the list stays as it is until the next visit.
      if (n !== job || (old && (got !== old.got || busy))) return
      show(now)
      if (!el.closest('[inert]') && document.activeElement === document.body && old) recover()
    } catch { if (n === job && !old) setFailed(true) } finally { if (n === job && !old) busy = false }
  }
  createEffect(on(sort, load))
  // Coming back to the page asks again for what is out of date. Leaving it takes it back to its start.
  createEffect(on(shown, (now) => {
    if (!now) return
    if (!isFresh(p.view, sort())) void load(sort())
    if (kind && lastTrending(kind) !== popular.latest) void refetch()
  }, { defer: true }))
  onLeft(() => {
    forget(el); setBelow(false); setPicked(undefined)
    if (sort() !== SORTS[0]) setSort(SORTS[0]); else if (lastPage(p.view, sort())) void load(sort())
  })
  // A favorite removed on its page leaves this list too. Cards that stay keep their place and focus.
  createEffect(on(favoritesVersion, async () => {
    if (p.view.Type !== FAVORITES) return
    const n = ++job
    busy = true
    try {
      const r = await query(0, Math.max(PAGE, got))
      if (n !== job) return
      const had = new Map(items().map((i) => [i.Id, i]))
      got = r.Items.length
      setItems(merge(r.Items).map((i) => had.get(i.Id) ?? i)); setTotal(r.TotalRecordCount)
      if (!el.closest('[inert]')) recover()
    } catch { /* The list stays as it was. */ } finally { if (n === job) busy = false }
  }, { defer: true }))
  focusWhen(() => items().length || failed() || total() === 0, () => el)

  const first = () => Math.max(0, row() - 1)
  const cells = createMemo(() => items().slice(first() * COLS, (row() + 4) * COLS))
  const at = (i: number) => { setBelow(true); const r = Math.floor(i / COLS); setRow(r); p.onScroll?.(r); if ((r + 6) * COLS > items().length) more() }

  return (
    <div class="library" ref={el}>
      <Show when={trend()}><div class="scene" classList={{ away: below() }}><Backdrop item={picture()} /></div></Show>
      <div class="flow" style={{ transform: `translateY(${-(below() ? trend() : 0) - (row() ? row() * ROW + 130 : 0)}px)` }}>
      <Show when={trend()}>
        <div class="popular" classList={{ away: below() }} onFocusIn={() => { setBelow(false); setRow(0); p.onScroll?.(0) }}>
          <Show when={text()} keyed>{(it) => (
            <div class="billboard">
              <Title item={it} />
              <Facts item={it} />
              <Show when={art.overview(it)}><p class="overview">{art.overview(it)}</p></Show>
              <Credits item={it} />
            </div>
          )}</Show>
          <Show when={popular.latest?.length} fallback={<div class="waiting"><For each={Array(COLS).fill(0)}>{() => <i />}</For></div>}>
            <Shelf title={t('trending')} items={popular.latest!} kind="poster" onPress={(item) => push({ name: 'detail', item })} onFocus={setPicked} />
          </Show>
        </div>
      </Show>
      <div class="heading" classList={{ away: row() > 0 }} style={{ top: `${150 + trend()}px` }}>
        <Show when={trend()} fallback={<h1>{p.view.Name}</h1>}><h2>{t('allIn', p.view.Name)}</h2></Show>
        <div class="sorts" data-group="row" onFocusIn={() => { setBelow(true); setRow(0); p.onScroll?.(0) }}>
          <For each={SORTS}>{(s) => <Press class="tab" selected={sort() === s} onPress={() => setSort(s)}>{t(s.key)}</Press>}</For>
        </div>
      </div>
      <div class="grid" data-group="grid" data-cols={COLS} style={{ top: `${TOP + trend()}px` }}>
        <For each={cells()}>{(it, i) => {
          const n = () => first() * COLS + i()
          return <div class="cell" style={{ transform: `translate(${(n() % COLS) * 254}px, ${Math.floor(n() / COLS) * ROW}px)` }}><Card item={it} kind="poster" onPress={() => push({ name: 'detail', item: it })} onFocus={() => at(n())} /></div>
        }}</For>
      </div>
      </div>
      <Show when={total() === 0}><p class="notice">{t('empty')}</p></Show>
      <Show when={failed() && !items().length}><div class="notice" data-group="row"><p>{t('failed')}</p><Press class="pill" onPress={more}>{t('retry')}</Press></div></Show>
    </div>
  )
}
