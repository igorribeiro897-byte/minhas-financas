/* Lógica pura do app (sem DOM), usada no navegador e nos testes em Node. */
(function (root) {
'use strict';
const SCHEMA = 4;
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ymKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const addYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); return ymKey(new Date(y, m - 1 + n, 1)); };
const diffYm = (a, b) => { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + bm - am; };
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const endOfMonth = ym => `${ym}-${pad(lastDay(ym))}`;
const round2 = v => Math.round(v * 100) / 100;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const parseMoney = s => {
  s = String(s == null ? '' : s).replace(/[R$\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? round2(n) : NaN;
};
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/* ---------- migração ---------- */
// Recebe dados de qualquer versão (v1 ou v2) e devolve uma cópia nova no formato atual.
// Nunca altera o objeto recebido.
function migrate(input, today) {
  const d = JSON.parse(JSON.stringify(input || {}));
  const from = Number(d.v) || 1;
  const out = {
    v: SCHEMA,
    sample: !!d.sample,
    tx: (Array.isArray(d.tx) ? d.tx : []).filter(t => t && isDate(t.date) && isFinite(t.amount) && t.amount > 0),
    goals: (Array.isArray(d.goals) ? d.goals : []).filter(g => g && g.name),
    rec: (Array.isArray(d.rec) ? d.rec : []).filter(r => r && r.start && r.amount > 0)
      .map(r => ({ ...r, done: Array.isArray(r.done) ? r.done : [] })),
    cats: Array.isArray(d.cats) ? d.cats : [],
    cards: (Array.isArray(d.cards) ? d.cards : []).filter(c => c && c.id && c.close >= 1 && c.close <= 31 && c.due >= 1 && c.due <= 31)
      .map(c => { if (c.prior === undefined) return c; const p = cleanPrior(c.prior); const o = { ...c }; if (Object.keys(p).length) o.prior = p; else delete o.prior; return o; }),
    invPaid: d.invPaid && typeof d.invPaid === 'object' && !Array.isArray(d.invPaid) ? d.invPaid : {},
    hospitals: (Array.isArray(d.hospitals) ? d.hospitals : []).filter(h => h && h.id && h.name && h.payDay >= 1 && h.payDay <= 31)
      .map(h => ({ ...h, value: round2(Number(h.value) || 0), delay: Math.max(0, Math.round(Number(h.delay) || 0)) })),
    shifts: (Array.isArray(d.shifts) ? d.shifts : []).filter(x => x && x.id && x.hosp && isDate(x.date) && isFinite(x.value) && x.value >= 0),
    minBalance: d.minBalance === null || d.minBalance === undefined || d.minBalance === '' || !isFinite(d.minBalance) ? null : round2(Number(d.minBalance)),
    cardCap: isFinite(d.cardCap) && d.cardCap > 0 ? round2(Number(d.cardCap)) : 0,
    opening: d.opening && isFinite(d.opening.amount) ? { amount: round2(Number(d.opening.amount)), date: isDate(d.opening.date) ? d.opening.date : '' } : { amount: 0, date: '' }
  };
  if (from < 2 || out.tx.some(t => t.status !== 'pago' && t.status !== 'previsto')) {
    // v1 não tinha status: o que já passou foi pago, o que tem data futura fica previsto.
    out.tx.forEach(t => { if (t.status !== 'pago' && t.status !== 'previsto') t.status = t.date <= today ? 'pago' : 'previsto'; });
  }
  out.tx.forEach(t => { if (t.card) { t.n = Math.max(1, Math.min(48, Math.round(Number(t.n) || 1))); t.status = 'pago'; } });
  return out;
}

/* ---------- cartões e faturas ---------- */
const dayIn = (ym, day) => `${ym}-${pad(Math.min(day, lastDay(ym)))}`;
// Mês de fechamento da fatura que recebe uma compra feita em `date`.
// Compra antes do dia de fechamento entra na fatura que fecha no mesmo mês; no dia do fechamento ou depois, na seguinte.
function closeYmOf(card, date) {
  const ym = date.slice(0, 7);
  return date < dayIn(ym, card.close) ? ym : addYm(ym, 1);
}
// A fatura é identificada pelo mês de vencimento.
const dueYmOfClose = (card, closeYm) => card.due > card.close ? closeYm : addYm(closeYm, 1);
const closeYmOfDue = (card, dueYm) => card.due > card.close ? dueYm : addYm(dueYm, -1);
function invoiceDates(card, dueYm) {
  return { closeDate: dayIn(closeYmOfDue(card, dueYm), card.close), dueDate: dayIn(dueYm, card.due) };
}
// Divide em parcelas; os centavos que sobram ficam na primeira.
function splitInstallments(total, n) {
  n = Math.max(1, n | 0);
  const cents = Math.round(total * 100), base = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? cents - base * (n - 1) : base) / 100);
}
const invKey = (cardId, dueYm) => cardId + '|' + dueYm;
const cardOf = (S, t) => t.card && (S.cards || []).find(c => c.id === t.card);
// Todas as parcelas de todas as compras no cartão, já na fatura certa.
function cardItems(S) {
  const out = [];
  for (const t of S.tx) {
    const card = cardOf(S, t);
    if (!card || t.type !== 'out') continue;
    const n = t.n || 1, parts = splitInstallments(t.amount, n), c0 = closeYmOf(card, t.date);
    parts.forEach((amount, k) => {
      const dueYm = dueYmOfClose(card, addYm(c0, k));
      out.push({ key: invKey(card.id, dueYm), cardId: card.id, dueYm, tx: t, k: k + 1, n, amount });
    });
  }
  return out;
}
/* Parcelas já contratadas: compras parceladas de antes do app. Ficam dentro do cartão,
   em card.prior = { 'AAAA-MM' (mês de vencimento da fatura): valor total das parcelas nessa fatura }.
   Entram na fatura e no saldo (quando a fatura é paga ou vence); não são lançamentos,
   então não contam no teto de compras novas nem nos gastos do mês. */
