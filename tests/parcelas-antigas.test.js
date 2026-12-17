// Parcelas já contratadas (compras de antes do app), com dados fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const Sync = require('../sync.js');

// Fecha dia 25, vence dia 5 do mês seguinte.
const card = (extra) => ({ id: 'A', name: 'Cartão A', close: 25, due: 5, color: 1, ...extra });
const state = (extra) => C.migrate({ v: C.SCHEMA, tx: [], goals: [], rec: [], cats: [], invPaid: {},
  opening: { amount: 5000, date: '2027-01-01' }, cards: [card({ prior: { '2027-02': 300, '2027-03': 300, '2028-01': 150 } })], ...extra }, '2027-01-20');
const compra = (id, date, amount, n) => ({ id, type: 'out', cat: 'out-x', desc: id, date, amount, card: 'A', n: n || 1, status: 'pago' });

test('entra na fatura do mês de vencimento, somando com as compras lançadas', () => {
  const S = state({ tx: [compra('tv', '2027-01-10', 600, 3)] }); // 200 em fev, mar e abr
  const fev = C.invoicesFor(S, '2027-02', '2027-01-20')[0];
  assert.equal(fev.prior, 300); assert.equal(fev.total, 500); assert.equal(fev.items.length, 1);
  assert.equal(C.invoicesFor(S, '2027-04', '2027-01-20')[0].total, 200);
  const jan28 = C.invoicesFor(S, '2028-01', '2027-01-20')[0];
  assert.equal(jan28.total, 150); assert.equal(jan28.items.length, 0); // virada do ano
});

test('não conta no teto de compras novas nem nos gastos do mês', () => {
  const S = state({ tx: [compra('mercado', '2027-01-10', 100)] });
  assert.equal(C.cardSpend(S, '2027-01'), 100);
  assert.equal(C.cardSpend(S, '2027-02'), 0);
  assert.equal(C.monthTotals(S, '2027-02').out, 0);
  assert.equal(C.monthPaid(S, '2027-02').out, 0);
});

test('entra na projeção no vencimento e sai do saldo quando a fatura é paga', () => {
  const S = state();
  const P = C.projection(S, '2027-01-20', { months: 3 });
  const day = d => P.days.find(x => x.date === d).bal;
  assert.equal(day('2027-02-04'), 5000);
  assert.equal(day('2027-02-05'), 4700);
  assert.equal(day('2027-03-05'), 4400);
  assert.equal(C.accountBalance(S, '2027-02-28'), 5000);          // ainda não paga: não sai do saldo em conta
  S.invPaid['A|2027-02'] = '2027-02-05';
  assert.equal(C.accountBalance(S, '2027-02-28'), 4700);          // paga: sai no vencimento
  assert.equal(C.accountBalance(S, '2027-02-04'), 5000);
  const P2 = C.projection(S, '2027-02-10', { months: 2 });
  assert.equal(P2.days[0].bal, 4700);                             // não desconta duas vezes
});

test('menor saldo dos 30 dias da tela inicial enxerga as parcelas antigas', () => {
  const f = C.homeForecast(state(), '2027-01-20', '2027-01');
  assert.equal(f.end, 5000);
  assert.deepEqual(f.low, { bal: 4700, date: '2027-02-05' });
});

test('limpeza: só meses válidos e valores positivos; cartão sem parcelas não muda', () => {
  assert.deepEqual(C.cleanPrior({ '2027-02': '120.5', '2027-13': 10, 'x': 5, '2027-03': 0, '2027-04': -3, '2027-05': 99.999 }), { '2027-02': 120.5, '2027-05': 100 });
  const sem = { id: 'B', name: 'B', close: 3, due: 10, color: 2 };
  const S = C.migrate({ v: C.SCHEMA, tx: [], cards: [sem, card({ prior: { 'lixo': 1 } })] }, '2027-01-20');
  assert.deepEqual(S.cards[0], sem);
  assert.equal(S.cards[1].prior, undefined);
});

test('dados já lançados continuam iguais depois da migração', () => {
  const antigo = { v: C.SCHEMA, tx: [compra('tv', '2027-01-10', 600, 3)], goals: [], rec: [], cats: [], invPaid: { 'A|2027-02': '2027-02-05' },
    cards: [{ id: 'A', name: 'Cartão A', close: 25, due: 5, color: 1 }], opening: { amount: 5000, date: '2027-01-01' } };
  const S = C.migrate(antigo, '2027-01-20');
  assert.deepEqual(S.tx, antigo.tx); assert.deepEqual(S.cards, antigo.cards); assert.deepEqual(S.invPaid, antigo.invPaid);
});

test('sincronização: parcelas de cartões diferentes se juntam; o mesmo cartão em conflito pergunta', () => {
  const B = card(), base = { cards: [B, { ...B, id: 'Z', name: 'Z' }] };
  const local = { cards: [{ ...B, prior: { '2027-02': 300 } }, { ...B, id: 'Z', name: 'Z' }] };
  const remote = { cards: [B, { ...B, id: 'Z', name: 'Z', prior: { '2027-03': 80 } }] };
  const m = Sync.merge3(base, local, remote);
  assert.equal(m.conflicts.length, 0);
  assert.deepEqual(m.merged.cards.map(c => c.prior), [{ '2027-02': 300 }, { '2027-03': 80 }]);
  const m2 = Sync.merge3(base, local, { cards: [{ ...B, prior: { '2027-02': 999 } }, base.cards[1]] });
  assert.equal(m2.conflicts.length, 1); assert.equal(m2.conflicts[0].id, 'A');
});
