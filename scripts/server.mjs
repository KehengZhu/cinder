// Signs Cinder on the TV in to a server: npm run server -- <address> <user> [--host=lgtv]
// The details go to the app as launch parameters and it signs in with the same code as its own
// sign-in screen, so there is one stored format. A password, if there is one, is read from
// CINDER_PASSWORD so it stays out of the shell history (the TV may still log launch parameters).
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const args = process.argv.slice(2), host = args.find((a) => a.startsWith('--host='))?.slice(7) ?? 'lgtv'
const [server, user] = args.filter((a) => !a.startsWith('--'))
if (!server || !user) { console.error('Usage: npm run server -- <address> <user>   (password in CINDER_PASSWORD if needed)'); process.exit(1) }
const { id } = JSON.parse(readFileSync('webos/appinfo.json', 'utf8'))
const payload = JSON.stringify({ id, params: { signIn: { server, user, password: process.env.CINDER_PASSWORD ?? '' } } })
const quoted = `'${payload.replaceAll("'", `'\\''`)}'`
const r = spawnSync('ssh', ['-tt', '-o', 'ConnectTimeout=8', host, `timeout 10 luna-send -n 1 luna://com.webos.applicationManager/launch ${quoted}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
if (!/"returnValue": ?true/.test(r.stdout ?? '')) { console.error(`The TV refused: ${r.stdout?.trim() || 'no answer'}`); process.exit(1) }
console.log(`Sent to Cinder on ${host}. The TV shows Home once it is signed in, or the sign-in screen with the reason.`)
