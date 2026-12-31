// Playback speeds. The TV sends video to the screen at one of a few fixed rates. When the film's
// frame rate times the speed is one of them, every frame stays up equally long. Anything else goes
// out at 60 Hz with some frames held longer than others, which looks like stutter (measured on a
// 65QNED85T: a 29.97 fps film gives 50 Hz at 1.67x and 60 Hz at 1.5x).
// So the viewer picks a usual speed, and the film plays at the even speed next to it if there is one.
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]
const SCREEN = [24, 25, 30, 50, 60]
/** Past this the picture freezes while the sound goes on (measured: 2.05x and 2.08x). */
const FASTEST = 2
/** How far the real speed may be from the one shown. */
const NEAR = 0.05

/** Whether a film played at this real speed gives the screen one of its own rates. */
export const fitsScreen = (rate: number, fps?: number) => SCREEN.some((s) => Math.abs(Math.round(fps ?? 0) * rate / s - 1) < .005)

/** The speed to play at when the viewer picks one, for a film of this frame rate. */
export function realRate(picked: number, fps?: number): number {
  const film = Math.round(fps ?? 0)
  if (picked === 1 || !film) return picked
  const off = (r: number) => Math.abs(r / picked - 1)
  const even = SCREEN.map((s) => s / film).filter((r) => r !== 1 && r <= FASTEST && off(r) <= NEAR + 1e-9)
  return even.sort((a, b) => off(a) - off(b))[0] ?? picked
}
