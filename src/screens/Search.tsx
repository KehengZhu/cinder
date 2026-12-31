import { createEffect, createMemo, createResource, createSignal, onCleanup, Show } from 'solid-js'
import { focusWhen } from '../App'
import { push, server } from '../state/app'
import { t } from '../state/i18n'
import { Field } from '../ui/Field'
import { Scroller, Shelf } from '../ui/kit'

export default function Search(p: { onScroll: (y: number) => void }) {
  let el!: HTMLDivElement
  const [text, setText] = createSignal(''), [term, setTerm] = createSignal('')
  createEffect(() => { const v = text().trim(); const x = setTimeout(() => setTerm(v), 300); onCleanup(() => clearTimeout(x)) })
  const [found] = createResource(term, (s) => (s ? server().search(s).catch(() => []) : Promise.resolve([])))
  const of = (type: string) => createMemo(() => (found.latest ?? []).filter((i) => i.Type === type))
  const movies = of('Movie'), shows = of('Series'), episodes = of('Episode')
  focusWhen(() => true, () => el)
  return (
    <div class="search" ref={el}>
      <Scroller anchor={190} onScroll={p.onScroll}>
        <div class="box" data-group="row"><Field value={text()} onInput={setText} placeholder={t('searchHint')} label={t('search')} /></div>
        <Shelf title={t('movies')} items={movies()} kind="poster" onPress={(item) => push({ name: 'detail', item })} />
        <Shelf title={t('shows')} items={shows()} kind="poster" onPress={(item) => push({ name: 'detail', item })} />
        <Shelf title={t('episodes')} items={episodes()} kind="wide" caption onPress={(item) => push({ name: 'detail', item })} />
      </Scroller>
      <Show when={term() && !found.loading && !found.latest?.length}><p class="notice">{t('noResults', term())}</p></Show>
    </div>
  )
}
