// Signs Cinder on the TV in to a server: npm run server -- <address> <user> [--host=lgtv]
// The details go to the app as launch parameters and it signs in with the same code as its own
// sign-in screen, so there is one stored format. A password, if there is one, is read from
// CINDER_PASSWORD so it stays out of the shell history (the TV may still log launch parameters).
import { launch } from './launch.mjs'

const args = process.argv.slice(2), host = args.find((a) => a.startsWith('--host='))?.slice(7) ?? 'lgtv'
const [server, user] = args.filter((a) => !a.startsWith('--'))
if (!server || !user) { console.error('Usage: npm run server -- <address> <user>   (password in CINDER_PASSWORD if needed)'); process.exit(1) }
launch({ signIn: { server, user, password: process.env.CINDER_PASSWORD ?? '' } }, host)
console.log(`Sent to Cinder on ${host}. The TV shows Home once it is signed in, or the sign-in screen with the reason.`)
