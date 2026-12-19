// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-servidor
// Peças comuns das avaliações da Zelo (rotas avaliacoes, avaliar e admin).
// Ambiente do Pages: DB (D1), GOOGLE_CLIENT_ID, SESSAO_SEGREDO (32+ caracteres) e
// ADMIN_EMAILS (contas Google que aprovam, separadas por vírgula).

export type Comando = {
  bind(...valores: unknown[]): Comando
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}
export type Ambiente = { DB: { prepare(sql: string): Comando }; GOOGLE_CLIENT_ID?: string; SESSAO_SEGREDO?: string; ADMIN_EMAILS?: string }
export type Contexto = { request: Request; env: Ambiente; params: Record<string, string | string[] | undefined> }
export type Destino = 'avaliar' | 'admin'
export type Pessoa = { conta: string; email: string; nome: string; foto: string; emailConfiavel: boolean }
type Dados = Record<string, unknown>

const enc = new TextEncoder()
const FOTO_MAX = 200_000
const COOKIE_ESTADO = '__Host-zelo-login'
const COOKIE_SESSAO: Record<Destino, string> = { avaliar: '__Host-zelo-avaliar', admin: '__Host-zelo-admin' }
const MINUTOS: Record<Destino, number> = { avaliar: 60, admin: 12 * 60 }
export const PAGINA: Record<Destino, string> = { avaliar: '/avaliar', admin: '/admin/avaliacoes' }
export const ehDestino = (valor: unknown): valor is Destino => valor === 'avaliar' || valor === 'admin'

// ---------- respostas e entrada ----------

export function json(dados: unknown, status = 200, cookies: string[] = [], cache = 'no-store') {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' })
  for (const valor of cookies) headers.append('set-cookie', valor)
  return new Response(JSON.stringify(dados), { status, headers })
}
export const erro = (status: number, codigo: string) => json({ ok: false, erro: codigo }, status)

/** Lê o corpo sem passar do limite, mesmo que o tamanho declarado minta. */
export async function lerTexto(request: Request, limite: number): Promise<string | null> {
  if (!request.body) return ''
  const leitor = request.body.getReader()
  const decoder = new TextDecoder()
  let total = 0
  let texto = ''
  while (true) {
    const { done, value } = await leitor.read()
    if (done) return texto + decoder.decode()
    total += value.byteLength
    if (total > limite) { await leitor.cancel().catch(() => {}); return null }
    texto += decoder.decode(value, { stream: true })
  }
}

export async function lerJson(request: Request): Promise<Dados | null> {
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) return null
  const texto = await lerTexto(request, 8_000)
  if (texto === null) return null
  try {
    const dados: unknown = JSON.parse(texto)
    return dados && typeof dados === 'object' && !Array.isArray(dados) ? dados as Dados : null
  } catch { return null }
}

/** Todo POST do site manda Origin; pedido vindo de outro site é recusado. */
export const origemValida = (request: Request) => request.headers.get('origin') === new URL(request.url).origin

/** Texto em NFC, sem caracteres de controle ou de inversão de direção, cortado no limite. */
export function limpar(valor: unknown, max: number, variasLinhas = false): string {
  if (typeof valor !== 'string') return ''
  let texto = valor.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
  texto = variasLinhas ? texto.replace(/[^\P{Cc}\n]/gu, ' ').replace(/\n{3,}/g, '\n\n') : texto.replace(/\p{Cc}/gu, ' ')
  return [...texto.replace(/ {2,}/g, ' ').trim()].slice(0, max).join('').trim()
}

// ---------- sessão assinada em cookie HttpOnly ----------

