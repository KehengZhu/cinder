import { createSignal, For, Show } from 'solid-js'
import * as opensubtitles from '../api/opensubtitles'
import * as tmdb from '../api/tmdb'
import type { Session } from '../api/types'
import { focusWhen } from '../App'
import { focus } from '../nav/focus'
import { push, removeServer, servers, session, setSession, settings, toast, updateSettings } from '../state/app'
import { type Key, lang, setLang, t } from '../state/i18n'
import icon from '../../webos/icon-130.png'
import qr from '../ui/repo-qr.svg'
import logo from '../ui/tmdb.svg'
import { Field } from '../ui/Field'
import { Menu, Press, Scroller } from '../ui/kit'

type KeyName = 'tmdbKey' | 'subtitleKey'
const KEYS: Record<KeyName, { accepts: (key: string) => Promise<boolean>; hint: Key; bad: Key; down: Key }> = {
  tmdbKey: { accepts: tmdb.accepts, hint: 'tmdbKeyHint', bad: 'tmdbBad', down: 'tmdbDown' },
  subtitleKey: { accepts: opensubtitles.accepts, hint: 'subtitleKeyHint', bad: 'subtitleKeyBad', down: 'subtitleDown' },
}

function Line(p: { class?: string; label: string; hint?: string; value: string; onPress: () => void; onHold?: () => void }) {
  return <Press class={`line ${p.class ?? ''}`} onPress={p.onPress} onHold={p.onHold}><div><b>{p.label}</b><Show when={p.hint}><span>{p.hint}</span></Show></div><em>{p.value}</em></Press>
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
    // The account goes with the key.
    if (name === 'subtitleKey' && !key) { opensubtitles.signOut(); updateSettings({ subtitleUser: '', subtitlePassword: '' }) }
    updateSettings({ [name]: key }); swap(undefined, name)
  }
  const KeyLine = (q: { name: KeyName }) => (
    <Show when={typing() === q.name} fallback={<Line class={`${q.name}-line`} label={t(q.name)} hint={q.name === 'subtitleKey' && settings().subtitleUser ? t('subtitleAs', settings().subtitleUser) : t(KEYS[q.name].hint)} value={flag(!!settings()[q.name])} onPress={() => { setTyped(settings()[q.name]); swap(q.name, q.name) }} />}>
      <Field label={t(q.name)} value={typed()} onInput={setTyped} onDone={() => void save(q.name)} />
    </Show>
  )
  const flag = (v: boolean) => t(v ? 'on' : 'off')
  // OK switches to a server. Holding it, or OK on the one in use, offers to remove it.
  const [held, setHeld] = createSignal<Session>()
  const remove = (s: Session) => {
    const n = servers().indexOf(s)
    removeServer(s)
    // Focus goes to what took its place: the next server, or the line that adds one.
    queueMicrotask(() => focus(el.querySelectorAll<HTMLElement>('.server')[n]))
  }
  return (
    <>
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
        <For each={servers()}>{(s) => <Line class="server" label={s.serverName} hint={[s.userName, s.server].filter(Boolean).join(' · ')} value={session() === s ? t('active') : ''} onPress={() => (session() === s ? setHeld(s) : setSession(s))} onHold={() => setHeld(s)} />}</For>
        <Line class="server" label={t('addServer')} hint={t('addServerHint')} value="" onPress={() => push({ name: 'signIn' })} />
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
    <Show when={held()} keyed>{(s) => <Menu title={t('confirmRemove', s.serverName)} choices={[{ label: t('remove'), detail: s.userName, pick: () => remove(s) }]} onClose={() => setHeld(undefined)} />}</Show>
    </>
  )
}
