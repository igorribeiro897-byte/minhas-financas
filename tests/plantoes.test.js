// Testes de plantões. Todos os dados são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

let n = 0;
const id = () => 'id' + (++n);
const H1 = { id: 'h1', name: 'Hospital Um', value: 1200, payDay: 10, delay: 2 };
const H2 = { id: 'h2', name: 'Hospital Dois', value: 900, payDay: 31, delay: 1 };
const sh = (hosp, date, value) => ({ id: id(), hosp, date, value });
const state = (shifts, extra) => C.migrate({ v: 4, hospitals: [H1, H2], shifts, tx: [], ...extra }, '2026-12-17');
const prev = S => S.tx.filter(t => t.shift).sort((a, b) => a.date.localeCompare(b.date));

test('pagamento com atraso atravessa a virada de ano e ajusta fim de mês', () => {
  assert.equal(C.shiftPayDate(H1, '2026-11'), '2027-01-10');
  assert.equal(C.shiftPayDate(H1, '2026-12'), '2027-02-10');
  assert.equal(C.shiftPayDate(H2, '2027-01'), '2027-02-28', 'dia 31 vira 28 em fevereiro');
  assert.equal(C.shiftPayDate({ payDay: 5, delay: 0 }, '2026-12'), '2026-12-05');
});

test('gera uma receita prevista por hospital e mês, somando os plantões', () => {
  const S = state([sh('h1', '2026-11-03', 1200), sh('h1', '2026-11-20', 1500), sh('h1', '2026-12-01', 1200), sh('h2', '2026-11-15', 900)]);
  assert.equal(C.syncShifts(S, { id, cat: 'in-plantoes' }), 3);
  assert.deepEqual(prev(S).map(t => [t.date, t.amount, t.status, t.desc]), [
    ['2026-12-31', 900, 'previsto', 'Plantões Hospital Dois (nov/26)'],
    ['2027-01-10', 2700, 'previsto', 'Plantões Hospital Um (nov/26)'],
    ['2027-02-10', 1200, 'previsto', 'Plantões Hospital Um (dez/26)']
  ]);
  assert.equal(C.syncShifts(S, { id, cat: 'in-plantoes' }), 0, 'rodar de novo não duplica');
});

test('mudar ou excluir plantões atualiza a receita prevista', () => {
  const S = state([sh('h1', '2026-11-03', 1200), sh('h1', '2026-11-20', 1500)]);
  C.syncShifts(S, { id });
  S.shifts.pop(); C.syncShifts(S, { id });
  assert.equal(prev(S)[0].amount, 1200);
  S.shifts = []; C.syncShifts(S, { id });
  assert.equal(prev(S).length, 0, 'sem plantões, a receita prevista some');
});

test('valor real recebido é preservado mesmo se os plantões mudarem', () => {
  const S = state([sh('h1', '2026-11-03', 1200), sh('h1', '2026-11-20', 1200)]);
  C.syncShifts(S, { id });
  const t = prev(S)[0];
  Object.assign(t, { amount: 2150.37, status: 'pago', date: '2027-01-12' }); // recebeu um pouco menos, dois dias depois
  S.shifts.push(sh('h1', '2026-11-28', 1200));
  C.syncShifts(S, { id });
  assert.equal(t.amount, 2150.37); assert.equal(t.date, '2027-01-12');
  assert.equal(prev(S).length, 1, 'não cria uma segunda receita para o mesmo mês');
  assert.equal(C.shiftGroups(S)['h1|2026-11'].total, 3600, 'esperado continua disponível para comparação');
});

test('mudar atraso ou dia de pagamento do hospital move a receita ainda não recebida', () => {
  const S = state([sh('h1', '2026-12-05', 1200)]);
  C.syncShifts(S, { id });
  S.hospitals[0].delay = 0; S.hospitals[0].payDay = 20;
  C.syncShifts(S, { id });
  assert.equal(prev(S)[0].date, '2026-12-20');
});

test('hospital excluído remove só as receitas ainda não recebidas', () => {
  const S = state([sh('h1', '2026-10-05', 1000), sh('h1', '2026-11-05', 1000)]);
  C.syncShifts(S, { id });
  prev(S)[0].status = 'pago';
  S.hospitals = S.hospitals.filter(h => h.id !== 'h1');
  C.syncShifts(S, { id });
  assert.deepEqual(prev(S).map(t => t.status), ['pago']);
});

test('receita de plantões entra na projeção no dia do pagamento', () => {
  const S = state([sh('h1', '2026-12-02', 1200)], { opening: { amount: 0, date: '2026-12-01' } });
  C.syncShifts(S, { id });
  const P = C.projection(S, '2026-12-17');
  assert.equal(P.days.find(d => d.date === '2027-02-09').bal, 0);
  assert.equal(P.days.find(d => d.date === '2027-02-10').bal, 1200);
});

test('migração v3 → v4 cria hospitais e plantões vazios', () => {
  const v = C.migrate({ v: 3, tx: [], cards: [] }, '2026-12-17');
  assert.equal(v.v, 4); assert.deepEqual(v.hospitals, []); assert.deepEqual(v.shifts, []);
});
