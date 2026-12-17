// Escala de plantões: horários, sobreposição, repetição e estimativa do mês (dados fictícios).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const H1 = { id: 'h1', name: 'Hospital Um', value: 1200, payDay: 10, delay: 1, color: 0, start: '19:00', dur: 12 };
const H2 = { id: 'h2', name: 'Hospital Dois', value: 900, payDay: 5, delay: 0, color: 2 };
let n = 0;
const sh = (hosp, date, extra) => ({ id: 'x' + (++n), hosp, date, value: hosp === 'h1' ? 1200 : 900, ...extra });
const state = (shifts) => C.migrate({ v: C.SCHEMA, tx: [], hospitals: [H1, H2], shifts }, '2026-12-17');

/* ---------- repetição ---------- */
test('diária atravessa a virada de mês e de ano', () => {
  assert.deepEqual(C.repeatDates('2026-12-30', { type: 'daily', count: 4 }), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

test('a cada N dias, até uma data (inclusive)', () => {
  assert.deepEqual(C.repeatDates('2026-12-27', { type: 'days', every: 3, until: '2027-01-08' }), ['2026-12-27', '2026-12-30', '2027-01-02', '2027-01-05', '2027-01-08']);
});

test('semanal em vários dias da semana, a cada 2 semanas', () => {
  // 2026-12-30 é quarta. Semana começa no domingo; dias: segunda (1) e quarta (3).
  assert.deepEqual(C.repeatDates('2026-12-30', { type: 'weekly', days: [1, 3], every: 2, count: 5 }),
    ['2026-12-30', '2027-01-11', '2027-01-13', '2027-01-25', '2027-01-27']);
  assert.deepEqual(C.repeatDates('2026-12-30', { type: 'weekly', count: 3 }), ['2026-12-30', '2027-01-06', '2027-01-13'], 'sem dias marcados: o dia da data inicial');
});

test('mensal no dia 31: meses sem dia 31 ficam de fora', () => {
  assert.deepEqual(C.repeatDates('2027-01-31', { type: 'monthlyDay', count: 4 }), ['2027-01-31', '2027-03-31', '2027-05-31', '2027-07-31']);
  assert.deepEqual(C.repeatDates('2026-11-30', { type: 'monthlyDay', until: '2027-03-30' }), ['2026-11-30', '2026-12-30', '2027-01-30', '2027-03-30'], 'fevereiro não tem dia 30');
});

test('mensal na mesma posição: 2º sábado e último sexta, atravessando o ano', () => {
  assert.deepEqual(C.weekdayPos('2026-12-12'), { wd: 6, n: 2, last: false });
  assert.deepEqual(C.repeatDates('2026-12-12', { type: 'monthlyPos', count: 3 }), ['2026-12-12', '2027-01-09', '2027-02-13']);
  assert.deepEqual(C.repeatDates('2026-12-25', { type: 'monthlyPos', pos: -1, count: 3 }), ['2026-12-25', '2027-01-29', '2027-02-26']);
  assert.equal(C.weekdayPos('2027-01-29').n, -1, '5ª sexta vira "última"');
});

test('repetição precisa de fim e tem limite', () => {
  assert.deepEqual(C.repeatDates('2027-01-05', { type: 'daily' }), ['2027-01-05']);
  assert.equal(C.repeatDates('2027-01-05', { type: 'daily', count: 9999 }).length, 366);
  assert.equal(C.repeatDates('2027-01-05', { type: 'monthlyDay', until: '2099-01-01' }).at(-1), '2029-01-05', 'no máximo 2 anos');
  assert.deepEqual(C.repeatDates('2027-01-05', { type: 'none' }), ['2027-01-05']);
});

/* ---------- horário e sobreposição ---------- */
test('plantão antigo sem horário usa o padrão do hospital e conta como feito', () => {
  const S = state([sh('h1', '2026-12-10'), sh('h2', '2026-12-11')]);
  assert.deepEqual(C.shiftInfo(S, S.shifts[0]), { start: '19:00', dur: 12, st: 'feito', est: false });
  assert.deepEqual(C.shiftInfo(S, S.shifts[1]), { start: '07:00', dur: 12, st: 'feito', est: false });
});

test('noturno pertence ao dia em que começa e termina no dia seguinte (dia 31 → dia 1)', () => {
  const S = state([sh('h1', '2026-12-31', { start: '19:00', dur: 12 })]);
  assert.deepEqual(C.shiftEnd(S, S.shifts[0]), { time: '07:00', days: 1 });
  assert.equal(C.shiftGroups(S)['h1|2026-12'].count, 1, 'conta em dezembro');
  assert.equal(C.shiftGroups(S)['h1|2027-01'], undefined);
});

test('sobreposição atravessando a virada do ano; encostar não é sobrepor', () => {
  const S = state([sh('h1', '2026-12-31', { start: '19:00', dur: 12 })]);
  assert.equal(C.shiftOverlaps(S, { hosp: 'h2', date: '2027-01-01', start: '07:00', dur: 6 }).length, 0);
  assert.equal(C.shiftOverlaps(S, { hosp: 'h2', date: '2027-01-01', start: '06:00', dur: 6 }).length, 1);
  assert.equal(C.shiftOverlaps(S, { hosp: 'h2', date: '2026-12-31', start: '07:00', dur: 24 }).length, 1);
  assert.equal(C.shiftOverlaps(S, { id: S.shifts[0].id, hosp: 'h1', date: '2026-12-31', start: '19:00', dur: 12 }, [S.shifts[0].id]).length, 0, 'ignora o próprio');
});

test('agendado e feito contam na receita prevista', () => {
  const S = state([sh('h1', '2027-01-03', { st: 'agendado' }), sh('h1', '2027-01-10', { st: 'feito' })]);
  C.syncShifts(S, { cat: 'in-plantoes' });
  const t = S.tx.find(x => x.shift === 'h1|2027-01');
  assert.equal(t.amount, 2400); assert.equal(t.date, '2027-02-10');
  assert.equal(C.shiftGroups(S)['h1|2027-01'].booked, 1);
  assert.equal(C.shiftGroups(S)['h1|2027-01'].hours, 24);
});

/* ---------- estimativa do mês ---------- */
test('só estimativa: vale a estimativa e não conta como plantão', () => {
  const S = state([sh('h1', '2027-01-01', { kind: 'est', value: 12000 })]);
  const g = C.shiftGroups(S)['h1|2027-01'];
  assert.equal(g.total, 12000); assert.equal(g.count, 0); assert.equal(g.hours, 0);
  C.syncShifts(S, { cat: 'in-plantoes' });
  assert.equal(S.tx.find(x => x.shift === 'h1|2027-01').amount, 12000);
});

test('com plantões reais no mesmo hospital e mês: usa a soma deles, nunca soma os dois, e mostra quanto falta', () => {
  const S = state([sh('h1', '2027-01-01', { kind: 'est', value: 12000 }), sh('h1', '2027-01-05'), sh('h1', '2027-01-12'), sh('h2', '2027-01-05')]);
  const g = C.shiftGroups(S)['h1|2027-01'];
  assert.equal(g.total, 2400); assert.equal(g.count, 2); assert.equal(g.missing, 9600); assert.equal(g.over, 0);
  C.syncShifts(S, { cat: 'in-plantoes' });
  assert.equal(S.tx.find(x => x.shift === 'h1|2027-01').amount, 2400);
  assert.equal(S.tx.find(x => x.shift === 'h2|2027-01').amount, 900, 'outro hospital não é afetado');
  const S2 = state([sh('h1', '2027-02-01', { kind: 'est', value: 1000 }), sh('h1', '2027-02-05')]);
  assert.equal(C.shiftGroups(S2)['h1|2027-02'].over, 200);
});

test('estimativa não entra na sobreposição', () => {
  const S = state([sh('h1', '2027-01-01', { kind: 'est', value: 12000 })]);
  assert.equal(C.shiftOverlaps(S, { hosp: 'h2', date: '2027-01-01', start: '07:00', dur: 24 }).length, 0);
});

test('lista lançamentos bem acima do plantão (mais que o dobro), sem converter nada', () => {
  const S = state([sh('h1', '2026-11-01', { value: 14400 }), sh('h1', '2026-12-03', { value: 2400 }), sh('h1', '2026-12-04', { value: 2500 }),
    sh('h1', '2026-10-01', { value: 9000, notEst: true }), sh('h1', '2026-09-01', { value: 9000, kind: 'est' })]);
  const before = JSON.stringify(S.shifts);
  assert.deepEqual(C.estCandidates(S).map(x => x.value), [14400, 2500]);
  assert.equal(JSON.stringify(S.shifts), before);
});

test('dados antigos de plantões continuam iguais; campos novos sobrevivem à migração', () => {
  const antigo = { v: 4, tx: [], hospitals: [{ id: 'h1', name: 'Hospital Um', value: 1200, payDay: 10, delay: 1, color: 0 }],
    shifts: [{ id: 'a', hosp: 'h1', date: '2026-12-01', value: 1200 }, { id: 'b', hosp: 'h1', date: '2026-12-02', value: 1200, start: '19:00', dur: 12, st: 'agendado', series: 's1', kind: 'est' }] };
  const S = C.migrate(antigo, '2026-12-17');
  assert.deepEqual(S.shifts, antigo.shifts);
  assert.deepEqual(S.hospitals, antigo.hospitals);
});
