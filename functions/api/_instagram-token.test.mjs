// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-instagram-token-test
import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveToken, TOKEN_KEY } from './_instagram-token.ts'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 19)
const SEED = 'IGAA' + 'a'.repeat(40)
const NEXT = 'IGAA' + 'b'.repeat(40)
const memory = () => {
  const map = new Map()
  return { map, get: async (k) => map.get(k) ?? null, put: async (k, v) => { map.set(k, v) } }
}
async function withFetch(impl, run) {
  const original = globalThis.fetch, log = console.error, logs = []
  globalThis.fetch = impl
  console.error = (...args) => logs.push(args.join(' '))
  try { return await run(logs) } finally { globalThis.fetch = original; console.error = log }
}

test('renova, guarda e passa a usar o token novo; só volta a renovar depois de 7 dias', async () => {
  const store = memory()
  let calls = 0
  await withFetch(async (url) => {
    calls++
    assert.equal(url.origin + url.pathname, 'https://graph.instagram.com/refresh_access_token')
    assert.equal(url.searchParams.get('grant_type'), 'ig_refresh_token')
    return Response.json({ access_token: NEXT, token_type: 'bearer', expires_in: 60 * 86400 })
  }, async () => {
    const first = await resolveToken(SEED, store, NOW)
    assert.equal(first.token, SEED)
    await first.renew()
    const second = await resolveToken(SEED, store, NOW + DAY)
    assert.deepEqual([second.token, second.renew, calls], [NEXT, undefined, 1])
    assert.equal(JSON.parse(store.map.get(TOKEN_KEY)).expiresAt, NOW + 60 * DAY)
    assert.equal(typeof (await resolveToken(SEED, store, NOW + 8 * DAY)).renew, 'function')
  })
})

test('falha mantém o token atual, espera 6 horas e não registra o token no log', async () => {
  for (const impl of [
    async () => Response.json({ error: { code: 190, message: SEED } }, { status: 400 }),
    async (url) => { throw new Error(String(url)) },
    async () => Response.json({ access_token: '<html>' }),
  ]) {
    const store = memory()
    await withFetch(impl, async (logs) => {
      await (await resolveToken(SEED, store, NOW)).renew()
      const soon = await resolveToken(SEED, store, NOW + 60_000)
      assert.deepEqual([soon.token, soon.renew], [SEED, undefined])
      assert.equal(typeof (await resolveToken(SEED, store, NOW + DAY / 4)).renew, 'function')
      assert.equal(logs.length, 1)
      assert.doesNotMatch(logs[0], /IGAA/)
    })
  }
})

test('segredo trocado no painel vence o guardado; KV ausente, quebrado ou token do Facebook não renova', async () => {
  const store = memory()
  await withFetch(async () => Response.json({ access_token: NEXT, expires_in: 1 }), async () => {
    await (await resolveToken(SEED, store, NOW)).renew()
  })
  const other = 'IGAA' + 'c'.repeat(40)
  assert.equal((await resolveToken(other, store, NOW)).token, other)
  assert.deepEqual(await resolveToken(SEED, undefined, NOW), { token: SEED })
  assert.deepEqual(await resolveToken(SEED, { get: async () => { throw new Error('kv') }, put: async () => {} }, NOW), { token: SEED })
  const facebook = 'EAA' + 'a'.repeat(40)
  assert.deepEqual(await resolveToken(facebook, store, NOW), { token: facebook })
})
