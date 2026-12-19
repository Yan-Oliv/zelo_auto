// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliar-pagina
import { StrictMode, useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Star } from 'lucide-react'
import { googleReviewLinks } from '../landing/data/googleReviewLinks'
import { api, avisoLogin, EntrarGoogle, Pagina } from './comum'
import { SERVICOS, type Servico } from './servicos'

const NOTAS = ['', 'Ruim', 'Regular', 'Boa', 'Muito boa', 'Excelente']
const ERROS: Record<string, string> = {
  nota_invalida: 'Escolha de 1 a 5 estrelas.',
  servico_invalido: 'Marque pelo menos um serviço.',
  texto_curto: 'Escreva um pouco mais: pelo menos 10 letras.',
  nome_invalido: 'Informe o nome que vai aparecer no site.',
  sem_consentimento: 'Para enviar, autorize a publicação da avaliação.',
  rede: 'Sem conexão. Seu texto continua aqui; tente enviar de novo.',
}
const CAMPO: Record<string, string> = { nota_invalida: 'nota-5', servico_invalido: 'servico-lavagem_completa', texto_curto: 'texto', nome_invalido: 'nome', sem_consentimento: 'consentimento' }
type Tela = 'carregando' | 'entrar' | 'formulario' | 'enviada' | 'repetida' | 'indisponivel'
type Conta = { nome: string; email: string; foto: string | null }

function Formulario({ conta, aoTerminar }: { conta: Conta; aoTerminar: (tela: Tela) => void }) {
  const [nota, setNota] = useState(0)
  const [servicos, setServicos] = useState<Servico[]>([])
  const [veiculo, setVeiculo] = useState('')
  const [texto, setTexto] = useState('')
  const [nome, setNome] = useState(conta.nome)
  const [mostrarFoto, setMostrarFoto] = useState(false)
  const [consentimento, setConsentimento] = useState(false)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const mostrarErro = (codigo: string) => { setErro(codigo); document.getElementById(CAMPO[codigo] ?? '')?.focus() }
  const enviar = async (evento: FormEvent) => {
    evento.preventDefault()
    if (enviando) return
    const falta = !nota ? 'nota_invalida' : !servicos.length ? 'servico_invalido' : texto.trim().length < 10 ? 'texto_curto' : nome.trim().length < 2 ? 'nome_invalido' : !consentimento ? 'sem_consentimento' : ''
    if (falta) return mostrarErro(falta)
    setErro('')
    setEnviando(true)
    const resposta = await api('avaliar/enviar', { nota, servicos, veiculo, texto, nome, mostrarFoto, consentimento })
    setEnviando(false)
    if (resposta.ok) aoTerminar('enviada')
    else if (resposta.erro === 'ja_avaliou') aoTerminar('repetida')
    else mostrarErro(resposta.erro ?? 'falha')
  }
  const erroDe = (codigo: string) => erro === codigo ? <p id={`erro-${codigo}`} className="av-erro" role="alert">{ERROS[codigo]}</p> : null
  const ligar = (codigo: string) => erro === codigo ? { 'aria-invalid': true, 'aria-describedby': `erro-${codigo}` } as const : {}
  return <form onSubmit={enviar} onChange={() => setErro('')} noValidate>
    <fieldset>
      <legend>Que nota você dá para a Zelo?</legend>
      <div className="av-notas">{[1, 2, 3, 4, 5].map(valor => <label key={valor} data-ativa={valor <= nota}>
        <input id={`nota-${valor}`} type="radio" name="nota" value={valor} checked={nota === valor} onChange={() => setNota(valor)} {...ligar('nota_invalida')} />
        <Star size={38} strokeWidth={1.4} aria-hidden="true" fill={valor <= nota ? 'currentColor' : 'none'} />
        <span className="av-so-leitor">{valor} {valor === 1 ? 'estrela' : 'estrelas'}, {NOTAS[valor]}</span>
      </label>)}<span className="av-nota-nome" aria-hidden="true">{NOTAS[nota]}</span></div>
      {erroDe('nota_invalida')}
    </fieldset>
    <fieldset>
      <legend>O que fizemos no seu veículo?</legend>
      <p className="av-ajuda">Marque um ou mais serviços.</p>
      <div className="av-servicos">{(Object.keys(SERVICOS) as Servico[]).map(codigo => <label key={codigo}>
        <input id={`servico-${codigo}`} type="checkbox" checked={servicos.includes(codigo)} onChange={() => setServicos(atual => atual.includes(codigo) ? atual.filter(item => item !== codigo) : [...atual, codigo])} {...ligar('servico_invalido')} />
        <span>{SERVICOS[codigo]}</span>
      </label>)}</div>
      {erroDe('servico_invalido')}
    </fieldset>
    <div className="av-campo">
      <label htmlFor="texto">Como ficou o resultado e como foi o atendimento?</label>
      <textarea id="texto" rows={5} maxLength={500} value={texto} onChange={evento => setTexto(evento.target.value)} {...ligar('texto_curto')} />
      <p className="av-ajuda av-contador">{texto.length} de 500</p>
      {erroDe('texto_curto')}
    </div>
    <div className="av-dupla">
      <div className="av-campo"><label htmlFor="nome">Seu nome no site</label><input id="nome" autoComplete="name" maxLength={60} value={nome} onChange={evento => setNome(evento.target.value)} {...ligar('nome_invalido')} />{erroDe('nome_invalido')}</div>
      <div className="av-campo"><label htmlFor="veiculo">Veículo <span>(opcional)</span></label><input id="veiculo" maxLength={40} value={veiculo} onChange={evento => setVeiculo(evento.target.value)} aria-describedby="veiculo-ajuda" /><p id="veiculo-ajuda" className="av-ajuda">Marca e modelo do carro ou da moto, sem a placa.</p></div>
    </div>
    {conta.foto && <label className="av-opcao"><input type="checkbox" checked={mostrarFoto} onChange={evento => setMostrarFoto(evento.target.checked)} /><img src={conta.foto} width={36} height={36} alt="" referrerPolicy="no-referrer" /><span>Mostrar minha foto do Google no site</span></label>}
    <label className="av-opcao"><input id="consentimento" type="checkbox" checked={consentimento} onChange={evento => setConsentimento(evento.target.checked)} {...ligar('sem_consentimento')} /><span>Autorizo a Zelo a publicar no site meu nome, nota, comentário, serviços e veículo.</span></label>
    {erroDe('sem_consentimento')}
    <p className="av-ajuda">Seu e-mail ({conta.email}) fica visível só para quem administra o site da Zelo. Para corrigir ou apagar sua avaliação, fale com a Zelo pelo WhatsApp (64) 99616-8694.</p>
    {erro === 'sessao_expirada' ? <div role="alert"><p className="av-erro">Seu login expirou. Copie seu comentário antes de entrar de novo.</p><button type="button" className="av-link" onClick={() => aoTerminar('entrar')}>Entrar de novo</button></div>
      : erro && !CAMPO[erro] && <p className="av-erro" role="alert">{ERROS[erro] ?? 'Não foi possível enviar agora. Seu texto continua aqui; tente de novo em instantes.'}</p>}
    <div className="av-acoes"><button className="av-botao" type="submit" aria-disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar avaliação'}</button>
      <button type="button" className="av-link" onClick={async () => { await api('avaliar/sair', { destino: 'avaliar' }); aoTerminar('entrar') }}>Usar outra conta</button></div>
  </form>
}

