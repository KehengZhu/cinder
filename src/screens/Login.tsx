import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { focusFirst, isBack, onKeys } from '../nav/focus'
import { exitApp } from '../platform/webos'
import { connect, LAST_SERVER, signingIn, signInProblem } from '../state/app'
import { t } from '../state/i18n'
import { Field } from '../ui/Field'
import { Press } from '../ui/kit'

export default function Login() {
  let el!: HTMLDivElement
  const [host, setHost] = createSignal(localStorage.getItem(LAST_SERVER) ?? ''), [user, setUser] = createSignal(''), [pass, setPass] = createSignal('')
  onMount(() => focusFirst(el))
  onCleanup(onKeys((e) => { if (isBack(e)) { exitApp(); return true } }))
  const go = () => void connect(host(), user(), pass())
  return (
    <div class="screen login" ref={el} data-scope>
      <div class="glow" />
      <div class="form" data-group="col">
        <h1>Cinder</h1><p>{t('welcome')}</p>
        <Field label={t('server')} value={host()} onInput={setHost} type="url" first />
        <Field label={t('user')} value={user()} onInput={setUser} />
        <Field label={t('password')} value={pass()} onInput={setPass} type="password" onDone={go} />
        <Press class="pill main" onPress={go}>{t(signingIn() ? 'signingIn' : 'signIn')}</Press>
        <Show when={signInProblem()}>{(x) => <p class="error" role="alert">{t(x())}</p>}</Show>
      </div>
    </div>
  )
}