const isYm = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
function cleanPrior(p) {
  const out = {};
  if (p && typeof p === 'object' && !Array.isArray(p))
    for (const k of Object.keys(p).sort()) { const v = round2(Number(p[k])); if (isYm(k) && isFinite(v) && v > 0) out[k] = v; }
  return out;
}
const priorOf = card => (card && card.prior && typeof card.prior === 'object') ? card.prior : {};
// Total de cada fatura (compras lançadas + parcelas já contratadas), por chave cartão|mês de vencimento.
function invoiceTotals(S) {
  const tot = {};
  const add = (cardId, dueYm, v) => { const key = invKey(cardId, dueYm); (tot[key] = tot[key] || { key, cardId, dueYm, total: 0 }).total += v; };
  for (const i of cardItems(S)) add(i.cardId, i.dueYm, i.amount);
  for (const c of S.cards || []) for (const [ym, v] of Object.entries(priorOf(c))) if (isYm(ym) && v > 0) add(c.id, ym, v);
  return Object.values(tot).map(x => ({ ...x, total: round2(x.total) }));
}
// Faturas que vencem em `dueYm`, uma por cartão cadastrado (mesmo vazia).
function invoicesFor(S, dueYm, today) {
  const items = cardItems(S).filter(i => i.dueYm === dueYm);
  return (S.cards || []).map(card => {
    const its = items.filter(i => i.cardId === card.id).sort((a, b) => a.tx.date.localeCompare(b.tx.date));
    const { closeDate, dueDate } = invoiceDates(card, dueYm);
    const key = invKey(card.id, dueYm), paidOn = (S.invPaid || {})[key] || '';
    const prior = round2(Number(priorOf(card)[dueYm]) || 0);
    const total = round2(its.reduce((a, i) => a + i.amount, 0) + prior);
    let state = 'aberta';
    if (paidOn) state = 'paga';
    else if (today && today > dueDate) state = 'vencida';
    else if (today && today >= closeDate) state = 'fechada';
    return { key, card, dueYm, closeDate, dueDate, items: its, prior, total, paid: !!paidOn, paidOn, state };
  });
}
// Total de compras novas no cartão (pela data da compra, valor cheio), somando todos os cartões.
function cardSpend(S, ym) {
  return round2(S.tx.reduce((a, t) => a + (cardOf(S, t) && t.type === 'out' && t.date.slice(0, 7) === ym ? t.amount : 0), 0));
}
// Faturas pagas, com o valor e a data em que saem do saldo (o vencimento).
function paidInvoices(S) {
  return invoiceTotals(S).filter(x => (S.invPaid || {})[x.key]).map(x => {
    const card = S.cards.find(c => c.id === x.cardId);
    return { key: x.key, total: x.total, date: invoiceDates(card, x.dueYm).dueDate };
  });
}

