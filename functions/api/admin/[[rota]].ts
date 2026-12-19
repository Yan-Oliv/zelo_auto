// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-admin
// Painel /admin/avaliacoes. Só contas Google listadas em ADMIN_EMAILS.
//   GET  avaliacoes      todas, com situação
//   GET  foto/:id
//   POST avaliacoes/:id  { acao: aprovar | recusar | pendente | excluir }
import { erro, json, lerJson, lerSessao, origemValida, responderFoto, type Contexto } from '../_avaliacoes.ts'

const STATUS: Record<string, string> = { aprovar: 'aprovada', recusar: 'recusada', pendente: 'pendente' }

export async function onRequest({ env, request, params }: Contexto) {
  const [recurso, id, ...sobra] = Array.isArray(params.rota) ? params.rota : []
  try {
    const sessao = await lerSessao(env, request, 'admin')
    if (!sessao) return erro(401, 'sessao_expirada')
    if (sobra.length) return erro(404, 'nao_encontrado')
    if (request.method === 'GET') {
      if (recurso === 'foto') return await responderFoto(env, id, false)
      if (recurso !== 'avaliacoes' || id !== undefined) return erro(404, 'nao_encontrado')
      const { results } = await env.DB.prepare(`SELECT id, email, nome, veiculo, servicos, nota, texto, status, criado_em, decidido_em, foto IS NOT NULL AS tem_foto
        FROM avaliacoes ORDER BY criado_em DESC, id DESC LIMIT 500`).all<Record<string, unknown> & { servicos: string }>()
      return json({ ok: true, email: sessao.email, itens: results.map(a => ({ ...a, servicos: a.servicos.split(','), tem_foto: !!a.tem_foto })) })
    }
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'GET, POST' } })
    if (!origemValida(request)) return erro(403, 'origem')
    if (recurso !== 'avaliacoes' || !id || !/^[1-9]\d{0,9}$/.test(id)) return erro(404, 'nao_encontrado')
    const acao = (await lerJson(request))?.acao
    if (typeof acao !== 'string') return erro(400, 'acao_invalida')
    let comando
    if (acao === 'excluir') comando = env.DB.prepare('DELETE FROM avaliacoes WHERE id = ?').bind(Number(id))
    else if (Object.hasOwn(STATUS, acao)) comando = env.DB.prepare('UPDATE avaliacoes SET status = ?, decidido_em = ? WHERE id = ?').bind(STATUS[acao], acao === 'pendente' ? null : Date.now(), Number(id))
    else return erro(400, 'acao_invalida')
    return (await comando.run()).meta.changes ? json({ ok: true }) : erro(404, 'nao_encontrada')
  } catch (e) {
    console.error('admin', e instanceof Error ? e.message : 'falha')
    return erro(500, 'falha')
  }
}
