// Direct play through the TV's own <video> pipeline, plus the things only its media service can do.
import { luna, onTV } from '../platform/webos'

type TVVideo = HTMLVideoElement & { mediaId?: string; audioTracks?: { length: number; [i: number]: { enabled: boolean } } }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class Engine {
  rate = 1
  /** Whether a file is loaded. */
  loaded = false
  /** Whether this file was loaded for steady speeds, see load(). */
  steady = false
  private url = ''
  private job = 0
  constructor(readonly video: TVVideo) {}

  /** The media service's name for this pipeline. It shows up a moment after loading starts. */
  private async mediaId(): Promise<string | null> {
    for (let i = 0; i < 20; i++) {
      if (this.video.mediaId) return this.video.mediaId
      await wait(250)
    }
    return null
  }

  /** Waits for the clock to move. The TV takes a speed before that, answers yes and plays at 1x. */
  private async running(job: number): Promise<boolean> {
    let last = this.video.currentTime, moves = 0
    for (let i = 0; i < 100 && moves < 2; i++) {
      await wait(60)
      if (job !== this.job) return false
      if (this.video.paused) break
      const now = this.video.currentTime
      if (now !== last) { moves++; last = now }
    }
    return job === this.job
  }

  /**
   * Steady has the TV decode the sound in software. Its hardware decoder stretches sound in bursts,
   * and the picture is timed by the sound: at 2x it ran at 4x, stood still for 60 ms, and so on
   * (filmed at 240 fps on a 65QNED85T; clock wobble 6-9 ms against 2 ms in software). At normal speed
   * the hardware decoder stays, with the TV's Dolby processing. The choice is fixed once a file loads.
   */
  load(url: string, startSeconds: number, steady = false) {
    this.job++
    this.rate = 1
    this.url = url
    this.loaded = true
    this.steady = steady && onTV
    const at = startSeconds > 0 ? `${url}#t=${startSeconds.toFixed(3)}` : url
    this.video.replaceChildren()
    if (this.steady) {
      const s = document.createElement('source')
      s.src = at
      s.type = `video/mp4;mediaOption=${encodeURIComponent(JSON.stringify({ option: { useSoftwareAudioDecoder: true } }))}`
      // A file that fails to open reports it here, not on the video.
      s.onerror = () => this.video.dispatchEvent(new Event('error'))
      this.video.removeAttribute('src')
      this.video.append(s)
      this.video.load()
    } else this.video.src = at
    this.video.play().catch(() => {})
  }

  /** Loads the same file again from here, for steady speeds or not. */
  reload(startSeconds: number, steady: boolean) { this.load(this.url, startSeconds, steady) }

  /**
   * Changes speed with the sound kept. Writing video.playbackRate mutes the TV, so the rate goes to
   * the media service. On webOS 25 the picture then freezes until the pipeline is flushed, and a seek
   * to the current position does that (measured on a 65QNED85T: a steady 1.5x on 4K HEVC).
   */
  async setRate(rate: number): Promise<boolean> {
    const job = ++this.job
    if (!onTV) { this.video.playbackRate = rate; this.rate = rate; return true }
    const mediaId = await this.mediaId()
    if (!mediaId || !(await this.running(job))) return false
    const r = await luna('luna://com.webos.media/setPlayRate', { mediaId, playRate: rate, audioOutput: true })
    if (!r?.returnValue || job !== this.job) return false
    this.rate = rate
    if (rate !== 1) await luna('luna://com.webos.media/seek', { mediaId, position: Math.round(this.video.currentTime * 1000) })
    return true
  }

  /** Picks the nth audio track of the file without reloading it. */
  async setAudio(nth: number): Promise<boolean> {
    const tracks = this.video.audioTracks
    if (tracks && tracks.length > nth) {
      for (let i = 0; i < tracks.length; i++) tracks[i].enabled = i === nth
      return true
    }
    const mediaId = onTV ? await this.mediaId() : null
    if (!mediaId) return false
    const r = await luna('luna://com.webos.media/selectTrack', { mediaId, type: 'audio', index: nth })
    return !!r?.returnValue
  }

  /**
   * Has the TV draw the nth embedded subtitle track itself. Null turns it off. Text is set in the smallest of the TV's five
   * sizes, 53 px on a 1080p screen, which player.css matches. Left alone the TV takes 75 px.
   */
  async setNativeSubtitle(nth: number | null): Promise<boolean> {
    const mediaId = onTV ? await this.mediaId() : null
    if (!mediaId) return false
    const r = await luna('luna://com.webos.media/setSubtitleEnable', { mediaId, enable: nth !== null })
    if (nth === null || !r?.returnValue) return !!r?.returnValue
    await luna('luna://com.webos.media/setSubtitleFontSize', { mediaId, fontSize: 0 })
    const picked = await luna('luna://com.webos.media/selectTrack', { mediaId, type: 'text', index: nth })
    if (!picked?.returnValue) void luna('luna://com.webos.media/setSubtitleEnable', { mediaId, enable: false })
    return !!picked?.returnValue
  }

  unload() {
    this.job++
    this.loaded = false
    this.video.pause()
    this.video.replaceChildren()
    this.video.removeAttribute('src')
    this.video.load()
  }
}
