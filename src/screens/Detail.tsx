import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show, untrack } from 'solid-js'
import type { Item, MediaSource } from '../api/types'
import { range, remember, remembered, resolution, type Version } from '../api/versions'
import { focusWhen } from '../App'
import { focus, isBack, isOff, KEY, onKeys } from '../nav/focus'
import { better } from '../player/source'
import { languages } from '../player/subtitles'
import { streamsOf } from '../player/tracks'
import { libraryVersion, push, server, toast, touchFavorites, touchLibrary } from '../state/app'
import { t } from '../state/i18n'
import { warm } from '../ui/ahead'
import * as art from '../ui/art'
import { whenCalm } from '../ui/calm'
import { Backdrop, Credits, Facts, Icon, Img, Menu, Press, Scroller, Shelf, Tabs, Title } from '../ui/kit'

const SUBTITLES = { dual: 'dualSubs', zh: 'zhSubs', en: 'enSubs', none: 'noSubs' } as const
const spoken = (s: MediaSource) => languages(streamsOf(s, 'Subtitle'))
const label = (v: Version) => [resolution(v.source), v.source && range(v.source)].filter(Boolean).join(' · ') || v.item.Name
const VERSIONS_WAIT_MS = 1500, PARTS = 3

const SCROLL_PX = 144, DIRECTORS = 2, ACTORS = 3

/** The first lines of the description. When there is more, OK on them opens all of it. */
function Story(p: { text?: string; open: boolean; onOpen: () => void }) {
  let el!: HTMLParagraphElement
  const text = createMemo(() => p.text), [cut, setCut] = createSignal(false)
  createEffect(() => { text(); setCut(el.scrollHeight > el.clientHeight + 4) })
  return (
    <div class="story" classList={{ cut: cut(), open: p.open }} data-group="row">
      <p class="overview" ref={el}>{text()}</p>
      <Show when={cut()}><Press label={t('fullStory')} onPress={p.onOpen}>{t('more')}</Press></Show>
    </div>
  )
}

/** All of the description, in a card beside the first lines. Up and Down scroll it, OK and Back close it. */
function FullStory(p: { item: Item; onClose: () => void }) {
  let el!: HTMLDivElement, text!: HTMLParagraphElement
  const before = document.activeElement as HTMLElement | null
  const [below, setBelow] = createSignal(false)
  const look = () => setBelow(text.scrollHeight - text.scrollTop - text.clientHeight > 4)
  const people = (type: string, n: number) => (p.item.People ?? []).filter((x) => x.Type === type).slice(0, n)
  onMount(() => { focus(el); look() })
  onCleanup(onKeys((e) => {
    if (isBack(e) || e.keyCode === KEY.ok) { if (!e.repeat) p.onClose(); return true }
    if (e.keyCode < 37 || e.keyCode > 40) return
    if (e.keyCode === 38 || e.keyCode === 40) text.scrollBy({ top: e.keyCode === 40 ? SCROLL_PX : -SCROLL_PX, behavior: 'smooth' })
    return true
  }))
  onCleanup(() => queueMicrotask(() => { if (before?.isConnected) focus(before) }))
  return (
    <div class="full-story" ref={el} data-scope data-f tabIndex={-1} role="dialog" aria-label={t('fullStory')} onClick={() => p.onClose()}>
      <h2>{art.title(p.item)}</h2>
      <Facts item={p.item} />
      <p class="text" classList={{ below: below() }} ref={text} onScroll={look}>{art.overview(p.item)}</p>
      <Credits item={{ ...p.item, People: [...people('Director', DIRECTORS), ...people('Actor', ACTORS)] }} />
    </div>
  )
}

