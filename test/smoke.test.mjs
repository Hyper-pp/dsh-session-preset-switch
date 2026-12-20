import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const root = new URL('..', import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
assert.equal(pkg.name, 'dsh-session-preset-switch')
assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))

const patch = readFileSync(new URL('cordis.patch.yml', root), 'utf8')
assert.match(patch, /id: 'dsh-session-preset-switch:routes'/)
assert.match(patch, /name: 'dsh-session-preset-switch'/)

const host = readFileSync(new URL('index.js', root), 'utf8')
assert.match(host, /CLIENT_ENTRY_ID = 'dsh-session-preset-switch'/)
assert.match(host, /agent-preset\/selected/)

const client = readFileSync(new URL('client.js', root), 'utf8')
assert.match(client, /id: 'dsh-session-preset-switch'/)
assert.match(client, /conversation\.session\.header\.actions/)
assert.equal(client.includes('@dsh-local/'), false)

console.log('smoke: ok')
