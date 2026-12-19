// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-publicas
// GET /api/avaliacoes -> só as aprovadas. Nunca devolve e-mail, conta ou pendentes.
import { erro, json, type Contexto } from '../_avaliacoes.ts'

type Linha = { id: number; nome: string; veiculo: string; servicos: string; nota: number; texto: string; criado_em: number; tem_foto: number }

export async function onRequestGet({ env }: Contexto) {
  try {
    const resumo = await env.DB.prepare("SELECT COUNT(*) AS total, AVG(nota) AS media FROM avaliacoes WHERE status = 'aprovada'").first<{ total: number; media: number | null }>()
    const { results } = await env.DB.prepare(`SELECT id, nome, veiculo, servicos, nota, texto, criado_em, foto IS NOT NULL AS tem_foto
      FROM avaliacoes WHERE status = 'aprovada' ORDER BY criado_em DESC, id DESC LIMIT 30`).all<Linha>()
    return json({
      ok: true, total: resumo?.total ?? 0, media: resumo?.media ?? null,
      itens: results.map(a => ({ id: a.id, nome: a.nome, veiculo: a.veiculo, servicos: a.servicos.split(','), nota: a.nota, texto: a.texto, data: a.criado_em, foto: a.tem_foto ? `/api/avaliacoes/foto/${a.id}` : null })),
    }, 200, [], 'public, max-age=60')
  } catch (e) {
    console.error('avaliacoes', e instanceof Error ? e.message : 'falha')
    return erro(500, 'falha')
  }
}