function b64url(bytes: Uint8Array) {
  let texto = ''
  for (const byte of bytes) texto += String.fromCharCode(byte)
  return btoa(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function deB64url(texto: string) {
  const base = texto.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base + '='.repeat((4 - (base.length % 4)) % 4)), letra => letra.charCodeAt(0))
}
export const aleatorio = () => b64url(crypto.getRandomValues(new Uint8Array(32)))
export async function sha256(texto: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(texto)))].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
async function chave(env: Ambiente) {
  if (!env.SESSAO_SEGREDO || env.SESSAO_SEGREDO.length < 32) throw new Error('SESSAO_SEGREDO ausente ou curto')
  return crypto.subtle.importKey('raw', enc.encode(env.SESSAO_SEGREDO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}
export async function assinar(env: Ambiente, proposito: string, dados: Dados, minutos: number) {
  const corpo = b64url(enc.encode(JSON.stringify({ ...dados, p: proposito, x: Date.now() + minutos * 60_000 })))
  return `${corpo}.${b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await chave(env), enc.encode(corpo))))}`
}
export async function conferir(env: Ambiente, token: string, proposito: string): Promise<Dados | null> {
  const [corpo, assinatura, sobra] = token.split('.')
  if (!corpo || !assinatura || sobra !== undefined || token.length > 4000) return null
  const segredo = await chave(env)
  try {
    if (!await crypto.subtle.verify('HMAC', segredo, deB64url(assinatura), enc.encode(corpo))) return null
    const dados = JSON.parse(new TextDecoder().decode(deB64url(corpo))) as Dados
    return dados.p === proposito && typeof dados.x === 'number' && dados.x > Date.now() ? dados : null
  } catch { return null }
}

const cookie = (nome: string, valor: string, segundos: number, sameSite = 'Lax') => `${nome}=${valor}; Path=/; HttpOnly; Secure; SameSite=${sameSite}; Max-Age=${segundos}`
/** Nome repetido é ambíguo (outro subdomínio tentando sobrepor o cookie): trata como ausente. */
export function lerCookie(request: Request, nome: string) {
  const valores = (request.headers.get('cookie') ?? '').split(';').map(parte => parte.trim()).filter(parte => parte.startsWith(`${nome}=`))
  return valores.length === 1 ? valores[0]!.slice(nome.length + 1) : ''
}
export const ehAdmin = (env: Ambiente, email: unknown) => typeof email === 'string' && !!email &&
  (env.ADMIN_EMAILS ?? '').split(',').map(item => item.trim().toLowerCase()).filter(Boolean).includes(email)

export async function cookieSessao(env: Ambiente, destino: Destino, pessoa: Pessoa) {
  const { conta, email, nome, foto } = pessoa
  return cookie(COOKIE_SESSAO[destino], await assinar(env, destino, { conta, email, nome, foto }, MINUTOS[destino]), MINUTOS[destino] * 60)
}
export const cookieSaida = (destino: Destino) => cookie(COOKIE_SESSAO[destino], '', 0)
export async function lerSessao(env: Ambiente, request: Request, destino: Destino) {
  const dados = await conferir(env, lerCookie(request, COOKIE_SESSAO[destino]), destino)
  if (!dados || typeof dados.conta !== 'string' || typeof dados.email !== 'string') return null
  // A lista é conferida a cada pedido: tirar alguém de ADMIN_EMAILS corta o acesso na hora.
  if (destino === 'admin' && !ehAdmin(env, dados.email)) return null
  return { conta: dados.conta, email: dados.email, nome: String(dados.nome ?? ''), foto: enderecoFoto(dados.foto) }
}

// ---------- login com Google ----------

let certificados: { chaves: (JsonWebKey & { kid?: string })[]; ate: number } = { chaves: [], ate: 0 }
async function chavesGoogle() {
  if (certificados.ate > Date.now()) return certificados.chaves
  const resposta = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(5000) })
  if (!resposta.ok) throw new Error('certificados do Google indisponíveis')
  const { keys } = await resposta.json() as { keys: typeof certificados.chaves }
  const idade = /max-age=(\d+)/.exec(resposta.headers.get('cache-control') ?? '')
  certificados = { chaves: keys, ate: Date.now() + (idade ? Number(idade[1]) * 1000 : 3_600_000) }
  return keys
}

export async function verificarGoogle(env: Ambiente, credencial: unknown, nonce: string): Promise<Pessoa | null> {
  if (!env.GOOGLE_CLIENT_ID || !nonce || typeof credencial !== 'string' || credencial.length > 4096) return null
  const [cabecalho, corpo, assinatura, sobra] = credencial.split('.')
  if (!cabecalho || !corpo || !assinatura || sobra !== undefined) return null
  try {
    const ler = (parte: string) => JSON.parse(new TextDecoder().decode(deB64url(parte))) as Dados
    const { alg, kid } = ler(cabecalho)
    const jwk = alg === 'RS256' ? (await chavesGoogle()).find(item => item.kid === kid) : undefined
    if (!jwk) return null
    const publica = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publica, deB64url(assinatura), enc.encode(`${cabecalho}.${corpo}`))) return null
    const dados = ler(corpo)
    if (dados.aud !== env.GOOGLE_CLIENT_ID || dados.nonce !== nonce || dados.email_verified !== true) return null
    if (dados.iss !== 'accounts.google.com' && dados.iss !== 'https://accounts.google.com') return null
    if (typeof dados.exp !== 'number' || dados.exp < Date.now() / 1000 - 60) return null
    if (typeof dados.sub !== 'string' || !dados.sub || typeof dados.email !== 'string' || dados.email.length > 254) return null
    const email = dados.email.trim().toLowerCase()
    return {
      conta: dados.sub, email, nome: limpar(dados.name, 60), foto: enderecoFoto(dados.picture),
      // Só Gmail e Google Workspace provam posse atual do e-mail; exigido para entrar no painel.
      emailConfiavel: email.endsWith('@gmail.com') || typeof dados.hd === 'string' && !!dados.hd,
    }
  } catch { return null }
}

