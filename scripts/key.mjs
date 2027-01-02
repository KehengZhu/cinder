// Gives Cinder on the TV an API key of yours, to save typing it there: npm run tmdb or npm run opensubtitles [-- --host=lgtv]
// The key is read from ~/.config/cinder/<name>-key. It is never part of a package.
// For OpenSubtitles it also asks for your account there, which allows more downloads in a day. Only the TV keeps that.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { launch } from './launch.mjs'

const KEYS = { tmdb: { param: 'tmdbKey', shape: /^[0-9a-f]{32}$/i }, opensubtitles: { param: 'subtitleKey', shape: /^[a-z0-9]{32}$/i, account: true } }
const args = process.argv.slice(2), name = args[0], host = args.find((a) => a.startsWith('--host='))?.slice(7) ?? 'lgtv', kind = KEYS[name]
if (!kind) { console.error(`Usage: node scripts/key.mjs ${Object.keys(KEYS).join('|')}`); process.exit(1) }
const file = `${homedir()}/.config/cinder/${name}-key`
let key = ''
try { key = readFileSync(file, 'utf8').trim() } catch { /* Reported below. */ }
if (!kind.shape.test(key)) { console.error(`${file} has no API key in it (32 letters and digits).`); process.exit(1) }

/** What is typed for the password does not show. */
function prompt(question, hidden) {
  let quiet = false
  const output = new Writable({ write(chunk, _, done) { if (!quiet) process.stdout.write(chunk); done() } })
  const r = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY })
  return new Promise((done) => { r.question(question, (a) => { r.close(); if (hidden) process.stdout.write('\n'); done(a) }); quiet = hidden })
}
async function account() {
  if (!process.stdin.isTTY) { console.log('Not in a terminal, so only the key is sent.'); return {} }
  const user = (await prompt('OpenSubtitles user name (Enter to send only the key): ', false)).trim()
  if (!user) return {}
  const password = await prompt('Password: ', true)
  const r = await fetch('https://api.opensubtitles.com/api/v1/login', { method: 'POST', headers: { 'Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'Cinder v0.8' }, body: JSON.stringify({ username: user, password }) })
  if (!r.ok) { console.error(r.status === 401 ? 'OpenSubtitles did not accept this user name and password. The user name is not your email address.' : `OpenSubtitles answered ${r.status}.`); process.exit(1) }
  const allowed = (await r.json()).user?.allowed_downloads
  console.log(`Signed in${allowed ? `: ${allowed} downloads a day` : ''}.`)
  return { subtitleUser: user, subtitlePassword: password }
}

launch({ [kind.param]: key, ...(kind.account && await account()) }, host)
console.log(`Sent to Cinder on ${host}.`)
