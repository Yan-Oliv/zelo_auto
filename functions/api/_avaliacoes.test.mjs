// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-testes
// node --test functions/api/_avaliacoes.test.mjs
// Banco em memória com a migração real; Google e contas fictícios.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test, { beforeEach } from 'node:test'
import { assinar, limpar } from './_avaliacoes.ts'
import * as avaliar from './avaliar/[acao].ts'
import * as publicas from './avaliacoes/index.ts'
import * as fotos from './avaliacoes/foto/[id].ts'
import { onRequest as admin } from './admin/[[rota]].ts'

const site = 'https://www.zelo.ymad.com.br'
const FOTO = 'https://lh3.googleusercontent.com/a/foto=s96-c'
let banco
const env = {
  GOOGLE_CLIENT_ID: 'cliente', SESSAO_SEGREDO: 'segredo-so-de-teste-'.repeat(3), ADMIN_EMAILS: 'dono@gmail.com, Equipe@empresa.com.br',
  DB: { prepare(sql) {
    let valores = []
    return {
      bind(...v) { valores = v; return this },
      async first() { return banco.prepare(sql).get(...valores) ?? null },
      async all() { return { results: banco.prepare(sql).all(...valores) } },
      async run() { return { meta: { changes: Number(banco.prepare(sql).run(...valores).changes) } } },
    }
  } },
}
const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const jwk = { ...await crypto.subtle.exportKey('jwk', par.publicKey), kid: 'k', alg: 'RS256' }
const b64 = dados => Buffer.from(JSON.stringify(dados)).toString('base64url')
async function credencial(nonce, mudancas = {}) {
  const base = `${b64({ alg: 'RS256', kid: 'k' })}.${b64({ aud: 'cliente', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, sub: 'conta-1', email: 'maria@gmail.com', email_verified: true, name: 'Maria', picture: FOTO, nonce, ...mudancas })}`
  return `${base}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, Buffer.from(base))).toString('base64url')}`
}
let fotoResposta
globalThis.fetch = async url => {
  if (String(url).includes('/oauth2/v3/certs')) return Response.json({ keys: [jwk] })
  if (String(url).startsWith('https://lh3.googleusercontent.com/')) return fotoResposta()
  throw new Error(`rede inesperada: ${url}`)
}
beforeEach(() => {
  banco = new DatabaseSync(':memory:')
  banco.exec(readFileSync('migrations/0001_avaliacoes.sql', 'utf8'))
  fotoResposta = () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]))
})

const post = (acao, corpo, { cookie = '', origin = site, tipo = 'application/json' } = {}) => avaliar.onRequestPost({ env, params: { acao }, request: new Request(`${site}/api/avaliar/${acao}`, {
  method: 'POST', headers: { ...(origin ? { origin } : {}), cookie, 'content-type': tipo }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }) })
const painel = (rota, { corpo, cookie = '', origin = site, metodo } = {}) => admin({ env, params: { rota: rota.split('/') }, request: new Request(`${site}/api/admin/${rota}`, {
  method: metodo ?? (corpo ? 'POST' : 'GET'), headers: { origin, cookie, 'content-type': 'application/json' }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) }) })
const cookies = resposta => resposta.headers.getSetCookie().map(valor => valor.split(';')[0]).filter(valor => !valor.endsWith('='))
async function entrar(destino, mudancas = {}, { csrf = 'abc', csrfForm = csrf, origin = 'https://accounts.google.com', nonce, semEstado, extra = '' } = {}) {
  const preparado = await post('preparar', { destino })
  const dados = await preparado.json()
  return post('google-retorno', new URLSearchParams({ credential: await credencial(nonce ?? dados.nonce, mudancas), g_csrf_token: csrfForm }) + extra, {
    cookie: [...(semEstado ? [] : cookies(preparado)), `g_csrf_token=${csrf}`].join('; '), origin, tipo: 'application/x-www-form-urlencoded' })
}
const cliente = async (mudancas = {}) => cookies(await entrar('avaliar', mudancas))[0]
const dono = async () => cookies(await entrar('admin', { sub: 'dono', email: 'dono@gmail.com' }))[0]
const valida = { nota: 5, servicos: ['lavagem_completa', 'limpeza_interna'], texto: 'Carro ficou impecável.', nome: 'Maria', veiculo: 'Fiat Uno', consentimento: true, mostrarFoto: true }
const erroDe = async resposta => [resposta.status, (await resposta.json()).erro]

