export interface Cue { start: number; end: number; text: string }

const time = (s: string) => s.trim().split(':').reduce((t, p) => t * 60 + parseFloat(p.replace(',', '.')), 0)

/** Parses WebVTT or SRT into plain-text cues sorted by start time. */
export function parseVtt(src: string): Cue[] {
  const out: Cue[] = []
  for (const block of src.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n')
    const at = lines.findIndex((l) => l.includes('-->'))
    if (at < 0) continue
    const [a, b] = lines[at].split('-->')
    const start = time(a), end = time(b.trim().split(/\s+/)[0])
    const text = lines.slice(at + 1).join('\n').replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/\\N/g, '\n')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim()
    if (text && end > start) out.push({ start, end, text })
  }
  return out.sort((x, y) => x.start - y.start)
}

/** The lines on screen at t. Cues can overlap, so a few before the last started one are checked too. */
export function cuesAt(cues: Cue[], t: number): string {
  let lo = 0, hi = cues.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (cues[m].start <= t) lo = m + 1; else hi = m }
  const on: string[] = []
  for (let i = Math.max(0, lo - 6); i < lo; i++) if (cues[i].end > t && !on.includes(cues[i].text)) on.push(cues[i].text)
  return on.join('\n')
}
