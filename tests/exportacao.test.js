// Testes de exportação e lembrete de backup. Todos os dados são fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('CSV com ponto e vírgula, vírgula decimal e aspas quando preciso', () => {
  const S = { tx: [
    { id: 'b', date: '2027-01-02', at: 2, type: 'out', cat: 'c1', desc: 'Mercado; feira', amount: 123.4, status: 'pago' },
    { id: 'a', date: '2026-12-31', at: 1, type: 'in', cat: 'c2', desc: 'Salário "dezembro"', amount: 5000, status: 'previsto' },
    { id: 'c', date: '2027-01-03', at: 3, type: 'out', cat: 'c1', desc: 'TV', amount: 1800, status: 'pago', card: 'k', n: 6 }
  ] };
  const csv = C.toCSV(S, { cat: id => ({ c1: 'Compras', c2: 'Salário' })[id], card: () => 'Cartão K' }).split('\r\n');
  assert.equal(csv[0], 'Data;Tipo;Categoria;Descrição;Valor;Situação;Cartão;Parcelas');
  assert.equal(csv[1], '31/12/2026;Receita;Salário;"Salário ""dezembro""";5000,00;A receber;;', 'ordenado por data, aspas escapadas');
  assert.equal(csv[2], '02/01/2027;Despesa;Compras;"Mercado; feira";-123,40;Pago;;');
  assert.equal(csv[3], '03/01/2027;Despesa;Compras;TV;-1800,00;Cartão;Cartão K;6');
});

test('lembrete de backup depois de 7 dias, respeitando o adiamento', () => {
  assert.equal(C.daysBetween('2026-12-25', '2027-01-02'), 8, 'atravessa a virada de ano');
  assert.equal(C.backupDue('', '2026-12-17', ''), true, 'nunca fez backup');
  assert.equal(C.backupDue('2026-12-10', '2026-12-17', ''), false, '7 dias ainda não avisa');
  assert.equal(C.backupDue('2026-12-09', '2026-12-17', ''), true);
  assert.equal(C.backupDue('2026-12-01', '2026-12-17', '2026-12-18'), false, 'adiado para amanhã');
  assert.equal(C.backupDue('2026-12-01', '2026-12-18', '2026-12-18'), true, 'no dia do adiamento volta a avisar');
});
