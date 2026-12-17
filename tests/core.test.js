// Testes da lógica do app. Rode com: npm test (ou node --test)
// Todos os dados aqui são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

let n = 0;
const id = () => 'id' + (++n);
const tx = (date, type, amount, extra) => ({ id: id(), date, type, amount, cat: type + '-x', desc: 'teste', ...extra });

test('datas: virada de ano em addYm e diffYm', () => {
  assert.equal(C.addYm('2026-12', 1), '2027-01');
  assert.equal(C.addYm('2027-01', -1), '2026-12');
  assert.equal(C.addYm('2026-11', 14), '2028-01');
  assert.equal(C.diffYm('2026-11', '2027-02'), 3);
  assert.equal(C.endOfMonth('2026-12'), '2026-12-31');
  assert.equal(C.endOfMonth('2028-02'), '2028-02-29');
});

test('valores em reais: formatos brasileiros', () => {
  assert.equal(C.parseMoney('1.234,56'), 1234.56);
  assert.equal(C.parseMoney('R$ 49,9'), 49.9);
  assert.equal(C.parseMoney('100.5'), 100.5);
  assert.ok(Number.isNaN(C.parseMoney('')));
});

test('migração v1 → v2: status pelo dia, saldo inicial vazio e sem alterar o original', () => {
  const v1 = { v: 1, tx: [tx('2026-12-10', 'out', 50), tx('2026-12-20', 'in', 100), { date: 'ruim', amount: 1 }], goals: [], cats: [{ id: 'out-x' }],
    rec: [{ id: 'r1', start: '2026-10', amount: 10, day: 5 }] };
  const before = JSON.stringify(v1);
  const v2 = C.migrate(v1, '2026-12-17');
  assert.equal(JSON.stringify(v1), before, 'objeto antigo não pode mudar');
  assert.equal(v2.v, C.SCHEMA);
  assert.equal(v2.tx.length, 2, 'lançamento inválido é descartado');
  assert.equal(v2.tx[0].status, 'pago');
  assert.equal(v2.tx[1].status, 'previsto');
  assert.deepEqual(v2.opening, { amount: 0, date: '' });
  assert.deepEqual(v2.rec[0].done, []);
});

test('migração de dados já no formato novo não muda nada', () => {
  const v2 = C.migrate({ v: 2, tx: [tx('2026-12-30', 'out', 5, { status: 'pago' })], opening: { amount: -300, date: '2026-01-01' } }, '2026-12-01');
  assert.equal(v2.tx[0].status, 'pago', 'status escolhido é mantido mesmo com data futura');
  assert.deepEqual(C.migrate(v2, '2027-05-05'), v2);
});

test('saldo em conta: parte do saldo inicial e soma só pagos a partir da data', () => {
  const S = C.migrate({ v: 2, opening: { amount: 1000, date: '2026-11-01' }, tx: [
    tx('2026-10-31', 'out', 999, { status: 'pago' }),      // antes do saldo inicial: ignorado
    tx('2026-11-01', 'in', 500, { status: 'pago' }),
    tx('2026-11-15', 'out', 200, { status: 'pago' }),
    tx('2026-11-20', 'out', 300, { status: 'previsto' }),  // ainda não pago: ignorado
    tx('2026-12-05', 'out', 100, { status: 'pago' })
  ] }, '2026-12-17');
  assert.equal(C.accountBalance(S, '2026-11-30'), 1300);
  assert.equal(C.accountBalance(S, '2026-12-31'), 1200);
  assert.equal(C.accountBalance(S, '2026-10-31'), null, 'antes da data do saldo inicial não há saldo');
});

test('saldo sem data de saldo inicial usa todos os pagos', () => {
  const S = C.migrate({ v: 2, tx: [tx('2020-01-01', 'in', 10, { status: 'pago' }), tx('2026-01-01', 'out', 3, { status: 'pago' })] }, '2026-12-17');
  assert.equal(C.accountBalance(S, '2026-12-31'), 7);
});

test('totais do mês contam pagos e previstos, e separam o que falta pagar', () => {
  const S = { tx: [tx('2026-12-01', 'in', 1000, { status: 'pago' }), tx('2026-12-20', 'out', 300, { status: 'previsto' }),
    tx('2026-12-05', 'out', 100.1, { status: 'pago' }), tx('2027-01-01', 'out', 50, { status: 'previsto' })] };
  const T = C.monthTotals(S, '2026-12');
  assert.equal(T.inc, 1000); assert.equal(T.out, 400.1); assert.equal(T.bal, 599.9);
  assert.equal(T.pendOut, 300); assert.equal(T.pendCount, 1);
});

test('status padrão: data até hoje é pago, depois é previsto', () => {
  assert.equal(C.defaultStatus('2026-12-17', '2026-12-17'), 'pago');
  assert.equal(C.defaultStatus('2026-12-18', '2026-12-17'), 'previsto');
});

test('dia do recorrente se ajusta ao fim de meses curtos', () => {
  const r = { day: 31 };
  assert.equal(C.recDate(r, '2027-02'), '2027-02-28');
  assert.equal(C.recDate(r, '2028-02'), '2028-02-29');
  assert.equal(C.recDate(r, '2026-04'), '2026-04-30');
  assert.equal(C.recDate(r, '2026-12'), '2026-12-31');
});

test('parcelas atravessam a virada de ano com numeração e fim corretos', () => {
  const r = { id: 'p', type: 'out', cat: 'out-x', desc: 'Geladeira', amount: 250, day: 15, start: '2026-11', n: 4, end: C.recEnd('2026-11', 4), done: [] };
  assert.equal(r.end, '2027-02');
  const S = { tx: [], rec: [r] };
  const made = C.genRecurring(S, '2027-01-20', { id });
  assert.deepEqual(made.map(t => t.date), ['2026-11-15', '2026-12-15', '2027-01-15']);
  assert.deepEqual(made.map(t => t.desc), ['Geladeira (1/4)', 'Geladeira (2/4)', 'Geladeira (3/4)']);
  assert.ok(made.every(t => t.status === 'pago' && t.rec === 'p'));
  // fevereiro ainda não venceu: aparece como previsto do mês
  assert.deepEqual(C.pendingFor(S, '2027-02').map(p => p.date), ['2027-02-15']);
  // rodar de novo no mesmo dia não duplica
  assert.equal(C.genRecurring(S, '2027-01-20', { id }).length, 0);
  // depois do fim, nada mais é lançado
  C.genRecurring(S, '2027-06-30', { id });
  assert.equal(S.tx.length, 4);
  assert.equal(S.tx[3].desc, 'Geladeira (4/4)');
  assert.deepEqual(C.pendingFor(S, '2027-03'), []);
});

test('recorrente sem fim continua após dezembro e respeita meses já lançados', () => {
  const r = { id: 'a', type: 'in', cat: 'in-x', desc: 'Salário', amount: 5000, day: 5, start: '2026-12', n: 0, end: '', done: ['2026-12'] };
  const S = { tx: [], rec: [r] };
  const made = C.genRecurring(S, '2027-03-04', { id });
  assert.deepEqual(made.map(t => t.date), ['2027-01-05', '2027-02-05']);
});
