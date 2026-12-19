// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-motion-hook-001
import { useEffect, useState } from 'react'

type Rolagem = ReturnType<typeof import('./movimento').iniciar>

/**
 * Padrão de rolagem das landing pages: inércia, encaixe por seção, títulos por máscara, foto viva no topo e
 * história presa no Processo Zelo. O código chega depois do primeiro desenho, com o navegador livre; quem pede
 * menos movimento fica com a rolagem nativa.
 */
export function useRolagem(ligada: boolean, conteudoPronto: boolean) {
  const [rolagem, setRolagem] = useState<Rolagem | null>(null)

  useEffect(() => {
    if (!ligada) return
    let cancelada = false
    let atual: Rolagem | null = null
    const carregar = () => {
      void import('./movimento').then(({ iniciar }) => {
        if (cancelada) return
        atual = iniciar({ hero: '#hero', titulos: 'main h2', descontarCabecalho: true })
        setRolagem(atual)
      }).catch(() => { /* Sem o arquivo, a página continua com a rolagem nativa. */ })
    }
    const ocioso = 'requestIdleCallback' in window
    const espera = ocioso ? window.requestIdleCallback(carregar, { timeout: 2000 }) : window.setTimeout(carregar, 300)
    return () => {
      cancelada = true
      if (ocioso) window.cancelIdleCallback(espera)
      else window.clearTimeout(espera)
      atual?.destruir()
      setRolagem(null)
    }
  }, [ligada])

  useEffect(() => { if (rolagem && conteudoPronto) rolagem.conteudo() }, [rolagem, conteudoPronto])
}