function Avaliar() {
  const [tela, setTela] = useState<Tela>('carregando')
  const [conta, setConta] = useState<Conta>({ nome: '', email: '', foto: null })
  const titulo = useRef<HTMLHeadingElement>(null)
  const consultar = async () => {
    setTela('carregando')
    const sessao = await api('avaliar/sessao')
    if (!sessao.ok) return setTela('indisponivel')
    if (!sessao.logado) return setTela('entrar')
    setConta({ nome: String(sessao.nome ?? ''), email: String(sessao.email ?? ''), foto: typeof sessao.foto === 'string' ? sessao.foto : null })
    setTela(sessao.jaAvaliou ? 'repetida' : 'formulario')
  }
  useEffect(() => { void consultar() }, [])
  useEffect(() => { if (tela === 'enviada' || tela === 'repetida') { window.scrollTo(0, 0); titulo.current?.focus() } }, [tela])
  if (tela === 'enviada' || tela === 'repetida') return <Pagina>
    <h1 ref={titulo} tabIndex={-1}>{tela === 'enviada' ? 'Obrigado pela avaliação!' : 'Você já avaliou a Zelo'}</h1>
    <p className="av-intro">{tela === 'enviada' ? 'Ela aparece no site depois que a equipe da Zelo aprovar.' : 'Já recebemos uma avaliação desta conta Google. Para mudar ou apagar, fale com a Zelo pelo WhatsApp (64) 99616-8694.'}</p>
    <p>Se puder, avalie também no Google. Isso ajuda outras pessoas de Catalão a encontrar a Zelo.</p>
    <div className="av-acoes"><a className="av-botao" href={googleReviewLinks.reviewActionUrl} target="_blank" rel="noopener noreferrer">Avaliar também no Google</a><a className="av-link" href="/">Ir para o site</a>
      {tela === 'repetida' && <button type="button" className="av-link" onClick={async () => { await api('avaliar/sair', { destino: 'avaliar' }); setTela('entrar') }}>Usar outra conta</button>}</div>
  </Pagina>
  return <Pagina>
    <h1>Como foi o cuidado com o seu veículo?</h1>
    <p className="av-intro">Sua opinião ajuda a Zelo a melhorar e outras pessoas a escolher. Leva menos de 1 minuto.</p>
    {tela === 'carregando' && <p role="status">Carregando…</p>}
    {tela === 'indisponivel' && <div role="alert"><p className="av-erro">Não foi possível abrir o formulário agora.</p><div className="av-acoes"><button type="button" className="av-botao" onClick={() => void consultar()}>Tentar novamente</button><a className="av-link" href={googleReviewLinks.reviewActionUrl} target="_blank" rel="noopener noreferrer">Avaliar no Google</a></div></div>}
    {tela === 'entrar' && <section className="av-cartao"><h2>Entre com a sua conta Google</h2><p>O login ajuda a evitar avaliações falsas. A Zelo recebe só seu nome, e-mail e foto.</p>{avisoLogin && <p className="av-erro" role="alert">O login não foi concluído. Tente de novo.</p>}<EntrarGoogle destino="avaliar" /></section>}
    {tela === 'formulario' && <Formulario conta={conta} aoTerminar={setTela} />}
  </Pagina>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Avaliar /></StrictMode>)
