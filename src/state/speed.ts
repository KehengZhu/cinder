// How many bits a second a server gets to this TV, learned from what was played. A file that needs more
// is not the first choice. It is never measured: that would cost the server a download for nothing.
import { session } from './app'
import { read, write } from './recommend'

/** A start that most lines manage, and the least that is ever assumed. */
const KEY = 'cinder.speed', START = 45e6, LEAST = 8e6, ROOM = 1.25, LESS = 0.8
const known = () => read<Record<string, number>>(KEY) ?? {}
const here = () => session()?.server ?? ''
export const limit = () => known()[here()] ?? START
const learn = (bits: number) => { if (bits !== limit()) write(KEY, { ...known(), [here()]: Math.round(bits) }) }
/** A file of this bitrate played for a good while without a stop. */
export const ranWell = (bits = 0) => learn(Math.max(limit(), bits * ROOM))
/** A file of this bitrate stopped again and again. */
export const ranDry = (bits = 0) => { if (bits) learn(Math.max(LEAST, Math.min(limit(), bits * LESS))) }
