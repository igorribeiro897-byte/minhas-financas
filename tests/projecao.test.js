// Testes da projeção de saldo. Todos os dados são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const card = { id: 'K', name: 'Cartão K', close: 25, due: 5 };
function base(extra) {
  return C.migrate({ v: 3, cards: [card], opening: { amount: 1000, date: '2026-12-01' }, tx: [], rec: [], ...extra }, '2026-12-17');
}
const day = (P, date) => P.days.find(d => d.date === date).bal;
const month = (P, ym) => P.months.find(m => m.ym === ym);

test('projeção cobre 12 meses a partir de hoje, atravessando a virada de ano', () => {
  const P = C.projection(base(), '2026-12-17');
  assert.equal(P.days[0].date, '2026-12-17');
  assert.equal(P.days.at(-1).date, '2027-11-30');
  assert.deepEqual(P.months.map(m => m.ym), ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11']);
  assert.ok(P.days.every(d => d.bal === 1000), 'sem movimentos o saldo fica igual');
});

test('previstos e recorrentes entram na data certa; atrasado conta hoje', () => {
  const S = base({
    tx: [
      { id: 'a', type: 'out', cat: 'x', amount: 300, date: '2026-12-20', status: 'previsto' },
      { id: 'b', type: 'out', cat: 'x', amount: 50, date: '2026-12-10', status: 'previsto' }, // atrasado
      { id: 'c', type: 'in', cat: 'x', amount: 200, date: '2026-12-05', status: 'pago' }        // já no saldo
    ],
    rec: [{ id: 'sal', type: 'in', cat: 'x', amount: 2000, day: 5, start: '2026-12', n: 0, end: '', done: ['2026-12'] }]
  });
  const P = C.projection(S, '2026-12-17');
  assert.equal(day(P, '2026-12-17'), 1150, '1000 + 200 pago − 50 atrasado');
  assert.equal(day(P, '2026-12-20'), 850);
  assert.equal(day(P, '2027-01-05'), 2850, 'salário de janeiro');
  assert.equal(day(P, '2027-02-05'), 4850);
});

test('fatura do cartão sai no vencimento, com parcelas futuras, sem contar a compra', () => {
  const S = base({ tx: [{ id: 'p', type: 'out', cat: 'x', amount: 900, date: '2026-12-10', status: 'pago', card: 'K', n: 3 }] });
  const P = C.projection(S, '2026-12-17');
  assert.equal(day(P, '2026-12-17'), 1000, 'compra no cartão não sai do saldo');
  assert.equal(day(P, '2027-01-04'), 1000);
  assert.equal(day(P, '2027-01-05'), 700);
  assert.equal(day(P, '2027-02-05'), 400);
  assert.equal(day(P, '2027-03-05'), 100);
  assert.equal(day(P, '2027-04-05'), 100);
});

test('fatura já paga e vencida não sai de novo; paga com vencimento futuro sai no vencimento', () => {
  const S = base({ tx: [{ id: 'p', type: 'out', cat: 'x', amount: 100, date: '2026-11-20', status: 'pago', card: 'K', n: 1 },
                        { id: 'q', type: 'out', cat: 'x', amount: 40, date: '2026-12-01', status: 'pago', card: 'K', n: 1 }] });
  S.invPaid['K|2026-12'] = '2026-12-05'; // vence 05/12, compra de 20/11
  S.invPaid['K|2027-01'] = '2026-12-16'; // paga adiantado, vence 05/01
  const P = C.projection(S, '2026-12-17');
  assert.equal(day(P, '2026-12-17'), 900, 'fatura de dezembro já saiu do saldo');
  assert.equal(day(P, '2027-01-05'), 860);
});

test('assinatura recorrente no cartão entra nas faturas futuras', () => {
  const S = base({ rec: [{ id: 'st', type: 'out', cat: 'x', amount: 30, day: 1, start: '2027-01', n: 0, end: '', done: [], card: 'K' }] });
  const P = C.projection(S, '2026-12-17');
  assert.equal(day(P, '2027-01-31'), 1000, 'compra de 01/01 só sai na fatura de 05/02');
  assert.equal(day(P, '2027-02-05'), 970);
});

test('menor saldo do mês, o dia em que ocorre e alerta abaixo do mínimo', () => {
  const S = base({
    tx: [{ id: 'a', type: 'out', cat: 'x', amount: 1500, date: '2027-03-10', status: 'previsto' }],
    rec: [{ id: 'sal', type: 'in', cat: 'x', amount: 600, day: 20, start: '2027-03', n: 1, end: '2027-03', done: [] }]
  });
  const P = C.projection(S, '2026-12-17', { min: 0 });
  const mar = month(P, '2027-03');
  assert.equal(mar.min, -500); assert.equal(mar.minDate, '2027-03-10'); assert.equal(mar.end, 100);
  assert.equal(mar.below, true);
  assert.equal(month(P, '2027-02').below, false);
  assert.equal(month(P, '2027-04').min, 100);
  const semMin = C.projection(S, '2026-12-17');
  assert.ok(semMin.months.every(m => m.below === false), 'sem mínimo definido não há alerta');
});

test('mês atual considera só os dias a partir de hoje', () => {
  const S = base({ tx: [{ id: 'a', type: 'out', cat: 'x', amount: 999, date: '2026-12-02', status: 'pago' }] });
  const P = C.projection(S, '2026-12-17');
  assert.equal(month(P, '2026-12').minDate, '2026-12-17');
  assert.equal(month(P, '2026-12').min, 1);
});

test('mínimo é preservado na migração', () => {
  assert.equal(C.migrate({ v: 3, tx: [], minBalance: 250 }, '2026-12-17').minBalance, 250);
  assert.equal(C.migrate({ v: 3, tx: [] }, '2026-12-17').minBalance, null);
});
