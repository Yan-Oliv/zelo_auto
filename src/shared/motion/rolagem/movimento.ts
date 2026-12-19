// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-motion-core-001
// Movimento de rolagem no padrão de landing pages da YMAD: inércia (Lenis), encaixe por seção, títulos por
// máscara, foto viva no topo e história presa na tela (GSAP ScrollTrigger). É carregado depois do primeiro
// desenho e só para quem NÃO pede menos movimento: sem ele a página rola do jeito nativo, com tudo visível.
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { curvaDeAssentar, destinoDoEncaixe, type Faixa } from "./encaixe";

/* ---------- parâmetros ---------- */
/** Inércia: quanto da distância que falta é percorrido por quadro (menor = mais peso). */
const LERP = 0.09;
/** Espera depois do último giro/toque antes de assentar, em ms. */
const ESPERA_RODA = 140;
const ESPERA_TOQUE = 120;
/** Duração do encaixe, em s: cresce com a distância. */
const ENCAIXE = { min: 0.7, max: 1.15 };
/** Títulos: duração de cada linha e atraso entre linhas, em s. */
const MASCARA = { duracao: 1.05, atraso: 0.11 };
/** História presa: quanto de rolagem cada etapa ocupa, em alturas de tela. */
const ETAPA_TELAS = 0.55;

export interface Opcoes {
  /** Topo da página. Recebe --rolou (px) e --saida (0 a 1) enquanto sai da tela; o CSS do site faz o resto. */
  hero: string;
  /** Títulos revelados por máscara. */
  titulos: string;
  /** Cabeçalho sempre visível: o encaixe desconta o scroll-margin-top de cada seção. */
  descontarCabecalho: boolean;
  aoRolar?: (lenis: Lenis) => void;
}

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
type Limpar = () => void;

/** Filhos diretos do main e o rodapé. Bloco escondido não conta. */
const blocos = () =>
  [...document.querySelectorAll<HTMLElement>("main > *, footer")].filter((b) => b.getBoundingClientRect().height > 0);

/* ---------- 1. inércia ---------- */
function inercia() {
  // No toque, a rolagem continua a do aparelho, que já tem inércia própria e acompanha o dedo.
  const lenis = new Lenis({
    lerp: LERP,
    autoRaf: false,
    anchors: true,
    // modais, gavetas e caixas com rolagem própria ficam com o navegador
    allowNestedScroll: true,
    prevent: (no: HTMLElement) => no.getAttribute?.("role") === "dialog" || no.getAttribute?.("aria-modal") === "true",
  });
  const quadro = (s: number) => lenis.raf(s * 1000);
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add(quadro);
  gsap.ticker.lagSmoothing(0);
  return { lenis, limpar: () => { gsap.ticker.remove(quadro); lenis.destroy(); } };
}

