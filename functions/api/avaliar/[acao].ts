// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliar
// Página pública /avaliar: link único, login com Google e uma avaliação por conta.
//   GET  sessao          situação do login deste navegador
//   POST preparar        { destino } -> dados do botão do Google
//   POST google-retorno  retorno do Google (único POST que vem de fora do site)
//   POST enviar          grava a avaliação como pendente
//   POST sair            { destino }
import { baixarFoto, cookieSaida, ehDestino, erro, json, lerJson, lerSessao, limpar, origemValida, prepararLogin, retornoLogin, sha256, type Contexto } from '../_avaliacoes.ts'
import { servicoValido } from '../../../src/features/avaliacoes/servicos.ts'

async function enviar({ env, request }: Contexto, corpo: Record<string, unknown>) {
  const sessao = await lerSessao(env, request, 'avaliar')
  if (!sessao) return erro(401, 'sessao_expirada')
  const nome = limpar(corpo.nome, 60)
  const texto = limpar(corpo.texto, 500, true)
  const servicos = Array.isArray(corpo.servicos) ? [...new Set(corpo.servicos)] : []
  if (typeof corpo.nota !== 'number' || !Number.isInteger(corpo.nota) || corpo.nota < 1 || corpo.nota > 5) return erro(400, 'nota_invalida')
  if (!servicos.length || !servicos.every(servicoValido)) return erro(400, 'servico_invalido')
  if ([...texto].length < 10) return erro(400, 'texto_curto')
  if ([...nome].length < 2) return erro(400, 'nome_invalido')
  if (corpo.consentimento !== true) return erro(400, 'sem_consentimento')

  const conta = await sha256(sessao.conta)
  // Confere antes de baixar a foto; a regra definitiva é o UNIQUE do banco.
  if (await env.DB.prepare('SELECT id FROM avaliacoes WHERE conta_hash = ?').bind(conta).first()) return erro(409, 'ja_avaliou')
  const foto = corpo.mostrarFoto === true && sessao.foto ? await baixarFoto(sessao.foto) : null
  const resultado = await env.DB.prepare(`INSERT INTO avaliacoes (conta_hash, email, nome, veiculo, servicos, nota, texto, foto, foto_tipo, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (conta_hash) DO NOTHING`)
    .bind(conta, sessao.email, nome, limpar(corpo.veiculo, 40), servicos.join(','), corpo.nota, texto, foto?.bytes ?? null, foto?.tipo ?? null, Date.now()).run()
  return resultado.meta.changes ? json({ ok: true }) : erro(409, 'ja_avaliou')
}

export async function onRequestGet({ env, request, params }: Contexto) {
  if (params.acao !== 'sessao') return erro(404, 'nao_encontrado')
  try {
    const sessao = await lerSessao(env, request, 'avaliar')
    if (!sessao) return json({ ok: true, logado: false })
    const anterior = await env.DB.prepare('SELECT id FROM avaliacoes WHERE conta_hash = ?').bind(await sha256(sessao.conta)).first()
    return json({ ok: true, logado: true, nome: sessao.nome, email: sessao.email, foto: sessao.foto || null, jaAvaliou: !!anterior })
  } catch (e) {
    console.error('avaliar sessao', e instanceof Error ? e.message : 'falha')
    return erro(500, 'falha')
  }
}

export async function onRequestPost(contexto: Contexto) {
  const { env, request, params } = contexto
  try {
    if (params.acao === 'google-retorno') return await retornoLogin(env, request)
    if (!origemValida(request)) return erro(403, 'origem')
    const corpo = await lerJson(request)
    if (!corpo) return erro(400, 'corpo_invalido')
    if (params.acao === 'enviar') return await enviar(contexto, corpo)
    if (params.acao === 'preparar' && ehDestino(corpo.destino)) return await prepararLogin(env, request, corpo.destino)
    if (params.acao === 'sair' && ehDestino(corpo.destino)) return json({ ok: true }, 200, [cookieSaida(corpo.destino)])
    return erro(404, 'nao_encontrado')
  } catch (e) {
    console.error('avaliar', params.acao, e instanceof Error ? e.message : 'falha')
    return erro(500, 'falha')
  }
}
