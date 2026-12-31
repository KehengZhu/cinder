import { createSignal, Show } from 'solid-js'
import { accepts } from '../api/tmdb'
import { focusWhen } from '../App'
import { focus } from '../nav/focus'
import { session, setSession, settings, toast, updateSettings } from '../state/app'
import { lang, setLang, t } from '../state/i18n'
import icon from '../../webos/icon-130.png'
import qr from '../ui/repo-qr.svg'
import logo from '../ui/tmdb.svg'
import { Field } from '../ui/Field'
import { Press, Scroller } from '../ui/kit'

function Line(p: { class?: string; label: string; hint?: string; value: string; onPress: () => void }) {
  return <Press class={`line ${p.class ?? ''}`} onPress={p.onPress}><div><b>{p.label}</b><Show when={p.hint}><span>{p.hint}</span></Show></div><em>{p.value}</em></Press>
}

export default function Settings(p: { onScroll?: (y: number) => void }) {
  let el!: HTMLDivElement
  focusWhen(() => true, () => el)
  // The key is typed in place of its line, and checked before it is kept. Nothing typed takes it away.
  const [typing, setTyping] = createSignal(false), [typed, setTyped] = createSignal('')
  const swap = (on: boolean) => { setTyping(on); queueMicrotask(() => focus(el.querySelector<HTMLElement>(on ? '.field' : '.tmdb-line'))) }
  const saveKey = async () => {
    const key = typed().trim()
    try { if (key && !await accepts(key)) return toast(t('tmdbBad')) } catch { return toast(t('tmdbDown')) }
    updateSettings({ tmdbKey: key }); swap(false)
  }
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
        <Show when={typing()} fallback={<Line class="tmdb-line" label={t('tmdbKey')} hint={t('tmdbKeyHint')} value={flag(!!settings().tmdbKey)} onPress={() => { setTyped(settings().tmdbKey); swap(true) }} />}><Field label={t('tmdbKey')} value={typed()} onInput={setTyped} onDone={() => void saveKey()} /></Show>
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
