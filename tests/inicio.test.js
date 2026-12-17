// Tela inicial: saldo previsto no fim do mês, menor saldo dos próximos 30 dias e % gasto só com pagos (dados fictícios).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const card = { id: 'A', name: 'Cartão A', close: 25, due: 5 }; // fecha dia 25, vence dia 5 do mês seguinte
const base = extra => C.migrate({ v: C.SCHEMA, tx: [], goals: [], rec: [], cats: [], cards: [card], invPaid: {},
  opening: { amount: 1000, date: '2027-01-01' }, ...extra }, '2027-01-20');
const t = (id, date, type, amount, extra) => ({ id, date, type, amount, cat: type + '-x', desc: id, status: 'pago', ...extra });

test('fim do mês inclui receita prevista; menor saldo de 30 dias pega a fatura do mês seguinte', () => {
  const S = base({ tx: [
    t('compra', '2027-01-10', 'out', 800, { card: 'A', n: 1 }),          // cai na fatura que vence 05/02
    t('plantao', '2027-01-28', 'in', 500, { status: 'previsto' })        // ainda não recebido
  ] });
  const f = C.homeForecast(S, '2027-01-20', '2027-01');
  assert.equal(f.end, 1500);                                  // 1000 + 500 previstos; a fatura só vence em fevereiro
  assert.deepEqual(f.low, { bal: 700, date: '2027-02-05' });  // 1500 − 800 da fatura
  assert.equal(f.span, 30);
});

test('menor saldo de 30 dias atravessa a virada do ano', () => {
  const S = base({ opening: { amount: 2000, date: '2026-12-01' },
    tx: [t('compra', '2026-12-26', 'out', 900, { card: 'A', n: 1 })] }); // fecha 25/01, vence 05/02: fora dos 30 dias
  const S2 = base({ opening: { amount: 2000, date: '2026-12-01' },
    tx: [t('compra', '2026-12-20', 'out', 900, { card: 'A', n: 1 })] }); // fecha 25/12, vence 05/01
  assert.deepEqual(C.homeForecast(S, '2026-12-15', '2026-12').low, { bal: 2000, date: '2026-12-15' });
  assert.deepEqual(C.homeForecast(S2, '2026-12-15', '2026-12').low, { bal: 1100, date: '2027-01-05' });
});

test('saldo abaixo do mínimo é marcado; meses passados não têm previsão', () => {
  const S = base({ tx: [t('aluguel', '2027-01-30', 'out', 1200, { status: 'previsto' })] });
  const f = C.homeForecast(S, '2027-01-20', '2027-01', { min: 0 });
  assert.equal(f.end, -200); assert.equal(f.below, true);
  assert.equal(C.homeForecast(S, '2027-01-20', '2026-12'), null);
  assert.equal(C.homeForecast(S, '2027-01-20', '2028-01'), null);
  const fut = C.homeForecast(S, '2027-01-20', '2027-03');
  assert.equal(fut.span, 0); assert.equal(fut.low.date.slice(0, 7), '2027-03');
});

test('% gasto considera só o que já foi pago e recebido', () => {
  const S = base({ tx: [
    t('salario', '2027-01-05', 'in', 4000),
    t('plantao', '2027-01-28', 'in', 3000, { status: 'previsto' }),
    t('mercado', '2027-01-08', 'out', 1000),
    t('luz', '2027-01-27', 'out', 500, { status: 'previsto' }),
    t('outro-mes', '2027-02-01', 'out', 999)
  ] });
  assert.deepEqual(C.monthPaid(S, '2027-01'), { inc: 4000, out: 1000 });
  assert.equal(C.monthTotals(S, '2027-01').inc, 7000); // o total do mês continua contando os previstos
});
