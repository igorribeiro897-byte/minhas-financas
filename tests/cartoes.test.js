// Testes de cartões e faturas. Todos os dados são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

let n = 0;
const id = () => 'id' + (++n);
// Cartão A: fecha dia 10, vence dia 17 (vence no mesmo mês do fechamento)
// Cartão B: fecha dia 25, vence dia 5 (vence no mês seguinte ao fechamento)
const A = { id: 'A', name: 'Cartão A', close: 10, due: 17 };
const B = { id: 'B', name: 'Cartão B', close: 25, due: 5 };
const compra = (date, amount, card, extra) => ({ id: id(), type: 'out', cat: 'out-x', desc: 'compra', date, amount, card, n: 1, status: 'pago', ...extra });
const state = (tx, extra) => C.migrate({ v: 3, cards: [A, B], tx, ...extra }, '2026-12-17');

test('fatura: compra antes do fechamento entra no mesmo ciclo; no dia ou depois, no seguinte', () => {
  assert.equal(C.closeYmOf(A, '2026-12-09'), '2026-12');
  assert.equal(C.closeYmOf(A, '2026-12-10'), '2027-01', 'no dia do fechamento já vai para a próxima');
  assert.equal(C.closeYmOf(A, '2026-12-31'), '2027-01');
  assert.equal(C.dueYmOfClose(A, '2026-12'), '2026-12');
  assert.equal(C.dueYmOfClose(B, '2026-12'), '2027-01');
});

test('fatura: datas de fechamento e vencimento, inclusive meses curtos', () => {
  assert.deepEqual(C.invoiceDates(A, '2026-12'), { closeDate: '2026-12-10', dueDate: '2026-12-17' });
  assert.deepEqual(C.invoiceDates(B, '2027-01'), { closeDate: '2026-12-25', dueDate: '2027-01-05' });
  const fim = { id: 'F', close: 31, due: 8 };
  assert.deepEqual(C.invoiceDates(fim, '2027-03'), { closeDate: '2027-02-28', dueDate: '2027-03-08' });
  assert.equal(C.closeYmOf(fim, '2027-02-28'), '2027-03', 'fechamento ajustado para 28/02');
});

test('fatura: total por cartão e mês de vencimento', () => {
  const S = state([compra('2026-11-12', 100, 'A'), compra('2026-12-09', 50.5, 'A'), compra('2026-12-26', 80, 'B'), compra('2026-12-20', 30, 'B')]);
  const dez = C.invoicesFor(S, '2026-12', '2026-12-17');
  assert.equal(dez.find(f => f.card.id === 'A').total, 150.5);
  assert.equal(dez.find(f => f.card.id === 'B').total, 0);
  const jan = C.invoicesFor(S, '2027-01', '2026-12-17');
  assert.equal(jan.find(f => f.card.id === 'B').total, 30, 'compra de 20/12 no cartão B vence em 05/01');
  const fev = C.invoicesFor(S, '2027-02', '2026-12-17');
  assert.equal(fev.find(f => f.card.id === 'B').total, 80, 'compra de 26/12 (depois do fechamento) vence em 05/02');
});

test('parcelas: divisão em centavos, sobra na primeira', () => {
  assert.deepEqual(C.splitInstallments(100, 3), [33.34, 33.33, 33.33]);
  assert.deepEqual(C.splitInstallments(99.99, 1), [99.99]);
  assert.equal(C.splitInstallments(1234.57, 7).reduce((a, b) => a + b, 0).toFixed(2), '1234.57');
});

test('parcelas caem nas faturas seguintes, atravessando a virada de ano', () => {
  const S = state([compra('2026-11-20', 300, 'B', { n: 4, desc: 'Sofá' })]);
  const its = C.cardItems(S);
  assert.deepEqual(its.map(i => [i.dueYm, i.k, i.amount]), [
    ['2026-12', 1, 75], ['2027-01', 2, 75], ['2027-02', 3, 75], ['2027-03', 4, 75]
  ]);
});

test('parcela em compra de dezembro após o fechamento começa em fevereiro do ano seguinte', () => {
  const S = state([compra('2026-12-28', 200, 'B', { n: 2 })]);
  assert.deepEqual(C.cardItems(S).map(i => i.dueYm), ['2027-02', '2027-03']);
});

