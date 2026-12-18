// Reserva do teto de compras no cartão dentro da previsão (dados fictícios).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const HOJE = '2026-12-18';
const mk = (tx = [], extra = {}) => C.migrate({ v: C.SCHEMA, cardCap: 3100, opening: { amount: 50000, date: '2026-12-01' },
  cards: [{ id: 'K', name: 'K', close: 2, due: 17, cap: true }, { id: 'O', name: 'O', close: 10, due: 17 }], tx, ...extra }, HOJE);
const buy = (amount, date, card = 'K', n = 1) => ({ id: 'b' + date + amount, type: 'out', cat: 'x', amount, date, status: 'pago', card, n });
const inv = (S, ym) => C.monthForecast(S, HOJE, ym).invoices;

test('reserva o teto inteiro de cada mês, dividido pelo fechamento', () => {
  const S = mk();
  assert.equal(inv(S, '2027-01'), 3200);  // dezembro inteiro (3.100) + 1 dia de janeiro (100)
  assert.equal(inv(S, '2027-02'), C.round2(3000 + 3100 / 28));
  assert.equal(C.monthForecast(S, HOJE, '2027-01').reserve, 3200);
});
test('compra lançada troca de lugar com a reserva, sem contar em dobro', () => {
  assert.equal(inv(mk([buy(500, '2026-12-18')]), '2027-01'), 3200);
  assert.equal(inv(mk([buy(500, '2026-12-20')]), '2027-01'), 3200);
});
test('teto estourado ou gasto em outro cartão não gera reserva', () => {
  assert.equal(inv(mk([buy(4000, '2026-12-18')]), '2027-01'), 4100); // 4.000 + 100 de janeiro
  assert.equal(inv(mk([buy(3100, '2026-12-11', 'O')]), '2027-01'), 3200);
});
test('recorrente no cartão sai de dentro do teto', () => {
  const S = mk([], { rec: [{ id: 'a', type: 'out', cat: 'x', amount: 100, day: 20, start: '2026-12', n: 0, end: '', done: [] }].map(r => ({ ...r, card: 'K' })) });
  assert.equal(inv(S, '2027-01'), C.round2(3100 + 3000 / 31));
});
test('sem cartão escolhido ou sem teto, nada muda; a sobra bate com a projeção', () => {
  const S = mk(); delete S.cards[0].cap; assert.equal(inv(S, '2027-02'), 0);
  const Z = mk([], { cardCap: 0 }); assert.equal(inv(Z, '2027-02'), 0);
  const T = mk(), M = C.projection(T, HOJE).months;
  for (let i = 1; i < M.length; i++) assert.equal(C.monthForecast(T, HOJE, M[i].ym).bal, C.round2(M[i].end - M[i - 1].end), M[i].ym);
});
test('não altera os dados nem as compras contadas no teto', () => {
  const S = mk([buy(500, '2026-12-18')]), a = JSON.stringify(S);
  C.projection(S, HOJE); assert.equal(JSON.stringify(S), a); assert.equal(C.cardSpend(S, '2026-12'), 500);
  assert.equal(C.migrate(S, HOJE).cards[0].cap, true);
});
test('fatura marcada como paga não recebe reserva', () => {
  const S = mk([], { invPaid: { 'K|2027-01': '2026-12-18' } });
  assert.equal(inv(S, '2027-01'), 0);
});