export default function Detail(p: { item: Item }) {
  let el!: HTMLDivElement
  const seriesId = p.item.Type === 'Series' ? p.item.Id : p.item.SeriesId
  const isShow = !!seriesId, baseId = seriesId ?? p.item.Id
  const ask = () => server().item(baseId).catch(() => undefined)
  const first = ask()
  const [full, { refetch, mutate }] = createResource<Item | undefined>((_, { refetching }) => (refetching ? ask() : first))
  const item = () => full.latest ?? p.item

  // Every quality of this title on the server, as one list.
  const loading = (async () => {
    const it = (await first) ?? { ...p.item, Id: baseId }
    return server().versions(it).catch((): Version[] => [{ key: baseId, item: it, source: it.MediaSources?.[0] }])
  })()
  const [versions] = createResource(() => loading)
  const [picked, setPicked] = createSignal<string>()
  const version = createMemo(() => {
    const list = versions.latest
    if (!list?.length) return undefined
    const last = remembered(item())
    const top = [...list].sort((a, b) => (b.episodes ?? 0) - (a.episodes ?? 0) || better(a.source, b.source))[0]
    const place = (v: Version) => v.item.UserData?.PlaybackPositionTicks ?? 0
    // Servers often keep one place for all copies. A copy with a place of its own goes on in that copy.
    const begun = (v: Version) => !!place(v) && place(v) !== place(top)
    const copy = list.find((v) => v.item.Id === last?.item && (isShow || !last?.source || v.source?.Id === last.source))
    return list.find((v) => v.key === picked())
      // An episode opens in the copy of the show it came from.
      ?? (p.item.Type === 'Episode' ? list.find((v) => v.item.Id === seriesId) : undefined)
      ?? (copy && (isShow || last?.byHand || begun(copy)) ? copy : undefined)
      ?? (isShow ? undefined : list.find((v) => v.item.Id === p.item.Id && begun(v)))
      ?? top
  })
  const showId = createMemo(() => (isShow && !versions.loading ? version()?.item.Id ?? seriesId : undefined))

  // A show plays the episode the user came from, else the next one to watch.
  const [target, tr] = createResource(showId, async (id) => {
    const from = p.item.Type === 'Episode' ? p.item : undefined
    if (from && id === seriesId) return server().item(from.Id).catch(() => from)
    const all = () => server().episodes(id).catch(() => [] as Item[])
    if (from) return (await all()).find((e) => e.IndexNumber === from.IndexNumber && e.ParentIndexNumber === from.ParentIndexNumber) ?? (await all())[0]
    return (await server().nextUp(id).catch(() => []))[0] ?? (await all())[0]
  })
  const [seasons] = createResource(showId, (id) => server().seasons(id).catch(() => [] as Item[]))
  const [season, setSeason] = createSignal<string>()
  createEffect(() => {
    const list = seasons()
    if (target.loading || !list?.length || list.some((s) => s.Id === season())) return
    setSeason((list.find((s) => s.Id === target.latest?.SeasonId) ?? list[0]).Id)
  })
  // The seasons on either side are fetched as soon as one shows, so going through them never waits.
  const inSeason = new Map<string, Promise<Item[]>>()
  const episodesOf = (id: string) => {
    let list = inSeason.get(id)
    if (!list) { inSeason.set(id, list = server().episodes(showId()!, id)); list.catch(() => inSeason.delete(id)) }
    return list
  }
  const [episodes, er] = createResource(season, (id) => episodesOf(id).catch(() => []))
  createEffect(() => {
    if (episodes.loading || !episodes.latest) return
    const list = untrack(seasons) ?? [], at = list.findIndex((s) => s.Id === untrack(season))
    for (const s of [list[at + 1], list[at - 1]]) if (s) episodesOf(s.Id).then((l) => warm(l.slice(0, 5), 'wide'), () => {})
  })
  const [similar] = createResource(() => server().similar(baseId).catch(() => []))
  createEffect(on(libraryVersion, () => { inSeason.clear(); refetch(); if (showId()) tr.refetch(); if (season()) er.refetch() }, { defer: true }))
  focusWhen(() => (isShow ? showId() && !target.loading : true), () => el)

  const [deep, setDeep] = createSignal(false)
  // What is below the first screen is built part by part once the page is in, or as soon as someone goes there.
  const [parts, setParts] = createSignal(0)
  createEffect(() => { if (parts() < PARTS) onCleanup(whenCalm(() => setParts((n) => n + 1))) })
  onCleanup(onKeys((e) => { if (e.keyCode === 40 && parts() < PARTS && !isOff(el)) setParts(PARTS) }))
  const [choosing, setChoosing] = createSignal(false), [reading, setReading] = createSignal(false)
  const what = createMemo(() => (isShow ? target.latest : item()))
  const start = () => art.seconds(what()?.UserData?.PlaybackPositionTicks)
  async function play(it: Item | undefined, from: number) {
    if (!it) return
    // Right after opening, the other versions may still be on their way.
    if (versions.loading) await Promise.race([loading, new Promise((r) => setTimeout(r, VERSIONS_WAIT_MS))])
    const v = version()
    if (isShow) { if (v) remember(item(), { item: v.item.Id }); push({ name: 'player', item: it, start: from }) }
    else push({ name: 'player', item: v ? { ...it, Id: v.item.Id } : it, start: from, sourceId: v?.source?.Id })
  }

  const flip = async (key: 'IsFavorite' | 'Played') => {
    const was = item(), on = !was.UserData?.[key]
    mutate({ ...was, UserData: { ...was.UserData, [key]: on } })
    try { await (key === 'Played' ? server().setPlayed(was.Id, on) : server().setFavorite(was.Id, on)); if (key === 'IsFavorite') touchFavorites(); else touchLibrary() } catch { mutate(was); toast(t('failed')) }
  }

  return (
    <div class="detail" ref={el}>
      <Backdrop item={item()} ambient={deep()} />
      <Scroller anchor={150} clamp onScroll={(y) => setDeep(y > 0)}>
        <header data-anchor="9999" classList={{ gone: deep() }}>
          <Title item={item()} />
          <Facts item={item()} />
          <Story text={art.overview(item())} open={reading()} onOpen={() => setReading(true)} />
          <div class="actions" data-group="row">
            <Press class="pill main" autofocus first onPress={() => play(what(), start())}>
              <Icon name="play" />
              <span>{start() ? t('resume') : t('play')}{isShow && what() ? ` ${art.episodeTag(what()!)}` : ''}</span>
              <Show when={what() && art.progress(what()!)}><span class="left"><i style={{ transform: `scaleX(${art.progress(what()!)})` }} /></span></Show>
            </Press>
            <Show when={start()}><Press class="disc" label={t('playFromStart')} onPress={() => play(what(), 0)}><Icon name="restart" /><em>{t('playFromStart')}</em></Press></Show>
            <Press class="disc" label={t('favorite')} selected={item().UserData?.IsFavorite} onPress={() => flip('IsFavorite')}><Icon name={item().UserData?.IsFavorite ? 'hearted' : 'heart'} /><em>{t(item().UserData?.IsFavorite ? 'favorite' : 'addFavorite')}</em></Press>
            <Press class="disc" label={t('watched')} selected={item().UserData?.Played} onPress={() => flip('Played')}><Icon name="check" /><em>{t(item().UserData?.Played ? 'watched' : 'markWatched')}</em></Press>
<Show when={(versions.latest?.length ?? 0) > 1 && version()}>{(v) => <Press class="pill version" label={t('version')} onPress={() => setChoosing(true)}><Icon name="layers" /><span>{label(v())}</span></Press>}</Show>
          </div>
        </header>

        <Show when={parts() > 0 && isShow && seasons()?.length}>
          <section class="episodes">
            <Show when={seasons()!.length > 1} fallback={<h2>{t('episodes')}</h2>}>
              <Tabs class="seasons" items={seasons()!} label={(s) => (s.IndexNumber ? t('season', s.IndexNumber) : s.Name)} selected={(s) => season() === s.Id} open={(s) => setSeason(s.Id)} ready={() => !episodes.loading} />
            </Show>
            <Show when={episodes.latest}><Shelf title="" items={episodes.latest!.map((e) => ({ ...e, SeriesName: undefined }))} kind="wide" caption start={episodes.latest!.findIndex((e) => e.Id === target.latest?.Id)} onPress={(e) => play(e, art.seconds(e.UserData?.PlaybackPositionTicks))} /></Show>
          </section>
        </Show>

        <Show when={parts() > 1 && item().People?.length}>
          <section class="shelf">
            <h2>{t('cast')}</h2>
            <div class="cast">
              <For each={item().People!.slice(0, 9)}>{(x) => (
                <div class="person">
                  <div class="face"><span>{x.Name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span><Img src={x.PrimaryImageTag && server().image(x.Id, 'Primary', x.PrimaryImageTag, 260)} /></div>
                  <b>{x.Name}</b><small>{x.Role || x.Type}</small>
                </div>
              )}</For>
            </div>
          </section>
        </Show>
        <div data-anchor="500"><Shelf title={t('similar')} items={parts() > 2 ? similar() ?? [] : []} kind="poster" onPress={(i) => push({ name: 'detail', item: i })} /></div>
      </Scroller>
      <Show when={reading()}><FullStory item={item()} onClose={() => setReading(false)} /></Show>
      <Show when={choosing()}>
        <Menu title={t('version')} onClose={() => setChoosing(false)} choices={(versions.latest ?? []).map((v) => ({
          label: label(v), selected: v === version(), pick: () => { setPicked(v.key); remember(item(), { item: v.item.Id, source: isShow ? undefined : v.source?.Id, byHand: true }) },
          detail: [v.episodes && t('episodeCount', v.episodes), v.source?.MediaStreams?.find((m) => m.Type === 'Video')?.Codec?.toUpperCase(), !isShow && v.source?.Size && `${(v.source.Size / 1e9).toFixed(1)} GB`, v.source && t(SUBTITLES[spoken(v.source)])].filter(Boolean).join(' · '),
        }))} />
      </Show>
    </div>
  )
}
