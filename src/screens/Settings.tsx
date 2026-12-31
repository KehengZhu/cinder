import { Show } from 'solid-js'
import { focusWhen } from '../App'
import { session, setSession, settings, updateSettings } from '../state/app'
import { lang, setLang, t } from '../state/i18n'
import { Press } from '../ui/kit'

function Line(p: { label: string; hint?: string; value: string; onPress: () => void }) {
  return <Press class="line" onPress={p.onPress}><div><b>{p.label}</b><Show when={p.hint}><span>{p.hint}</span></Show></div><em>{p.value}</em></Press>
}

export default function Settings() {
  let el!: HTMLDivElement
  focusWhen(() => true, () => el)
  const flag = (v: boolean) => t(v ? 'on' : 'off')
  return (
    <div class="settings" ref={el}>
      <h1>{t('settings')}</h1>
      <div class="lines" data-group="col">
        <Line label={t('language')} value={lang() === 'zh' ? '简体中文' : 'English'} onPress={() => setLang(lang() === 'zh' ? 'en' : 'zh')} />
        <Line label={t('autoNext')} value={flag(settings().autoNext)} onPress={() => updateSettings({ autoNext: !settings().autoNext })} />
        <Line label={t('preferSdr')} hint={t('preferSdrHint')} value={flag(settings().preferSdr)} onPress={() => updateSettings({ preferSdr: !settings().preferSdr })} />
        <Line label={t('hdrBoost')} hint={t('hdrBoostHint')} value={flag(settings().hdrBoost)} onPress={() => updateSettings({ hdrBoost: !settings().hdrBoost })} />
        <Line label={t('signOut')} hint={`${session()?.userName} · ${session()?.serverName}`} value="" onPress={() => setSession(null)} />
      </div>
    </div>
  )
}
