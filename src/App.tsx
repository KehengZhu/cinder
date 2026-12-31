import { batch, createEffect, createMemo, createResource, createSignal, For, Match, onCleanup, on, onMount, Show, Switch, type JSX } from 'solid-js'
import type { Item } from './api/types'
import { focusFirst, isBack, onKeys } from './nav/focus'
import { keep, recall, steady } from './state/cache'
import { BY_ADDED, FAVORITES, firstPage, lastPage, playable, SORTS } from './state/library'
import { homeRows, refreshHome } from './state/home'
import { keyChanged, refreshBecause, refreshRows } from './state/recommend'
import { exitApp } from './platform/webos'
import { favoritesVersion, libraryVersion, pop, server, session, settings, stack, toastText } from './state/app'
import { t } from './state/i18n'
import { prepareOrders } from './ui/ahead'
import { Icon, Press, Shown, slide, TAB_REST_MS } from './ui/kit'
import Category from './screens/Category'
import Detail from './screens/Detail'
import Home from './screens/Home'
import Libraries from './screens/Libraries'
import Library from './screens/Library'
import Login from './screens/Login'
import Player from './screens/Player'
import Search from './screens/Search'
import Settings from './screens/Settings'

export function App() {
  return (
    <>
      <Show when={session()} fallback={<Login />} keyed><Shell /></Show>
      <div class="toast" classList={{ on: !!toastText() }} role="status">{toastText()}</div>
    </>
  )
}

const MAX_LIBRARY_TABS = 4
const PREPARE_MS = 2500, QUIET_MS = 1000
const VIDEO_LIBRARIES = new Set(['movies', 'tvshows', 'homevideos', 'boxsets', 'musicvideos'])

