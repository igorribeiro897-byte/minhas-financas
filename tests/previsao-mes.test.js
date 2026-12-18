// Previsão dos meses futuros na tela inicial (dados fictícios).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const HOJE = '2026-12-18';
const card = { id: 'K', name: 'Cartão K', close: 10, due: 17, prior: { '2027-02': 300 } };
const base = () => C.migrate({ v: C.SCHEMA, cards: [card], opening: { amount: 1000, date: '2026-12-01' },
  tx: [
    { id: 'p', type: 'in', cat: 'in-x', amount: 5000, date: '2027-02-10', status: 'previsto' },
    { id: 'l', type: 'out', cat: 'out-casa', amount: 100, date: '2027-02-11', status: 'previsto' },
    { id: 'c', type: 'out', cat: 'out-lazer', amount: 400, date: '2027-01-20', status: 'pago', card: 'K', n: 1 } // fatura de fevereiro
  ],
  rec: [
    { id: 'alu', type: 'out', cat: 'out-casa', amount: 1500, day: 3, start: '2027-01', n: 0, end: '', done: ['2027-01'] },
    { id: 'cur', type: 'out', cat: 'out-edu', amount: 200, day: 5, start: '2026-12', n: 3, end: '2027-02', done: ['2026-12'] },
    { id: 'aca', type: 'out', cat: 'out-saude', amount: 50, day: 18, start: '2026-12', n: 0, end: '', done: ['2026-12'], card: 'K' }
  ] }, HOJE);

test('mês futuro soma recorrentes não lançados e as faturas que vencem nele, sem contar o cartão em dobro', () => {
  const f = C.monthForecast(base(), HOJE, '2027-02');
  assert.equal(f.inc, 5000);
  assert.deepEqual(f.cats, { 'out-casa': 1600, 'out-edu': 200 });
  assert.equal(f.cash, 1800);
  assert.equal(f.invoices, 750); // 300 de parcelas antigas + 400 da compra + 50 do recorrente de 18/01
  assert.equal(f.out, 2550);
  assert.equal(f.bal, 2450);
});

test('a sobra prevista é igual à variação do saldo na projeção', () => {
  const S = base(), M = C.projection(S, HOJE).months;
  for (let i = 1; i < M.length; i++)
    assert.equal(C.monthForecast(S, HOJE, M[i].ym).bal, C.round2(M[i].end - M[i - 1].end), M[i].ym);
});

test('mês já lançado (done) não entra de novo e parcela encerrada sai da previsão', () => {
  const S = base();
  assert.equal(C.monthForecast(S, HOJE, '2027-01').cats['out-casa'], undefined); // janeiro está em done
  assert.equal(C.monthForecast(S, HOJE, '2027-03').cats['out-edu'], undefined);  // curso acabou em fevereiro
});

test('a previsão não altera os dados e não existe para meses passados', () => {
  const S = base(), antes = JSON.stringify(S);
  C.monthForecast(S, HOJE, '2027-06'); C.withPlanned(S, HOJE, '2027-06');
  assert.equal(JSON.stringify(S), antes);
  assert.equal(C.monthForecast(S, HOJE, '2026-11'), null);
});
