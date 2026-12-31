import { For } from 'solid-js'
import type { Item } from '../api/types'
import { focusWhen } from '../App'
import { forget } from '../nav/focus'
import { push } from '../state/app'
import { t } from '../state/i18n'
import { Card, onLeft, Scroller } from '../ui/kit'

const COLS = 4

/** Every library on the server. Rows are separate sections so the page scrolls by row. */
export default function Libraries(p: { views: Item[]; onScroll: (y: number) => void }) {
  let el!: HTMLDivElement
  focusWhen(() => p.views.length, () => el)
  onLeft(() => forget(el))
  const rows = () => Array.from({ length: Math.ceil(p.views.length / COLS) }, (_, r) => p.views.slice(r * COLS, (r + 1) * COLS))
  return (
    <div class="libraries" ref={el}>
      <Scroller anchor={266} clamp onScroll={p.onScroll}>
        <h1>{t('libraries')}</h1>
        <For each={rows()}>{(r) => <div class="tiles" data-group="row" style={{ 'padding-bottom': '40px' }}><For each={r}>{(v) => <Card item={v} kind="wide" onPress={() => push({ name: 'library', view: v })} />}</For></div>}</For>
      </Scroller>
    </div>
  )
}