function Shell() {
  const known = recall<Item[]>('views')
  const [views] = createResource(async () => {
    try { return keep('views', steady(known, await playable((await server().views()).filter((v) => !v.CollectionType || VIDEO_LIBRARIES.has(v.CollectionType))))) } catch { return known ?? [] }
  }, known ? { initialValue: known } : {})
  const [tab, setTab] = createSignal('home')
  const [scrolled, setScrolled] = createSignal(false)
  // With a handful of libraries each is a tab. With more, movies and shows are pooled and the rest sit one step away.
  const many = createMemo(() => (views.latest?.length ?? 0) > MAX_LIBRARY_TABS)
  const pooled = createMemo<Item[]>(() => [{ Id: '', Name: t('movies'), Type: 'All', CollectionType: 'movies' }, { Id: '', Name: t('shows'), Type: 'All', CollectionType: 'tvshows' }])
  const tabs = createMemo(() => many() ? [{ id: 'all-movies', view: pooled()[0], picks: 'all' as const }, { id: 'all-shows', view: pooled()[1], picks: 'all' as const }]
    : (views.latest ?? []).map((v, _, l) => ({ id: v.Id, view: v, picks: l.filter((x) => x.CollectionType === v.CollectionType).length === 1 ? 'all' as const : 'own' as const })))
  const favorites = createMemo<Item>(() => ({ Id: '', Name: t('favorites'), Type: FAVORITES }))
  // Home, Libraries and the library tabs stay built and only hide, so switching between them builds, loads and lays out nothing.
  const [built, setBuilt] = createSignal<ReadonlySet<string>>(new Set())
  const build = (id: string) => setBuilt((s) => (s.has(id) ? s : new Set(s).add(id)))
  let root!: HTMLDivElement, page!: HTMLDivElement

  let resting = 0, waiting: string | undefined
  const settle = () => { clearTimeout(resting); waiting = undefined }
  onCleanup(settle)
  const order = () => ['search', 'favorites', 'home', ...tabs().map((x) => x.id), 'libraries', 'settings']
  const open = (id: string) => {
    settle()
    if (id === tab()) return
    const side = order().indexOf(id) < order().indexOf(tab()) ? -1 : 1
    batch(() => { setScrolled(false); build(id); setTab(id) })
    slide(page, side)
  }
  const rest = (id: string) => {
    settle()
    if (id !== tab()) { waiting = id; resting = window.setTimeout(() => open(id), TAB_REST_MS) }
  }
  /** Goes into a tab's page. One with nothing to focus yet takes focus itself as soon as it has. */
  const enter = (id: string) => {
    const here = id === tab()
    open(id)
    if (!focusFirst(page) && !here) (document.activeElement as HTMLElement | null)?.blur()
  }
  const Tab = (q: { id: string; glyph?: 'search' | 'heart'; name: string }) => (
    <Press class={q.glyph ? 'tab glyph' : 'tab'} label={q.name} selected={tab() === q.id} first={tab() === q.id} onFocus={() => rest(q.id)} onPress={() => enter(q.id)}>{q.glyph ? <Icon name={q.glyph} /> : q.name}</Press>
  )
  onCleanup(onKeys((e) => {
    // Down before the tab has opened means that tab, not the page still showing.
    if (e.keyCode !== 40 || !waiting || !document.activeElement?.closest('nav')) return
    enter(waiting)
    return true
  }))
  // Once Home is up, the other tabs are fetched and built one by one, so even their first visit is only a switch.
  // Building one holds the TV up for a moment, so it waits until no key has been pressed for a while and the pictures of
  // the one before are in.
  let pressed = 0, gone = false
  onCleanup(onKeys(() => { pressed = performance.now() }))
  const quiet = async () => { do await new Promise((r) => setTimeout(r, QUIET_MS / 4)); while (!gone && (stack().length || performance.now() - pressed < QUIET_MS || Array.from(page.querySelectorAll('img')).some((i) => !i.complete))) }
  const prepare = setTimeout(async () => {
    for (const { view } of tabs()) if (!lastPage(view, BY_ADDED)) await firstPage(view, BY_ADDED).catch(() => {})
    await refresh()
    for (const id of [...tabs().map((x) => x.id), ...(many() ? ['libraries'] : [])]) { await quiet(); if (gone) return; build(id) }
    // The other orders of the big lists, and the favorites. When nothing has changed this asks next to nothing.
    for (const { view, picks } of tabs()) if (picks === 'all') { await quiet(); if (gone) return; await prepareOrders(view, SORTS) }
    await prepareOrders(favorites(), [BY_ADDED])
  }, PREPARE_MS)
  const refresh = () => refreshRows().then(refreshHome)
  if (!homeRows().length) void refreshHome()
  // The TV may keep the app open for days.
  const daily = setInterval(() => void refresh(), 3_600_000)
  createEffect(on(libraryVersion, () => void refreshBecause().then(refreshHome), { defer: true }))
  createEffect(on(favoritesVersion, () => void refreshHome(), { defer: true }))
  createEffect(on(() => settings().tmdbKey, () => void keyChanged().then(refreshHome), { defer: true }))
  onCleanup(() => { gone = true; clearTimeout(prepare); clearInterval(daily) })
  const toNav = () => { root.querySelector<HTMLElement>('nav .selected')?.focus({ preventScroll: true }) }
  onCleanup(onKeys((e) => {
    if (!isBack(e)) return
    if (e.repeat) return true
    if (stack().length) pop()
    else if (!document.activeElement?.closest('nav')) toNav()
    else if (tab() !== 'home') { open('home'); toNav() }
    else exitApp()
    return true
  }))

  const Pane = (q: { id: string; children: JSX.Element }) => <div class="pane" inert={tab() !== q.id}><Shown.Provider value={() => tab() === q.id}>{q.children}</Shown.Provider></div>

  return (
    <>
      <div class="screen" ref={root} data-scope inert={stack().length > 0} classList={{ under: stack().length > 0 }}>
        <nav classList={{ away: scrolled() }} onFocusIn={() => setScrolled(false)}>
          <div class="tabs" data-group="row">
            <Tab id="search" glyph="search" name={t('search')} />
            <Tab id="favorites" glyph="heart" name={t('favorites')} />
            <Tab id="home" name={t('home')} />
            <For each={tabs()}>{(x) => <Tab id={x.id} name={x.view.Name} />}</For>
            <Show when={many()}><Tab id="libraries" name={t('libraries')} /></Show>
            <Tab id="settings" name={t('settings')} />
          </div>
        </nav>
        <div class="page" ref={page}>
        <Pane id="home"><Home /></Pane>
        <For each={tabs()}>{(x) => <Show when={built().has(x.id)}><Pane id={x.id}><Library view={x.view} picks={x.picks} onScroll={(y) => setScrolled(y > 0)} /></Pane></Show>}</For>
        <Show when={many() && built().has('libraries')}><Pane id="libraries"><Libraries views={views.latest ?? []} onScroll={(y) => setScrolled(y > 0)} /></Pane></Show>
        <Show when={built().has('favorites')}><Pane id="favorites"><Library view={favorites()} onScroll={(y) => setScrolled(y > 0)} /></Pane></Show>
        <Switch>
          <Match when={tab() === 'search'}><Search onScroll={(y) => setScrolled(y > 0)} /></Match>
          <Match when={tab() === 'settings'}><Settings onScroll={(y) => setScrolled(y > 0)} /></Match>
        </Switch>
        </div>
      </div>
      <For each={stack()}>{(s, i) => {
        const covered = () => i() < stack().length - 1
        return (
          <div class="screen over" classList={{ under: covered() }} data-scope inert={covered()}>
            {s.name === 'detail' ? <Detail item={s.item} /> : s.name === 'library' ? <Category view={s.view} among={s.among} /> : <Player item={s.item} start={s.start} sourceId={s.sourceId} />}
          </div>
        )
      }}</For>
    </>
  )
}

/** Gives a screen focus once its content exists, unless the user has already moved into it. */
export function focusWhen(ready: () => unknown, el: () => HTMLElement | undefined) {
  onMount(() => createEffect(() => {
    if (!ready()) return
    queueMicrotask(() => {
      const root = el()
      if (root && !root.closest('[inert]') && !root.contains(document.activeElement) && !document.activeElement?.closest('nav')) focusFirst(root)
    })
  }))
}
