import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show, untrack } from 'solid-js'
import type { Item, MediaSource, MediaStream } from '../api/types'
import { fileBitrate, handPicked, opens, range, remember, remembered, resolution, type Version, videoBitrate } from '../api/versions'
import { focusWhen } from '../App'
import { focus, isBack, isOff, KEY, onKeys } from '../nav/focus'
import { canLend, containerOf } from '../player/lend'
import { better, sharper } from '../player/source'
import { languages, shows } from '../player/subtitles'
import { streamsOf } from '../player/tracks'
import { libraryVersion, push, replaceTop, server, toast, touchFavorites, touchLibrary } from '../state/app'
import { hide, isHidden, standsFor, unhide } from '../state/home'
import { type Key, t } from '../state/i18n'
import { limit } from '../state/speed'
import { warm } from '../ui/ahead'
import * as art from '../ui/art'
import { whenCalm } from '../ui/calm'
import { Backdrop, type Choice, Credits, Facts, Icon, Img, Menu, Press, Scroller, Shelf, Tabs, Title } from '../ui/kit'

const SUBTITLES = { dual: 'dualSubs', zh: 'zhSubs', en: 'enSubs', none: 'noSubs' } as const
/** The film may know its length when the file has it wrong. */
const mbps = (v: Version) => { const b = videoBitrate(v.source) ?? videoBitrate(v.source && { ...v.source, RunTimeTicks: v.item.RunTimeTicks }); return b && `${(b / 1e6).toFixed(1)} Mbps` }
/** The languages of the subtitles, whether there are more as pictures that may not show, and whether another file of the item has Chinese ones to lend. */
function spoken(s: MediaSource, others: MediaSource[] = []): string {
  const all = streamsOf(s, 'Subtitle'), seen = (x: MediaStream) => shows(x, containerOf(s)), text = languages(all.filter(seen)), lent = others.some((x) => canLend(s, x)), more = !lent && languages(all) !== text
  return [(text !== 'none' || !(more || lent)) && t(SUBTITLES[text]), lent && t('lentSubs'), more && t('pictureOnly', t(SUBTITLES[languages(all.filter((x) => !seen(x)))]))].filter(Boolean).join(' · ')
}
/** A server that has not looked into a file yet knows only its name. */
const label = (v: Version) => (resolution(v.source) ? [resolution(v.source), range(v.source), v.item.Type !== 'Series' && mbps(v)].filter(Boolean).join(' · ') : (v.item.Type !== 'Series' && v.source?.Name) || v.item.Name)
const about = (v: Version) => [
  v.episodes && t('episodeCount', v.episodes), v.source?.MediaStreams?.find((m) => m.Type === 'Video')?.Codec?.toUpperCase(),
  v.item.Type !== 'Series' && (v.source?.Size ?? 0) > PLACEHOLDER && `${(v.source!.Size! / 1e9).toFixed(1)} GB`, v.source?.MediaStreams?.length && spoken(v.source, v.item.MediaSources),
].filter(Boolean).join(' · ')
/** These versions as a menu shows them. Files that are alike in everything else are told apart by name. */
const choicesOf = (list: Version[], selected: Version | undefined, pick: (v: Version) => void) => list.map((v): Choice => {
  const same = list.some((x) => x !== v && label(x) === label(v) && about(x) === about(v))
  return { label: label(v), detail: [about(v), same && v.source?.Name].filter(Boolean).join(' · '), selected: v === selected, pick: () => pick(v) }
})
/** Why a file is no first choice. */
const against = (v: Version) => (!opens(v.source) ? t('cantOpen') : !resolution(v.source) ? t('unknownFile') : (fileBitrate(v.source) ?? 0) > limit() ? t('mayStop') : '')
/** Whether two files are the same to someone who watches them. */
const alike = (a: Version, b: Version) => {
  const x = videoBitrate(a.source) ?? 0, y = videoBitrate(b.source) ?? 0
  return resolution(a.source) === resolution(b.source) && range(a.source) === range(b.source) && spoken(a.source!) === spoken(b.source!) && Math.abs(x - y) <= ALIKE * Math.max(x, y)
}
/**
 * Files for the menu, best first. A few are shown as they are. Of many it shows those that differ in what they are
 * good for, and the one in use, and the rest on request.
 */