test('caminho completo: login, envio, aprovação, publicação e exclusão', async () => {
  const cookie = await cliente()
  assert.match(cookie, /^__Host-zelo-avaliar=/)
  assert.deepEqual(await (await post('enviar', valida, { cookie })).json(), { ok: true })
  let dados = await (await publicas.onRequestGet({ env })).json()
  assert.deepEqual([dados.total, dados.itens.length, dados.media], [0, 0, null], 'pendente não aparece')
  assert.equal((await fotos.onRequestGet({ env, params: { id: '1' } })).status, 404, 'foto pendente não é pública')
  const adm = await dono()
  const lista = await (await painel('avaliacoes', { cookie: adm })).json()
  assert.equal(lista.itens[0].email, 'maria@gmail.com')
  assert.equal((await painel('foto/1', { cookie: adm })).status, 200)
  assert.equal((await painel('avaliacoes/1', { cookie: adm, corpo: { acao: 'aprovar' } })).status, 200)
  const texto = await (await publicas.onRequestGet({ env })).text()
  dados = JSON.parse(texto)
  assert.deepEqual([dados.total, dados.media, dados.itens[0].nome, dados.itens[0].servicos.length], [1, 5, 'Maria', 2])
  assert.doesNotMatch(texto, /maria@gmail|conta/)
  const foto = await fotos.onRequestGet({ env, params: { id: '1' } })
  assert.deepEqual([foto.status, foto.headers.get('content-type')], [200, 'image/jpeg'])
  await painel('avaliacoes/1', { cookie: adm, corpo: { acao: 'pendente' } })
  assert.equal((await (await publicas.onRequestGet({ env })).json()).total, 0)
  await painel('avaliacoes/1', { cookie: adm, corpo: { acao: 'excluir' } })
  assert.equal((await (await painel('avaliacoes', { cookie: adm })).json()).itens.length, 0)
})

test('login recusa CSRF, nonce, público, validade e origem errados', async () => {
  const casos = [
    [{}, { csrfForm: 'outro' }], [{}, { semEstado: true }], [{}, { nonce: 'outro' }], [{}, { origin: 'https://mal.example' }], [{}, { extra: '&credential=x' }],
    [{ aud: 'outro' }], [{ iss: 'https://mal.example' }], [{ exp: Date.now() / 1000 - 120 }], [{ email_verified: false }], [{ sub: '' }],
  ]
  for (const [mudancas, opcoes] of casos) {
    const resposta = await entrar('avaliar', mudancas, opcoes)
    assert.equal(resposta.headers.get('location'), '/avaliar?login=erro', JSON.stringify([mudancas, opcoes]))
    assert.equal(cookies(resposta).length, 0)
  }
  assert.equal((await entrar('avaliar', {}, { origin: 'null' })).headers.get('location'), '/avaliar')
})

test('login recusa credencial adulterada', async () => {
  const preparado = await post('preparar', { destino: 'admin' })
  const { nonce } = await preparado.json()
  const [cabecalho, , assinatura] = (await credencial(nonce)).split('.')
  const falso = (await credencial(nonce, { email: 'dono@gmail.com' })).split('.')[1]
  const resposta = await post('google-retorno', new URLSearchParams({ credential: `${cabecalho}.${falso}.${assinatura}`, g_csrf_token: 'abc' }).toString(), {
    cookie: `${cookies(preparado)[0]}; g_csrf_token=abc`, tipo: 'application/x-www-form-urlencoded' })
  assert.equal(resposta.headers.get('location'), '/admin/avaliacoes?login=erro')
})

