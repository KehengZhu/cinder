import { focus, isBack, KEY } from '../nav/focus'

/** A text field that opens the TV keyboard only on OK, so moving past it never throws one up. */
export function Field(p: { value: string; onInput: (v: string) => void; label: string; placeholder?: string; type?: string; first?: boolean; onDone?: () => void }) {
  let box!: HTMLDivElement, input!: HTMLInputElement
  const edit = () => { input.focus(); input.setSelectionRange(input.value.length, input.value.length) }
  return (
    <div ref={box} class="field" tabIndex={-1} data-f role="button" aria-label={p.label} attr:data-first={p.first ? '' : undefined}
      onClick={edit} onKeyDown={(e) => { if (e.target === box && e.keyCode === KEY.ok) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) edit() } }}>
      <input ref={input} type={p.type ?? 'text'} value={p.value} placeholder={p.placeholder ?? p.label} aria-label={p.label} autocomplete="off" autocapitalize="off" spellcheck={false} tabIndex={-1}
        onInput={(e) => p.onInput(e.currentTarget.value)}
        onKeyDown={(e) => {
          const arrow = e.keyCode === 38 || e.keyCode === 40
          if (e.keyCode === KEY.ok || isBack(e) || arrow) { focus(box); if (!arrow) { e.preventDefault(); e.stopPropagation() } if (e.keyCode === KEY.ok) p.onDone?.() }
        }} />
    </div>
  )
}