/* ---------- saldos ---------- */
// Saldo real na conta ao fim do dia `until`: saldo inicial + lançamentos pagos a partir da data do saldo inicial.
function accountBalance(S, until) {
  const from = S.opening && S.opening.date || '';
  let v = (S.opening && S.opening.amount) || 0;
  if (from && until < from) return null;
  for (const t of S.tx) {
    if (cardOf(S, t)) continue; // compra no cartão só sai do saldo pela fatura
    if (t.status !== 'pago' || t.date > until || (from && t.date < from)) continue;
    v += t.type === 'in' ? t.amount : -t.amount;
  }
  for (const f of paidInvoices(S)) if (f.date <= until && (!from || f.date >= from)) v -= f.total;
  return round2(v);
}
// Totais do mês (competência): conta pagos e previstos; pendIn/pendOut são os previstos ainda não pagos.
function monthTotals(S, ym) {
  const r = { inc: 0, out: 0, pendIn: 0, pendOut: 0, pendCount: 0 };
  for (const t of S.tx) {
    if (t.date.slice(0, 7) !== ym) continue;
    if (t.type === 'in') r.inc += t.amount; else r.out += t.amount;
    if (t.status === 'previsto') { r.pendCount++; if (t.type === 'in') r.pendIn += t.amount; else r.pendOut += t.amount; }
  }
  for (const k of ['inc', 'out', 'pendIn', 'pendOut']) r[k] = round2(r[k]);
  r.bal = round2(r.inc - r.out);
  return r;
}
const defaultStatus = (date, today) => date <= today ? 'pago' : 'previsto';
// Só o que já foi pago e recebido no mês (ignora os previstos).
function monthPaid(S, ym) {
  let inc = 0, out = 0;
  for (const t of S.tx) {
    if (t.date.slice(0, 7) !== ym || t.status === 'previsto') continue;
    if (t.type === 'in') inc += t.amount; else out += t.amount;
  }
  return { inc: round2(inc), out: round2(out) };
}

/* ---------- recorrentes e parcelas ---------- */
const recDate = (r, ym) => `${ym}-${pad(Math.min(r.day, lastDay(ym)))}`;
const recActive = (r, ym) => ym >= r.start && (!r.end || ym <= r.end);
const recDesc = (r, ym, catName) => { const base = r.desc || catName || ''; return r.n ? `${base} (${diffYm(r.start, ym) + 1}/${r.n})` : base; };
const recEnd = (start, n) => n ? addYm(start, n - 1) : '';
function recTx(S, r, ym, opts) {
  opts = opts || {};
  r.done.push(ym);
  // id e "at" fixos: dois aparelhos que lançam o mesmo mês geram o mesmo item (a sincronização não duplica).
  const t = { id: opts.id ? opts.id() : 'r-' + r.id + '-' + ym, at: 0, type: r.type, amount: r.amount, desc: recDesc(r, ym, opts.catName), cat: r.cat, date: recDate(r, ym), rec: r.id, status: 'pago' };
  if (r.card) { t.card = r.card; t.n = 1; }
  S.tx.push(t);
  return t;
}
// Lança os meses vencidos (data <= hoje) que ainda não foram lançados. Devolve os lançamentos criados.
function genRecurring(S, today, opts) {
  const now = today.slice(0, 7), made = [];
  for (const r of S.rec) {
    for (let ym = r.start, guard = 0; ym <= now && recActive(r, ym) && guard < 600; ym = addYm(ym, 1), guard++)
      if (!r.done.includes(ym) && recDate(r, ym) <= today) made.push(recTx(S, r, ym, opts && { ...opts, catName: opts.catName && opts.catName(r.cat) }));
  }
  return made;
}
const pendingFor = (S, ym) => S.rec.filter(r => recActive(r, ym) && !r.done.includes(ym))
  .map(r => ({ r, ym, date: recDate(r, ym) })).sort((a, b) => a.date.localeCompare(b.date));