test('painel: só conta autorizada e com e-mail garantido pelo Google', async () => {
  for (const mudancas of [{}, { email: 'equipe@empresa.com.br' }]) assert.equal((await entrar('admin', mudancas)).headers.get('location'), '/admin/avaliacoes?login=negado')
  assert.equal((await entrar('admin', { email: 'equipe@empresa.com.br', hd: 'empresa.com.br' })).headers.get('location'), '/admin/avaliacoes')
  const cookieCliente = await cliente({ email: 'dono@gmail.com' })
  for (const cookie of ['', cookieCliente, cookieCliente.replace('avaliar', 'admin')]) {
    assert.equal((await painel('avaliacoes', { cookie })).status, 401)
    assert.equal((await painel('foto/1', { cookie })).status, 401)
    assert.equal((await painel('avaliacoes/1', { cookie, corpo: { acao: 'aprovar' } })).status, 401)
  }
  const adm = await dono()
  assert.equal((await painel('avaliacoes/1', { cookie: adm, origin: 'https://mal.example', corpo: { acao: 'excluir' } })).status, 403)
  assert.equal((await painel('avaliacoes/1', { cookie: adm, corpo: { acao: 'toString' } })).status, 400)
  assert.equal((await painel('avaliacoes/1 OR 1=1', { cookie: adm, corpo: { acao: 'excluir' } })).status, 404)
  assert.equal((await painel('avaliacoes', { cookie: adm, metodo: 'DELETE' })).status, 405)
  const antes = env.ADMIN_EMAILS
  env.ADMIN_EMAILS = ''
  assert.equal((await painel('avaliacoes', { cookie: adm })).status, 401, 'tirar da lista corta o acesso')
  env.ADMIN_EMAILS = antes
})

test('envio: valida campos, exige sessão e aceita uma avaliação por conta', async () => {
  const cookie = await cliente()
  const casos = [['nota_invalida', { nota: 6 }], ['nota_invalida', { nota: '5' }], ['servico_invalido', { servicos: [] }], ['servico_invalido', { servicos: ['toString'] }],
    ['texto_curto', { texto: '   curto   ' }], ['nome_invalido', { nome: ' ' }], ['sem_consentimento', { consentimento: 'sim' }]]
  for (const [codigo, mudanca] of casos) assert.deepEqual(await erroDe(await post('enviar', { ...valida, ...mudanca }, { cookie })), [400, codigo])
  assert.equal((await post('enviar', valida)).status, 401)
  assert.equal((await post('enviar', valida, { cookie: `${cookie}x` })).status, 401)
  assert.equal((await post('enviar', valida, { cookie: `${cookie}; ${cookie}` })).status, 401)
  assert.equal((await post('enviar', valida, { cookie, origin: 'https://mal.example' })).status, 403)
  assert.equal((await post('enviar', valida, { cookie, origin: '' })).status, 403)
  assert.equal((await post('enviar', { ...valida, texto: 'a'.repeat(9000) }, { cookie })).status, 400)
  assert.equal((await post('enviar', valida, { cookie: `__Host-zelo-avaliar=${await assinar(env, 'avaliar', { conta: 'a', email: 'b' }, -1)}` })).status, 401)
  const respostas = await Promise.all([post('enviar', valida, { cookie }), post('enviar', valida, { cookie })])
  assert.deepEqual(respostas.map(r => r.status).sort(), [200, 409])
  assert.equal((await post('enviar', valida, { cookie: await cliente({ sub: 'conta-2', email: 'ana@gmail.com' }) })).status, 200)
})

test('foto: só com autorização; falha ou arquivo inválido não impede o envio', async () => {
  const enviar = async (sub, mudanca = {}) => (await post('enviar', { ...valida, ...mudanca }, { cookie: await cliente({ sub }) })).status
  assert.equal(await enviar('a', { mostrarFoto: false }), 200)
  fotoResposta = () => new Response('<svg onload=alert(1)>')
  assert.equal(await enviar('b'), 200)
  fotoResposta = () => new Response(new Uint8Array(300_000).fill(0xff))
  assert.equal(await enviar('c'), 200)
  fotoResposta = () => { throw new Error('sem rede') }
  assert.equal(await enviar('d'), 200)
  assert.equal(banco.prepare('SELECT COUNT(*) AS n FROM avaliacoes WHERE foto IS NOT NULL').get().n, 0)
})

test('textos perdem controle e inversão de direção; erro interno não vaza detalhes', async () => {
  assert.equal(limpar(' Jo\u0000a\u202Eo \n x ', 60), 'Jo ao x')
  assert.equal(limpar('a\r\n\n\n\nb\u0007', 60, true), 'a\n\nb')
  const erro = console.error
  console.error = () => {}
  const quebrado = { ...env, DB: { prepare() { throw new Error('segredo interno') } } }
  const resposta = await publicas.onRequestGet({ env: quebrado })
  console.error = erro
  assert.deepEqual([resposta.status, await resposta.json()], [500, { ok: false, erro: 'falha' }])
})
