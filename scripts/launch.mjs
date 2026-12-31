// Opens Cinder on the TV with launch parameters, over SSH. The TV may log them.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export function launch(params, host) {
  const { id } = JSON.parse(readFileSync(new URL('../webos/appinfo.json', import.meta.url), 'utf8'))
  const quoted = `'${JSON.stringify({ id, params }).replaceAll("'", `'\\''`)}'`
  const r = spawnSync('ssh', ['-tt', '-o', 'ConnectTimeout=8', host, `timeout 10 luna-send -n 1 luna://com.webos.applicationManager/launch ${quoted}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  if (!/"returnValue": ?true/.test(r.stdout ?? '')) { console.error(`The TV refused: ${r.stdout?.trim() || 'no answer'}`); process.exit(1) }
}
