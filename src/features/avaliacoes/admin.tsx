// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-painel
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, avisoLogin, EntrarGoogle, Estrelas, Pagina } from './comum'
import { nomesServicos } from './servicos'

type Situacao = 'pendente' | 'aprovada' | 'recusada'
type Item = { id: number; email: string; nome: string; veiculo: string; servicos: string[]; nota: number; texto: string; status: Situacao; criado_em: number; tem_foto: boolean }
type Acao = 'aprovar' | 'recusar' | 'pendente' | 'excluir'
const ABAS: Record<Situacao, string> = { pendente: 'Para aprovar', aprovada: 'No site', recusada: 'Recusadas' }
const VAZIO: Record<Situacao, string> = { pendente: 'Nenhuma avaliação esperando aprovação.', aprovada: 'Nenhuma avaliação publicada ainda.', recusada: 'Nenhuma avaliação recusada.' }
const FEITO: Record<Acao, string> = { aprovar: 'Avaliação publicada. Ela aparece no site em cerca de 1 minuto.', recusar: 'Avaliação recusada. Ela não aparece no site.', pendente: 'Avaliação retirada do site. Ela voltou para a lista de aprovação.', excluir: 'Avaliação excluída.' }
const data = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })

function Convite() {
  const link = `${window.location.origin}/avaliar`
  const [copiado, setCopiado] = useState('')
  const mensagem = `Olá! Obrigado por confiar na Zelo. Pode contar como foi o cuidado com o seu veículo? Leva menos de 1 minuto: ${link}`
  return <section className="av-cartao av-convite"><h2>Link para enviar aos clientes</h2><p>É sempre o mesmo link, para todos.</p><p className="av-endereco">{link}</p>
    <div className="av-acoes"><button type="button" className="av-botao av-secundario" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopiado('Link copiado.') } catch { setCopiado('Não foi possível copiar. Selecione o link acima.') } }}>Copiar link</button>
      <a className="av-link" href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a></div><p className="av-ajuda" role="status">{copiado}</p></section>
}

function Painel() {
  const [tela, setTela] = useState<'carregando' | 'entrar' | 'lista' | 'falha'>('carregando')
  const [itens, setItens] = useState<Item[]>([])
  const [email, setEmail] = useState('')
  const [aba, setAba] = useState<Situacao>('pendente')
  const [ocupado, setOcupado] = useState(0)
  const [confirmar, setConfirmar] = useState(0)
  const [aviso, setAviso] = useState('')
  const carregar = async () => {
    const resposta = await api('admin/avaliacoes')
    if (!resposta.ok) return setTela(resposta.erro === 'sessao_expirada' ? 'entrar' : 'falha')
    setItens(resposta.itens as Item[]); setEmail(String(resposta.email)); setTela('lista')
  }
  useEffect(() => { void carregar() }, [])
  const decidir = async (id: number, acao: Acao) => {
    if (ocupado) return
    setOcupado(id); setAviso('')
    const resposta = await api(`admin/avaliacoes/${id}`, { acao })
    setOcupado(0); setConfirmar(0)
    if (resposta.erro === 'sessao_expirada') return setTela('entrar')
    setAviso(resposta.ok ? FEITO[acao] : 'Não foi possível salvar. Tente de novo.')
    if (resposta.ok || resposta.erro === 'nao_encontrada') await carregar()
  }
  if (tela !== 'lista') return <Pagina><h1>Painel de avaliações</h1><div className="av-intro">
    {tela === 'carregando' && <p role="status">Carregando…</p>}
    {tela === 'falha' && <div role="alert"><p className="av-erro">O painel não carregou.</p><div className="av-acoes"><button type="button" className="av-botao" onClick={() => void carregar()}>Tentar novamente</button></div></div>}
    {tela === 'entrar' && <section className="av-cartao"><h2>Acesso da equipe Zelo</h2><p>Entre com a conta Google autorizada.</p>{avisoLogin && <p className="av-erro" role="alert">{avisoLogin === 'negado' ? 'Esta conta Google não tem acesso ao painel.' : 'O login não foi concluído. Tente de novo.'}</p>}<EntrarGoogle destino="admin" /></section>}
  </div></Pagina>
  const visiveis = itens.filter(item => item.status === aba)
  return <Pagina larga>
    <div className="av-cabecalho"><h1>Avaliações</h1><p>{email} <button type="button" className="av-link" onClick={async () => { await api('avaliar/sair', { destino: 'admin' }); setItens([]); setTela('entrar') }}>Sair</button></p></div>
    <div className="av-painel">
      <div><div className="av-abas" role="group" aria-label="Filtrar por situação">{(Object.keys(ABAS) as Situacao[]).map(chave => <button key={chave} type="button" aria-pressed={aba === chave} onClick={() => { setAba(chave); setConfirmar(0); setAviso('') }}>{ABAS[chave]} <span>{itens.filter(item => item.status === chave).length}</span></button>)}</div>
        <p className="av-aviso" role="status">{aviso}</p>
        {visiveis.length === 0 ? <p className="av-vazio">{VAZIO[aba]}</p> : <ul className="av-lista">{visiveis.map(item => <li key={item.id} className="av-cartao">
          <div className="av-autor">{item.tem_foto ? <img src={`/api/admin/foto/${item.id}`} width={44} height={44} alt="" /> : <span aria-hidden="true">{[...item.nome][0]}</span>}<div><h2>{item.nome}</h2><p>{item.email}</p></div><Estrelas nota={item.nota} /></div>
          <p className="av-texto">{item.texto}</p>
          <p className="av-ajuda">{[...nomesServicos(item.servicos), item.veiculo].filter(Boolean).join(' · ')}<br />Enviada em {data.format(item.criado_em)}</p>
          <div className="av-acoes">{item.status !== 'aprovada' && <button type="button" className="av-botao" aria-disabled={ocupado > 0} onClick={() => void decidir(item.id, 'aprovar')}>Aprovar e publicar</button>}
            {item.status === 'pendente' && <button type="button" className="av-botao av-secundario" aria-disabled={ocupado > 0} onClick={() => void decidir(item.id, 'recusar')}>Recusar</button>}
            {item.status === 'aprovada' && <button type="button" className="av-botao av-secundario" aria-disabled={ocupado > 0} onClick={() => void decidir(item.id, 'pendente')}>Tirar do site</button>}
            {confirmar === item.id ? <><button type="button" className="av-botao av-perigo" aria-disabled={ocupado > 0} onClick={() => void decidir(item.id, 'excluir')}>Excluir de vez</button><button type="button" className="av-link" onClick={() => setConfirmar(0)}>Cancelar</button></> : <button type="button" className="av-link" onClick={() => setConfirmar(item.id)}>Excluir</button>}</div>
        </li>)}</ul>}</div>
      <Convite />
    </div>
  </Pagina>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Painel /></StrictMode>)