function filesAs(list: Version[], selected: Version | undefined, all: boolean, more: () => void, pick: (v: Version) => void): Choice[] {
  const good = list.filter((v) => opens(v.source) && resolution(v.source)), best = good[0], tags = new Map<Version, Key>()
  if (best && list.length > 1) {
    const bits = (v: Version) => fileBitrate(v.source) ?? Infinity
    const sharpest = [...good].sort((a, b) => sharper(a.source, b.source))[0], light = [...good].sort((a, b) => bits(a) - bits(b)).find((v) => (v.source!.MediaStreams!.find((m) => m.Type === 'Video')!.Width ?? 0) >= LEAST_WIDTH)
    if (light && bits(light) < LIGHT * bits(best)) tags.set(light, 'lightest')
    if (!alike(sharpest, best)) tags.set(sharpest, 'sharpest')
    tags.set(best, 'suggested')
  }
  const few = all || list.length <= FEW || !best
  const some = few ? list : list.filter((v) => tags.has(v) || v === selected)
  const out = choicesOf(some, selected, pick).map((c, n): Choice => {
    const v = some[n], tag = tags.get(v)
    return { ...c, tag: tag && t(tag), detail: [against(v), c.detail].filter(Boolean).join(' · ') }
  })
  return few ? out : [...out, { label: t('allVersions', list.length), stay: true, pick: more }]
}
/** Files whose bitrates are this close look the same. The light one takes at most this part of the bits, and is no smaller than 720p. */
const ALIKE = 0.15, LIGHT = 0.6, LEAST_WIDTH = 1200, FEW = 4
const VERSIONS_WAIT_MS = 1500, PARTS = 3
/** Some servers keep a file of a few bytes that only says where the film is. */
const PLACEHOLDER = 10_000_000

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
  /** Best first. */
  const ranked = createMemo(() => {
    const all = versions.latest ?? [], order = better(...new Set(all.map((v) => v.item.MediaSources ?? [])))
    return [...all].sort((a, b) => (b.episodes ?? 0) - (a.episodes ?? 0) || order(a.source, b.source))
  })
  const version = createMemo(() => {
    const list = ranked()
    if (!list.length) return undefined
    const last = remembered(item())
    const top = list[0]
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
  /** On the page of an episode, that episode, and what the page tells: what is missing there comes from the show. */
  const episode = createMemo(() => (p.item.Type === 'Episode' ? what() ?? p.item : undefined))
  const told = createMemo((): Item => { const i = item(), e = episode(); return e ? { ...e, Overview: art.overview(e) || art.overview(i), Genres: e.Genres?.length ? e.Genres : i.Genres, OfficialRating: e.OfficialRating ?? i.OfficialRating, People: i.People } : i })
  /** An episode opens its own page in place of this one, so that Back leaves the show from any of them. There, OK on it plays it. */
  const openEpisode = (e: Item) => {
    if (episode()?.Id === e.Id) return void play(e, art.seconds(e.UserData?.PlaybackPositionTicks))
    replaceTop({ name: 'detail', item: e })
  }
  const start = () => art.seconds(what()?.UserData?.PlaybackPositionTicks)

  // An episode can have several files of its own, whichever copy of the show it is in. Lists of episodes leave them out.
  const filesOf = async (e: Item) => {
    const MediaSources = (e.MediaSources ? e : await server().item(e.Id)).MediaSources ?? [], order = better(MediaSources)
    return MediaSources.map((source): Version => ({ key: source.Id, item: { ...e, MediaSources }, source })).sort((a, b) => order(a.source, b.source))
  }
  const fileIn = (e: Item, list: Version[]) => list.find((v) => v.key === handPicked(e)) ?? list[0]
  const keepFile = (v: Version) => remember(v.item, { item: v.item.Id, source: v.key, byHand: true })
  const [own] = createResource(createMemo(() => (isShow ? what()?.Id : undefined)), () => filesOf(what()!).catch(() => [] as Version[]))
  const files = () => (own.loading ? [] : own.latest ?? [])
  const [kept, setKept] = createSignal(0)
  const file = createMemo(() => { kept(); const e = what(); return e && (files().length > 1 || ranked().length < 2) ? fileIn(e, files()) : undefined })
  /** What the version button tells about. A show with one copy has no file of its own. */
  const shown = createMemo(() => file() ?? (version()?.source && version()))
  const several = () => ranked().length > 1 || files().length > 1
  /** What the version menu offers: qualities of a film, files of the episode that plays next, and other copies of the show. */
  const [held, setHeld] = createSignal<{ e: Item; files: Version[] }>()
  const [all, setAll] = createSignal(false)
  createEffect(() => { if (!choosing() && !held()) setAll(false) })
  const choices = () => {
    const more = () => setAll(true)
    const copies = (list: Version[]) => (isShow ? choicesOf : (l: Version[], s: Version | undefined, pick: (v: Version) => void) => filesAs(l, s, all(), more, pick))(list, file() ? undefined : version(), (v) => { setPicked(v.key); remember(item(), { item: v.item.Id, source: isShow ? undefined : v.source?.Id, byHand: true }) })
    const list = file() ? [...filesAs(files(), file(), all(), more, (v) => { keepFile(v); setKept((n) => n + 1) }), ...copies(ranked().filter((v) => v !== version()))] : copies(ranked())
    // One alone is there to be read. OK on it is no choice, which would hold against a better file that comes later.
    return several() ? list : list.map((c) => ({ ...c, pick: () => {} }))
  }
  const versionsOf = (e?: Item) => [t('version'), e && art.episodeTag(e)].filter(Boolean).join(' · ')
  /** The cards leave the show's name out. What is remembered of an episode goes by it. */
  const listed = (e: Item) => episodes.latest?.find((x) => x.Id === e.Id) ?? e
  // Holding OK on an episode shows its files, and plays the one chosen.
  const hold = async (e: Item) => {
    const from = document.activeElement
    try { const list = await filesOf(e); if (list.length && document.activeElement === from && !isOff(el)) setHeld({ e, files: list }) } catch { toast(t('failed')) }
  }
  async function play(it: Item | undefined, from: number) {
    if (!it) return
    if (going) unhide(going)
    // Right after opening, the other versions may still be on their way.
    if (versions.loading) await Promise.race([loading, new Promise((r) => setTimeout(r, VERSIONS_WAIT_MS))])
    const v = version()
    if (isShow) { if (v) remember(item(), { item: v.item.Id }); push({ name: 'player', item: it, start: from }) }
    else push({ name: 'player', item: v ? { ...it, Id: v.item.Id } : it, start: from, sourceId: v?.source?.Id })
  }

  // What stands for this title on Continue Watching. The button stays while the page is open, so it can be put back.
  const going = standsFor(p.item)
  const takeOff = async (i: Item) => {
    const on = !isHidden(i)
    try { await hide(i, on); if (on) toast(t('takenOff')) } catch { toast(t('failed')) }
  }
  const flip = async (key: 'IsFavorite' | 'Played') => {
    // An episode is watched by itself. A favorite is always the show.
    const e = key === 'Played' ? episode() : undefined, was = e ?? item(), on = !was.UserData?.[key], put = (i: Item) => (e ? tr.mutate(i) : mutate(i))
    put({ ...was, UserData: { ...was.UserData, [key]: on } })
    try { await (key === 'Played' ? server().setPlayed(was.Id, on) : server().setFavorite(was.Id, on)); if (key === 'IsFavorite') touchFavorites(); else touchLibrary() } catch { put(was); toast(t('failed')) }
  }

  return (
    <div class="detail" ref={el}>
      <Backdrop item={item()} ambient={deep()} />
      <Scroller anchor={150} clamp onScroll={(y) => setDeep(y > 0)}>
        <header data-anchor="9999" classList={{ gone: deep() }}>
          <Title item={item()} />
          <Show when={episode()}>{(e) => <p class="episode-name">{e().Name}</p>}</Show>
          <Facts item={told()} />
          <Story text={art.overview(told())} open={reading()} onOpen={() => setReading(true)} />
          <div class="actions" data-group="row">
            <Press class="pill main" autofocus first onPress={() => play(what(), start())}>
              <Icon name="play" />
              <span>{start() ? t('resume') : t('play')}{isShow && what() ? ` ${art.episodeTag(what()!)}` : ''}</span>
              <Show when={what() && art.progress(what()!)}><span class="left"><i style={{ transform: `scaleX(${art.progress(what()!)})` }} /></span></Show>
            </Press>
            <Show when={start()}><Press class="disc" label={t('playFromStart')} onPress={() => play(what(), 0)}><Icon name="restart" /><em>{t('playFromStart')}</em></Press></Show>
            <Press class="disc" label={t('favorite')} selected={item().UserData?.IsFavorite} onPress={() => flip('IsFavorite')}><Icon name={item().UserData?.IsFavorite ? 'hearted' : 'heart'} /><em>{t(item().UserData?.IsFavorite ? 'favorite' : 'addFavorite')}</em></Press>
            <Press class="disc" label={t('watched')} selected={(episode() ?? item()).UserData?.Played} onPress={() => flip('Played')}><Icon name="check" /><em>{t((episode() ?? item()).UserData?.Played ? 'watched' : 'markWatched')}</em></Press>
            <Show when={going}>{(i) => <Press class="disc" label={t(isHidden(i()) ? 'putBack' : 'takeOff')} onPress={() => takeOff(i())}><Icon name={isHidden(i()) ? 'plus' : 'close'} /><em>{t(isHidden(i()) ? 'putBack' : 'takeOff')}</em></Press>}</Show>
            <Show when={shown()}>{(v) => <Press class="pill version" label={t('version')} onPress={() => setChoosing(true)}><Icon name="layers" /><span>{several() || resolution(v().source) ? label(v()) : t('version')}{opens(v().source) ? '' : ` · ${t('cantOpen')}`}</span></Press>}</Show>
          </div>
        </header>

        <Show when={parts() > 0 && isShow && seasons()?.length}>
          <section class="episodes">
            <Show when={seasons()!.length > 1} fallback={<h2>{t('episodes')}</h2>}>
              <Tabs class="seasons" items={seasons()!} label={(s) => (s.IndexNumber ? t('season', s.IndexNumber) : s.Name)} selected={(s) => season() === s.Id} open={(s) => setSeason(s.Id)} ready={() => !episodes.loading} />
            </Show>
            <Show when={episodes.latest}><Shelf title="" items={episodes.latest!.map((e) => ({ ...e, SeriesName: undefined }))} kind="wide" caption start={episodes.latest!.findIndex((e) => e.Id === target.latest?.Id)} onPress={(e) => openEpisode(listed(e))} onHold={(e) => void hold(listed(e))} /></Show>
          </section>
        </Show>

        <Show when={parts() > 1 && item().People?.length}>
          <section class="shelf">
            <h2>{t('cast')}</h2>
            <div class="cast">
              <For each={item().People!.slice(0, 9)}>{(x) => (
                <div class="person">
                  <div class="face"><span>{x.Name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span><Img src={x.PrimaryImageTag && art.image(x.Id, 'Primary', x.PrimaryImageTag, 260)} /></div>
                  <b>{x.Name}</b><small>{x.Role || x.Type}</small>
                </div>
              )}</For>
            </div>
          </section>
        </Show>
        <div data-anchor="500"><Shelf title={t('similar')} items={parts() > 2 ? similar() ?? [] : []} kind="poster" onPress={(i) => push({ name: 'detail', item: i })} /></div>
      </Scroller>
      <Show when={reading()}><FullStory item={told()} onClose={() => setReading(false)} /></Show>
      <Show when={choosing()}><Menu title={versionsOf(file() && what())} onClose={() => setChoosing(false)} choices={choices()} /></Show>
      <Show when={held()} keyed>{(h) => <Menu title={versionsOf(h.e)} onClose={() => setHeld(undefined)} choices={filesAs(h.files, fileIn(h.e, h.files), all(), () => setAll(true), (v) => {
        keepFile(v); setKept((n) => n + 1)
        // The menu gives focus back to the card first.
        setTimeout(() => void play(h.e, art.seconds(h.e.UserData?.PlaybackPositionTicks)))
      })} />}</Show>
    </div>
  )
}