/* ---------- plantões ---------- */
const shiftKey = (hospId, ym) => hospId + '|' + ym;
const ymLabel = ym => `${MES3[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
// Dia em que os plantões feitos no mês `compYm` são pagos: dia de pagamento do hospital, `delay` meses depois.
const shiftPayDate = (h, compYm) => dayIn(addYm(compYm, h.delay || 0), h.payDay);
// Soma dos plantões por hospital e mês em que foram feitos.
function shiftGroups(S) {
  const g = {};
  for (const x of S.shifts || []) {
    if (!(S.hospitals || []).some(h => h.id === x.hosp)) continue;
    const k = shiftKey(x.hosp, x.date.slice(0, 7));
    g[k] = g[k] || { key: k, hosp: x.hosp, ym: x.date.slice(0, 7), total: 0, count: 0 };
    g[k].total = round2(g[k].total + x.value); g[k].count++;
  }
  return g;
}
// Mantém uma receita prevista por hospital e mês, com o total esperado e a data de pagamento.
// Receitas já recebidas (pagas) ou ajustadas à mão nunca são alteradas.
function syncShifts(S, opts) {
  opts = opts || {};
  const groups = shiftGroups(S); let changed = 0;
  S.tx = S.tx.filter(t => {
    if (!t.shift || t.status === 'pago' || t.manual) return true;
    const g = groups[t.shift], h = g && S.hospitals.find(x => x.id === g.hosp);
    if (!g || !h || !g.total) { changed++; return false; }
    const date = shiftPayDate(h, g.ym), desc = `Plantões ${h.name} (${ymLabel(g.ym)})`;
    if (t.amount !== g.total || t.date !== date || t.desc !== desc || t.cat !== opts.cat) {
      Object.assign(t, { amount: g.total, date, desc }); if (opts.cat) t.cat = opts.cat; changed++;
    }
    return true;
  });
  for (const g of Object.values(groups)) {
    if (!g.total || S.tx.some(t => t.shift === g.key)) continue;
    const h = S.hospitals.find(x => x.id === g.hosp);
    S.tx.push({ id: opts.id ? opts.id() : 's-' + g.key, at: 0, type: 'in', cat: opts.cat || 'in-plantoes', amount: g.total,
      date: shiftPayDate(h, g.ym), desc: `Plantões ${h.name} (${ymLabel(g.ym)})`, status: 'previsto', shift: g.key });
    changed++;
  }
  return changed;
}

/* ---------- projeção ---------- */
// Saldo previsto dia a dia, de hoje até o fim do 12º mês (contando o atual).
// Parte do saldo em conta de hoje e soma, cada um na sua data:
//  - lançamentos previstos fora do cartão (atrasados contam hoje) e pagos com data futura;
//  - próximos meses de recorrentes e parcelas ainda não lançados;
//  - faturas de cartão não pagas (ou pagas com vencimento futuro), no vencimento; atrasadas contam hoje.
function projection(S, today, opts) {
  opts = opts || {};
  const months = opts.months || 12, ym0 = today.slice(0, 7), ymEnd = addYm(ym0, months - 1), end = endOfMonth(ymEnd);
  const from = S.opening && S.opening.date || '';
  const start = from && from > today ? from : today;
  // recorrentes ainda não lançados viram lançamentos virtuais
  const virt = [];
  for (const r of S.rec || []) {
    for (let ym = r.start > ym0 ? r.start : ym0, g = 0; ym <= ymEnd && g < 600; ym = addYm(ym, 1), g++) {
      if (!recActive(r, ym) || r.done.includes(ym)) continue;
      const t = { id: 'v-' + r.id + '-' + ym, type: r.type, amount: r.amount, date: recDate(r, ym), status: 'previsto', virtual: true };
      if (r.card) { t.card = r.card; t.n = 1; t.status = 'pago'; }
      virt.push(t);
    }
  }
  const V = { ...S, tx: S.tx.concat(virt) };
  const ev = {};
  const add = (date, v) => { if (date > end || (from && date < from)) return; const d = date < start ? start : date; ev[d] = (ev[d] || 0) + v; };
  for (const t of V.tx) {
    if (cardOf(V, t)) continue;
    if (t.status === 'pago' && t.date <= today) continue; // já está no saldo de hoje
    add(t.date, t.type === 'in' ? t.amount : -t.amount);
  }
  const inv = {};
  for (const x of invoiceTotals(V)) inv[x.key] = x.total;
  for (const [key, total] of Object.entries(inv)) {
    const [cardId, dueYm] = key.split('|'), card = V.cards.find(c => c.id === cardId);
    const due = invoiceDates(card, dueYm).dueDate;
    if ((S.invPaid || {})[key] && due <= today) continue; // já saiu do saldo
    add(due, -total);
  }
  let bal = from && from > today ? ((S.opening && S.opening.amount) || 0) : accountBalance(S, today);
  const days = [], byMonth = {};
  for (let d = parseDate(start); ; d.setDate(d.getDate() + 1)) {
    const ds = ymd(d);
    if (ds > end) break;
    bal = round2(bal + (ev[ds] || 0));
    days.push({ date: ds, bal });
    const ym = ds.slice(0, 7), m = byMonth[ym];
    if (!m) byMonth[ym] = { ym, min: bal, minDate: ds, end: bal };
    else { if (bal < m.min) { m.min = bal; m.minDate = ds; } m.end = bal; }
  }
  const min = opts.min === null || opts.min === undefined ? null : opts.min;
  const list = Object.values(byMonth).map(m => ({ ...m, below: min !== null && m.min < min }));
  return { start, base: days.length ? round2(days[0].bal - (ev[days[0].date] || 0)) : 0, days, months: list, min };
}
// Resumo para a tela inicial, a partir da projeção do saldo em conta:
// saldo previsto no fim do mês ym e o menor saldo (com a data) dos próximos `days` dias
// (no mês atual) ou do próprio mês (meses futuros). Meses passados ou além de 12 meses: null.
function homeForecast(S, today, ym, opts) {
  opts = opts || {};
  const span = opts.days || 30, ym0 = today.slice(0, 7);
  if (ym < ym0 || diffYm(ym0, ym) >= 12) return null;
  const P = projection(S, today, { months: Math.max(diffYm(ym0, ym) + 1, 3), min: opts.min });
  const m = P.months.find(x => x.ym === ym);
  if (!m) return null;
  let low;
  if (ym === ym0) {
    const lim = parseDate(today); lim.setDate(lim.getDate() + span);
    const limS = ymd(lim);
    for (const d of P.days) { if (d.date > limS) break; if (!low || d.bal < low.bal) low = { bal: d.bal, date: d.date }; }
  } else low = { bal: m.min, date: m.minDate };
  const min = opts.min === null || opts.min === undefined ? null : opts.min;
  return { end: m.end, low, span: ym === ym0 ? span : 0, below: !!low && min !== null && low.bal < min };
}

/* ---------- exportação ---------- */
// CSV no formato que o Excel e o Google Planilhas em português abrem direto: separador ";" e vírgula decimal.
function toCSV(S, names) {
  names = names || {};
  const cat = id => (names.cat && names.cat(id)) || '', card = id => (names.card && names.card(id)) || '';
  const q = v => { v = String(v == null ? '' : v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const num = v => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');
  const head = ['Data', 'Tipo', 'Categoria', 'Descrição', 'Valor', 'Situação', 'Cartão', 'Parcelas'];
  const rows = S.tx.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0)).map(t => [
    t.date.split('-').reverse().join('/'), t.type === 'in' ? 'Receita' : 'Despesa', cat(t.cat), t.desc || '',
    (t.type === 'in' ? '' : '-') + num(t.amount),
    t.card ? 'Cartão' : t.status === 'previsto' ? (t.type === 'in' ? 'A receber' : 'A pagar') : (t.type === 'in' ? 'Recebido' : 'Pago'),
    t.card ? card(t.card) : '', t.card ? (t.n || 1) : ''
  ]);
  return [head].concat(rows).map(r => r.map(q).join(';')).join('\r\n');
}
// Dias entre duas datas AAAA-MM-DD (b − a).
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
// Lembrete de backup: sem backup, ou o último tem mais de 7 dias, e não foi adiado para depois de hoje.
const backupDue = (last, today, snoozeUntil) => !(snoozeUntil && snoozeUntil > today) && (!last || daysBetween(last, today) > 7);

const Core = { SCHEMA, pad, ymd, ymKey, parseDate, addYm, diffYm, lastDay, endOfMonth, round2, uid, parseMoney,
  migrate, accountBalance, projection, toCSV, daysBetween, backupDue, shiftKey, shiftPayDate, shiftGroups, syncShifts, ymLabel, closeYmOf, dueYmOfClose, invoiceDates, splitInstallments, invKey, cardItems, invoicesFor, invoiceTotals, cleanPrior, cardSpend, paidInvoices, monthTotals, monthPaid, homeForecast, defaultStatus, recDate, recActive, recDesc, recEnd, recTx, genRecurring, pendingFor };
if (typeof module !== 'undefined' && module.exports) module.exports = Core;
else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
