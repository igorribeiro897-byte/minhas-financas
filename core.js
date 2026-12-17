/* Lógica pura do app (sem DOM), usada no navegador e nos testes em Node. */
(function (root) {
'use strict';
const SCHEMA = 2;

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
    opening: d.opening && isFinite(d.opening.amount) ? { amount: round2(Number(d.opening.amount)), date: isDate(d.opening.date) ? d.opening.date : '' } : { amount: 0, date: '' }
  };
  if (from < 2 || out.tx.some(t => t.status !== 'pago' && t.status !== 'previsto')) {
    // v1 não tinha status: o que já passou foi pago, o que tem data futura fica previsto.
    out.tx.forEach(t => { if (t.status !== 'pago' && t.status !== 'previsto') t.status = t.date <= today ? 'pago' : 'previsto'; });
  }
  return out;
}

/* ---------- saldos ---------- */
// Saldo real na conta ao fim do dia `until`: saldo inicial + lançamentos pagos a partir da data do saldo inicial.
function accountBalance(S, until) {
  const from = S.opening && S.opening.date || '';
  let v = (S.opening && S.opening.amount) || 0;
  if (from && until < from) return null;
  for (const t of S.tx) {
    if (t.status !== 'pago' || t.date > until || (from && t.date < from)) continue;
    v += t.type === 'in' ? t.amount : -t.amount;
  }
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

/* ---------- recorrentes e parcelas ---------- */
const recDate = (r, ym) => `${ym}-${pad(Math.min(r.day, lastDay(ym)))}`;
const recActive = (r, ym) => ym >= r.start && (!r.end || ym <= r.end);
const recDesc = (r, ym, catName) => { const base = r.desc || catName || ''; return r.n ? `${base} (${diffYm(r.start, ym) + 1}/${r.n})` : base; };
const recEnd = (start, n) => n ? addYm(start, n - 1) : '';
function recTx(S, r, ym, opts) {
  opts = opts || {};
  r.done.push(ym);
  const t = { id: (opts.id || uid)(), at: Date.now(), type: r.type, amount: r.amount, desc: recDesc(r, ym, opts.catName), cat: r.cat, date: recDate(r, ym), rec: r.id, status: 'pago' };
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

const Core = { SCHEMA, pad, ymd, ymKey, parseDate, addYm, diffYm, lastDay, endOfMonth, round2, uid, parseMoney,
  migrate, accountBalance, monthTotals, defaultStatus, recDate, recActive, recDesc, recEnd, recTx, genRecurring, pendingFor };
if (typeof module !== 'undefined' && module.exports) module.exports = Core;
else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