/* ---------- 2. encaixe por seção ---------- */
function encaixe(lenis: Lenis, descontar: boolean): Limpar {
  const fim = new AbortController();
  const ouvir = { passive: true, signal: fim.signal } as const;
  let origem: number | null = null;
  let sentido: 1 | -1 = 1;
  let espera = 0;
  let tocando = false;
  let porToque = false;
  let anterior = window.scrollY;
  let instante = performance.now();
  let velocidade = 0; // px por segundo

  /** Topo e base de cada bloco, medidos na hora: avaliações, perguntas abertas e fontes mudam alturas. */
  const medir = (): Faixa[] =>
    blocos().map((b) => {
      const r = b.getBoundingClientRect();
      const topo = r.top + window.scrollY;
      const margem = descontar ? parseFloat(getComputedStyle(b).scrollMarginTop) || 0 : 0;
      return { topo: Math.max(0, Math.round(topo - margem)), base: topo + r.height };
    });

  const assentar = () => {
    if (origem === null || tocando) return;
    const de = origem;
    origem = null;
    // modal aberto ou alguém digitando: a página não se mexe sozinha
    if (lenis.isStopped || document.activeElement?.matches("input, textarea, select")) return;
    const destino = porToque ? window.scrollY : lenis.targetScroll;
    if (Math.abs(destino - de) < 1) return;
    const alvo = destinoDoEncaixe({ origem: de, destino, sentido }, medir(), window.innerHeight, lenis.limit);
    if (alvo === null) return;
    const falta = alvo - window.scrollY;
    if (Math.abs(falta) < 2) return;
    const duration = limitar(0.6 + (Math.abs(falta) / window.innerHeight) * 0.45, ENCAIXE.min, ENCAIXE.max);
    lenis.scrollTo(alvo, { duration, easing: curvaDeAssentar((velocidade * duration) / falta) });
  };
  const agendar = (ms: number) => {
    window.clearTimeout(espera);
    espera = window.setTimeout(assentar, ms);
  };

  const desligarRoda = lenis.on("virtual-scroll", ({ deltaX, deltaY, event }) => {
    if (!(event instanceof WheelEvent) || event.ctrlKey || Math.abs(deltaX) > Math.abs(deltaY) || !deltaY) return;
    if (origem === null) origem = window.scrollY;
    porToque = false;
    sentido = deltaY > 0 ? 1 : -1;
    agendar(ESPERA_RODA);
  });

  window.addEventListener("touchstart", () => {
    tocando = porToque = true;
    if (origem === null) origem = window.scrollY;
    window.clearTimeout(espera);
  }, ouvir);
  const soltar = (e: TouchEvent) => {
    if (e.touches.length) return;
    tocando = false;
    agendar(ESPERA_TOQUE);
  };
  window.addEventListener("touchend", soltar, ouvir);
  window.addEventListener("touchcancel", soltar, ouvir);

  window.addEventListener("scroll", () => {
    const agora = performance.now();
    const y = window.scrollY;
    const dt = agora - instante;
    if (dt > 4) {
      velocidade = dt > 120 ? 0 : ((y - anterior) / dt) * 1000;
      if (porToque && origem !== null && y !== anterior) sentido = y > anterior ? 1 : -1;
      anterior = y;
      instante = agora;
    }
    // a inércia do toque continua depois que o dedo sai: só assenta quando ela acaba
    if (porToque && !tocando && origem !== null) agendar(ESPERA_TOQUE);
  }, ouvir);

  // teclado, foco e links mandam na posição: cancelam um encaixe pendente
  const cancelar = () => {
    window.clearTimeout(espera);
    origem = null;
  };
  window.addEventListener("keydown", cancelar, { signal: fim.signal });
  window.addEventListener("click", cancelar, { capture: true, signal: fim.signal });
  return () => {
    cancelar();
    desligarRoda();
    fim.abort();
  };
}

/* ---------- 3. títulos revelados por máscara ---------- */
function mascaras(seletor: string): Limpar {
  const revelar = new Map<Element, Limpar>();
  const abertos = new Set<SplitText>();
  const io = new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        revelar.get(e.target)?.();
        revelar.delete(e.target);
      }
    },
    { rootMargin: "0px 0px -22% 0px" },
  );
  for (const titulo of document.querySelectorAll<HTMLElement>(seletor)) {
    // o que já está na tela (ou acima dela) fica como está: esconder de novo piscaria
    const r = titulo.getBoundingClientRect();
    if (!r.height || r.top < window.innerHeight) continue;
    // o bloco em volta entrava com fade: o título passa a entrar só pela máscara
    for (let pai = titulo.parentElement; pai && pai.tagName !== "MAIN"; pai = pai.parentElement) {
      if (pai.style.opacity === "0") pai.setAttribute("data-sem-fade", "");
    }
    let visto = false;
    let tween: gsap.core.Tween | undefined;
    const split = SplitText.create(titulo, {
      type: "lines",
      mask: "lines",
      linesClass: "linha",
      autoSplit: true, // refaz as linhas se a fonte chegar depois ou a largura mudar
      onSplit: (self) => {
        tween = gsap.from(self.lines, {
          yPercent: 135,
          duration: MASCARA.duracao,
          stagger: MASCARA.atraso,
          ease: "expo.out",
          paused: !visto,
          onComplete: () => {
            split.revert();
            abertos.delete(split);
          },
        });
        return tween;
      },
    });
    abertos.add(split);
    revelar.set(titulo, () => {
      visto = true;
      tween?.play();
    });
    io.observe(titulo);
  }
  return () => {
    io.disconnect();
    abertos.forEach((s) => s.revert());
  };
}

