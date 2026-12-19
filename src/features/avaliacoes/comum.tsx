// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-comum
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Star } from 'lucide-react'
import './avaliacoes.css'

export type Destino = 'avaliar' | 'admin'
export type Resposta = { ok: boolean; erro?: string } & Record<string, unknown>

/** Chama a API do próprio site. Falha de rede vira { ok: false, erro: 'rede' }. */
export async function api(caminho: string, corpo?: unknown): Promise<Resposta> {
  try {
    const resposta = await fetch(`/api/${caminho}`, {
      signal: AbortSignal.timeout(15000), cache: 'no-store',
      ...(corpo === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }),
    })
    const dados = await resposta.json() as Resposta
    return dados && typeof dados.ok === 'boolean' ? dados : { ok: false, erro: 'falha' }
  } catch { return { ok: false, erro: 'rede' } }
}

/** Lê ?login=erro|negado uma vez e limpa o endereço. */
export const avisoLogin = (() => {
  const url = new URL(window.location.href)
  const valor = url.searchParams.get('login')
  if (valor) { url.searchParams.delete('login'); window.history.replaceState(null, '', url.pathname + url.search) }
  return valor
})()

export function Pagina({ children, larga = false }: { children: ReactNode; larga?: boolean }) {
  return <div className={`av-pagina${larga ? ' av-larga' : ''}`}>
    <header className="av-topo"><a href="/" aria-label="Zelo, ir para o site"><img src="/hero/responsive/zelo-logo-320.webp" width={176} height={44} alt="Zelo Auto Estética" /></a></header>
    <main>{children}</main>
  </div>
}

export function Estrelas({ nota }: { nota: number }) {
  return <span className="av-estrelas" role="img" aria-label={`${nota} de 5 estrelas`}>{[1, 2, 3, 4, 5].map(valor => <Star key={valor} size={17} aria-hidden="true" fill={valor <= nota ? 'currentColor' : 'none'} />)}</span>
}

type GoogleId = { accounts: { id: { initialize(opcoes: Record<string, unknown>): void; renderButton(alvo: HTMLElement, opcoes: Record<string, unknown>): void } } }

export function EntrarGoogle({ destino }: { destino: Destino }) {
  const caixa = useRef<HTMLDivElement>(null)
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'falha'>('carregando')
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    let ativo = true
    const falhar = () => { if (ativo) setEstado('falha') }
    void (async () => {
      const login = await api('avaliar/preparar', { destino })
      if (!ativo) return
      const loginUri = `${window.location.origin}/api/avaliar/google-retorno`
      if (!login.ok || login.loginUri !== loginUri) return falhar()
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onerror = falhar
      script.onload = () => {
        const google = (window as unknown as { google?: GoogleId }).google
        if (!ativo || !caixa.current) return
        if (!google) return falhar()
        google.accounts.id.initialize({ client_id: login.clientId, ux_mode: 'redirect', login_uri: loginUri, nonce: login.nonce, context: 'signin' })
        caixa.current.replaceChildren()
        google.accounts.id.renderButton(caixa.current, { theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with', locale: 'pt-BR', width: Math.max(200, Math.min(caixa.current.clientWidth, 360)) })
        setEstado('pronto')
      }
      document.head.append(script)
    })()
    return () => { ativo = false }
  }, [destino, tentativa])
  return <div className="av-entrar">
    <div ref={caixa} className="av-google" hidden={estado === 'falha'} />
    {estado === 'carregando' && <p className="av-ajuda" role="status">Carregando o login do Google…</p>}
    {estado === 'falha' && <div role="alert"><p className="av-erro">O login do Google não carregou. Verifique a internet ou abra esta página no Chrome ou no Safari.</p><div className="av-acoes"><button type="button" className="av-botao av-secundario" onClick={() => { setEstado('carregando'); setTentativa(valor => valor + 1) }}>Tentar novamente</button></div></div>}
  </div>
}