export async function prepararLogin(env: Ambiente, request: Request, destino: Destino) {
  if (!env.GOOGLE_CLIENT_ID) return erro(503, 'google_indisponivel')
  const nonce = aleatorio()
  const estado = await assinar(env, 'login', { n: nonce, d: destino }, 10)
  // SameSite=None: o Google devolve o login por POST a partir do domínio dele.
  return json({ ok: true, nonce, clientId: env.GOOGLE_CLIENT_ID, loginUri: new URL('/api/avaliar/google-retorno', request.url).href }, 200, [cookie(COOKIE_ESTADO, estado, 600, 'None')])
}

export async function retornoLogin(env: Ambiente, request: Request) {
  const estado = await conferir(env, lerCookie(request, COOKIE_ESTADO), 'login')
  const destino: Destino = ehDestino(estado?.d) ? estado.d : 'avaliar'
  const voltar = (resultado: string, cookies: string[] = []) => {
    const headers = new Headers({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', location: PAGINA[destino] + resultado })
    for (const valor of [cookie(COOKIE_ESTADO, '', 0, 'None'), ...cookies]) headers.append('set-cookie', valor)
    return new Response(null, { status: 303, headers })
  }
  const origem = request.headers.get('origin')
  // O retorno do Google pode chegar com origem opaca ("null"). Quem autentica é o conjunto
  // estado assinado + g_csrf_token em dobro + token do Google com o nonce deste navegador.
  if (origem && origem !== 'null' && origem !== 'https://accounts.google.com' && origem !== new URL(request.url).origin) return voltar('?login=erro')
  if (typeof estado?.n !== 'string' || !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return voltar('?login=erro')
  const form = new URLSearchParams(await lerTexto(request, 12_000) ?? '')
  const csrf = lerCookie(request, 'g_csrf_token')
  if (!csrf || form.getAll('g_csrf_token').length !== 1 || form.get('g_csrf_token') !== csrf || form.getAll('credential').length !== 1) return voltar('?login=erro')
  const pessoa = await verificarGoogle(env, form.get('credential'), estado.n)
  if (!pessoa) return voltar('?login=erro')
  if (destino === 'admin' && !(pessoa.emailConfiavel && ehAdmin(env, pessoa.email))) return voltar('?login=negado')
  return voltar('', [await cookieSessao(env, destino, pessoa)])
}

// ---------- foto ----------

export function enderecoFoto(valor: unknown): string {
  if (typeof valor !== 'string' || valor.length > 1024) return ''
  try {
    const url = new URL(valor)
    return url.protocol === 'https:' && /^lh\d\.googleusercontent\.com$/.test(url.hostname) && !url.username && !url.password && !url.port ? url.href : ''
  } catch { return '' }
}
function tipoImagem(b: Uint8Array) {
  const tem = (inicio: number, ...bytes: number[]) => bytes.every((byte, i) => b[inicio + i] === byte)
  if (tem(0, 0x52, 0x49, 0x46, 0x46) && tem(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  if (tem(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  return tem(0, 0x89, 0x50, 0x4e, 0x47) ? 'image/png' : ''
}
/** Copia a foto do Google em tamanho pequeno. Qualquer falha só deixa a avaliação sem foto. */
export async function baixarFoto(endereco: string): Promise<{ bytes: Uint8Array; tipo: string } | null> {
  if (!enderecoFoto(endereco)) return null
  const url = new URL(endereco)
  url.pathname = url.pathname.replace(/=s\d+(-c)?$/, '') + '=s128-c'
  try {
    const resposta = await fetch(url.href, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
    if (!resposta.ok || !resposta.body) return null
    const leitor = resposta.body.getReader()
    const partes: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await leitor.read()
      if (done) break
      total += value.byteLength
      if (total > FOTO_MAX) { await leitor.cancel().catch(() => {}); return null }
      partes.push(value)
    }
    const bytes = new Uint8Array(total)
    let posicao = 0
    for (const parte of partes) { bytes.set(parte, posicao); posicao += parte.length }
    const tipo = tipoImagem(bytes)
    return tipo ? { bytes, tipo } : null
  } catch { return null }
}
export async function responderFoto(env: Ambiente, id: unknown, somenteAprovada: boolean) {
  const numero = typeof id === 'string' && /^[1-9]\d{0,9}$/.test(id) ? Number(id) : 0
  const linha = numero ? await env.DB.prepare(`SELECT foto, foto_tipo FROM avaliacoes WHERE id = ? AND foto IS NOT NULL${somenteAprovada ? " AND status = 'aprovada'" : ''}`)
    .bind(numero).first<{ foto: ArrayLike<number>; foto_tipo: string }>() : null
  if (!linha) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(linha.foto), { headers: {
    'content-type': linha.foto_tipo, 'cache-control': somenteAprovada ? 'public, max-age=300' : 'no-store',
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'",
  } })
}