/* ---------- 4. foto viva no topo ---------- */
function fotoViva(seletor: string): Limpar {
  const hero = document.querySelector<HTMLElement>(seletor);
  if (!hero) return () => {};
  const aplicar = (p: number) => {
    const rolou = p * hero.offsetHeight;
    hero.toggleAttribute("data-viva", p > 0 && p < 1);
    hero.style.setProperty("--rolou", `${rolou.toFixed(1)}px`);
    hero.style.setProperty("--saida", limitar(rolou / Math.min(hero.offsetHeight, window.innerHeight), 0, 1).toFixed(4));
  };
  const st = ScrollTrigger.create({
    trigger: hero,
    start: "top top",
    end: "bottom top",
    onUpdate: (s) => aplicar(s.progress),
    onRefresh: (s) => aplicar(s.progress),
  });
  return () => {
    st.kill();
    hero.removeAttribute("data-viva");
    hero.style.removeProperty("--rolou");
    hero.style.removeProperty("--saida");
  };
}

/* ---------- 5. história presa na tela ---------- */
/* A seção gruda na tela e a rolagem troca as etapas. O CSS faz ela grudar (position: sticky) e o ScrollTrigger
   dá o progresso: o pin do próprio GSAP troca a seção para position: fixed, e isso conta como salto de layout. */
function historia(raiz: HTMLElement, lenis: Lenis): Limpar {
  const fim = new AbortController();
  const palco = raiz.querySelector<HTMLElement>("[data-historia-palco]");
  const etapas = [...raiz.querySelectorAll<HTMLElement>("[data-etapa]")];
  const total = etapas.length;
  if (!palco || !total) return () => {};
  let guia: ScrollTrigger | null = null;

  const conduzir = (p: number) => {
    const passo = limitar(p * total, 0, total - 0.0001);
    const atual = Math.floor(passo);
    etapas.forEach((e, i) => e.setAttribute("data-etapa", i < atual ? "feita" : i === atual ? "atual" : "depois"));
    raiz.style.setProperty("--anda", limitar((passo - 0.5) / Math.max(1, total - 1), 0, 1).toFixed(4));
  };
  const soltar = () => {
    guia?.kill();
    guia = null;
    raiz.removeAttribute("data-presa");
    etapas.forEach((e) => e.setAttribute("data-etapa", ""));
  };
  const montar = () => {
    soltar();
    const tela = window.innerHeight;
    // primeiro com as etapas lado a lado; se não couber (celular), uma de cada vez no mesmo lugar
    for (const modo of ["lado", "pilha"]) {
      raiz.setAttribute("data-presa", modo);
      if (palco.offsetHeight <= tela + 1) break;
      raiz.removeAttribute("data-presa");
    }
    // não cabe nem assim (celular deitado, zoom): fica a seção comum, com todas as etapas visíveis
    if (!raiz.hasAttribute("data-presa")) return;
    const curso = Math.round(tela * ETAPA_TELAS * total);
    raiz.style.setProperty("--curso", `${curso}px`);
    guia = ScrollTrigger.create({
      trigger: raiz,
      start: "top top",
      end: `+=${curso}`,
      onUpdate: (s) => conduzir(s.progress),
      onRefresh: (s) => conduzir(s.progress),
    });
    conduzir(guia.progress);
  };
  if (posicaoJaFinal()) {
    const y = window.scrollY;
    montar();
    ScrollTrigger.refresh();
    lenis.resize();
    lenis.scrollTo(y, { immediate: true, force: true });
  } else manterLugar(lenis, montar);
  window.addEventListener("pagehide", guardarPosicao, { signal: fim.signal });

  // a barra de endereço do celular muda a altura sem mudar a largura: isso não remonta
  let largura = window.innerWidth;
  let altura = window.innerHeight;
  let espera = 0;
  window.addEventListener("resize", () => {
    if (window.innerWidth === largura && Math.abs(window.innerHeight - altura) < 130) return;
    largura = window.innerWidth;
    altura = window.innerHeight;
    window.clearTimeout(espera);
    espera = window.setTimeout(() => manterLugar(lenis, montar), 200);
  }, { signal: fim.signal });
  void document.fonts?.ready.then(() => { if (!fim.signal.aborted) manterLugar(lenis, montar); });
  return () => {
    fim.abort();
    window.clearTimeout(espera);
    soltar();
  };
}

