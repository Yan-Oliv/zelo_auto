// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-site
import { useEffect, useRef, useState } from 'react'

export type CustomerReview = { id: number; nome: string; veiculo: string; servicos: string[]; nota: number; texto: string; data: number; foto: string | null }
export type CustomerReviews = { total: number; media: number | null; itens: CustomerReview[] }

function normalize(value: unknown): CustomerReviews | null {
  const data = value as CustomerReviews | null
  if (!data || typeof data.total !== 'number' || !Array.isArray(data.itens) || data.media !== null && typeof data.media !== 'number') return null
  const itens = data.itens.filter(item => item && typeof item.id === 'number' && typeof item.nome === 'string' && typeof item.texto === 'string' && typeof item.veiculo === 'string' &&
    Array.isArray(item.servicos) && Number.isInteger(item.nota) && item.nota >= 1 && item.nota <= 5 && typeof item.data === 'number')
  return { total: data.total, media: data.media, itens }
}

/** Avaliações aprovadas pelo dono; carregadas só quando a seção chega perto da tela. */
export function useCustomerReviews() {
  const ref = useRef<HTMLElement>(null)
  const [data, setData] = useState<CustomerReviews | null>(null)
  const [status, setStatus] = useState<'loading' | 'verified' | 'empty' | 'unavailable'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const load = async () => {
      const timeout = setTimeout(() => controller.abort(), 10000)
      try {
        const response = await fetch('/api/avaliacoes', { signal: controller.signal, headers: { accept: 'application/json' } })
        const result = response.ok ? normalize(await response.json()) : null
        if (!result) throw new Error('invalid_response')
        if (cancelled) return
        setData(result)
        setStatus(result.total > 0 && result.itens.length > 0 ? 'verified' : 'empty')
      } catch { if (!cancelled) setStatus('unavailable') }
      finally { clearTimeout(timeout) }
    }
    let observer: IntersectionObserver | undefined
    if ('IntersectionObserver' in window && ref.current && attempt === 0) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); void load() }
      }, { rootMargin: '400px 0px' })
      observer.observe(ref.current)
    } else void load()
    return () => { cancelled = true; observer?.disconnect(); controller.abort() }
  }, [attempt])
  const retry = () => { setStatus('loading'); setAttempt(value => value + 1) }
  return { ref, data, status, retry }
}
