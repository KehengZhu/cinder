import { createSignal, Show } from 'solid-js'
import * as opensubtitles from '../api/opensubtitles'
import * as tmdb from '../api/tmdb'
import { focusWhen } from '../App'
import { focus } from '../nav/focus'
import { session, setSession, settings, toast, updateSettings } from '../state/app'
import { type Key, lang, setLang, t } from '../state/i18n'
import icon from '../../webos/icon-130.png'
import qr from '../ui/repo-qr.svg'
import logo from '../ui/tmdb.svg'
import { Field } from '../ui/Field'
import { Press, Scroller } from '../ui/kit'

type KeyName = 'tmdbKey' | 'subtitleKey'
const KEYS: Record<KeyName, { accepts: (key: string) => Promise<boolean>; hint: Key; bad: Key; down: Key }> = {
  tmdbKey: { accepts: tmdb.accepts, hint: 'tmdbKeyHint', bad: 'tmdbBad', down: 'tmdbDown' },
  subtitleKey: { accepts: opensubtitles.accepts, hint: 'subtitleKeyHint', bad: 'subtitleKeyBad', down: 'subtitleDown' },
}

function Line(p: { class?: string; label: string; hint?: string; value: string; onPress: () => void }) {
  return <Press class={`line ${p.class ?? ''}`} onPress={p.onPress}><div><b>{p.label}</b><Show when={p.hint}><span>{p.hint}</span></Show></div><em>{p.value}</em></Press>
}

export default function Settings(p: { onScroll?: (y: number) => void }) {
  let el!: HTMLDivElement
  focusWhen(() => true, () => el)
  // A key is typed in place of its line, and checked before it is kept. Nothing typed takes it away.
  const [typing, setTyping] = createSignal<KeyName>(), [typed, setTyped] = createSignal('')
  const swap = (to: KeyName | undefined, line: KeyName) => { setTyping(to); queueMicrotask(() => focus(el.querySelector<HTMLElement>(to ? '.field' : `.${line}-line`))) }
  const save = async (name: KeyName) => {
    const key = typed().trim()
    try { if (key && !await KEYS[name].accepts(key)) return toast(t(KEYS[name].bad)) } catch { return toast(t(KEYS[name].down)) }
    updateSettings({ [name]: key }); swap(undefined, name)
  }
  const KeyLine = (q: { name: KeyName }) => (
    <Show when={typing() === q.name} fallback={<Line class={`${q.name}-line`} label={t(q.name)} hint={t(KEYS[q.name].hint)} value={flag(!!settings()[q.name])} onPress={() => { setTyped(settings()[q.name]); swap(q.name, q.name) }} />}>
      <Field label={t(q.name)} value={typed()} onInput={setTyped} onDone={() => void save(q.name)} />
    </Show>
  )
  const flag = (v: boolean) => t(v ? 'on' : 'off')
  return (
    <Scroller class="settings" anchor={9999} clamp onScroll={p.onScroll}>
      <div ref={el}>
      <h1>{t('settings')}</h1>
      <div class="lines" data-group="col">
        <Line label={t('language')} value={lang() === 'zh' ? '简体中文' : 'English'} onPress={() => setLang(lang() === 'zh' ? 'en' : 'zh')} />
        <Line label={t('autoNext')} value={flag(settings().autoNext)} onPress={() => updateSettings({ autoNext: !settings().autoNext })} />
        <Line label={t('preferSdr')} hint={t('preferSdrHint')} value={flag(settings().preferSdr)} onPress={() => updateSettings({ preferSdr: !settings().preferSdr })} />
        <Line label={t('hdrBoost')} hint={t('hdrBoostHint')} value={flag(settings().hdrBoost)} onPress={() => updateSettings({ hdrBoost: !settings().hdrBoost })} />
        <KeyLine name="tmdbKey" />
        <KeyLine name="subtitleKey" />
        <Line label={t('signOut')} hint={`${session()?.userName} · ${session()?.serverName}`} value="" onPress={() => setSession(null)} />
      </div>
      </div>
      <section class="about" data-anchor="0" data-group="col">
        {/* It does nothing: focus on it brings it into view. */}
        <Press class="card-about" label={t('about')} onPress={() => {}}>
          <div>
            <h2><img src={icon} alt="" />Cinder<em>{t('version')} {__VERSION__}</em></h2>
            <p>{t('aboutText')}</p>
            <p class="scan">{t('aboutScan')}</p>
            <b>github.com/KehengZhu/cinder</b>
          </div>
          <img class="qr" src={qr} alt="" />
        </Press>
        <Show when={settings().tmdbKey}><p class="tmdb"><img src={logo} alt="TMDB" />{t('tmdbNotice')}</p></Show>
      </section>
    </Scroller>
  )
}
