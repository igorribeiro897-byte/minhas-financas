// Testes de estorno na fatura. Todos os dados são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const A = { id: 'A', name: 'Cartão A', close: 10, due: 17 };
const t = (type, date, amount, card) => ({ id: type + date + amount, type, cat: 'x', desc: '', date, amount, status: 'pago', ...(card ? { card, n: 1 } : {}) });
const HOJE = '2026-12-29';
const st = tx => C.migrate({ v: 4, cards: [A], opening: { amount: 1000, date: '2026-12-01' }, tx }, HOJE);
const fat = (S, ym) => C.invoicesFor(S, ym, HOJE)[0];

test('estorno abate da fatura', () => {
  assert.equal(fat(st([t('out', '2026-12-20', 300, 'A'), t('in', '2026-12-26', 100, 'A')]), '2027-01').total, 200);
});
test('estorno não é receita, não entra na conta e não muda o teto', () => {
  const S = st([t('out', '2026-12-20', 300, 'A'), t('in', '2026-12-26', 100, 'A'), t('in', '2026-12-26', 50)]);
  assert.equal(C.monthTotals(S, '2026-12').inc, 50);
  assert.equal(C.monthPaid(S, '2026-12').inc, 50);
  assert.equal(C.accountBalance(S, HOJE), 1050);
  assert.equal(C.cardSpend(S, '2026-12'), 300);
});
test('crédito maior que a fatura passa para a próxima', () => {
  const S = st([t('out', '2026-12-20', 100, 'A'), t('in', '2026-12-26', 250, 'A'), t('out', '2027-01-20', 400, 'A')]);
  assert.equal(fat(S, '2027-01').total, 0);
  assert.equal(fat(S, '2027-02').total, 250);
  assert.equal(fat(S, '2027-02').carry, -150);
});
test('projeção usa a fatura já com o estorno', () => {
  const P = C.projection(st([t('out', '2026-12-20', 300, 'A'), t('in', '2026-12-26', 100, 'A')]), HOJE);
  assert.equal(P.days.find(d => d.date === '2027-01-17').bal, 800);
});