test('compra no cartão conta na categoria pela data da compra e não sai do saldo antes da fatura', () => {
  const S = state([
    { id: 's', type: 'in', cat: 'in-x', date: '2026-12-01', amount: 1000, status: 'pago' },
    compra('2026-12-05', 300, 'A', { n: 3 })
  ], { opening: { amount: 0, date: '2026-12-01' } });
  // categoria/mês: valor cheio em dezembro (data da compra), nada nos meses das parcelas
  assert.equal(C.monthTotals(S, '2026-12').out, 300);
  assert.equal(C.monthTotals(S, '2027-01').out, 0);
  // saldo: a compra não sai na data da compra
  assert.equal(C.accountBalance(S, '2026-12-31'), 1000);
  // fatura de dezembro (vence 17/12) marcada como paga: sai só a parcela 1
  S.invPaid[C.invKey('A', '2026-12')] = '2026-12-17';
  assert.equal(C.accountBalance(S, '2026-12-16'), 1000, 'antes do vencimento ainda não saiu');
  assert.equal(C.accountBalance(S, '2026-12-17'), 900);
  // parcela 2 só sai quando a fatura de janeiro for paga
  assert.equal(C.accountBalance(S, '2027-01-31'), 900);
  S.invPaid[C.invKey('A', '2027-01')] = '2027-01-15';
  assert.equal(C.accountBalance(S, '2027-01-31'), 800);
  // nunca conta as duas coisas: total que saiu = soma das faturas pagas
  assert.equal(C.monthTotals(S, '2027-01').out, 0);
});

test('situação da fatura: aberta, fechada, vencida e paga', () => {
  const S = state([compra('2026-12-01', 10, 'A')]);
  const st = today => C.invoicesFor(S, '2026-12', today)[0].state;
  assert.equal(st('2026-12-09'), 'aberta');
  assert.equal(st('2026-12-10'), 'fechada');
  assert.equal(st('2026-12-18'), 'vencida');
  S.invPaid['A|2026-12'] = '2026-12-17';
  assert.equal(st('2026-12-18'), 'paga');
});

test('teto mensal: soma compras novas de todos os cartões pela data da compra', () => {
  const S = state([compra('2026-12-02', 100, 'A', { n: 10 }), compra('2026-12-30', 50, 'B'), compra('2027-01-01', 70, 'A'),
    { id: 'z', type: 'out', cat: 'out-x', date: '2026-12-03', amount: 999, status: 'pago' }]);
  assert.equal(C.cardSpend(S, '2026-12'), 150);
  assert.equal(C.cardSpend(S, '2027-01'), 70);
});

test('cartão excluído: compras voltam a contar como despesa normal no saldo', () => {
  const S = state([compra('2026-12-05', 40, 'X')], { opening: { amount: 100, date: '2026-12-01' } });
  assert.equal(C.accountBalance(S, '2026-12-31'), 60);
  assert.deepEqual(C.cardItems(S), []);
});

test('migração v2 → v3 cria cartões vazios sem mexer nos lançamentos', () => {
  const v2 = { v: 2, tx: [{ id: 'a', type: 'out', cat: 'out-x', date: '2026-12-01', amount: 5, status: 'previsto' }], opening: { amount: 10, date: '' } };
  const v3 = C.migrate(v2, '2026-12-17');
  assert.equal(v3.v, C.SCHEMA);
  assert.deepEqual(v3.cards, []); assert.deepEqual(v3.invPaid, {}); assert.equal(v3.cardCap, 0);
  assert.equal(v3.tx[0].status, 'previsto');
});

test('recorrente no cartão gera compras no cartão', () => {
  const S = state([], { rec: [{ id: 'r', type: 'out', cat: 'out-x', desc: 'Assinatura', amount: 39.9, day: 3, start: '2026-11', n: 0, end: '', done: [], card: 'A' }] });
  C.genRecurring(S, '2026-12-17', { id });
  assert.deepEqual(C.cardItems(S).map(i => i.dueYm), ['2026-11', '2026-12'].map(m => C.dueYmOfClose(A, C.closeYmOf(A, m + '-03'))));
});
