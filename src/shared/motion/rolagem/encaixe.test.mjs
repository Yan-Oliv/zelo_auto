// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-motion-snap-test-001
import assert from 'node:assert/strict';
import test from 'node:test';
import { curvaDeAssentar, destinoDoEncaixe } from './encaixe.ts';

// hero (1 tela), números (1 tela), serviços (2 telas), trabalhos (1 tela), rodapé (meia tela)
const T = 1000;
const faixas = [[0, 1000], [1000, 2000], [2000, 4000], [4000, 5000], [5000, 5500]].map(([topo, base]) => ({ topo, base }));
const MAX = 4500;
const ir = (origem, destino) =>
  destinoDoEncaixe({ origem, destino, sentido: destino >= origem ? 1 : -1 }, faixas, T, MAX);

test('descer um pouco da hero completa a ida para a próxima seção', () => {
  assert.equal(ir(0, 100), 1000);
  assert.equal(ir(0, 600), 1000);
});
test('subir um pouco volta para a seção anterior', () => {
  assert.equal(ir(1000, 900), 0);
  assert.equal(ir(4000, 3900), 3000);
});
test('toque mínimo não troca de seção', () => {
  assert.equal(ir(0, 10), 0);
  assert.equal(ir(1000, 990), 1000);
});
test('seção mais alta que a tela rola livre', () => {
  assert.equal(ir(2000, 2300), null);
  assert.equal(ir(2900, 2500), null);
});
test('passar pouco da borda assenta nela; da borda, segue em frente', () => {
  assert.equal(ir(2500, 3120), 3000);
  assert.equal(ir(3000, 3100), 4000);
  assert.equal(ir(2500, 3400), 4000);
});
test('rolagem forte atravessa seções sem ficar presa', () => {
  assert.equal(ir(0, 2400), null);
  assert.equal(ir(0, 3500), 4000);
  assert.equal(ir(4000, 1500), 1000);
});
test('o fim da página é um repouso, mesmo com rodapé baixo', () => {
  assert.equal(ir(4000, 4500), null);
  assert.equal(ir(4000, 4200), 4500);
  assert.equal(ir(4500, 4400), 4000);
});
test('a curva vai de 0 a 1 sem passar do ponto nem voltar', () => {
  for (const v of [0, 1, 3, 9]) {
    const f = curvaDeAssentar(v);
    assert.equal(f(0), 0);
    assert.equal(f(1), 1);
    for (let t = 0.01; t <= 1; t += 0.01) assert.ok(f(t) >= f(t - 0.01) - 1e-9 && f(t) <= 1 + 1e-9);
  }
});