/* Ao recarregar ou voltar, o navegador devolve a posição de antes, medida com a história já presa. Nesse caso
   a altura dela não pode ser somada de novo. */
const CHAVE = `rolagem:${location.pathname}`;
function guardarPosicao() {
  try { sessionStorage.setItem(CHAVE, String(window.scrollY)); } catch { /* sem armazenamento: só perde o ajuste */ }
}
function posicaoJaFinal() {
  try {
    const [nav] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const y = sessionStorage.getItem(CHAVE);
    return y !== null && nav?.type !== "navigate" && Math.abs(window.scrollY - Number(y)) < 40;
  } catch { return false; }
}

/** Prender a história acrescenta altura à página: quem já está abaixo dela (link com #, voltar,
    recarregar, girar o celular) continua vendo o mesmo trecho. */
function manterLugar(lenis: Lenis, mudar: () => void) {
  const ref = blocos().find((b) => b.getBoundingClientRect().bottom > 1);
  const antes = ref?.getBoundingClientRect().top ?? 0;
  mudar();
  ScrollTrigger.refresh();
  const salto = (ref?.getBoundingClientRect().top ?? 0) - antes;
  if (Math.abs(salto) < 1) return;
  lenis.resize();
  lenis.scrollTo(window.scrollY + salto, { immediate: true, force: true });
}

/** O que muda de altura acima da história move o começo dela; recalcula só com a página parada, porque
    recalcular no meio de um encaixe o interromperia. */
function acompanharAltura(lenis: Lenis): Limpar {
  let espera = 0;
  let altura = document.body.offsetHeight;
  const recalcular = () => {
    if (lenis.isScrolling) espera = window.setTimeout(recalcular, 250);
    else ScrollTrigger.refresh();
  };
  const ro = new ResizeObserver(() => {
    if (Math.abs(document.body.offsetHeight - altura) < 2) return;
    altura = document.body.offsetHeight;
    window.clearTimeout(espera);
    espera = window.setTimeout(recalcular, 250);
  });
  ro.observe(document.body);
  return () => { window.clearTimeout(espera); ro.disconnect(); };
}

/** Liga a inércia, o encaixe e a foto viva. `conteudo()` liga títulos e história quando as seções existirem. */
export function iniciar(opcoes: Opcoes) {
  gsap.registerPlugin(ScrollTrigger, SplitText);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const { lenis, limpar } = inercia();
  if (opcoes.aoRolar) lenis.on("scroll", opcoes.aoRolar);
  const limpezas: Limpar[] = [limpar, fotoViva(opcoes.hero), acompanharAltura(lenis)];
  if (document.querySelector(opcoes.hero)) limpezas.push(encaixe(lenis, opcoes.descontarCabecalho));
  return {
    lenis,
    conteudo() {
      for (const raiz of document.querySelectorAll<HTMLElement>("[data-historia]")) limpezas.push(historia(raiz, lenis));
      limpezas.push(mascaras(opcoes.titulos));
    },
    destruir: () => limpezas.splice(0).reverse().forEach((f) => f()),
  };
}
