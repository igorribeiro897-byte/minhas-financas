// Imposto das NFs de plantão. Todos os dados são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const Sync = require('../sync.js');

let n = 0;
const id = () => 'x' + (++n);
const NF = { id: 'hn', name: 'Hospital Nota', value: 1333, payDay: 10, delay: 1, nf: true };
const SEM = { id: 'hs', name: 'Clínica Sem Nota', value: 1000, payDay: 5, delay: 0 };
const NAO = { id: 'hx', name: 'Posto Não', value: 800, payDay: 5, delay: 0, nf: false };
const sh = (hosp, date, value, extra) => ({ id: id(), hosp, date, value, ...extra });
const TAX = { on: true, pct: 15, day: 20, delay: 2, cat: 'out-impostos', from: '2027-01' };
const state = (shifts, extra) => C.migrate({ v: 4, hospitals: [NF, SEM, NAO], shifts, tx: [], tax: TAX, ...extra }, '2026-12-22');
const imp = S => S.tx.filter(t => t.id.startsWith('imp-')).sort((a, b) => a.id.localeCompare(b.id));
const run = S => { C.syncShifts(S, { cat: 'in-plantoes' }); return C.syncTaxes(S); };
// 8 plantões de fev/27 somando 10.664 no hospital com NF
const fev = () => [1333, 1333, 1333, 1333, 1333, 1333, 1333, 1333].map((v, i) => sh('hn', `2027-02-${String(i * 3 + 1).padStart(2, '0')}`, v));

test('exemplo: plantões de fev/27 com NF somando 10.664 → 1.599,60 em 20/04/2027', () => {
  const S = state(fev());
  assert.equal(run(S), 1);
  assert.deepEqual(imp(S).map(t => ({ ...t })), [{ id: 'imp-2027-04', at: 0, type: 'out', cat: 'out-impostos', amount: 1599.6,
    date: '2027-04-20', desc: 'Impostos (15% das NFs de fev/27)', status: 'previsto', tax: '2027-02' }]);
});

test('só hospitais com nf: true entram na base (sem campo ou false ficam de fora)', () => {
  const S = state([sh('hn', '2027-03-02', 1000), sh('hs', '2027-03-03', 5000), sh('hx', '2027-03-04', 7000), sh('hn', '2027-03-20', 1000)]);
  run(S);
  assert.deepEqual(imp(S).map(t => [t.id, t.amount, t.tax]), [['imp-2027-05', 300, '2027-03']]);
});

test('virada de ano: nov/26 vence em jan/27 e dez/26 em fev/27; percentual e dia reais na descrição', () => {
  const S = state([sh('hn', '2026-11-30', 2000), sh('hn', '2026-12-31', 1000)], { tax: { ...TAX, pct: 12.5, day: 31 } });
  run(S);
  assert.deepEqual(imp(S).map(t => [t.id, t.date, t.amount, t.desc]), [
    ['imp-2027-01', '2027-01-31', 250, 'Impostos (12,5% das NFs de nov/26)'],
    ['imp-2027-02', '2027-02-28', 125, 'Impostos (12,5% das NFs de dez/26)']]);
});

test('adota os imp- que já existem sem duplicar', () => {
  const old = { id: 'imp-2027-04', at: 123, type: 'out', cat: 'out-impostos', amount: 1500, date: '2027-04-20', desc: 'Impostos', status: 'previsto' };
  const S = state(fev(), { tx: [old] });
  assert.equal(run(S), 1);
  const t = imp(S);
  assert.equal(t.length, 1);
  assert.equal(t[0].amount, 1599.6); assert.equal(t[0].tax, '2027-02'); assert.equal(t[0].at, 123, 'mantém o id e o resto');
});

test('pago e manual nunca são alterados nem recriados', () => {
  const pago = { id: 'imp-2027-04', at: 1, type: 'out', cat: 'out-impostos', amount: 1450.12, date: '2027-04-18', desc: 'DAS', status: 'pago', tax: '2027-02' };
  const man = { id: 'imp-2027-05', at: 1, type: 'out', cat: 'out-impostos', amount: 999, date: '2027-05-25', desc: 'Ajustado', status: 'previsto', tax: '2027-03', manual: true };
  const S = state([...fev(), sh('hn', '2027-03-05', 1333)], { tx: [pago, man] });
  assert.equal(run(S), 0);
  assert.deepEqual(imp(S), [pago, man]);
  // mesmo sem base nenhuma, continuam lá
  S.shifts = [];
  C.syncShifts(S, { cat: 'in-plantoes' });
  assert.equal(C.syncTaxes(S), 0);
  assert.deepEqual(imp(S), [pago, man]);
});

test('base zerada remove o previsto automático, mas não um imp- feito à mão sem tax', () => {
  const S = state(fev(), { tx: [{ id: 'imp-2027-06', at: 5, type: 'out', cat: 'out-impostos', amount: 50, date: '2027-06-20', desc: 'Meu lançamento', status: 'previsto' }] });
  run(S);
  assert.deepEqual(imp(S).map(t => t.id), ['imp-2027-04', 'imp-2027-06']);
  S.shifts = S.shifts.filter(x => x.hosp !== 'hn');
  assert.equal(run(S), 1);
  assert.deepEqual(imp(S).map(t => t.id), ['imp-2027-06']);
});

