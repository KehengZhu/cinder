import { createEffect, createMemo, createSignal, For, on, Show, useContext } from 'solid-js'
import type { Item } from '../api/types'
import { merge } from '../api/versions'
import { focusWhen } from '../App'
import { forget, recover } from '../nav/focus'
import { favoritesVersion, push } from '../state/app'
import { ask, BY_ADDED, FAVORITES, type FirstPage, firstPage, isFresh, lastPage, PAGE, type Sort } from '../state/library'
import { t, type Key } from '../state/i18n'
import { type Genre, isFull, looking, refreshRows, type Row as RecRow, rowsFor, rowsVersion } from '../state/recommend'
import { Card, onLeft, Press, Shown, Tabs } from '../ui/kit'
import { createRows, type Row } from '../ui/Rows'

const COLS = 7, ROW = 392, TOP = 268, REC_AREA = 862
const GENRE_NAMES: Record<Genre, Key> = { 'Sci-Fi': 'sciFi', Action: 'action', Crime: 'crime', Comedy: 'comedy', Animation: 'animation', Horror: 'horror', Romance: 'romance', chinese: 'chinese', Documentary: 'documentary' }
const SORTS: (Sort & { key: Key })[] = [
  { key: 'sortAdded', ...BY_ADDED }, { key: 'sortName', sortBy: 'SortName', sortOrder: 'Ascending' },
  { key: 'sortYear', sortBy: 'PremiereDate,SortName', sortOrder: 'Descending' }, { key: 'sortRating', sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' },
]

/** Picks says whether the page opens with recommendations. They come from all libraries, so one of several has none. */
export default function Library(p: { view: Item; picks?: boolean; onScroll?: (y: number) => void }) {
  let el!: HTMLDivElement
  const [sort, setSort] = createSignal(SORTS[0])
  const [items, setItems] = createSignal<Item[]>([])
  const [total, setTotal] = createSignal(-1)
  const [failed, setFailed] = createSignal(false)
  const [row, setRow] = createSignal(0)
  let busy = false, job = 0, got = 0
  const shown = useContext(Shown)

  // The place of the recommendations is held while the first are looked up.
  const kind = !p.picks ? undefined : p.view.CollectionType === 'movies' ? 'Movie' : p.view.CollectionType === 'tvshows' ? 'Series' : undefined
  const rowTitle = (r: RecRow) => (r.because ? t(r.because.liked ? 'becauseLiked' : 'becauseWatched', r.because.name) : t(r.key === 'trending' ? 'trending' : r.key === 'genres' ? 'byGenre' : r.key === 'new' ? (kind === 'Series' ? 'newShows' : 'newReleases') : 'topRated'))
  const [found, setFound] = createSignal<RecRow[]>(kind ? rowsFor(kind) : [])
  const recs = createMemo(() => found().map((r): Row => ({ key: r.key, title: rowTitle(r), items: r.items, tabs: r.genres?.map((g) => ({ key: g.key, name: t(GENRE_NAMES[g.key]), items: g.items })) })))
  let whole = isFull()
  const renew = () => { if (kind) { whole = isFull(); setFound(rowsFor(kind)) } }
  if (kind && !recs().length) void refreshRows()
  const area = () => (kind && (recs().length || looking()) ? REC_AREA : 0)
  const [below, setBelow] = createSignal(false)
  // They fill the first screen.
  const { Scene, Front, place, reset } = createRows(recs, () => true)
  // New rows wait until the page is out of sight, unless the first ones are still coming in.
  createEffect(on(rowsVersion, () => { if (!shown() || !whole) renew() }, { defer: true }))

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
    const n = ++job, old = lastPage(p.view, s), had = items()
    setRow(0)
    // Another order takes a moment to come. Until then the cards of the last one stay up.
    if (old) show(old); else { got = 0; setTotal(-1) }
    busy = !old
    if (old && (!shown() || isFresh(p.view, s))) return
    try {
      const now = await firstPage(p.view, s)
      // Once more has loaded below, the list stays as it is until the next visit.
      if (n !== job || (old && (got !== old.got || busy))) return
      show(now)
      if (!el.closest('[inert]') && document.activeElement === document.body && had.length) recover()
    } catch { if (n === job && !old) { setItems([]); setFailed(true) } } finally { if (n === job && !old) busy = false }
  }
  createEffect(on(sort, load))
  // Coming back to the page asks again for what is out of date. Leaving it takes it back to its start.
  createEffect(on(shown, (now) => {
    if (!now) return
    if (!isFresh(p.view, sort())) void load(sort())
  }, { defer: true }))
  onLeft(() => {
    forget(el); setBelow(false); reset(); renew()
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
      <Show when={area()}><div class="scene" classList={{ away: below() }}><Scene /></div></Show>
      <div class="flow" style={{ transform: `translateY(${-(below() ? area() : 0) - (row() ? row() * ROW + 130 : 0)}px)` }}>
      <Show when={area()}>
        <div class="popular" classList={{ away: below() }} onFocusIn={() => { setBelow(false); setRow(0); p.onScroll?.(0) }}>
          <Front />
        </div>
      </Show>
      <div class="heading" classList={{ away: row() > 0, later: !below() && place() < recs().length - 1 }} style={{ top: `${150 + area()}px` }}>
        <Show when={area()} fallback={<h1>{p.view.Name}</h1>}><h2>{t('allIn', p.view.Name)}</h2></Show>
        <Tabs class="sorts" items={SORTS} label={(s) => t(s.key)} selected={(s) => sort() === s} open={setSort} onFocusIn={() => { setBelow(true); setRow(0); p.onScroll?.(0) }} />
      </div>
      <div class="grid" data-group="grid" data-cols={COLS} style={{ top: `${TOP + area()}px` }}>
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
