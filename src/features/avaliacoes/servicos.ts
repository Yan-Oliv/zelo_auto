// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-servicos
/** Serviços que o cliente pode avaliar. Usado pelo formulário, pelo painel, pelo site e pelo servidor. */
export const SERVICOS = {
  lavagem_completa: 'Lavagem completa',
  limpeza_interna: 'Limpeza interna',
  higienizacao_bancos: 'Higienização de bancos',
  higienizacao_carpete: 'Higienização de carpete',
} as const
export type Servico = keyof typeof SERVICOS
export const servicoValido = (valor: unknown): valor is Servico => typeof valor === 'string' && Object.hasOwn(SERVICOS, valor)
export const nomesServicos = (codigos: readonly string[]) => codigos.filter(servicoValido).map(codigo => SERVICOS[codigo])