test('nada com vencimento antes de from: nem cria, nem altera, nem remove', () => {
  const antigo = { id: 'imp-2027-03', at: 2, type: 'out', cat: 'out-impostos', amount: 10, date: '2027-03-20', desc: 'antigo', status: 'previsto', tax: '2027-01' };
  const S = state([sh('hn', '2027-01-10', 1000), sh('hn', '2027-02-10', 1000)], { tax: { ...TAX, from: '2027-04' }, tx: [antigo] });
  run(S);
  assert.deepEqual(imp(S).map(t => [t.id, t.amount]), [['imp-2027-03', 10], ['imp-2027-04', 150]]);
  S.shifts = [];
  run(S);
  assert.deepEqual(imp(S).map(t => t.id), ['imp-2027-03'], 'o de antes de from fica intocado');
});

test('desligado ou sem from: não mexe em nada', () => {
  for (const tax of [{ ...TAX, on: false }, { ...TAX, from: '' }]) {
    const prev = { id: 'imp-2027-04', at: 1, type: 'out', cat: 'out-outros', amount: 1, date: '2027-04-20', desc: 'x', status: 'previsto', tax: '2027-02' };
    const S = state(fev(), { tax, tx: [prev] });
    C.syncShifts(S, { cat: 'in-plantoes' });
    const before = JSON.stringify(S.tx);
    assert.equal(C.syncTaxes(S), 0);
    assert.equal(JSON.stringify(S.tx), before);
  }
});

test('rodar duas vezes não gera mudança; mudar o percentual atualiza o previsto', () => {
  const S = state([...fev(), sh('hn', '2027-03-01', 1000), sh('hn', '2027-03-02', 500, { kind: 'est' })]);
  assert.equal(run(S), 2);
  const snap = JSON.stringify(S);
  assert.equal(run(S), 0);
  assert.equal(JSON.stringify(S), snap);
  S.tax.pct = 10;
  assert.equal(C.syncTaxes(S), 2);
  assert.deepEqual(imp(S).map(t => [t.amount, t.desc]), [[1066.4, 'Impostos (10% das NFs de fev/27)'], [100, 'Impostos (10% das NFs de mar/27)']]);
});

test('estimativa do mês entra na base só quando não há plantões reais', () => {
  const S = state([sh('hn', '2027-03-01', 8000, { kind: 'est' })]);
  run(S);
  assert.equal(imp(S)[0].amount, 1200);
  S.shifts.push(sh('hn', '2027-03-15', 1000));
  run(S);
  assert.equal(imp(S)[0].amount, 150, 'usa a soma dos reais, nunca os dois');
});

test('migração: backup antigo sem tax abre com padrão desligado; categoria vem dos imp- existentes', () => {
  const a = C.migrate({ v: 4, tx: [], hospitals: [], shifts: [] }, '2026-12-22');
  assert.deepEqual(a.tax, { on: false, pct: 15, day: 20, delay: 2, cat: 'out-outros', from: '' });
  const b = C.migrate({ v: 4, tx: [{ id: 'imp-2026-11', type: 'out', cat: 'out-contas', amount: 900, date: '2026-11-20', status: 'pago' }] }, '2026-12-22');
  assert.equal(b.tax.cat, 'out-contas');
  const c = C.migrate({ v: 2, tax: { on: true, pct: '200', day: 40, delay: -1, cat: 'out-x', from: '2027-13', lixo: 1 } }, '2026-12-22');
  assert.deepEqual(c.tax, { on: true, pct: 15, day: 20, delay: 2, cat: 'out-x', from: '' });
  const d = C.migrate({ v: 4, hospitals: [NF, SEM], tax: TAX }, '2026-12-22');
  assert.equal(d.hospitals[0].nf, true); assert.equal('nf' in d.hospitals[1], false, 'campo nf não é inventado');
  assert.deepEqual(d.tax, TAX);
  assert.deepEqual(C.migrate(d, '2026-12-22'), d, 'migrar de novo não muda');
});

test('sync: imposto previsto recalculado não gera conflito; pago e manual sim', () => {
  const base = state(fev()); run(base);
  const local = JSON.parse(JSON.stringify(base)), remote = JSON.parse(JSON.stringify(base));
  local.shifts.push(sh('hn', '2027-02-27', 1000)); run(local);
  remote.shifts.push(sh('hn', '2027-02-28', 2000)); run(remote);
  const r = Sync.merge3(base, local, remote);
  assert.deepEqual(r.conflicts, []);
  run(r.merged);
  assert.equal(imp(r.merged)[0].amount, 2049.6, 'recalcula com os dois plantões novos');
  const l2 = JSON.parse(JSON.stringify(base)), r2 = JSON.parse(JSON.stringify(base));
  Object.assign(imp(l2)[0], { amount: 1600, manual: true }); Object.assign(imp(r2)[0], { amount: 1700, manual: true });
  assert.equal(Sync.merge3(base, l2, r2).conflicts.length, 1);
  // configuração do imposto mudada nos dois aparelhos de jeitos diferentes: pergunta
  const l3 = JSON.parse(JSON.stringify(base)), r3 = JSON.parse(JSON.stringify(base));
  l3.tax.pct = 10; r3.tax.pct = 11;
  assert.equal(Sync.merge3(base, l3, r3).conflicts[0].key, 'tax');
  // um aparelho só mudou: fica a mudança
  const l4 = JSON.parse(JSON.stringify(base)); l4.tax.day = 25;
  assert.equal(Sync.merge3(base, l4, base).merged.tax.day, 25);
});
