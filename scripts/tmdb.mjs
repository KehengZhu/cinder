// Gives Cinder on the TV your TMDB API key, to save typing it there: npm run tmdb [-- --host=lgtv]
// The key is read from ~/.config/cinder/tmdb-key. It is never part of a package.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { launch } from './launch.mjs'

const host = process.argv.find((a) => a.startsWith('--host='))?.slice(7) ?? 'lgtv', file = `${homedir()}/.config/cinder/tmdb-key`
let key = ''
try { key = readFileSync(file, 'utf8').trim() } catch { /* Reported below. */ }
if (!/^[0-9a-f]{32}$/i.test(key)) { console.error(`${file} has no TMDB API key in it (32 letters and digits).`); process.exit(1) }
launch({ tmdbKey: key }, host)
console.log(`Sent to Cinder on ${host}.`)
