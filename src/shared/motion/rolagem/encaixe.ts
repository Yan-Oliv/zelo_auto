// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-motion-snap-001
// Encaixe por seção: decide onde a página deve assentar no fim de um gesto de rolagem.
// Só contas, sem DOM, para poder ser testado (tests/encaixe.test.mjs).

export interface Faixa {
  topo: number;
  base: number;
}

export interface Gesto {
  /** Posição da página quando o gesto começou. */
  origem: number;
  /** Posição em que a inércia vai parar. */
  destino: number;
  /** 1 para baixo, -1 para cima (último movimento do gesto). */
  sentido: 1 | -1;
}

/** Quem só passou um pouco da borda (até 20% da tela) assenta nela, em vez de ir para a próxima. */
export const TOLERANCIA = 0.2;
/** Movimento menor que isto, em px, não troca de seção. */
export const MINIMO = 24;
const FOLGA = 2;

/* Cada seção vira um trecho de repouso [início, fim]. Seção que cabe na tela tem um ponto só, o topo;
   seção mais alta que a tela tem um trecho livre, do topo até a sua base encostar na base da tela. */
function repousos(faixas: Faixa[], tela: number, max: number) {
  const lista = faixas.map(({ topo, base }) => {
    const ini = Math.min(topo, max);
    return { ini, fim: Math.max(ini, Math.min(base - tela, max)) };
  });
  lista.push({ ini: max, fim: max });
  return lista;
}

/** Devolve a posição onde assentar, ou null se a página pode ficar onde está. */
export function destinoDoEncaixe(gesto: Gesto, faixas: Faixa[], tela: number, max: number): number | null {
  const { origem, destino, sentido } = gesto;
  const lista = repousos(faixas, tela, max);
  const livre = (y: number) => lista.some((r) => y >= r.ini - FOLGA && y <= r.fim + FOLGA);

  if (livre(destino)) return null;
  if (Math.abs(destino - origem) < MINIMO && livre(origem)) return origem;

  const acima = Math.max(0, ...lista.filter((r) => r.fim < destino).map((r) => r.fim));
  const abaixo = Math.min(max, ...lista.filter((r) => r.ini > destino).map((r) => r.ini));
  const limite = tela * TOLERANCIA;

  if (sentido > 0) return origem < acima - FOLGA && destino - acima < limite ? acima : abaixo;
  return origem > abaixo + FOLGA && abaixo - destino < limite ? abaixo : acima;
}

/** Curva que começa na velocidade atual da página (v) e termina parada: a troca da inércia para o
    encaixe não dá tranco. v é a velocidade inicial em "distâncias por duração", de 0 a 3. */
export const curvaDeAssentar = (v: number) => {
  const k = Math.min(3, Math.max(0, v));
  return (t: number) => k * t * (1 - t) ** 2 + t * t * (3 - 2 * t);
};
