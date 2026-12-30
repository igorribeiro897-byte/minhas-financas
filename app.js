{
const KEY = 'financas.dados', LEGACY = ['financas.v2', 'financas.v1'];
const { pad, ymd, ymKey, parseDate, addYm, parseMoney, uid } = Core;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const money = v => brl.format(v || 0);
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const today = () => ymd(new Date());
const fmtInput = v => v ? v.toFixed(2).replace('.', ',') : '';

/* ---------- state ---------- */
const DEF_CATS = [
  ['Moradia','out',0],['Alimentação','out',1],['Transporte','out',2],['Saúde','out',7],['Lazer','out',4],
  ['Educação','out',6],['Compras','out',3],['Contas','out',5],['Metas','out',8],['Outros','out',8],
  ['Salário','in',5],['Freelance','in',0],['Investimentos','in',6],['Outros','in',8]
];
function freshState() {
  return { v:Core.SCHEMA, sample:false, tx:[], goals:[], rec:[], opening:{ amount:0, date:'' }, cards:[], invPaid:{}, cardCap:0, hospitals:[], shifts:[], minBalance:null, tax:{ ...Core.TAX_DEF, cat:'out-outros' },
    cats: DEF_CATS.map(([name,type,color]) => ({ id: type + '-' + name.toLowerCase().normalize('NFD').replace(/[^a-z]/g,''), name, type, color })) };
}
function sampleState() {
  const s = freshState(); s.sample = true;
  const now = new Date(), Y = now.getFullYear(), M = now.getMonth();
  const add = (mOff, day, type, cat, amount, desc) => {
    const d = new Date(Y, M - mOff, day);
    if (mOff === 0 && day > now.getDate()) return;
    s.tx.push({ id: uid(), type, cat: type + '-' + cat, amount, desc, date: ymd(d), at: Date.now(), status: 'pago' });
  };
  for (let m = 0; m < 6; m++) {
    const k = 1 + (m % 3) * 0.04;
    add(m, 5, 'in', 'salario', 5800, 'Salário');
    if (m % 2 === 0) add(m, 18, 'in', 'freelance', 900 + m * 120, 'Projeto de site');
    add(m, 6, 'out', 'moradia', 1650, 'Aluguel');
    add(m, 8, 'out', 'contas', Math.round(310 * k), 'Luz, água e internet');
    add(m, 3, 'out', 'alimentacao', Math.round(420 * k), 'Mercado');
    add(m, 14, 'out', 'alimentacao', Math.round(380 * k), 'Mercado');
    add(m, 11, 'out', 'alimentacao', 96, 'Restaurante');
    add(m, 4, 'out', 'transporte', Math.round(260 * k), 'Combustível');
    add(m, 16, 'out', 'transporte', 64, 'Aplicativo de corrida');
    add(m, 10, 'out', 'saude', 189, 'Plano de saúde');
    add(m, 12, 'out', 'lazer', 55 + m * 12, 'Streaming e cinema');
    add(m, 7, 'out', 'educacao', 129, 'Curso de inglês');
    if (m % 2 === 1) add(m, 20, 'out', 'compras', 240 + m * 30, 'Roupas');
    add(m, 9, 'out', 'metas', 500, 'Reserva de emergência');
  }
  add(0, 2, 'out', 'compras', 89.9, 'Farmácia');
  const bill = ymd(new Date(Y, M, 28));
  s.tx.push({ id: uid(), type: 'out', cat: 'out-contas', amount: 79.9, desc: 'Conta de celular', date: bill, at: Date.now(), status: Core.defaultStatus(bill, ymd(now)) });
  s.opening = { amount: 2500, date: ymd(new Date(Y, M - 5, 1)) };
  const y1 = new Date(Y + 1, 5, 30), y2 = new Date(Y + 1, 0, 15);
  s.goals = [
    { id: uid(), name: 'Reserva de emergência', target: 15000, saved: 8200, date: ymd(y1) },
    { id: uid(), name: 'Viagem de férias', target: 6000, saved: 2350, date: ymd(y2) },
    { id: uid(), name: 'Notebook novo', target: 4500, saved: 4500, date: '' }
  ];
  const start = ymKey(new Date(Y, M - 5, 1));
  [['in','salario',5,'Salário'],['out','moradia',6,'Aluguel'],['out','saude',10,'Plano de saúde'],['out','educacao',7,'Curso de inglês']].forEach(([type, c, day, desc]) => {
    const r = { id: uid(), type, cat: type + '-' + c, day, desc, start, n: 0, end: '', done: [] };
    s.tx.forEach(t => { if (t.desc === desc && t.cat === r.cat) { t.rec = r.id; r.amount = t.amount; if (!r.done.includes(t.date.slice(0,7))) r.done.push(t.date.slice(0,7)); } });
    s.rec.push(r);
  });
  const ps = ymKey(new Date(Y, M - 2, 1));
  s.rec.push({ id: uid(), type: 'out', cat: 'out-compras', day: 15, desc: 'Celular novo', amount: 189.9, start: ps, n: 10, end: addYm(ps, 9), done: [] });
  s.cards = [{ id: 'cartao-1', name: 'Cartão principal', close: 3, due: 10, color: 6 }];
  s.cardCap = 1500;
  s.tx.forEach(t => { if (['Restaurante', 'Aplicativo de corrida', 'Streaming e cinema', 'Roupas'].includes(t.desc)) { t.card = 'cartao-1'; t.n = 1; } });
  const tvd = ymd(new Date(Y, M - 3, 22));
  s.tx.push({ id: uid(), type: 'out', cat: 'out-compras', amount: 1800, desc: 'TV nova', date: tvd, at: Date.now(), status: 'pago', card: 'cartao-1', n: 6 });
  const td = ymd(now);
  Core.cardItems(s).forEach(i => { const due = Core.invoiceDates(s.cards[0], i.dueYm).dueDate; if (due < td) s.invPaid[i.key] = due; });
  s.hospitals = [{ id: 'hosp-1', name: 'Hospital Central', value: 1300, payDay: 10, delay: 1, color: 0 }];
  [[1, 4], [1, 11], [1, 19], [1, 26], [0, 3], [0, 9], [0, 15]].forEach(([mo, dd]) => {
    const d = new Date(Y, M - mo, dd); if (ymd(d) <= ymd(now)) s.shifts.push({ id: uid(), hosp: 'hosp-1', date: ymd(d), value: 1300 });
  });
  s.cats.push({ id: 'in-plantoes', name: 'Plantões', type: 'in', color: 2 });
  const B = { moradia:1800, alimentacao:1200, transporte:350, saude:250, lazer:150, educacao:200, compras:400, contas:400 };
  s.cats.forEach(c => { const k = c.id.slice(4); if (c.type === 'out' && B[k]) c.budget = B[k]; });
  return s;
}
let S;
const fill = s => { if (!s.cats.length) s.cats = freshState().cats; return s; };
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
let migratedNow = false;
// Procura os dados na chave atual e depois nas antigas. Antes de migrar de uma versão antiga,
// guarda uma cópia intacta em financas.copia.v<versão> (sem sobrescrever uma cópia que já exista).
function load() {
  const t = today();
  for (const k of [KEY, ...LEGACY]) {
    const raw = lsGet(k);
    if (!raw) continue;
    let d;
    try { d = JSON.parse(raw); } catch (e) { if (!lsGet(k + '.ilegivel')) lsSet(k + '.ilegivel', raw); continue; }
    if (!d || !Array.isArray(d.tx)) continue;
    const from = Number(d.v) || 1;
    if (from < Core.SCHEMA || k !== KEY) {
      const copy = 'financas.copia.v' + from;
      if (!lsGet(copy)) lsSet(copy, raw);
      migratedNow = true;
    }
    return fill(Core.migrate(d, t));
  }
  return sampleState();
}
let storageOk = true, afterSave = null;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
  catch (e) { if (storageOk) toast('Não foi possível salvar neste navegador'); storageOk = false; }
  if (afterSave) afterSave();
}
S = load();
if (migratedNow) save();

let cur = new Date(); cur.setDate(1);
let filter = 'all', query = '';

const cardById = id => (S.cards || []).find(c => c.id === id);
const dm = s => { const d = parseDate(s); return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`; };
const INV_LABEL = { aberta: 'Aberta', fechada: 'Fechada', vencida: 'Vencida', paga: 'Paga' };
const catById = id => S.cats.find(c => c.id === id) || { id, name: 'Sem categoria', color: 8, type: 'out' };
const col = i => `var(--c${Math.max(0, Math.min(8, i | 0))})`;
const monthTx = d => { const k = ymKey(d); return S.tx.filter(t => t.date.slice(0,7) === k); };
const sum = (arr, type) => arr.reduce((a, t) => a + (t.type === type && !Core.isCredit(S, t) ? t.amount : 0), 0); // estorno na fatura não é receita

/* ---------- recurring ---------- */
const recDesc = (r, ym) => Core.recDesc(r, ym, catById(r.cat).name);
const recTx = (r, ym) => Core.recTx(S, r, ym, { catName: catById(r.cat).name });
const genRecurring = () => Core.genRecurring(S, today(), { catName: id => catById(id).name }).length;
const pendingFor = ym => Core.pendingFor(S, ym);
function recLabel(r) {
  const k = r.n ? Math.min(r.n, r.done.length) : 0;
  return `Todo dia ${r.day}` + (r.n ? ` · ${k} de ${r.n} parcelas` : ' · sem fim');
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

/* ---------- theme ---------- */
const TKEY = 'financas.tema';
function setMode(m) {
  if (m === 'light' || m === 'dark') document.documentElement.dataset.mode = m;
  else delete document.documentElement.dataset.mode;
  try { localStorage.setItem(TKEY, m); } catch (e) {}
  const meta = document.querySelector('meta[name=theme-color]');
  const dark = m === 'dark' || (m !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (meta) meta.content = dark ? '#04140d' : '#00a86b';
}
let mode = 'auto';
try { mode = localStorage.getItem(TKEY) || 'auto'; } catch (e) {}
$({ light: 'mLight', dark: 'mDark' }[mode] || 'mAuto').checked = true;
setMode(mode);
['mAuto', 'mLight', 'mDark'].forEach(id => $(id).addEventListener('change', e => setMode(e.target.value)));

/* ---------- budgets ---------- */
const ICON_WARN = '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/></svg>';
const ICON_OVER = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>';
const ICON_OK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>';
function spentIn(catId, d) { return monthTx(d).reduce((a, t) => a + (t.type === 'out' && t.cat === catId ? t.amount : 0), 0); }
function budStatus(spent, budget) {
  const p = spent / budget * 100;
  if (spent > budget) return { cls: 'over', p, icon: ICON_OVER, txt: `Estourou ${money(spent - budget)}` };
  if (p >= 80) return { cls: 'warn', p, icon: ICON_WARN, txt: `Atenção: restam ${money(budget - spent)}` };
  return { cls: 'ok', p, icon: ICON_OK, txt: `Restam ${money(budget - spent)}` };
}
function renderBudgets() {
  const cats = S.cats.filter(c => c.type === 'out' && c.budget > 0);
  if (!cats.length) {
    $('budHint').textContent = '';
    $('budList').innerHTML = `<div class="empty">Defina limites mensais por categoria para saber quanto ainda pode gastar.<br><a href="#ajustes" class="btn sm em">Definir orçamentos</a></div>`;
    return;
  }
  const rows = cats.map(c => { const sp = spentIn(c.id, cur); return { c, sp, st: budStatus(sp, c.budget) }; })
    .sort((a, b) => b.st.p - a.st.p);
  const tb = cats.reduce((a, c) => a + c.budget, 0), ts = rows.reduce((a, r) => a + r.sp, 0);
  const over = rows.filter(r => r.st.cls === 'over').length;
  $('budHint').textContent = `${money(ts)} de ${money(tb)} orçados (${Math.round(ts / tb * 100)}%)` + (over ? ` · ${over} categoria${over > 1 ? 's' : ''} acima do limite` : '');
  $('budList').innerHTML = rows.map(({ c, sp, st }) => `
    <div class="bd ${st.cls}" data-tip="${esc(c.name)}: ${esc(money(sp))} de ${esc(money(c.budget))} (${Math.round(st.p)}%)">
      <span class="n"><i class="dot" style="background:${col(c.color)}"></i>${esc(c.name)}</span>
      <span class="v">${esc(money(sp))} <small>/ ${esc(money(c.budget))}</small></span>
      <span class="b" role="progressbar" aria-label="${esc(c.name)}" aria-valuenow="${Math.round(st.p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, st.p).toFixed(1)}%"></i></span>
      <span class="s">${st.icon}${esc(st.txt)} · ${Math.round(st.p)}%</span>
    </div>`).join('');
}

/* ---------- rendering ---------- */
function render() {
  $('monthLbl').textContent = cap(MESES[cur.getMonth()]) + (cur.getFullYear() !== new Date().getFullYear() ? ' ' + cur.getFullYear() : '');
  $('sample').hidden = !S.sample;
  let ch = genRecurring();
  if (S.hospitals.length && !S.cats.some(c => c.id === PLANT_CAT)) { S.cats.push({ id: PLANT_CAT, name: 'Plantões', type: 'in', color: 2 }); ch++; }
  ch += Core.syncShifts(S, { cat: PLANT_CAT });
  ch += Core.syncTaxes(S);
  if (ch) save();
  renderHome(); renderBudgets(); renderInvoices(); renderProjection(); renderShifts(); renderTx(); renderBackupInfo(); renderGoals(); renderSettings(); renderSync();
}

// Valores do topo sempre em uma linha: se não couberem na coluna, a fonte diminui (igual nos três, para ficarem alinhados).
function fitHero() {
  const els = ['hIn', 'hOut', 'hAll'].map($);
  els.forEach(e => { e.style.fontSize = ''; });
  let size = parseFloat(getComputedStyle(els[0]).fontSize);
  for (const e of els) if (e.scrollWidth > e.clientWidth + 0.5) size = Math.min(size, parseFloat(getComputedStyle(e).fontSize) * e.clientWidth / e.scrollWidth);
  size = Math.max(12, Math.floor(size * 10) / 10 - 0.2);
  if (els.some(e => e.scrollWidth > e.clientWidth + 0.5)) els.forEach(e => { e.style.fontSize = size + 'px'; });
  const big = $('hBal'); big.style.fontSize = '';
  if (big.scrollWidth > big.clientWidth + 0.5) big.style.fontSize = Math.max(24, parseFloat(getComputedStyle(big).fontSize) * big.clientWidth / big.scrollWidth - 0.5) + 'px';
}
let fitT; addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fitHero, 100); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitHero());
function renderHome() {
  const tx = monthTx(cur), T = Core.monthTotals(S, ymKey(cur));
  // Mês atual e futuros: o número grande é a sobra prevista (com recorrentes que ainda vão entrar e faturas que vencem no mês).
  // No mês atual, o saldo do que já foi lançado fica na linha pequena e as categorias seguem os lançamentos do mês.
  const ymC = ymKey(cur), future = ymC > ymKey(new Date()), MF = Core.monthForecast(S, today(), ymC);
  const { inc, out, bal } = MF || T;
  const catOut = future ? MF.out : T.out;
  $('hBalLbl').textContent = MF ? 'Sobra prevista do mês' : 'Saldo do mês';
  $('hAllLbl').textContent = future ? 'Em conta hoje' : 'Saldo em conta';
  $('catTtl').textContent = future ? 'Para onde vai o dinheiro' : 'Para onde foi o dinheiro';
  const all = Core.accountBalance(S, Core.endOfMonth(ymKey(cur)));
  $('hBal').textContent = money(bal);
  $('hIn').textContent = money(inc);
  $('hOut').textContent = money(out);
  $('hAll').textContent = all === null ? '—' : money(all);
  $('hAll').title = all === null ? 'Antes da data do saldo inicial' : 'Saldo inicial + lançamentos pagos até o fim do mês';
  // Previsão pelo saldo em conta (a mesma da tela Projeção): conta previstos, recorrentes e faturas de cartão nas datas certas.
  const F = Core.homeForecast(S, today(), ymKey(cur), { min: S.minBalance });
  const note = $('hBalNote'); note.innerHTML = '';
  const line = (txt, strong) => { const el = document.createElement('span'); el.className = 'ln'; el.textContent = txt;
    if (strong) { const b = document.createElement('b'); b.textContent = strong; el.append(b); } note.append(el); };
  if (MF && !future) line('Saldo do que já foi lançado, sem faturas: ', money(T.bal));
  if (F) {
    line('Saldo previsto no fim do mês: ', money(F.end));
    if (F.low) line((F.span ? `Menor saldo nos próximos ${F.span} dias: ` : 'Menor saldo do mês: '), `${money(F.low.bal)} em ${dm(F.low.date)}` + (F.below ? ' (abaixo do seu mínimo)' : ''));
  } else if (future) line('A projeção do saldo em conta cobre só os próximos 12 meses.');
  else line(!tx.length ? 'Nenhum lançamento neste mês.' : bal >= 0 ? 'Sobraram ' + money(bal) + ' neste mês.' : 'Você gastou ' + money(-bal) + ' a mais do que recebeu.');
  const pend = ymKey(cur) >= ymKey(new Date()) ? pendingFor(ymKey(cur)) : [];
  const pIn = pend.reduce((a, p) => a + (p.r.type === 'in' ? p.r.amount : 0), 0), pOut = pend.reduce((a, p) => a + (p.r.type === 'out' ? p.r.amount : 0), 0);
  const sig = (a, b) => [a ? '+' + money(a) : '', b ? '−' + money(b) : ''].filter(Boolean).join(' / ');
  const lines = [];
  if (MF && MF.out) lines.push(`Despesas: ${money(MF.cash)} em contas + ${money(MF.invoices)} em faturas de cartão${MF.reserve ? ` (${money(MF.reserve)} são reserva do teto, ainda não gastos)` : ''}.`);
  if (!future && T.pendCount) lines.push(`Ainda não pagos: ${sig(T.pendIn, T.pendOut)}.`);
  const invDue = future ? [] : Core.invoicesFor(Core.withPlanned(S, today(), ymC), ymC, today()).filter(f => !f.paid && f.total > 0);
  const invOpen = Core.round2(invDue.reduce((a, f) => a + f.total, 0));
  if (invOpen && !(MF && invOpen === MF.invoices)) lines.push(`Faturas de cartão a pagar neste mês: ${money(invOpen)}.`);
  if (pend.length && !MF) lines.push(`Com os recorrentes que ainda vão entrar (${sig(pIn, pOut)}), o mês deve fechar em ${money(bal + pIn - pOut)}.`);
  $('hProj').textContent = lines.join(' ');
  // Só o que já foi pago e recebido (previstos ficam de fora).
  const PD = Core.monthPaid(S, ymKey(cur));
  const pct = PD.inc ? Math.min(100, PD.out / PD.inc * 100) : (PD.out ? 100 : 0);
  $('hSpentBar').style.width = pct + '%';
  $('hSpentTxt').textContent = PD.inc ? `Gastou ${Math.round(PD.out / PD.inc * 100)}% do que já recebeu (só pagos e recebidos)` : (PD.out ? 'Nada recebido ainda neste mês' : '');
  fitHero();

  // categories (ranked horizontal bars)
  const by = {};
  if (future) Object.assign(by, MF.cats);
  else tx.filter(t => t.type === 'out').forEach(t => by[t.cat] = (by[t.cat] || 0) + t.amount);
  let rows = Object.entries(by).map(([id, v]) => ({ c: catById(id), v }));
  if (future && MF.invoices > 0) rows.push({ c: { name: 'Faturas de cartão', color: 8 }, v: MF.invoices });
  rows.sort((a, b) => b.v - a.v);
  if (rows.length > 7) {
    const rest = rows.slice(6).reduce((a, r) => a + r.v, 0);
    rows = rows.slice(0, 6).concat({ c: { name: 'Demais categorias', color: 8 }, v: rest });
  }
  const max = rows[0]?.v || 1;
  $('catHint').textContent = rows.length ? `${money(catOut)} em despesas ${future ? 'previstas' : 'lançadas no mês, com as compras no cartão'}, por categoria` : '';
  $('catChart').innerHTML = rows.length ? rows.map(r => `
    <div class="cat" data-tip="${esc(r.c.name)}: ${esc(money(r.v))} (${(r.v / catOut * 100).toFixed(1).replace('.', ',')}% das despesas)">
      <span class="n"><i class="dot" style="background:${col(r.c.color)}"></i>${esc(r.c.name)}</span>
      <span class="v">${esc(money(r.v))}<small>${Math.round(r.v / catOut * 100)}%</small></span>
      <span class="b"><i style="width:${(r.v / max * 100).toFixed(1)}%;background:${col(r.c.color)}"></i></span>
    </div>`).join('') : `<div class="empty">Sem despesas neste mês.<br><button type="button" class="btn sm em" data-new="out">Lançar despesa</button></div>`;

  // last 6 months
  const ms = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(cur.getFullYear(), cur.getMonth() - i, 1); const t = monthTx(d), f = Core.monthForecast(S, today(), ymKey(d)); ms.push(f ? { d, i: f.inc, o: f.out } : { d, i: sum(t, 'in'), o: sum(t, 'out') }); }
  const mx = Math.max(1, ...ms.map(m => Math.max(m.i, m.o)));
  $('monthsChart').innerHTML = ms.map((m, k) => `
    <div class="mcol${k === 5 ? ' on' : ''}" data-m="${ymKey(m.d)}" data-tip="${esc(cap(MESES[m.d.getMonth()]))} ${m.d.getFullYear()}&#10;Receitas: ${esc(money(m.i))}&#10;Despesas: ${esc(money(m.o))}&#10;Saldo: ${esc(money(m.i - m.o))}">
      <div class="mbars"><i class="in" style="height:${m.i / mx * 100}%"></i><i class="out" style="height:${m.o / mx * 100}%"></i></div>
      <span>${MESES[m.d.getMonth()].slice(0, 3)}</span>
    </div>`).join('');
  $('monthsTbl').innerHTML = '<tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Saldo</th></tr>' +
    ms.map(m => `<tr><td>${MESES[m.d.getMonth()].slice(0,3)}/${String(m.d.getFullYear()).slice(2)}</td><td>${money(m.i)}</td><td>${money(m.o)}</td><td>${money(m.i - m.o)}</td></tr>`).join('');

  // goals summary
  const gs = S.goals.slice().sort((a, b) => (a.saved >= a.target) - (b.saved >= b.target)).slice(0, 3);
  $('homeGoals').innerHTML = gs.length ? gs.map(g => {
    const p = g.target ? Math.min(100, g.saved / g.target * 100) : 0, left = Math.max(0, g.target - g.saved);
    return `<div class="mini"><div class="t"><b>${esc(g.name)}</b><span>${left ? 'faltam ' + esc(money(left)) : 'concluída'}</span></div><div class="gbar"><i style="width:${p}%"></i></div></div>`;
  }).join('') : `<div class="empty">Nenhuma meta ainda.<br><button type="button" class="btn sm em" data-goal-new>Criar meta</button></div>`;

  // recent
  const rec = tx.slice().sort(byDateDesc).slice(0, 5);
  $('homeTx').innerHTML = rec.length ? rec.map(txItem).join('') : `<li class="empty">Nada lançado neste mês.</li>`;
}
const byDateDesc = (a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0);

function txItem(t) {
  const c = catById(t.cat);
  const d = parseDate(t.date);
  const prev = t.status === 'previsto';
  return `<li class="tx${prev ? ' plan' : ''}" data-tx="${esc(t.id)}" tabindex="0" role="button" aria-label="Editar ${esc(t.desc || c.name)}">
    <span class="ic" style="background:${col(c.color)}">${esc(c.name.charAt(0))}</span>
    <span><div class="d">${esc(t.desc || c.name)}</div><div class="m">${esc(c.name)} · ${d.getDate()} ${MESES[d.getMonth()].slice(0,3)}${t.rec ? '<span class="rc" title="Recorrente">↻ mensal</span>' : ''}${prev ? `<span class="rc">${t.type === 'in' ? 'a receber' : 'a pagar'}</span>` : ''}${cardById(t.card) ? `<span class="rc">${t.type === 'in' ? 'Estorno · ' : ''}${esc(cardById(t.card).name)}${t.n > 1 ? ' · ' + t.n + 'x' : ''}</span>` : ''}</div></span>
    <span class="a ${prev ? '' : t.type}">${t.type === 'in' ? '+' : '−'} ${esc(money(t.amount))}</span>
    ${prev ? `<button type="button" class="btn sm ghost" data-pay="${esc(t.id)}" aria-label="Marcar ${esc(t.desc || c.name)} como ${t.type === 'in' ? 'recebido' : 'pago'}">${t.type === 'in' ? 'Recebi' : 'Paguei'}</button>` : ''}
  </li>`;
}

function invoiceRow(i) {
  const t = i.tx, c = catById(t.cat);
  return `<li class="tx${t.virtual ? ' plan' : ''}" ${t.virtual ? `data-rec="${esc(t.rec)}"` : `data-tx="${esc(t.id)}"`} tabindex="0" role="button" aria-label="Editar ${esc(t.desc || c.name)}">
    <span class="ic" style="background:${col(c.color)}">${esc(c.name.charAt(0))}</span>
    <span><div class="d">${esc(t.desc || c.name)}${i.n > 1 ? ` (${i.k}/${i.n})` : ''}</div><div class="m">${esc(c.name)} · ${t.virtual ? 'recorrente, prevista para' : i.credit ? 'estorno em' : 'compra em'} ${dm(t.date)}</div></span>
    <span class="a${i.credit ? ' in' : ''}">${i.credit ? '+' : '−'} ${esc(money(Math.abs(i.amount)))}</span></li>`;
}
function priorInfo(c) {
  const ks = Object.keys(c.prior || {}).sort(), ym0 = ymKey(new Date()), fut = ks.filter(k => k >= ym0);
  if (!fut.length) return '';
  return ` · parcelas antigas: ${money(fut.reduce((a, k) => a + c.prior[k], 0))} até ${ymShort(fut.at(-1))}`;
}
function renderInvoices() {
  const ym = ymKey(cur), invs = Core.invoicesFor(Core.withPlanned(S, today(), ym), ym, today()).map(f => { // inclui os recorrentes no cartão que ainda vão entrar
    // a reserva do teto é só previsão: aparece à parte, para o valor bater com a fatura do banco
    const res = Core.round2(f.items.reduce((a, i) => a + (i.tx.reserve ? i.amount : 0), 0));
    return { ...f, res, total: Math.max(0, Core.round2(f.total - res)), items: f.items.filter(i => !i.tx.reserve) };
  });
  const mes = MESES[cur.getMonth()];
  // home
  $('homeInv').innerHTML = !S.cards.length
    ? `<div class="empty">Cadastre seus cartões para ver as faturas de cada mês.<br><button type="button" class="btn sm em" data-newcard>Cadastrar cartão</button></div>`
    : invs.map(f => `<div class="minv"><b>${esc(f.card.name)}</b><span class="v">${esc(money(f.total))}</span>
        <span class="m ${f.state}">${INV_LABEL[f.state]} · vence ${dm(f.dueDate)}</span></div>`).join('');
  // teto
  if (S.cardCap > 0) {
    const sp = Core.cardSpend(S, ym), st = budStatus(sp, S.cardCap);
    $('capBox').innerHTML = `<article class="card cap"><h2>Compras novas no cartão em ${mes}</h2>
      <div class="bd ${st.cls}"><span class="n">Todos os cartões</span><span class="v">${esc(money(sp))} <small>/ ${esc(money(S.cardCap))}</small></span>
      <span class="b" role="progressbar" aria-label="Teto de compras no cartão" aria-valuenow="${Math.round(st.p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, st.p).toFixed(1)}%"></i></span>
      <span class="s">${st.icon}${esc(st.txt)} · ${Math.round(st.p)}%</span></div></article>`;
  } else $('capBox').innerHTML = S.cards.length ? `<p class="hint cap">Defina um teto mensal de compras no cartão em <a href="#ajustes" class="link">Ajustes</a>.</p>` : '';
  $('invPriorW').hidden = !S.cards.length;
  if (!S.cards.length) {
    $('invHint').textContent = '';
    $('invList').innerHTML = `<div class="card empty">Nenhum cartão cadastrado. Cadastre o dia de fechamento e de vencimento de cada cartão para o app montar as faturas.<br><button type="button" class="btn sm em" data-newcard>Cadastrar cartão</button></div>`;
    return;
  }
  const tot = invs.reduce((a, f) => a + f.total, 0), open = invs.filter(f => !f.paid).reduce((a, f) => a + f.total, 0);
  $('invHint').textContent = `Faturas que vencem em ${mes}: ${money(tot)}` + (open && open !== tot ? ` · ${money(open)} a pagar` : '');
  $('invList').innerHTML = invs.map(f => `<article class="card goal inv">
    <div class="t"><span class="nm">${esc(f.card.name)}</span><span class="st ${f.state}">${f.state === 'vencida' ? ICON_OVER.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"') + ' ' : ''}${INV_LABEL[f.state]}</span></div>
    <p class="left">${esc(money(f.total))}<small>Fecha em ${dm(f.closeDate)} · vence em ${dm(f.dueDate)}${f.paid ? ' · paga' : ''}</small></p>
    ${f.total > 0 || f.paid ? `<div class="acts">${f.paid
      ? `<button type="button" class="btn sm ghost" data-invpay="${esc(f.key)}">Desmarcar pagamento</button>`
      : `<button type="button" class="btn sm em" data-invpay="${esc(f.key)}">Marcar como paga</button>`}</div>` : ''}
    ${f.prior ? `<p class="hint">Inclui ${esc(money(f.prior))} de parcelas já contratadas.</p>` : ''}
    ${f.res ? `<p class="hint">Fora do valor: ${esc(money(f.res))} de reserva do teto, contada só na previsão.</p>` : ''}
    ${f.carry ? `<p class="hint">Desconta ${esc(money(-f.carry))} de crédito da fatura anterior.</p>` : ''}
    ${f.items.length ? `<details><summary>${f.items.length} ${f.items.length > 1 ? 'itens' : 'item'}</summary><ul class="txlist">${f.items.map(invoiceRow).join('')}</ul></details>` : f.prior ? '' : '<p class="hint">Nenhuma compra nesta fatura.</p>'}
  </article>`).join('');
}

/* ---------- imposto das NFs ---------- */
const nextYm = () => Core.addYm(ymKey(new Date()), 1); // padrão do primeiro vencimento: mês seguinte à ativação
function renderTax() {
  const T = S.tax || Core.cleanTax(null, S.tx), outs = S.cats.filter(c => c.type === 'out');
  const nf = S.hospitals.filter(h => h.nf === true).map(h => h.name);
  const next = S.tx.filter(t => t.tax && t.status === 'previsto' && t.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0];
  $('taxHint').textContent = (nf.length ? `Hospitais com NF: ${nf.join(', ')}.` : 'Nenhum hospital marcado com “Emito NF por este hospital” (Plantões > Hospitais).')
    + (T.on && next ? ` Próximo: ${money(next.amount)} em ${dmy(next.date)}${next.date.slice(0, 4) !== today().slice(0, 4) ? ' de ' + next.date.slice(0, 4) : ''} (NFs de ${Core.ymLabel(next.tax)}).` : '');
  if ($('taxForm').contains(document.activeElement)) return;
  $('taxOn').checked = T.on;
  $('taxPct').value = String(T.pct).replace('.', ',');
  $('taxDay').value = T.day; $('taxDelay').value = T.delay;
  $('taxFrom').value = T.from || nextYm();
  $('taxCat').innerHTML = outs.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('taxCat').value = outs.some(c => c.id === T.cat) ? T.cat : (outs.some(c => c.id === 'out-outros') ? 'out-outros' : (outs[0] || {}).id || '');
}
$('taxForm').addEventListener('submit', e => {
  e.preventDefault();
  const err = m => { $('taxErr').textContent = m; };
  const pct = Number(String($('taxPct').value).replace(',', '.')), day = Number($('taxDay').value), delay = Number($('taxDelay').value), from = $('taxFrom').value, cat = $('taxCat').value;
  if (!(pct > 0 && pct <= 100)) return err('Percentual entre 0 e 100.');
  if (!(Number.isInteger(day) && day >= 1 && day <= 31)) return err('Dia do vencimento entre 1 e 31.');
  if (!(Number.isInteger(delay) && delay >= 0 && delay <= 12)) return err('Meses após o plantão entre 0 e 12.');
  if (!/^\d{4}-\d\d$/.test(from)) return err('Escolha o primeiro mês de vencimento.');
  if (!cat) return err('Escolha a categoria.');
  err('');
  const before = snapshot(), on = $('taxOn').checked;
  S.tax = { on, pct: Math.round(pct * 100) / 100, day, delay, cat, from };
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  commit(on ? 'Imposto das NFs ligado' : 'Imposto das NFs salvo (desligado)', before);
});

/* ---------- plantões ---------- */
const PLANT_CAT = 'in-plantoes';
const plt = n => `${n} ${n === 1 ? 'plantão' : 'plantões'}`;
const hospById = id => (S.hospitals || []).find(h => h.id === id);
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const COR = ['azul', 'laranja', 'verde-água', 'amarelo', 'rosa', 'verde', 'roxo', 'vermelho', 'cinza'];
const hrs = n => (Math.round(n * 10) / 10).toLocaleString('pt-BR') + '\u00a0h';
const ymOf = d => d.slice(0, 7);
const dmY = s => dm(s) + (s.slice(0, 4) !== today().slice(0, 4) ? ' de ' + s.slice(0, 4) : '');
const realShifts = () => S.shifts.filter(x => !Core.isEst(x) && hospById(x.hosp));
const byStart = (a, b) => a.date.localeCompare(b.date) || Core.shiftInfo(S, a).start.localeCompare(Core.shiftInfo(S, b).start);
function shiftTime(x) {
  const i = Core.shiftInfo(S, x), e = Core.shiftEnd(S, x);
  return `${i.start}–${e.time}${e.days ? (e.days === 1 ? ' do dia seguinte' : ` (+${e.days} dias)`) : ''} · ${hrs(i.dur)}`;
}
let calSel = null;
function renderShifts() {
  const groups = Core.shiftGroups(S), recv = S.tx.filter(t => t.shift && t.status === 'previsto').sort((a, b) => a.date.localeCompare(b.date));
  const totRecv = recv.reduce((a, t) => a + t.amount, 0), ym = ymKey(cur), mes = MESES[cur.getMonth()];
  const gs = Object.values(groups).filter(g => g.ym === ym);
  // home
  if (!S.hospitals.length) $('homeShift').innerHTML = `<div class="empty">Cadastre os hospitais com valor, dia de pagamento e atraso para o app prever quando cada plantão vai cair.<br><button type="button" class="btn sm em" data-newhosp>Cadastrar hospital</button></div>`;
  else {
    const nx = recv[0], n = gs.reduce((a, g) => a + g.count, 0), bk = gs.reduce((a, g) => a + g.booked, 0), tot = gs.reduce((a, g) => a + g.total, 0);
    $('homeShift').innerHTML = `<p class="pbig">${esc(money(totRecv))}</p><p class="hint">A receber de plantões${nx ? ` · próximo: ${esc(money(nx.amount))} em ${dm(nx.date)}${nx.date < today() ? ' (atrasado)' : ''}` : ''}.</p>
      <p class="hint">${n ? `${plt(n)} em ${mes}${bk ? ` (${bk} agendado${bk > 1 ? 's' : ''})` : ''}` : `Nenhum plantão em ${mes}`}${tot ? ` · ${esc(money(tot))} previsto` : ''}</p>
      <button type="button" class="btn sm em" data-newshift>Lançar plantão</button>`;
  }
  renderCal(groups);
  renderEst();
  // a receber
  $('shRecvHint').textContent = recv.length ? `Total: ${money(totRecv)}. Ao receber, confirme o valor que caiu na conta.` : '';
  $('shRecv').innerHTML = recv.length ? recv.map(t => {
    const g = groups[t.shift], h = g && hospById(g.hosp), late = t.date < today();
    return `<li class="tx plan" data-tx="${esc(t.id)}" tabindex="0" role="button" aria-label="Ver ${esc(t.desc)}">
      <span class="ic" style="background:${col(h ? h.color : 8)}">${esc((h ? h.name : 'P').charAt(0))}</span>
      <span><div class="d">${esc(h ? h.name : t.desc)}</div><div class="m">${g ? `Plantões de ${Core.ymLabel(g.ym)} · ${g.count ? plt(g.count) : 'estimativa'} · ` : ''}${late ? 'atrasado, era para ' : 'previsto para '}${dm(t.date)}</div></span>
      <span class="a">+ ${esc(money(t.amount))}</span>
      <button type="button" class="btn sm ghost" data-recv="${esc(t.id)}" aria-label="Receber ${esc(t.desc)}">Recebi</button></li>`;
  }).join('') : `<li class="empty">${S.shifts.length ? 'Nada a receber.' : 'Lance seus plantões para ver aqui o que vai entrar.'}</li>`;
  // mês
  $('shMonthT').textContent = `Plantões de ${mes}${cur.getFullYear() !== new Date().getFullYear() ? ' de ' + cur.getFullYear() : ''}`;
  const hs = S.hospitals.filter(h => S.shifts.some(x => x.hosp === h.id && ymOf(x.date) === ym));
  $('shMonth').innerHTML = !S.hospitals.length ? `<div class="empty">Nenhum hospital cadastrado.<br><button type="button" class="btn sm em" data-newhosp>Cadastrar hospital</button></div>`
    : !hs.length ? '<p class="empty">Nenhum plantão neste mês.</p>'
    : hs.map(h => {
      const list = S.shifts.filter(x => x.hosp === h.id && ymOf(x.date) === ym).sort((a, b) => (Core.isEst(b) - Core.isEst(a)) || byStart(a, b));
      const g = groups[Core.shiftKey(h.id, ym)], t = S.tx.find(x => x.shift === g.key), pay = Core.shiftPayDate(h, ym);
      let m = `Pagamento previsto em ${dm(pay)}${pay.slice(0, 4) !== ym.slice(0, 4) ? ' de ' + pay.slice(0, 4) : ''}`, diff = false;
      if (t && t.status === 'pago') { m = `Recebido ${money(t.amount)} em ${dm(t.date)}`; if (Math.abs(t.amount - g.total) >= 0.01) { m += ` · esperado ${money(g.total)}`; diff = true; } }
      const cnt = g.count ? plt(g.count) : 'só estimativa';
      return `<div class="shg"><div class="shg-h"><b>${esc(h.name)}</b><span class="v">${esc(money(g.total))}</span>
        <span class="m${diff ? ' diff' : ''}">${cnt} · ${esc(m)}</span></div>
        <ul class="txlist">${list.map(x => {
          const est = Core.isEst(x), i = Core.shiftInfo(S, x);
          return `<li class="tx${est && g.count ? ' muted' : ''}" data-shift="${esc(x.id)}" tabindex="0" role="button" aria-label="Editar ${est ? 'estimativa' : 'plantão de ' + dm(x.date)}">
          <span class="ic" style="background:${col(h.color)}">${est ? 'E' : parseDate(x.date).getDate()}</span>
          <span><div class="d">${est ? 'Estimativa do mês' : `${cap(WD[parseDate(x.date).getDay()])}, ${dm(x.date)}`}</div><div class="m">${est ? (g.count ? 'Substituída pela soma dos plantões lançados' : 'Vale até você lançar os plantões') : `${esc(shiftTime(x))} · ${i.st}`}</div></span>
          <span class="a">${esc(money(x.value))}</span></li>`;
        }).join('')}</ul></div>`;
    }).join('');
  // hospitais
  $('hospList').innerHTML = S.hospitals.length ? S.hospitals.map(h => `<li class="tx" data-hosp="${esc(h.id)}" tabindex="0" role="button" aria-label="Editar ${esc(h.name)}">
    <span class="ic" style="background:${col(h.color)}">${esc(h.name.charAt(0))}</span>
    <span><div class="d">${esc(h.name)}</div><div class="m">Paga dia ${h.payDay} · ${h.delay ? h.delay + (h.delay > 1 ? ' meses' : ' mês') + ' depois' : 'no mesmo mês'} · ${esc(Core.shiftInfo(S, { hosp: h.id }).start)}, ${hrs(Core.shiftInfo(S, { hosp: h.id }).dur)}</div></span>
    <span class="a">${esc(money(h.value))}</span></li>`).join('') : '<li class="empty">Nenhum hospital ainda.</li>';
}
// calendário
function renderCal(groups) {
  const ym = ymKey(cur), y = cur.getFullYear(), m = cur.getMonth(), td = today();
  $('calT').textContent = `${cap(MESES[m])} ${y}`;
  const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), by = {};
  realShifts().forEach(x => { if (ymOf(x.date) === ym) (by[x.date] = by[x.date] || []).push(x); });
  let h = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((w, i) => `<span class="wd" role="columnheader" aria-label="${WD[i]}">${w}</span>`).join('');
  for (let i = 0; i < first; i++) h += '<span aria-hidden="true"></span>';
  for (let d = 1; d <= days; d++) {
    const ds = `${ym}-${String(d).padStart(2, '0')}`, list = (by[ds] || []).sort(byStart);
    const dots = list.slice(0, 3).map(x => `<i style="background:${col(hospById(x.hosp).color)}"></i>`).join('') + (list.length > 3 ? `<b>+${list.length - 3}</b>` : '');
    h += `<button type="button" data-cday="${ds}" class="${ds === td ? 'today' : ''}${ds === calSel ? ' sel' : ''}" aria-pressed="${ds === calSel}" aria-label="${d} de ${MESES[m]}${ds === td ? ', hoje' : ''}: ${list.length ? plt(list.length) + ' (' + list.map(x => hospById(x.hosp).name).join(', ') + ')' : 'sem plantão'}"><span>${d}</span><span class="dots">${dots}</span></button>`;
  }
  $('cal').innerHTML = h;
  $('calLeg').innerHTML = S.hospitals.map(x => `<span><i style="background:${col(x.color)}"></i>${esc(x.name)}</span>`).join('');
  // dia escolhido
  const sel = calSel && ymOf(calSel) === ym ? calSel : null;
  $('calDay').hidden = !sel;
  if (sel) {
    const list = (by[sel] || []).sort(byStart);
    $('calDay').innerHTML = `<h3>${cap(WD[parseDate(sel).getDay()])}, ${dmy(sel)}</h3>
      ${list.length ? `<ul>${list.map(x => {
        const hh = hospById(x.hosp), i = Core.shiftInfo(S, x), ov = Core.shiftOverlaps(S, x, [x.id]).length;
        return `<li><i class="dt" style="background:${col(hh.color)}"></i><div><div class="d">${esc(hh.name)} · ${esc(money(x.value))}</div>
          <div class="m">${esc(shiftTime(x))} · ${i.st}${ov ? ' · <span class="warn">sobrepõe outro plantão</span>' : ''}</div></div>
          <div class="acts"><button type="button" class="btn sm ghost" data-shift="${esc(x.id)}">Editar</button><button type="button" class="btn sm ghost red" data-shdel="${esc(x.id)}">Excluir</button></div></li>`;
      }).join('')}</ul>` : '<p class="hint">Nenhum plantão neste dia.</p>'}
      <div><button type="button" class="btn sm em" data-newshift="${sel}">Adicionar plantão neste dia</button></div>`;
  }
  // resumo do mês por hospital
  const gs = S.hospitals.map(x => groups[Core.shiftKey(x.id, ym)]).filter(Boolean);
  if (!S.hospitals.length) { $('calSum').innerHTML = `<p class="empty">Cadastre um hospital para lançar plantões.<br><button type="button" class="btn sm em" data-newhosp>Cadastrar hospital</button></p>`; return; }
  if (!gs.length) { $('calSum').innerHTML = `<p class="hint">Nenhum plantão em ${MESES[m]}. Toque em um dia para adicionar.</p>`; return; }
  const n = gs.reduce((a, g) => a + g.count, 0), hours = gs.reduce((a, g) => a + g.hours, 0), tot = gs.reduce((a, g) => a + g.total, 0);
  $('calSum').innerHTML = gs.map(g => {
    const hh = hospById(g.hosp);
    let m2 = g.count ? `${plt(g.count)} · ${hrs(g.hours)}${g.booked ? ` · ${g.booked} agendado${g.booked > 1 ? 's' : ''}` : ''}` : 'Nenhum plantão lançado';
    if (g.est && g.count) m2 += g.missing ? ` · estimativa ${esc(money(g.est))}, <b>faltam ${esc(money(g.missing))}</b>` : g.over ? ` · passou ${esc(money(g.over))} da estimativa de ${esc(money(g.est))}` : ` · chegou na estimativa de ${esc(money(g.est))}`;
    else if (g.est) m2 += ` · vale a estimativa de ${esc(money(g.est))}`;
    return `<div class="r"><i class="dt" style="background:${col(hh.color)}"></i><b>${esc(hh.name)}</b><span class="v">${esc(money(g.total))}</span><span class="m">${m2}</span></div>`;
  }).join('') + `<div class="r tot"><span></span><span>Total do mês · ${plt(n)} · ${hrs(hours)}</span><span class="v">${esc(money(tot))}</span></div>`;
}
$('calPrev').onclick = () => shiftMonth(-1);
$('calNext').onclick = () => shiftMonth(1);
// estimativas: lançamentos com valor bem acima do plantão
function renderEst() {
  const list = Core.estCandidates(S);
  $('estCard').hidden = !list.length;
  if (!list.length) return;
  const keep = new Set([...$('estList').querySelectorAll('input:checked')].map(i => i.value));
  $('estList').innerHTML = list.map(x => {
    const h = hospById(x.hosp), r = x.value / h.value;
    return `<li><label><input type="checkbox" value="${esc(x.id)}"${keep.has(x.id) ? ' checked' : ''}><i class="dt" style="background:${col(h.color)}"></i>
      <span><b>${esc(h.name)} · ${esc(money(x.value))}</b><small>${esc(dmY(x.date))} · ${Core.ymLabel(ymOf(x.date))} · cerca de ${r.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}× o plantão de ${esc(money(h.value))}</small></span></label></li>`;
  }).join('');
}
const estPicked = () => [...$('estList').querySelectorAll('input:checked')].map(i => S.shifts.find(x => x.id === i.value)).filter(Boolean);
$('estConv').onclick = async () => {
  let list = estPicked();
  if (!list.length) { toast('Marque os lançamentos que são totais do mês'); return; }
  list = await guardReceived(list, 'converter'); if (!list) return;
  const before = snapshot();
  list.forEach(x => { x.kind = 'est'; });
  commit(list.length > 1 ? `${list.length} lançamentos viraram estimativa` : 'Lançamento virou estimativa', before);
};
$('estKeep').onclick = () => {
  const list = estPicked();
  if (!list.length) { toast('Marque os lançamentos que são plantões mesmo'); return; }
  const before = snapshot();
  list.forEach(x => { x.notEst = true; });
  commit('Mantidos como plantão', before);
};
// Plantões de meses já recebidos só mudam se você confirmar. Devolve a lista a alterar ou null.
async function guardReceived(list, verb, after) {
  const isRec = y => Core.shiftReceived(S, y.hosp, ymOf(y.date)) || (after && after(y) && Core.shiftReceived(S, ...after(y)));
  const rec = list.filter(isRec);
  if (!rec.length) return list;
  const meses = [...new Set(rec.map(y => `${hospById(y.hosp)?.name || 'Hospital'} (${Core.ymLabel(ymOf(y.date))})`))].join(', ');
  const all = rec.length === list.length;
  const v = await choice('Plantão de mês já recebido', `<p>${rec.length === 1 ? 'Um plantão' : rec.length + ' plantões'} ${all && list.length > 1 ? '' : 'desta escolha '}já ${rec.length === 1 ? 'foi recebido' : 'foram recebidos'}: ${esc(meses)}.</p><p>O valor que caiu na conta não muda. Quer ${verb} mesmo assim?</p>`, [
    { v: 'some', label: 'Só os não recebidos', hidden: all },
    { v: 'all', label: all ? (list.length > 1 ? `Sim, ${verb} todos` : `Sim, ${verb}`) : `${cap(verb)} todos` , cls: 'ghost' },
    { v: null, label: 'Cancelar', cls: 'ghost' }]);
  if (v === 'some') return list.filter(y => !isRec(y));
  if (v === 'all') return list;
  return null;
}
// Plantão de uma repetição: só este, este e os próximos, ou todos. Devolve a lista ou null.
async function seriesScope(x, verb) {
  const mates = x.series ? S.shifts.filter(y => y.series === x.series && y.id !== x.id) : [];
  if (!mates.length) return [x];
  const all = [x, ...mates].sort(byStart), next = all.filter(y => y.date >= x.date);
  const v = await choice(`${cap(verb)} plantão repetido`, `<p>Este plantão faz parte de uma repetição com ${all.length} datas.</p>`, [
    { v: 'one', label: 'Só este' },
    { v: 'next', label: `Este e os próximos (${next.length})`, cls: 'ghost', hidden: next.length === all.length || next.length === 1 },
    { v: 'all', label: `Todos (${all.length})`, cls: 'ghost' },
    { v: null, label: 'Cancelar', cls: 'ghost' }]);
  return v === 'one' ? [x] : v === 'next' ? next : v === 'all' ? all : null;
}
async function deleteShift(x) {
  let list = await seriesScope(x, 'excluir'); if (!list) return false;
  list = await guardReceived(list, 'excluir'); if (!list || !list.length) return false;
  const before = snapshot(), ids = new Set(list.map(y => y.id));
  S.shifts = S.shifts.filter(y => !ids.has(y.id));
  commit(list.length > 1 ? `${plt(list.length)} excluídos` : (Core.isEst(x) ? 'Estimativa excluída' : 'Plantão excluído'), before);
  return true;
}
// hospital
let editHosp = null, pickColor = 0;
function hospHint() {
  const pay = Math.round(Number($('hPay').value)), delay = Math.max(0, Math.round(Number($('hDelay').value) || 0));
  if (!(pay >= 1 && pay <= 31)) { $('hHint').textContent = ''; return; }
  const ym = ymKey(new Date()), d = Core.shiftPayDate({ payDay: pay, delay }, ym);
  $('hHint').textContent = `Exemplo: plantões feitos em ${MESES[new Date().getMonth()]} serão pagos em ${dmy(d)}${d.slice(0, 4) !== ym.slice(0, 4) ? ' de ' + d.slice(0, 4) : ''}.`;
}
['hPay', 'hDelay'].forEach(i => $(i).addEventListener('input', hospHint));
const usedColors = () => S.hospitals.filter(h => !editHosp || h.id !== editHosp.id).map(h => h.color);
function drawColors() {
  const used = usedColors(), full = COR.every((_, i) => used.includes(i));
  $('hColors').innerHTML = COR.map((c, i) => {
    const dis = !full && used.includes(i) && i !== pickColor;
    return `<button type="button" role="radio" data-hc="${i}" class="${i === pickColor ? 'on' : ''}" aria-checked="${i === pickColor}" aria-label="${c}${dis ? ', já usada' : ''}" style="background:${col(i)}"${dis ? ' disabled' : ''}></button>`;
  }).join('');
  const who = S.hospitals.find(h => h.color === pickColor && (!editHosp || h.id !== editHosp.id));
  $('hColorHint').textContent = full ? (who ? `Todas as cores estão em uso; ${who.name} também usa ${COR[pickColor]}.` : 'Todas as cores estão em uso.') : `${cap(COR[pickColor])}. Cores apagadas já são de outro hospital.`;
}
$('hColors').addEventListener('click', e => { const b = e.target.closest('[data-hc]'); if (!b || b.disabled) return; pickColor = Number(b.dataset.hc); drawColors(); });
function openHosp(h) {
  editHosp = h || null;
  $('hospTitle').textContent = h ? 'Editar hospital' : 'Novo hospital';
  $('hName').value = h ? h.name : ''; $('hValue').value = h ? fmtInput(h.value) : '';
  $('hPay').value = h ? h.payDay : ''; $('hDelay').value = h ? h.delay : 1;
  const inf = h ? Core.shiftInfo(S, { hosp: h.id }) : { start: Core.DEF_START, dur: Core.DEF_DUR };
  $('hStart').value = inf.start; $('hDur').value = String(inf.dur);
  $('hNf').checked = !!(h && h.nf === true);
  const used = usedColors();
  pickColor = h && Number.isInteger(h.color) ? h.color : ([0, 2, 1, 4, 6, 3, 5, 7, 8].find(i => !used.includes(i)) ?? 8);
  drawColors();
  $('hospDel').hidden = !h; $('hospErr').textContent = ''; hospHint();
  $('hospDlg').showModal();
}
$('hospForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('hName').value.trim(), value = parseMoney($('hValue').value), payDay = Math.round(Number($('hPay').value)), delay = Math.round(Number($('hDelay').value));
  const start = $('hStart').value, dur = Number(String($('hDur').value).replace(',', '.'));
  if (!name) { $('hospErr').textContent = 'Dê um nome ao hospital.'; return; }
  if (!(value >= 0)) { $('hospErr').textContent = 'Informe o valor do plantão.'; return; }
  if (!(payDay >= 1 && payDay <= 31)) { $('hospErr').textContent = 'Dia do pagamento entre 1 e 31.'; return; }
  if (!(delay >= 0 && delay <= 12)) { $('hospErr').textContent = 'Atraso entre 0 e 12 meses.'; return; }
  if (!/^\d\d:\d\d$/.test(start)) { $('hospErr').textContent = 'Informe o horário de início padrão.'; return; }
  if (!(dur >= 0.5 && dur <= 48)) { $('hospErr').textContent = 'Duração padrão entre 0,5 e 48 horas.'; return; }
  const before = snapshot();
  if (editHosp) {
    const h = hospById(editHosp.id), inf = Core.shiftInfo(S, { hosp: h.id });
    Object.assign(h, { name, value, payDay, delay });
    if (h.color !== pickColor) h.color = pickColor;
    // só grava início/duração se mudaram (plantões antigos sem horário próprio passam a usar o novo padrão)
    if (start !== inf.start) h.start = start;
    if (dur !== inf.dur) h.dur = dur;
    const nf = $('hNf').checked; if (nf !== (h.nf === true)) h.nf = nf;
  } else { const h = { id: 'hosp-' + uid(), name, value, payDay, delay, color: pickColor, start, dur }; if ($('hNf').checked) h.nf = true; S.hospitals.push(h); }
  $('hospDlg').close();
  commit(editHosp ? 'Hospital atualizado' : 'Hospital cadastrado', before);
});
$('hospDel').onclick = async () => {
  const h = editHosp, n = S.shifts.filter(x => x.hosp === h.id).length;
  $('hospDlg').close();
  if (!await ask(`Excluir “${h.name}”?`, `${n ? `${plt(n)} e as receitas ainda não recebidas deste hospital serão excluídos. ` : ''}Receitas já recebidas continuam nos lançamentos.`)) return;
  const before = snapshot();
  S.hospitals = S.hospitals.filter(x => x.id !== h.id);
  S.shifts = S.shifts.filter(x => x.hosp !== h.id);
  commit('Hospital excluído', before);
};
// plantão
let editShift = null, pickHosp = null, pickDur = Core.DEF_DUR, stTouched = false, rType = 'none', rDays = [], prevOff = new Set();
const isEstMode = () => $('kEst').checked;
const curDur = () => pickDur === 'other' ? Number(String($('sDurN').value).replace(',', '.')) : pickDur;
const curSt = () => $('stAg').checked ? 'agendado' : 'feito';
function setDur(d) {
  pickDur = [6, 12, 24].includes(Number(d)) ? Number(d) : d === 'other' ? 'other' : 'other';
  if (pickDur === 'other' && d !== 'other') $('sDurN').value = String(d);
  $('sDur').querySelectorAll('[data-dur]').forEach(b => { const on = b.dataset.dur === String(pickDur); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('sDurN').hidden = pickDur !== 'other';
}
function autoSt() { if (!stTouched) { const ag = $('sDate').value > today(); $('stAg').checked = ag; $('stFe').checked = !ag; } }
function drawHospChips() {
  $('sHosp').innerHTML = S.hospitals.map(h => `<button type="button" data-ph="${esc(h.id)}" class="${h.id === pickHosp ? 'on' : ''}" aria-pressed="${h.id === pickHosp}"><i class="dot" style="background:${col(h.color)}"></i>${esc(h.name)}</button>`).join('');
  shiftHint();
}
function drawKind() {
  const est = isEstMode();
  $('kEstHint').hidden = !est; $('sDateW').hidden = est; $('sMonthW').hidden = !est; $('sTimeW').hidden = est;
  $('sRepW').hidden = est || !!editShift; $('shiftMore').hidden = !!editShift || est;
  $('sValueL').textContent = est ? 'Total estimado do mês' : 'Valor do plantão';
  shiftHint();
}
function shiftHint() {
  const h = hospById(pickHosp), est = isEstMode(), d = est ? ($('sMonth').value ? $('sMonth').value + '-01' : '') : $('sDate').value;
  const pay = h && d ? Core.shiftPayDate(h, ymOf(d)) : '';
  $('sHint').textContent = pay ? `Entra no pagamento de ${dmy(pay)}${pay.slice(0, 4) !== today().slice(0, 4) ? ' de ' + pay.slice(0, 4) : ''}.` : '';
  const inf = { start: $('sStart').value || Core.DEF_START, dur: curDur() };
  $('sEnd').textContent = !est && /^\d\d:\d\d$/.test(inf.start) && inf.dur > 0 ? (() => { const e = Core.shiftEnd(S, { hosp: pickHosp, ...inf }); return e.time + (e.days ? (e.days === 1 ? ' do dia seguinte' : ` (+${e.days} dias)`) : ''); })() : '—';
  drawOverlap();
  drawRepeat();
}
function cand(date) { return { hosp: pickHosp, date, start: $('sStart').value || Core.DEF_START, dur: curDur() }; }
const ovText = y => `${hospById(y.hosp).name}, ${dm(y.date)} ${Core.shiftInfo(S, y).start}–${Core.shiftEnd(S, y).time}`;
function drawOverlap() {
  const el = $('sOver'), d = $('sDate').value;
  el.hidden = true;
  if (isEstMode() || !d || !hospById(pickHosp) || !(curDur() > 0) || rType !== 'none' && !editShift) return;
  const ov = Core.shiftOverlaps(S, cand(d), editShift ? [editShift.id] : []);
  if (ov.length) { el.hidden = false; el.textContent = `Atenção: este horário se sobrepõe a ${ov.length > 1 ? ov.length + ' plantões' : 'outro plantão'} (${ov.slice(0, 2).map(ovText).join('; ')}${ov.length > 2 ? '…' : ''}). Você pode salvar mesmo assim.`; }
}
function rule() {
  if (rType === 'none') return { type: 'none' };
  const d = $('sDate').value, r = { type: rType === 'monthly' ? ($('rMonPos').checked ? 'monthlyPos' : 'monthlyDay') : rType };
  if (rType === 'weekly') { r.days = rDays.length ? rDays : [parseDate(d).getDay()]; r.every = Number($('rEveryW').value) || 1; }
  if (rType === 'days') r.every = Math.max(2, Number($('rEveryD').value) || 2);
  if ($('rEndCount').checked) r.count = Math.max(1, Number($('rCount').value) || 0); else r.until = $('rUntil').value;
  return r;
}
function drawRepeat() {
  if ($('sRepW').hidden) return;
  $('rType').querySelectorAll('[data-rt]').forEach(b => { const on = b.dataset.rt === rType; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const d = $('sDate').value;
  $('rWeekW').hidden = rType !== 'weekly'; $('rMonW').hidden = rType !== 'monthly'; $('rDaysW').hidden = rType !== 'days'; $('rEndW').hidden = rType === 'none';
  $('rCountW').hidden = !$('rEndCount').checked; $('rUntilW').hidden = !$('rEndDate').checked;
  if (!d) { $('rPrev').innerHTML = ''; $('rPrevH').textContent = ''; return; }
  const dd = parseDate(d), wd = dd.getDay(), p = Core.weekdayPos(d);
  const days = rDays.length ? rDays : [wd];
  $('rDays').innerHTML = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((w, i) => `<button type="button" data-rd="${i}" class="${days.includes(i) ? 'on' : ''}" aria-pressed="${days.includes(i)}" aria-label="${WD[i]}">${w}</button>`).join('');
  $('rMonDayL').textContent = `Todo dia ${dd.getDate()}`;
  const fem = wd >= 1 && wd <= 5; // segunda a sexta: "toda 2ª quinta"; sábado e domingo: "todo 2º sábado"
  $('rMonPosL').textContent = `${fem ? 'Toda' : 'Todo'} ${p.n === -1 ? (fem ? 'última' : 'último') : p.n + (fem ? 'ª' : 'º')} ${WD[wd]}${fem ? '-feira' : ''} do mês`;
  if (rType === 'none') { $('rPrev').innerHTML = ''; $('rPrevH').textContent = ''; return; }
  const r = rule();
  if (r.until !== undefined && !r.until) { $('rPrev').innerHTML = ''; $('rPrevH').textContent = 'Escolha a última data.'; return; }
  if (r.until && r.until < d) { $('rPrev').innerHTML = ''; $('rPrevH').textContent = 'A última data deve ser depois da primeira.'; return; }
  const dates = Core.repeatDates(d, r);
  const tmp = dates.map((x, i) => ({ id: '__p' + i, ...cand(x) }));
  const T = { hospitals: S.hospitals, shifts: S.shifts.concat(tmp.filter(y => !prevOff.has(y.date))) };
  const ovs = tmp.map(y => Core.shiftOverlaps(T, y, [y.id]));
  const on = dates.filter(x => !prevOff.has(x)).length, nov = tmp.filter((y, i) => !prevOff.has(y.date) && ovs[i].length).length;
  const capped = r.count ? dates.length < r.count : false;
  $('rPrevH').innerHTML = `${on} de ${plt(dates.length)} marcados. Desmarque as datas que não quer.${capped ? ' A repetição vai no máximo 2 anos à frente.' : ''}${nov ? ` <span class="warn">${nov} ${nov > 1 ? 'se sobrepõem' : 'se sobrepõe'} a outro plantão (!).</span>` : ''}`;
  $('rPrev').innerHTML = dates.map((x, i) => `<li><label><input type="checkbox" data-pd="${x}"${prevOff.has(x) ? '' : ' checked'}><span>${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][parseDate(x).getDay()]}, ${esc(dmY(x))}${ovs[i].length ? ' <span class="ov" title="Sobrepõe outro plantão">!</span>' : ''}</span></label></li>`).join('');
}
$('sDate').addEventListener('input', () => { autoSt(); shiftHint(); });
['sMonth', 'sStart', 'sDurN', 'rEveryW', 'rEveryD', 'rCount', 'rUntil'].forEach(i => $(i).addEventListener('input', shiftHint));
['kShift', 'kEst'].forEach(i => $(i).addEventListener('change', () => {
  if (isEstMode() && !$('sMonth').value) $('sMonth').value = ($('sDate').value || today()).slice(0, 7);
  if (!isEstMode() && !$('sDate').value) $('sDate').value = today();
  drawKind();
}));
['stAg', 'stFe'].forEach(i => $(i).addEventListener('change', () => { stTouched = true; }));
['rMonDay', 'rMonPos', 'rEndCount', 'rEndDate'].forEach(i => $(i).addEventListener('change', drawRepeat));
$('sDur').addEventListener('click', e => { const b = e.target.closest('[data-dur]'); if (!b) return; setDur(b.dataset.dur === 'other' ? 'other' : Number(b.dataset.dur)); if (pickDur === 'other') $('sDurN').focus(); shiftHint(); });
$('rType').addEventListener('click', e => { const b = e.target.closest('[data-rt]'); if (!b) return; rType = b.dataset.rt; prevOff.clear(); shiftHint(); });
$('rDays').addEventListener('click', e => {
  const b = e.target.closest('[data-rd]'); if (!b) return;
  const i = Number(b.dataset.rd), cur0 = rDays.length ? rDays : [parseDate($('sDate').value).getDay()];
  rDays = cur0.includes(i) ? cur0.filter(x => x !== i) : [...cur0, i];
  if (!rDays.length) rDays = cur0; // pelo menos um dia
  shiftHint();
});
$('rPrev').addEventListener('change', e => { const c = e.target.closest('[data-pd]'); if (!c) return; if (c.checked) prevOff.delete(c.dataset.pd); else prevOff.add(c.dataset.pd); drawRepeat(); });
$('sHosp').addEventListener('click', e => {
  const b = e.target.closest('[data-ph]'); if (!b) return;
  const prevH = hospById(pickHosp), v = parseMoney($('sValue').value), pi = prevH && Core.shiftInfo(S, { hosp: prevH.id });
  pickHosp = b.dataset.ph;
  const ni = Core.shiftInfo(S, { hosp: pickHosp });
  if (!isEstMode() && (!$('sValue').value || (prevH && v === prevH.value))) $('sValue').value = fmtInput(hospById(pickHosp).value);
  if (!editShift || !pi) { // segue o padrão do hospital enquanto não mexeu
    if (!pi || $('sStart').value === pi.start) $('sStart').value = ni.start;
    if (!pi || curDur() === pi.dur) setDur(ni.dur);
  }
  drawHospChips();
});
function openShift(x, date) {
  if (!S.hospitals.length) { openHosp(); toast('Cadastre um hospital primeiro'); return; }
  editShift = x || null;
  const est = !!x && Core.isEst(x);
  $('shiftTitle').textContent = x ? (est ? 'Editar estimativa do mês' : 'Editar plantão') : 'Lançar plantão';
  pickHosp = x ? x.hosp : (pickHosp && hospById(pickHosp) ? pickHosp : S.hospitals[0].id);
  $('kShift').checked = !est; $('kEst').checked = est;
  const def = x ? x.date : date || (ymKey(cur) === ymOf(today()) ? today() : ymKey(cur) + '-01');
  $('sDate').value = def; $('sMonth').value = ymOf(def);
  const inf = Core.shiftInfo(S, x || { hosp: pickHosp });
  $('sStart').value = inf.start; setDur(inf.dur);
  stTouched = !!x;
  if (x) { $('stAg').checked = inf.st === 'agendado'; $('stFe').checked = inf.st !== 'agendado'; } else autoSt();
  $('sValue').value = fmtInput(x ? x.value : hospById(pickHosp).value);
  rType = 'none'; rDays = []; prevOff = new Set(); $('rEndCount').checked = true; $('rMonDay').checked = true;
  $('rCount').value = 8; $('rEveryW').value = 1; $('rEveryD').value = 2; $('rUntil').value = '';
  $('shiftDel').hidden = !x; $('shiftErr').textContent = '';
  drawKind(); drawHospChips();
  $('shiftDlg').showModal();
}
$('shiftForm').addEventListener('submit', async e => {
  e.preventDefault();
  const more = e.submitter && e.submitter.value === 'more', err = m => { $('shiftErr').textContent = m; };
  const est = isEstMode(), hosp = pickHosp, value = parseMoney($('sValue').value);
  if (!hospById(hosp)) return err('Escolha o hospital.');
  if (!(value >= 0)) return err('Informe o valor.');
  if (est) return saveEst(hosp, value);
  const date = $('sDate').value, start = $('sStart').value, dur = curDur(), st = curSt();
  if (!date) return err('Escolha a data.');
  if (!/^\d\d:\d\d$/.test(start)) return err('Informe o horário de início.');
  if (!(dur >= 0.5 && dur <= 48)) return err('Duração entre 0,5 e 48 horas.');
  if (editShift) return saveEditShift({ hosp, date, value, start, dur, st });
  // novo (com ou sem repetição)
  let dates = [date];
  if (rType !== 'none') {
    const r = rule();
    if (r.until !== undefined && !(r.until && r.until >= date)) return err('Escolha uma última data depois da primeira.');
    dates = Core.repeatDates(date, r).filter(d => !prevOff.has(d));
    if (!dates.length) return err('Marque pelo menos uma data.');
  }
  const before = snapshot(), series = dates.length > 1 ? 'ser-' + uid() : null;
  const added = dates.map(d => {
    const y = { id: uid(), hosp, date: d, value, start, dur, st: st === 'feito' && d > today() ? 'agendado' : st };
    if (series) y.series = series;
    return y;
  });
  const nov = added.filter(y => Core.shiftOverlaps({ hospitals: S.hospitals, shifts: S.shifts.concat(added) }, y, [y.id]).length).length;
  S.shifts.push(...added);
  const msg = (added.length > 1 ? `${plt(added.length)} lançados` : 'Plantão lançado') + (nov ? ` · ${nov > 1 ? nov + ' se sobrepõem' : 'sobrepõe outro plantão'}` : '');
  const d = parseDate(date);
  if (ymKey(d) !== ymKey(cur)) cur = new Date(d.getFullYear(), d.getMonth(), 1);
  calSel = date;
  if (more && added.length === 1) {
    commit(msg, before);
    d.setDate(d.getDate() + 1); $('sDate').value = ymd(d); stTouched = false; autoSt(); shiftHint(); $('sDate').focus();
    return;
  }
  $('shiftDlg').close();
  commit(msg, before);
});
async function saveEst(hosp, value) {
  const ym = $('sMonth').value;
  if (!/^\d{4}-\d\d$/.test(ym)) { $('shiftErr').textContent = 'Escolha o mês.'; return; }
  const x = editShift, other = S.shifts.find(y => Core.isEst(y) && y.hosp === hosp && ymOf(y.date) === ym && (!x || y.id !== x.id));
  if (other && !await ask('Já existe uma estimativa', `${hospById(hosp).name} já tem estimativa de ${money(other.value)} em ${Core.ymLabel(ym)}. Substituir por ${money(value)}?`)) return;
  const date = x && ymOf(x.date) === ym ? x.date : ym + '-01';
  if (x) {
    const ok = await guardReceived([x], 'alterar', () => [hosp, ym]); if (!ok || !ok.length) return;
  }
  const before = snapshot();
  if (other) S.shifts = S.shifts.filter(y => y.id !== other.id);
  if (x) {
    const y = S.shifts.find(z => z.id === x.id);
    Object.assign(y, { hosp, date, value, kind: 'est' });
  } else S.shifts.push({ id: uid(), hosp, date, value, kind: 'est' });
  $('shiftDlg').close();
  commit(x ? 'Estimativa atualizada' : 'Estimativa lançada', before);
}
async function saveEditShift(nv) {
  const x = editShift, old = Core.shiftInfo(S, x), wasEst = Core.isEst(x);
  // só o que mudou
  const patch = {};
  if (nv.hosp !== x.hosp) patch.hosp = nv.hosp;
  if (nv.value !== x.value) patch.value = nv.value;
  if (nv.start !== old.start) patch.start = nv.start;
  if (nv.dur !== old.dur) patch.dur = nv.dur;
  if (nv.st !== old.st) patch.st = nv.st;
  const delta = Math.round((parseDate(nv.date) - parseDate(x.date)) / 864e5);
  if (!Object.keys(patch).length && !delta && !wasEst) { $('shiftDlg').close(); return; }
  let list = await seriesScope(x, 'alterar'); if (!list) return;
  const moved = y => { if (y.id === x.id) return nv.date; if (!delta) return y.date; const d = parseDate(y.date); d.setDate(d.getDate() + delta); return ymd(d); };
  list = await guardReceived(list, 'alterar', y => [patch.hosp || y.hosp, ymOf(moved(y))]); if (!list || !list.length) return;
  const before = snapshot();
  for (const z of list) {
    const y = S.shifts.find(w => w.id === z.id);
    const nd = moved(y);
    Object.assign(y, patch);
    if (nd !== y.date) y.date = nd;
    if (y.id === x.id && wasEst) delete y.kind;
  }
  const ov = list.filter(z => Core.shiftOverlaps(S, S.shifts.find(w => w.id === z.id), [z.id]).length).length;
  calSel = nv.date;
  const d = parseDate(nv.date);
  if (ymKey(d) !== ymKey(cur)) cur = new Date(d.getFullYear(), d.getMonth(), 1);
  $('shiftDlg').close();
  commit((list.length > 1 ? `${plt(list.length)} atualizados` : 'Plantão atualizado') + (ov ? ' · sobrepõe outro plantão' : ''), before);
}
$('shiftDel').onclick = async () => {
  const x = editShift;
  if (await deleteShift(x)) $('shiftDlg').close();
};
// recebimento
let recvTx = null;
function openRecv(t) {
  recvTx = t;
  const g = Core.shiftGroups(S)[t.shift];
  $('recvTitle').textContent = t.desc;
  $('recvInfo').textContent = `Esperado: ${money(g ? g.total : t.amount)}${g ? ` (${plt(g.count)})` : ''}, previsto para ${dmy(t.date)}. Se caiu outro valor, corrija abaixo.`;
  $('rValue').value = fmtInput(t.amount); $('rDate').value = today() < t.date ? today() : (t.date < today() ? today() : t.date);
  $('recvErr').textContent = '';
  $('recvDlg').showModal();
}
$('recvForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = parseMoney($('rValue').value), date = $('rDate').value;
  if (!(v >= 0)) { $('recvErr').textContent = 'Informe o valor recebido.'; return; }
  if (!date) { $('recvErr').textContent = 'Informe a data.'; return; }
  const before = snapshot(), t = S.tx.find(x => x.id === recvTx.id);
  Object.assign(t, { amount: v, date, status: 'pago' });
  $('recvDlg').close();
  commit(`Recebido ${money(v)}`, before);
});

/* ---------- projeção ---------- */
let PROJ = null;
const dmy = s => { const d = parseDate(s); return `${d.getDate()} de ${MESES[d.getMonth()]}`; };
const mesAno = ym => { const [y, m] = ym.split('-').map(Number); return `${cap(MESES[m - 1])}${y !== new Date().getFullYear() ? ' ' + y : ''}`; };
function renderProjection() {
  PROJ = Core.projection(S, today(), { min: S.minBalance });
  const P = PROJ, low = P.days.reduce((a, d) => d.bal < a.bal ? d : a, P.days[0]);
  const bad = P.months.filter(m => m.below);
  if (document.activeElement !== $('minIn')) $('minIn').value = S.minBalance === null ? '' : (S.minBalance < 0 ? '-' : '') + (fmtInput(Math.abs(S.minBalance)) || '0,00');
  $('projHint').textContent = `Do saldo em conta de hoje até ${dmy(P.days.at(-1).date)}, com previstos, recorrentes, parcelas e faturas de cartão.`;
  // home
  let h = `<p class="pbig${low.bal < 0 ? ' neg' : ''}">${esc(money(low.bal))}</p><p class="hint">Menor saldo previsto, em ${dmy(low.date)}${low.date.slice(0, 4) !== today().slice(0, 4) ? ' de ' + low.date.slice(0, 4) : ''}.</p>`;
  if (S.minBalance === null) h += `<p class="hint">Defina um saldo mínimo na <a href="#projecao" class="link">projeção</a> para receber alertas.</p>`;
  else if (bad.length) h += `<div class="palert">${bad.slice(0, 3).map(m => `<p class="bad">${ICON_OVER}<span>${esc(mesAno(m.ym))}: cai para ${esc(money(m.min))} no dia ${parseDate(m.minDate).getDate()}</span></p>`).join('')}${bad.length > 3 ? `<p class="hint">e mais ${bad.length - 3} ${bad.length - 3 > 1 ? 'meses' : 'mês'}.</p>` : ''}</div>`;
  else h += `<div class="palert"><p>${ICON_OK}<span>Fica acima do mínimo de ${esc(money(S.minBalance))} nos próximos 12 meses.</span></p></div>`;
  $('homeProj').innerHTML = h;
  // tabela
  const num = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  $('projTbl').innerHTML = '<tr><th>Mês</th><th>Menor saldo (R$)</th><th>Dia</th><th>Fim (R$)</th></tr>' + P.months.map(m => `<tr class="${m.below ? 'below' : ''}">
    <td>${m.below ? ICON_OVER : ''}${MESES[Number(m.ym.slice(5)) - 1].slice(0, 3)}/${m.ym.slice(2, 4)}</td><td class="${m.min < 0 ? 'neg' : ''}">${num(m.min)}</td><td>${parseDate(m.minDate).getDate()}</td><td class="${m.end < 0 ? 'neg' : ''}">${num(m.end)}</td></tr>`).join('');
  if (!$('v-projecao').hidden) drawProj();
}
function niceStep(span) {
  const raw = span / 4, p = 10 ** Math.floor(Math.log10(raw || 1)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
const kfmt = v => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : Math.round(v).toLocaleString('pt-BR');
function drawProj() {
  const svg = $('projSvg'), W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !PROJ) return;
  const P = PROJ, n = P.days.length, vals = P.days.map(d => d.bal);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (P.min !== null) { lo = Math.min(lo, P.min); hi = Math.max(hi, P.min); }
  if (hi === lo) { hi += 100; lo -= 100; }
  const padv = (hi - lo) * 0.08; lo -= padv; hi += padv;
  const st = niceStep(hi - lo); lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st;
  const L = 58, R = 10, T = 14, B = 26;
  const x = i => L + (n > 1 ? i / (n - 1) : 0) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let g = '<g class="grid">';
  for (let v = lo; v <= hi + st / 2; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${kfmt(v)}</text>`;
  g += '</g>';
  if (lo < 0 && hi > 0) g += `<line class="zero" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>`;
  // meses no eixo
  const step = W < 520 ? 2 : 1; let mi = 0;
  P.days.forEach((d, i) => { if (d.date.endsWith('-01') || i === 0) { if (mi++ % step === 0) { const mm = MESES[Number(d.date.slice(5, 7)) - 1].slice(0, 3); g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : 'middle'}">${mm}</text>`; } } });
  if (P.min !== null) g += `<line class="minl" x1="${L}" x2="${W - R}" y1="${y(P.min)}" y2="${y(P.min)}"/><text class="minlab" x="${W - R}" y="${y(P.min) - 6}" text-anchor="end">Mínimo ${esc(money(P.min))}</text>`;
  g += `<path class="line" d="${P.days.map((d, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(d.bal).toFixed(1)).join('')}"/>`;
  P.months.filter(m => m.below).forEach(m => { const i = P.days.findIndex(d => d.date === m.minDate); g += `<circle class="low" cx="${x(i)}" cy="${y(m.min)}" r="5"/>`; });
  g += `<line class="xh" id="pxh" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="xd" id="pxd" r="5" visibility="hidden"/><rect id="phit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/>`;
  svg.innerHTML = g;
  const hit = $('phit'), xh = $('pxh'), xd = $('pxd'), tip = $('tip');
  const move = e => {
    const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L) / (W - L - R) * (n - 1)))), d = P.days[i];
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xd.setAttribute('cx', x(i)); xd.setAttribute('cy', y(d.bal));
    xh.setAttribute('visibility', 'visible'); xd.setAttribute('visibility', 'visible');
    tip.textContent = `${dmy(d.date)} de ${d.date.slice(0, 4)}\nSaldo previsto: ${money(d.bal)}`; tip.style.whiteSpace = 'pre-line'; tip.hidden = false;
    const tr = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - tr.width - 8, e.clientX - tr.width / 2)) + 'px';
    tip.style.top = Math.max(8, r.top + y(d.bal) - tr.height - 14) + 'px';
  };
  const out = () => { xh.setAttribute('visibility', 'hidden'); xd.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', out); hit.addEventListener('pointerup', e => { if (e.pointerType === 'touch') setTimeout(out, 1500); });
}
const projRO = new ResizeObserver(() => drawProj());
projRO.observe($('projSvg'));
$('minIn').addEventListener('change', e => {
  const raw = e.target.value.trim(), v = raw ? parseMoney(raw) : null;
  if (raw && !isFinite(v)) { toast('Valor inválido'); renderProjection(); return; }
  S.minBalance = v;
  commit(v === null ? 'Sem saldo mínimo' : `Alerta abaixo de ${money(v)}`);
});

function renderTx() {
  let pend = pendingFor(ymKey(cur));
  if (filter !== 'all') pend = pend.filter(p => p.r.type === filter);
  $('txPlan').innerHTML = pend.length ? `<p class="plan-h">Previstos para este mês</p><ul class="txlist">` + pend.map(({ r, ym, date }) => {
    const c = catById(r.cat), d = parseDate(date);
    return `<li class="tx plan" data-rec="${esc(r.id)}" tabindex="0" role="button" aria-label="Editar recorrente ${esc(r.desc || c.name)}">
      <span class="ic" style="background:${col(c.color)}">↻</span>
      <span><div class="d">${esc(recDesc(r, ym))}</div><div class="m">${esc(c.name)} · previsto para ${d.getDate()} ${MESES[d.getMonth()].slice(0,3)}</div></span>
      <span class="a">${r.type === 'in' ? '+' : '−'} ${esc(money(r.amount))}</span>
      <button type="button" class="btn sm ghost" data-run="${esc(r.id)}" data-ym="${ym}" aria-label="Lançar agora ${esc(recDesc(r, ym))}">Lançar</button></li>`;
  }).join('') + '</ul>' : '';
  let tx = monthTx(cur);
  if (filter !== 'all') tx = tx.filter(t => t.type === filter);
  const q = query.trim().toLowerCase();
  if (q) tx = tx.filter(t => (t.desc + ' ' + catById(t.cat).name).toLowerCase().includes(q));
  tx.sort(byDateDesc);
  const inc = sum(tx, 'in'), out = sum(tx, 'out');
  const np = tx.filter(t => t.status === 'previsto').length;
  $('txSum').textContent = tx.length ? `${tx.length} lançamento${tx.length > 1 ? 's' : ''} · receitas ${money(inc)} · despesas ${money(out)}` + (np ? ` · ${np} ainda não pago${np > 1 ? 's' : ''}` : '') : '';
  if (!tx.length) {
    $('txGroups').innerHTML = pend.length && !q ? '' : `<div class="empty">${q || filter !== 'all' ? 'Nada encontrado com esse filtro.' : 'Nenhum lançamento neste mês.'}<br><button type="button" class="btn sm em" data-new="out">Novo lançamento</button></div>`;
    return;
  }
  const groups = {};
  tx.forEach(t => (groups[t.date] = groups[t.date] || []).push(t));
  const DIAS = ['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
  $('txGroups').innerHTML = Object.entries(groups).map(([day, list]) => {
    const d = parseDate(day), net = list.reduce((a, t) => a + (t.type === 'in' ? t.amount : -t.amount), 0);
    const label = day === today() ? 'Hoje' : `${cap(DIAS[d.getDay()])}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
    return `<div class="day"><span>${label}</span><span>${money(net)}</span></div><ul class="txlist">${list.map(txItem).join('')}</ul>`;
  }).join('');
}

function goalInfo(g) {
  const left = Math.max(0, g.target - g.saved);
  const p = g.target ? Math.min(100, g.saved / g.target * 100) : 0;
  let per = '';
  if (g.date && left > 0) {
    const now = new Date(), end = parseDate(g.date);
    const months = (end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth();
    if (end < now) per = 'Prazo vencido';
    else if (months <= 0) per = `Guarde ${money(left)} até ${end.getDate()} de ${MESES[end.getMonth()]}`;
    else per = `Guarde ${money(left / months)} por mês por ${months} ${months > 1 ? 'meses' : 'mês'}`;
  }
  return { left, p, per };
}
function renderGoals() {
  $('goalList').innerHTML = S.goals.length ? S.goals.map(g => {
    const { left, p, per } = goalInfo(g);
    const end = g.date ? parseDate(g.date) : null;
    return `<article class="card goal${left ? '' : ' done'}">
      <div class="t"><span class="nm">${esc(g.name)}</span>${left ? `<span class="pc">${Math.floor(p)}%</span>` : '<span class="badge">Concluída</span>'}</div>
      <div class="gbar" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>
      <p class="left">${left ? 'Faltam ' + esc(money(left)) : 'Meta atingida!'}<small>${esc(money(g.saved))} de ${esc(money(g.target))}</small></p>
      ${per || end ? `<p class="meta">${end ? `Prazo: ${end.getDate()} de ${MESES[end.getMonth()]} de ${end.getFullYear()}` : ''}${per && end ? ' · ' : ''}${esc(per)}</p>` : ''}
      <div class="acts"><button type="button" class="btn sm em" data-dep="${esc(g.id)}">Guardar dinheiro</button><button type="button" class="btn sm ghost" data-goal="${esc(g.id)}">Editar</button></div>
    </article>`;
  }).join('') : `<div class="card empty">Crie metas como “Reserva de emergência” ou “Viagem” e acompanhe quanto falta.<br><button type="button" class="btn sm em" data-goal-new>Criar primeira meta</button></div>`;
}

function renderSettings() {
  $('cardList').innerHTML = S.cards.length ? S.cards.map(c => `<li class="tx" data-card="${esc(c.id)}" tabindex="0" role="button" aria-label="Editar ${esc(c.name)}">
    <span class="ic" style="background:${col(c.color)}">${esc(c.name.charAt(0))}</span>
    <span><div class="d">${esc(c.name)}</div><div class="m">Fecha dia ${c.close} · vence dia ${c.due}${priorInfo(c)}</div></span><span></span></li>`).join('')
    : '<li class="empty">Nenhum cartão ainda.</li>';
  if (document.activeElement !== $('capIn')) $('capIn').value = S.cardCap ? fmtInput(S.cardCap) : '';
  const cc = S.cards.find(c => c.cap);
  $('capCard').innerHTML = '<option value="">Não reservar</option>' + S.cards.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('capCard').value = cc ? cc.id : '';
  $('capCardW').hidden = !S.cards.length || !(S.cardCap > 0);
  renderTax();
  if (!$('opForm').contains(document.activeElement)) {
    const o = S.opening || { amount: 0, date: '' };
    $('opAmt').value = o.amount ? fmtInput(Math.abs(o.amount)) : '';
    $('opNeg').checked = o.amount < 0;
    $('opDate').value = o.date || '';
  }
  const now = ymKey(new Date());
  const recs = S.rec.slice().sort((a, b) => (a.end && a.end < now) - (b.end && b.end < now) || a.day - b.day);
  $('recList').innerHTML = recs.length ? recs.map(r => {
    const c = catById(r.cat), ended = r.end && r.end < now;
    return `<li class="tx" data-rec="${esc(r.id)}" tabindex="0" role="button" aria-label="Editar recorrente ${esc(r.desc || c.name)}">
      <span class="ic" style="background:${col(c.color)}">↻</span>
      <span><div class="d">${esc(r.desc || c.name)}</div><div class="m">${esc(c.name)} · ${esc(recLabel(r))}${ended ? ' · encerrado' : ''}</div></span>
      <span class="a ${r.type}">${r.type === 'in' ? '+' : '−'} ${esc(money(r.amount))}</span></li>`;
  }).join('') : '<li class="empty">Nenhum ainda. Ao lançar algo como aluguel, salário ou uma compra parcelada, marque “Repetir todo mês”.</li>';
  for (const type of ['out', 'in']) {
    $(type === 'out' ? 'catsOut' : 'catsIn').innerHTML = S.cats.filter(c => c.type === type).map(c => `
      <li><button type="button" class="swpick" data-color="${esc(c.id)}" aria-label="Trocar cor de ${esc(c.name)}"><i style="background:${col(c.color)}"></i></button>
      <input value="${esc(c.name)}" data-rename="${esc(c.id)}" aria-label="Nome da categoria" maxlength="30">
      <button type="button" class="icon" data-delcat="${esc(c.id)}" aria-label="Excluir ${esc(c.name)}">×</button>
      ${type === 'out' ? `<label class="bud"><span>Limite por mês R$</span><input id="bud-${esc(c.id)}" data-budget="${esc(c.id)}" inputmode="decimal" placeholder="sem limite" value="${c.budget ? fmtInput(c.budget) : ''}" aria-label="Limite mensal de ${esc(c.name)}"></label>` : ''}</li>`).join('');
  }
}

/* ---------- navigation ---------- */
const VIEWS = ['inicio', 'lancamentos', 'faturas', 'projecao', 'plantoes', 'metas', 'ajustes'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio';
  VIEWS.forEach(x => $('v-' + x).hidden = x !== v);
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  document.querySelector('.top').hidden = v === 'ajustes' || v === 'metas' || v === 'projecao';
  if (v === 'projecao') requestAnimationFrame(drawProj);
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
const shiftMonth = n => { cur = new Date(cur.getFullYear(), cur.getMonth() + n, 1); render(); };
$('prevM').onclick = () => shiftMonth(-1);
$('nextM').onclick = () => shiftMonth(1);
$('todayM').onclick = () => { cur = new Date(); cur.setDate(1); render(); };

/* ---------- toast / confirm ---------- */
let toastT;
function toast(msg, undo) {
  const t = $('toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button type="button">Desfazer</button>' : '');
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('show'); };
  t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 2600);
}
function ask(title, text) {
  return new Promise(res => {
    const d = $('askDlg');
    $('askTitle').textContent = title; $('askText').textContent = text;
    d.returnValue = '';
    d.onclose = () => res(d.returnValue === 'yes');
    d.showModal();
  });
}
function snapshot() { return JSON.parse(JSON.stringify(S)); }
function commit(msg, before) {
  save(); render();
  if (msg) toast(msg, before ? () => { S = before; save(); render(); } : null);
}

/* ---------- transaction dialog ---------- */
let editTx = null, editRec = null, pickCat = null;
function txType() { return $('tIn').checked ? 'in' : 'out'; }
function drawBudHint() {
  const el = $('fBud'), c = S.cats.find(x => x.id === pickCat);
  el.className = 'hint'; el.textContent = '';
  if (!c || c.type !== 'out' || !(c.budget > 0) || txType() !== 'out') return;
  const d = $('fDate').value ? parseDate($('fDate').value) : cur;
  let sp = spentIn(c.id, d);
  if (editTx && editTx.cat === c.id && editTx.type === 'out' && editTx.date.slice(0,7) === ymKey(d)) sp -= editTx.amount;
  if (editRec) return;
  const v = parseMoney($('fAmt').value), after = sp + (v > 0 ? v : 0), left = c.budget - after;
  el.textContent = left >= 0 ? `${v > 0 ? 'Depois deste lançamento restam' : 'Restam'} ${money(left)} de ${money(c.budget)} em ${c.name} no mês.` : `Com este lançamento, ${c.name} passa ${money(-left)} do limite de ${money(c.budget)}.`;
  if (left < 0) el.classList.add('over'); else if (after / c.budget >= .8) el.classList.add('warn');
}
['fAmt', 'fDate'].forEach(id => $(id).addEventListener('input', drawBudHint));
function drawCatChips() {
  const type = txType();
  const cats = S.cats.filter(c => c.type === type);
  if (!cats.some(c => c.id === pickCat)) pickCat = cats[0]?.id || null;
  $('fCats').innerHTML = cats.map(c => `<button type="button" data-cat="${esc(c.id)}" class="${c.id === pickCat ? 'on' : ''}" aria-pressed="${c.id === pickCat}"><i class="dot" style="background:${col(c.color)}"></i>${esc(c.name)}</button>`).join('');
  drawBudHint();
}
let pickCard = '';
function drawPay() {
  const inc = txType() === 'in', show = S.cards.length > 0 && !editRec && !(editTx && editTx.shift);
  $('payW').hidden = !show;
  if (!show) pickCard = '';
  if (pickCard && !cardById(pickCard)) pickCard = '';
  const opts = [['', 'Conta / dinheiro']].concat(S.cards.map(c => [c.id, c.name]));
  $('fPay').innerHTML = opts.map(([id, name]) => `<button type="button" data-pm="${esc(id)}" class="${id === pickCard ? 'on' : ''}" aria-pressed="${id === pickCard}">${esc(name)}</button>`).join('');
  const onCard = !!pickCard;
  $('payW').firstElementChild.textContent = inc ? 'Entra em (escolha um cartão se for estorno na fatura)' : 'Pagamento';
  $('parcW').hidden = !onCard || inc;
  if (!editRec) {
    $('repBox').hidden = (onCard && inc) || !!(editTx && (editTx.rec || editTx.shift));
    if (onCard && inc) $('fRep').checked = false;
  }
  if (!editRec) $('stW').hidden = onCard;
  $('fRepL').textContent = onCard ? 'Repetir todo mês (assinatura no cartão)' : 'Repetir todo mês';
  $('repNW').hidden = editRec ? false : onCard || !$('fRep').checked;
  drawCardHint();
}
function drawCardHint() {
  const el = $('fCardHint'); el.className = 'hint'; el.textContent = '';
  const card = cardById(pickCard), date = $('fDate').value;
  if (!card || !date) return;
  if (txType() === 'in') {
    const d = Core.invoiceDates(card, Core.dueYmOfClose(card, Core.closeYmOf(card, date)));
    el.textContent = `Estorno: abate da fatura que vence em ${dm(d.dueDate)}. Não entra no saldo da conta nem nas receitas do mês.`;
    return;
  }
  const n = Math.max(1, Math.round(Number($('fParc').value) || 1)), v = parseMoney($('fAmt').value);
  const due = Core.invoiceDates(card, Core.dueYmOfClose(card, Core.closeYmOf(card, date)));
  const parts = v > 0 ? Core.splitInstallments(v, n) : [];
  let txt = `Entra na fatura que fecha em ${dm(due.closeDate)} e vence em ${dm(due.dueDate)}.`;
  if (n > 1) txt += ` ${n}x${parts.length ? ' de ' + money(parts[n - 1]) + (parts[0] !== parts[n - 1] ? ` (1ª de ${money(parts[0])})` : '') : ''}, uma por fatura a partir desta.`;
  if (S.cardCap > 0) {
    const ym = date.slice(0, 7);
    let sp = Core.cardSpend(S, ym);
    if (editTx && cardById(editTx.card) && editTx.date.slice(0, 7) === ym) sp -= editTx.amount;
    const after = sp + (v > 0 ? v : 0), left = S.cardCap - after;
    txt += left >= 0 ? ` Teto do mês: restam ${money(left)} de ${money(S.cardCap)}.` : ` Passa ${money(-left)} do teto mensal de ${money(S.cardCap)}.`;
    if (left < 0) el.classList.add('over'); else if (after / S.cardCap >= .8) el.classList.add('warn');
  }
  el.textContent = txt;
}
$('fPay').addEventListener('click', e => { const b = e.target.closest('[data-pm]'); if (b) { pickCard = b.dataset.pm; drawPay(); } });
['fAmt', 'fDate', 'fParc'].forEach(id => $(id).addEventListener('input', drawCardHint));
['tIn', 'tOut'].forEach(id => $(id).addEventListener('change', () => { pickCard = ''; drawPay(); }));
let statusTouched = false;
function statusLabels() {
  const inc = txType() === 'in';
  $('sPagoL').textContent = inc ? 'Recebido' : 'Pago';
  $('sPrevL').textContent = inc ? 'A receber' : 'A pagar';
}
function setStatus(st) { $(st === 'previsto' ? 'sPrev' : 'sPago').checked = true; }
['sPago', 'sPrev'].forEach(id => $(id).addEventListener('change', () => { statusTouched = true; }));
$('fDate').addEventListener('input', () => { if (!statusTouched && $('fDate').value) setStatus(Core.defaultStatus($('fDate').value, today())); });
['tIn', 'tOut'].forEach(id => $(id).addEventListener('change', statusLabels));
function setRecMode(on) {
  $('stW').hidden = on;
  if (on) { $('payW').hidden = true; $('parcW').hidden = true; $('fCardHint').textContent = ''; }
  $('fDateW').hidden = on; $('fDate').required = !on;
  $('fDayW').hidden = !on; $('fDay').required = on;
  $('fRep').closest('.chk').hidden = on;
}
$('fRep').addEventListener('change', () => { $('repNW').hidden = !$('fRep').checked || !!pickCard; });
function openRec(r) {
  editTx = null; editRec = r;
  setRecMode(true);
  $('txTitle').textContent = r.n ? 'Editar parcelamento' : 'Editar recorrente';
  $(r.type === 'in' ? 'tIn' : 'tOut').checked = true;
  $('fAmt').value = fmtInput(r.amount); $('fDesc').value = r.desc || '';
  $('fDay').value = r.day; $('fRep').checked = true; $('repNW').hidden = false; $('repBox').hidden = false;
  $('fRepN').value = r.n || '';
  $('fRecNote').textContent = 'As mudanças valem para os próximos meses. Lançamentos já feitos não mudam.';
  pickCat = r.cat;
  $('txDel').hidden = false; $('txDel').textContent = 'Parar de repetir'; $('txErr').textContent = '';
  pickCard = '';
  statusLabels();
  drawCatChips();
  $('txDlg').showModal();
}
function openTx(t, type) {
  editTx = t || null; editRec = null;
  setRecMode(false);
  $('txDel').textContent = 'Excluir';
  $('fRep').checked = false; $('repNW').hidden = true; $('fRepN').value = '';
  const fromRec = t && t.rec && S.rec.find(r => r.id === t.rec);
  $('repBox').hidden = !!(t && t.rec);
  if (t && t.shift) { $('repBox').hidden = true; }
  $('fRecNote').innerHTML = t && t.shift ? `Receita gerada pelos plantões. Para mudar o valor esperado, edite os plantões; se você mudar aqui, ela deixa de acompanhar os plantões. <button type="button" class="link" data-recv="${esc(t.id)}"${t.status === 'pago' ? ' hidden' : ''}>Receber</button>` : fromRec ? `Este lançamento é de um recorrente; a mudança vale só para este mês. <button type="button" class="link" data-rec="${esc(fromRec.id)}">Editar o recorrente</button>` : '';
  $('txTitle').textContent = t ? 'Editar lançamento' : 'Novo lançamento';
  $(((t ? t.type : type) || 'out') === 'in' ? 'tIn' : 'tOut').checked = true;
  $('fAmt').value = t ? fmtInput(t.amount) : '';
  $('fDesc').value = t ? t.desc : '';
  const isNow = ymKey(cur) === ymKey(new Date());
  $('fDate').value = t ? t.date : (isNow ? today() : ymd(cur));
  statusTouched = !!t;
  pickCard = t && cardById(t.card) ? t.card : '';
  $('fParc').value = t && t.n ? t.n : 1;
  setStatus(t ? t.status : Core.defaultStatus($('fDate').value, today()));
  statusLabels();
  pickCat = t ? t.cat : null;
  $('txDel').hidden = !t || !!t.shift; $('txErr').textContent = '';
  drawCatChips();
  drawPay();
  $('txDlg').showModal();
  if (!t && matchMedia('(pointer:fine)').matches) $('fAmt').focus();
}
$('fab').onclick = () => openTx(null, 'out');
['tIn', 'tOut'].forEach(id => $(id).addEventListener('change', drawCatChips));
$('fCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { pickCat = b.dataset.cat; drawCatChips(); } });
$('txForm').addEventListener('submit', e => {
  e.preventDefault();
  const amount = parseMoney($('fAmt').value), date = $('fDate').value;
  if (!(amount > 0)) { $('txErr').textContent = 'Informe um valor maior que zero.'; $('fAmt').focus(); return; }
  if (!pickCat) { $('txErr').textContent = 'Escolha uma categoria.'; return; }
  const onCard = !editRec && !!cardById(pickCard), credit = onCard && txType() === 'in';
  const nRaw = onCard ? '' : $('fRepN').value.trim(), n = nRaw ? Math.round(Number(nRaw)) : 0;
  const parc = onCard && !credit ? Math.round(Number($('fParc').value) || 1) : 1;
  if (onCard && !(parc >= 1 && parc <= 48)) { $('txErr').textContent = 'Parcelas entre 1 e 48.'; return; }
  if (onCard && parc > 1 && $('fRep').checked) { $('txErr').textContent = 'Escolha parcelas ou repetir todo mês, não os dois.'; return; }
  if ($('fRep').checked && nRaw && !(n >= 2 && n <= 120)) { $('txErr').textContent = 'Número de vezes entre 2 e 120, ou deixe vazio.'; return; }
  if (editRec) {
    const day = Math.round(Number($('fDay').value));
    if (!(day >= 1 && day <= 31)) { $('txErr').textContent = 'Dia do mês entre 1 e 31.'; return; }
    const before = snapshot(), r = S.rec.find(x => x.id === editRec.id);
    Object.assign(r, { type: txType(), amount, desc: $('fDesc').value.trim(), cat: pickCat, day, n, end: n ? addYm(r.start, n - 1) : '' });
    $('txDlg').close();
    commit('Recorrente atualizado', before);
    return;
  }
  if (!date) { $('txErr').textContent = 'Escolha a data.'; return; }
  const before = snapshot();
  const data = { type: txType(), amount, desc: $('fDesc').value.trim(), cat: pickCat, date, status: onCard ? 'pago' : ($('sPrev').checked ? 'previsto' : 'pago') };
  if (onCard) { data.card = pickCard; data.n = parc; }
  let tx;
  if (editTx) tx = Object.assign(S.tx.find(t => t.id === editTx.id) || {}, data);
  else S.tx.push(tx = { id: uid(), at: Date.now(), ...data });
  if (!onCard) { delete tx.card; delete tx.n; }
  const old = editTx && before.tx.find(x => x.id === tx.id);
  if ((tx.shift || tx.tax) && old && tx.status === 'previsto' && (old.amount !== tx.amount || old.date !== tx.date)) tx.manual = true;
  let msg = editTx ? 'Lançamento atualizado' : (credit ? 'Estorno lançado na fatura' : data.type === 'in' ? 'Receita lançada' : onCard ? `Compra no cartão lançada${parc > 1 ? ` em ${parc}x` : ''}` : 'Despesa lançada');
  if ($('fRep').checked && !tx.rec) {
    const ym = date.slice(0, 7);
    const r = { id: uid(), type: data.type, amount, desc: data.desc, cat: pickCat, day: parseDate(date).getDate(), start: ym, n, end: n ? addYm(ym, n - 1) : '', done: [ym] };
    if (onCard) r.card = pickCard;
    S.rec.push(r); tx.rec = r.id;
    if (n) tx.desc = recDesc(r, ym);
    const extra = genRecurring();
    msg = (n ? `Parcelado em ${n}x` : 'Repete todo mês') + (extra ? ` · mais ${extra} lançado${extra > 1 ? 's' : ''} até hoje` : '');
  }
  $('txDlg').close();
  const d = parseDate(date);
  if (ymKey(d) !== ymKey(cur)) cur = new Date(d.getFullYear(), d.getMonth(), 1);
  commit(msg, before);
});
$('txDel').onclick = () => {
  const before = snapshot();
  if (editRec) {
    S.rec = S.rec.filter(r => r.id !== editRec.id);
    $('txDlg').close();
    commit('Recorrente encerrado. Os lançamentos já feitos continuam.', before);
    return;
  }
  S.tx = S.tx.filter(t => t.id !== editTx.id);
  $('txDlg').close();
  commit('Lançamento excluído', before);
};

/* ---------- goals ---------- */
let editGoal = null, depGoal = null;
function openGoal(g) {
  editGoal = g || null;
  $('goalTitle').textContent = g ? 'Editar meta' : 'Nova meta';
  $('gName').value = g ? g.name : '';
  $('gTarget').value = g ? fmtInput(g.target) : '';
  $('gSaved').value = g ? fmtInput(g.saved) : '';
  $('gDate').value = g ? g.date || '' : '';
  $('goalDel').hidden = !g; $('goalErr').textContent = '';
  $('goalDlg').showModal();
}
$('newGoal').onclick = () => openGoal();
$('goalForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('gName').value.trim(), target = parseMoney($('gTarget').value);
  const saved = $('gSaved').value.trim() ? parseMoney($('gSaved').value) : 0;
  if (!name) { $('goalErr').textContent = 'Dê um nome para a meta.'; return; }
  if (!(target > 0)) { $('goalErr').textContent = 'Informe o valor da meta.'; return; }
  if (!(saved >= 0)) { $('goalErr').textContent = 'Valor guardado inválido.'; return; }
  const before = snapshot();
  const data = { name, target, saved, date: $('gDate').value };
  if (editGoal) Object.assign(S.goals.find(g => g.id === editGoal.id) || {}, data);
  else S.goals.push({ id: uid(), ...data });
  $('goalDlg').close();
  commit(editGoal ? 'Meta atualizada' : 'Meta criada', before);
});
$('goalDel').onclick = () => {
  const before = snapshot();
  S.goals = S.goals.filter(g => g.id !== editGoal.id);
  $('goalDlg').close();
  commit('Meta excluída', before);
};
function openDep(g) {
  depGoal = g;
  $('depTitle').textContent = g.name;
  $('dAdd').checked = true; $('dAmt').value = ''; $('depErr').textContent = '';
  $('depDlg').showModal();
}
$('depForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = parseMoney($('dAmt').value), sub = $('dSub').checked;
  if (!(v > 0)) { $('depErr').textContent = 'Informe um valor maior que zero.'; return; }
  const before = snapshot();
  const g = S.goals.find(x => x.id === depGoal.id);
  g.saved = Math.max(0, Math.round((g.saved + (sub ? -v : v)) * 100) / 100);
  if ($('dTx').checked) {
    let cat = S.cats.find(c => c.type === (sub ? 'in' : 'out') && c.name.toLowerCase() === 'metas');
    if (!cat) { cat = { id: (sub ? 'in' : 'out') + '-metas', name: 'Metas', type: sub ? 'in' : 'out', color: 2 }; S.cats.push(cat); }
    S.tx.push({ id: uid(), at: Date.now(), type: sub ? 'in' : 'out', amount: v, cat: cat.id, desc: (sub ? 'Resgate: ' : '') + g.name, date: today(), status: 'pago' });
  }
  $('depDlg').close();
  commit(sub ? 'Valor retirado da meta' : (g.saved >= g.target ? 'Meta atingida!' : 'Dinheiro guardado'), before);
});

/* ---------- cartões ---------- */
let editCard = null;
function openCard(c) {
  editCard = c || null;
  $('cardTitle').textContent = c ? 'Editar cartão' : 'Novo cartão';
  $('cName').value = c ? c.name : ''; $('cClose').value = c ? c.close : ''; $('cDue').value = c ? c.due : '';
  $('cardDel').hidden = !c; $('cardErr').textContent = '';
  $('cardDlg').showModal();
}
$('cardForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('cName').value.trim(), close = Math.round(Number($('cClose').value)), due = Math.round(Number($('cDue').value));
  if (!name) { $('cardErr').textContent = 'Dê um nome ao cartão.'; return; }
  if (!(close >= 1 && close <= 31 && due >= 1 && due <= 31)) { $('cardErr').textContent = 'Dias entre 1 e 31.'; return; }
  if (close === due) { $('cardErr').textContent = 'Fechamento e vencimento não podem ser no mesmo dia.'; return; }
  const before = snapshot();
  if (editCard) Object.assign(S.cards.find(c => c.id === editCard.id), { name, close, due });
  else {
    const used = S.cards.map(c => c.color);
    S.cards.push({ id: 'cartao-' + uid(), name, close, due, color: [6, 0, 1, 4, 2, 3, 5, 7].find(i => !used.includes(i)) ?? 8 });
  }
  $('cardDlg').close();
  commit(editCard ? 'Cartão atualizado' : 'Cartão cadastrado', before);
});
/* parcelas já contratadas (compras parceladas de antes do app) */
const ymShort = ym => { const [y, m] = ym.split('-').map(Number); return MESES[m - 1].slice(0, 3) + '/' + y; };
let priorDraft = {}, priorCard = null, priorStart = '', priorSpan = 12;
function openPrior(cardId) {
  if (!S.cards.length) { toast('Cadastre um cartão primeiro'); openCard(); return; }
  priorDraft = {};
  S.cards.forEach(c => { priorDraft[c.id] = {}; Object.entries(c.prior || {}).forEach(([ym, v]) => { priorDraft[c.id][ym] = fmtInput(v); }); });
  priorCard = cardId && cardById(cardId) ? cardId : (S.cards.find(c => c.prior && Object.keys(c.prior).length) || S.cards[0]).id;
  $('priorErr').textContent = '';
  drawPrior(true);
  $('priorDlg').showModal();
}
function drawPrior(resetSpan) {
  const c = cardById(priorCard), d = priorDraft[priorCard], ym0 = ymKey(new Date());
  const keys = Object.keys(d).filter(k => d[k] !== '').sort();
  priorStart = keys.length && keys[0] < ym0 ? keys[0] : ym0;
  if (resetSpan) priorSpan = Math.max(12, keys.length ? Core.diffYm(priorStart, keys.at(-1)) + 1 : 0);
  $('pCards').innerHTML = S.cards.map(x => `<button type="button" data-pcard="${esc(x.id)}" class="${x.id === priorCard ? 'on' : ''}" role="radio" aria-checked="${x.id === priorCard}">${esc(x.name)}</button>`).join('');
  $('pCards').parentElement.hidden = S.cards.length < 2;
  let rows = '';
  for (let i = 0; i < priorSpan; i++) {
    const ym = addYm(priorStart, i), due = Core.invoiceDates(c, ym).dueDate;
    rows += `<li><label class="m" for="p-${ym}">${cap(ymShort(ym))}<small>vence ${dm(due)}${due < today() ? ' · já venceu' : ''}</small></label>
      <input id="p-${ym}" data-pym="${ym}" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(d[ym] || '')}" aria-label="Parcelas na fatura de ${ymShort(ym)}"></li>`;
  }
  $('pRows').innerHTML = rows;
  $('pMore').hidden = priorSpan >= 48;
  priorTotal();
}
function priorTotal() {
  const vals = Object.values(priorDraft[priorCard]).map(v => v === '' ? 0 : parseMoney(v)).filter(v => v > 0);
  const tot = vals.reduce((a, v) => a + v, 0);
  $('pTot').textContent = vals.length ? `Total neste cartão: ${money(tot)} em ${vals.length} fatura${vals.length > 1 ? 's' : ''}.` : 'Nenhuma parcela informada neste cartão.';
}
$('pRows').addEventListener('input', e => { const ym = e.target.dataset.pym; if (!ym) return; priorDraft[priorCard][ym] = e.target.value.trim(); priorTotal(); });
$('pCards').addEventListener('click', e => { const b = e.target.closest('[data-pcard]'); if (!b) return; priorCard = b.dataset.pcard; $('priorErr').textContent = ''; drawPrior(true); });
$('pMore').onclick = () => { priorSpan = Math.min(48, priorSpan + 12); drawPrior(false); };
$('pClear').onclick = () => {
  priorDraft[priorCard] = {}; drawPrior(true);
  $('priorErr').textContent = 'Campos deste cartão limpos. Toque em Salvar para confirmar.';
};
$('priorForm').addEventListener('submit', e => {
  e.preventDefault();
  const next = {};
  for (const c of S.cards) {
    const d = priorDraft[c.id] || {}, out = {};
    for (const ym of Object.keys(d).sort()) {
      if (d[ym] === '') continue;
      const v = parseMoney(d[ym]);
      if (!(v > 0)) { if (c.id !== priorCard) { priorCard = c.id; drawPrior(true); } $('priorErr').textContent = `Valor inválido em ${ymShort(ym)} (${c.name}).`; $('p-' + ym)?.focus(); return; }
      out[ym] = v;
    }
    next[c.id] = Core.cleanPrior(out);
  }
  const before = snapshot();
  let changed = false;
  for (const c of S.cards) {
    const p = next[c.id], had = c.prior || {};
    if (JSON.stringify(p) === JSON.stringify(Core.cleanPrior(had))) continue;
    changed = true;
    if (Object.keys(p).length) c.prior = p; else delete c.prior;
  }
  $('priorDlg').close();
  if (changed) commit('Parcelas já contratadas salvas', before);
});

$('cardDel').onclick = async () => {
  const c = editCard, nTx = S.tx.filter(t => t.card === c.id).length, nPr = Object.keys(c.prior || {}).length;
  $('cardDlg').close();
  const msg = [nTx ? `${nTx} compra${nTx > 1 ? 's' : ''} deste cartão continua${nTx > 1 ? 'm' : ''} como despesa, mas passa${nTx > 1 ? 'm' : ''} a sair do saldo na data da compra.` : '',
    nPr ? `As parcelas já contratadas deste cartão (${nPr} fatura${nPr > 1 ? 's' : ''}) serão apagadas.` : ''].filter(Boolean).join(' ');
  if (msg && !await ask(`Excluir “${c.name}”?`, msg)) return;
  const before = snapshot();
  S.cards = S.cards.filter(x => x.id !== c.id);
  commit('Cartão excluído', before);
};

/* ---------- settings ---------- */
document.querySelectorAll('.addcat').forEach(f => f.addEventListener('submit', e => {
  e.preventDefault();
  const inp = f.querySelector('input'), name = inp.value.trim(), type = f.dataset.t;
  if (!name) return;
  if (S.cats.some(c => c.type === type && c.name.toLowerCase() === name.toLowerCase())) { toast('Essa categoria já existe'); return; }
  const used = S.cats.filter(c => c.type === type).map(c => c.color);
  const color = [0,1,2,3,4,5,6,7].find(i => !used.includes(i)) ?? 8;
  S.cats.push({ id: type + '-' + uid(), name, type, color });
  inp.value = '';
  commit('Categoria adicionada');
}));
document.addEventListener('change', e => {
  if (e.target.id === 'capIn') {
    const raw = e.target.value.trim(), v = raw ? parseMoney(raw) : 0;
    if (!(v >= 0)) { e.target.value = S.cardCap ? fmtInput(S.cardCap) : ''; toast('Valor inválido'); return; }
    S.cardCap = v; commit(v ? `Teto de compras no cartão: ${money(v)} por mês` : 'Sem teto de compras no cartão');
    return;
  }
  if (e.target.id === 'capCard') {
    S.cards.forEach(c => { if (c.id === e.target.value) c.cap = true; else delete c.cap; });
    const c = S.cards.find(x => x.cap);
    commit(c ? `Previsão reserva o teto no cartão ${c.name}` : 'Previsão sem reserva do teto');
    return;
  }
  const bid = e.target.dataset?.budget;
  if (bid) {
    const c = S.cats.find(x => x.id === bid), raw = e.target.value.trim(), v = raw ? parseMoney(raw) : 0;
    if (!c) return;
    if (!(v >= 0)) { e.target.value = c.budget ? fmtInput(c.budget) : ''; toast('Valor inválido'); return; }
    if (v > 0) c.budget = v; else delete c.budget;
    commit(v > 0 ? `Limite de ${c.name}: ${money(v)}` : `${c.name} sem limite`);
    return;
  }
  const id = e.target.dataset?.rename; if (!id) return;
  const c = S.cats.find(x => x.id === id), name = e.target.value.trim();
  if (c && name) { c.name = name; commit('Categoria renomeada'); } else e.target.value = c?.name || '';
});

$('opForm').addEventListener('submit', e => {
  e.preventDefault();
  const raw = $('opAmt').value.trim(), v = raw ? parseMoney(raw) : 0, date = $('opDate').value;
  if (!(v >= 0)) { toast('Valor inválido'); return; }
  if (v && !date) { toast('Escolha a data do saldo inicial'); $('opDate').focus(); return; }
  const before = snapshot();
  S.opening = { amount: $('opNeg').checked ? -v : v, date };
  document.activeElement?.blur();
  commit('Saldo inicial salvo', before);
});

/* backup em arquivo, CSV e lembrete */
const BK_LAST = 'financas.ultimoBackup', BK_SNOOZE = 'financas.lembreteBackup';
function markBackup() { lsSet(BK_LAST, today()); lsSet(BK_SNOOZE, ''); renderBackupInfo(); }
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function renderBackupInfo() {
  const last = lsGet(BK_LAST) || '', t = today();
  $('bkLast').textContent = last ? `Último backup: ${last.split('-').reverse().join('/')} (${Core.daysBetween(last, t) === 0 ? 'hoje' : 'há ' + Core.daysBetween(last, t) + ' dia' + (Core.daysBetween(last, t) > 1 ? 's' : '')}).` : 'Nenhum backup feito neste aparelho ainda.';
  const due = !S.sample && S.tx.length > 0 && Core.backupDue(last, t, lsGet(BK_SNOOZE) || '');
  $('bkNag').hidden = !due;
  if (due) $('bkNagT').textContent = (last ? `Seu último backup foi há ${Core.daysBetween(last, t)} dias.` : 'Você ainda não fez nenhum backup.') + ' Os dados ficam só neste aparelho.';
}
function downloadBackup() {
  download(`financas-backup-${today()}.json`, JSON.stringify(S, null, 1), 'application/json');
  markBackup(); toast('Backup baixado. Guarde o arquivo em um lugar seguro.');
}
$('dlBk').onclick = downloadBackup;
$('bkNow').onclick = downloadBackup;
$('bkLater').onclick = () => { const d = parseDate(today()); d.setDate(d.getDate() + 1); lsSet(BK_SNOOZE, ymd(d)); renderBackupInfo(); };
$('dlCsv').onclick = () => {
  download(`financas-lancamentos-${today()}.csv`, '\ufeff' + Core.toCSV(S, { cat: id => catById(id).name, card: id => (cardById(id) || {}).name || '' }), 'text/csv;charset=utf-8');
  toast('Planilha exportada');
};

/* app instalável e offline */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('installBtn').hidden = false; });
$('installBtn').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('installBtn').hidden = true; };
addEventListener('appinstalled', () => { $('installBtn').hidden = true; toast('App instalado'); });
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('pwaState').textContent = 'Você está usando o app instalado. Ele funciona mesmo sem internet.';
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!(matchMedia('(display-mode: standalone)').matches || navigator.standalone)) $('pwaState').textContent = 'Pronto para funcionar sem internet. Adicione à tela inicial para abrir como um aplicativo.';
  }).catch(() => {});
}

$('copyBk').onclick = async () => {
  const txt = JSON.stringify(S);
  try { await navigator.clipboard.writeText(txt); markBackup(); toast('Backup copiado. Cole em um arquivo ou nota.'); }
  catch (e) { $('pasteBk').value = txt; $('pasteBk').select(); toast('Selecionei o backup no campo abaixo: copie-o'); }
};
function importText(txt) {
  try {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.tx)) throw 0;
    const before = snapshot();
    S = fill(Core.migrate(d, today())); S.sample = false;
    commit(`Backup importado: ${S.tx.length} lançamentos`, before);
    $('pasteBk').value = '';
  } catch (e) { toast('Esse texto não é um backup válido'); }
}
$('importBk').onclick = () => importText($('pasteBk').value);
$('fileBk').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  importText(await f.text()); e.target.value = '';
});
$('wipe').onclick = async () => {
  if (!await ask('Apagar tudo?', 'Todos os lançamentos, metas e categorias deste navegador serão apagados.')) return;
  const before = snapshot();
  S = freshState(); commit('Tudo apagado', before);
};
$('clearSample').onclick = async () => {
  if (!await ask('Começar do zero?', 'Os dados de exemplo serão apagados para você lançar os seus.')) return;
  S = freshState(); save(); render(); toast('Pronto! Toque em Lançar para começar.');
};
$('loadSample').onclick = async () => {
  if (S.tx.length && !await ask('Carregar exemplo?', 'Seus dados atuais serão substituídos por dados de exemplo.')) return;
  const before = snapshot();
  S = sampleState(); commit('Exemplo carregado', before);
};

/* ---------- sincronização entre aparelhos (Supabase) ---------- */
// A URL do projeto e a chave "publishable" são públicas por natureza: sozinhas não dão acesso a nada.
// Quem protege os dados é o login + as regras de acesso (RLS) do banco + a criptografia feita aqui no aparelho.
const SUPA = { url: 'https://nzqnetnhsjkhbljqylqx.supabase.co', key: 'sb_publishable_WsQTAQhaEutzPY27Ob2wug_1OJ8yRUl' };
const SESS_KEY = 'financas.sessao', META_KEY = 'financas.sync';
const APP_URL = location.origin + location.pathname.replace(/[^/]*$/, '');
const sessStore = {
  get: () => { try { return JSON.parse(lsGet(SESS_KEY) || 'null'); } catch (e) { return null; } },
  set: v => { if (v) lsSet(SESS_KEY, JSON.stringify(v)); else try { localStorage.removeItem(SESS_KEY); } catch (e) {} }
};
const client = Sync.createClient({ url: SUPA.url, key: SUPA.key, store: sessStore });
const readMeta = () => { try { return JSON.parse(lsGet(META_KEY) || 'null'); } catch (e) { return null; } };
const clearMeta = () => { try { localStorage.removeItem(META_KEY); } catch (e) {} };

// Chave de criptografia guardada no IndexedDB como CryptoKey NÃO exportável:
// nem o próprio app consegue ler os bytes dela. A frase-senha em si nunca é guardada.
const keyStore = (() => {
  let p;
  const db = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('minhas-financas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('chaves');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => {
    const t = d.transaction('chaves', mode), q = fn(t.objectStore('chaves'));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
  }); };
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)) };
})();

let ck = null;              // { uid, key, kdf } enquanto desbloqueado
let lastPassword = null;    // só em memória, para conferir que a frase-senha é diferente da senha
let syncSt = { s: 'off', msg: '' }, syncAt = 0, paused = false, remoteDevice = '';
const sess = () => client.session();
const devName = () => {
  const u = navigator.userAgent;
  if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(u)) return 'iPhone';
  if (/Android/.test(u)) return /Mobile/.test(u) ? 'Celular Android' : 'Tablet Android';
  if (/Windows/.test(u)) return 'Computador Windows';
  if (/Mac/.test(u)) return 'Mac';
  return 'Navegador';
};
const hhmm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
function countsTxt(st) {
  const c = Sync.counts(st), parts = [plural(c.tx, 'lançamento', 'lançamentos')];
  if (c.goals) parts.push(plural(c.goals, 'meta', 'metas'));
  if (c.cards) parts.push(plural(c.cards, 'cartão', 'cartões'));
  if (c.shifts) parts.push(plural(c.shifts, 'plantão', 'plantões'));
  return parts.join(', ');
}

function setSt(s, msg) { syncSt = { s, msg: msg || '' }; renderSync(); }
function renderSync() {
  const se = sess(), m = readMeta();
  const pending = !!(se && m && m.uid === se.user.id && Sync.canon(S) !== m.base);
  let txt, btns = [], nag = '', nagBtn = '', nagAct = null;
  if (!se) {
    txt = syncSt.msg || 'Desligada. Seus dados ficam só neste aparelho.';
    btns = [['Entrar ou criar conta', 'btn', () => openAuth('in')]];
    if (syncSt.s === 'expired') { nag = 'Sua sessão da sincronização expirou.'; nagBtn = 'Entrar de novo'; nagAct = () => openAuth('in'); }
  } else {
    const who = `Conta: ${se.user.email}. `;
    if (!ck) {
      txt = who + (syncSt.msg || 'Digite sua frase-senha para sincronizar este aparelho.');
      btns = [['Digitar frase-senha', 'btn', unlock], ['Sair', 'btn ghost', logout]];
      nag = 'A sincronização está esperando sua frase-senha.'; nagBtn = 'Digitar frase-senha'; nagAct = unlock;
    } else {
      const S0 = {
        running: 'Sincronizando…',
        ok: syncAt ? `Sincronizado às ${hhmm(syncAt)}.` + (pending ? ' Há mudanças esperando para enviar.' : '') : 'Pronto para sincronizar.',
        offline: 'Sem internet. As mudanças deste aparelho serão enviadas quando a conexão voltar.',
        error: 'Não foi possível sincronizar: ' + syncSt.msg,
        paused: syncSt.msg, conflict: syncSt.msg, blocked: syncSt.msg, off: 'Pronto para sincronizar.'
      };
      txt = who + (S0[syncSt.s] || '');
      btns = [['Sincronizar agora', 'btn', () => syncNow(true)], ['Sair', 'btn ghost', logout]];
      if (syncSt.s === 'conflict') { nag = 'Há mudanças diferentes no mesmo item em dois aparelhos.'; nagBtn = 'Escolher o que fica'; }
      else if (syncSt.s === 'blocked') { nag = 'Este aparelho está sem dados e não vai apagar a nuvem.'; nagBtn = 'Ver opções'; }
      else if (syncSt.s === 'paused') { nag = 'A primeira sincronização deste aparelho não foi concluída.'; nagBtn = 'Continuar'; }
      if (nag) nagAct = () => syncNow(true);
    }
  }
  $('syncState').textContent = txt;
  const box = $('syncBtns'); box.innerHTML = '';
  btns.forEach(([label, cls, fn]) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = fn; box.appendChild(b); });
  $('syncNag').hidden = !nag; $('syncNagT').textContent = nag; $('syncNagB').textContent = nagBtn; $('syncNagB').onclick = nagAct;
}

/* diálogos */
function choice(title, html, buttons) {
  return new Promise(res => {
    const d = $('choiceDlg'), box = $('chBtns');
    $('chTitle').textContent = title; $('chBody').innerHTML = html; box.innerHTML = '';
    let val = null;
    buttons.forEach(b => {
      if (b.hidden) return;
      const el = document.createElement('button'); el.type = 'button'; el.className = 'btn ' + (b.cls || ''); el.textContent = b.label;
      // b.run roda dentro do toque (o navegador só permite baixar arquivo assim)
      el.onclick = () => { val = b.v; if (b.run) b.run(); d.close(); };
      box.appendChild(el);
    });
    d.onclose = () => res(val);
    d.showModal();
  });
}
function openPhrase(mode, text, check) {
  return new Promise(res => {
    const d = $('phraseDlg'), create = mode === 'create', go = $('phGo'), label = create ? 'Criar e continuar' : 'Desbloquear';
    $('phTitle').textContent = create ? 'Criar frase-senha' : 'Digite sua frase-senha';
    $('phText').textContent = text;
    $('phBW').hidden = !create; $('phOkW').hidden = !create;
    $('phA').value = ''; $('phB').value = ''; $('phOk').checked = false; $('phShow').checked = false;
    $('phA').type = $('phB').type = 'password';
    $('phErr').textContent = ''; go.disabled = false; go.textContent = label;
    let ok = false;
    const fail = m => { $('phErr').textContent = m; };
    $('phraseForm').onsubmit = async e => {
      e.preventDefault();
      const a = $('phA').value;
      if (create) {
        const p = Sync.phraseProblem(a, lastPassword); if (p) return fail(p);
        if (a !== $('phB').value) return fail('As duas frases não são iguais.');
        if (!$('phOk').checked) return fail('Marque a caixa confirmando que entendeu que não há como recuperar a frase-senha.');
      } else if (!a) return fail('Digite a frase-senha.');
      go.disabled = true; go.textContent = 'Verificando…'; fail('');
      let m;
      try { m = await check(a); } catch (x) { m = x.code === 'offline' ? 'Sem internet. Conecte-se e tente de novo.' : x.message; }
      go.disabled = false; go.textContent = label;
      if (m) return fail(m);
      ok = true; d.close();
    };
    d.onclose = () => { $('phA').value = ''; $('phB').value = ''; res(ok); };
    d.showModal(); $('phA').focus();
  });
}
$('phShow').addEventListener('change', e => { $('phA').type = $('phB').type = e.target.checked ? 'text' : 'password'; });

function authMode(m) {
  const up = m === 'up';
  $(up ? 'aUp' : 'aIn').checked = true;
  $('authTitle').textContent = up ? 'Criar conta' : 'Entrar';
  $('aGo').textContent = up ? 'Criar conta' : 'Entrar';
  $('aHint').hidden = !up; $('aForgot').hidden = up;
  $('aPass').autocomplete = up ? 'new-password' : 'current-password';
}
function openAuth(m) {
  authMode(m); $('authErr').textContent = ''; $('authOk').hidden = true; $('aPass').value = '';
  $('authDlg').showModal();
}
$('aIn').addEventListener('change', () => authMode('in'));
$('aUp').addEventListener('change', () => authMode('up'));
const netMsg = x => x.code === 'offline' ? 'Sem internet. Conecte-se e tente de novo.' : x.message;
function authOk(m) { $('authErr').textContent = ''; $('authOk').textContent = m; $('authOk').hidden = false; }
$('authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('aEmail').value.trim(), pw = $('aPass').value, up = $('aUp').checked, go = $('aGo');
  $('authErr').textContent = ''; $('authOk').hidden = true;
  go.disabled = true;
  try {
    if (up) {
      await client.signUp(email, pw, APP_URL);
      if (!sess()) {
        authMode('in'); $('aPass').value = '';
        authOk(`Enviamos um link de confirmação para ${email}. Abra o link, volte aqui e toque em Entrar. Se não chegar em alguns minutos, olhe o spam.`);
        return;
      }
    } else await client.signIn(email, pw);
    lastPassword = pw; $('aPass').value = '';
    $('authDlg').close();
    setSt('off'); afterLogin();
  } catch (x) { $('authErr').textContent = netMsg(x); }
  finally { go.disabled = false; }
});
$('aForgot').onclick = async () => {
  const email = $('aEmail').value.trim();
  if (!email) { $('authErr').textContent = 'Digite seu e-mail acima.'; return; }
  try { await client.recover(email, APP_URL); authOk('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha de login. A frase-senha não muda.'); }
  catch (x) { $('authErr').textContent = netMsg(x); }
};

/* login, frase-senha e saída */
async function afterLogin() {
  const se = sess(); if (!se) return;
  let saved = null;
  try { saved = await keyStore.get(se.user.id); } catch (e) {}
  if (saved && saved.key) { ck = { uid: se.user.id, key: saved.key, kdf: saved.kdf }; renderSync(); syncNow(true); }
  else unlock();
}
async function unlock() {
  const se = sess(); if (!se) return;
  const uid = se.user.id;
  let row;
  try { row = await client.getRow(); }
  catch (x) { if (x.code === 'auth') setSt('expired', x.message); else { setSt(ck ? 'error' : 'off', netMsg(x)); toast(netMsg(x)); } return; }
  let done;
  if (row) {
    done = await openPhrase('unlock', 'Digite a mesma frase-senha que você criou no primeiro aparelho. Ela abre os dados criptografados da nuvem.', async phrase => {
      const key = await Sync.deriveKey(phrase, row.enc.kdf);
      try { await Sync.open(key, row.enc, uid); }
      catch (x) { return x.code === 'bad-phrase' ? 'Frase-senha incorreta.' : x.message; }
      ck = { uid, key, kdf: row.enc.kdf }; return '';
    });
  } else {
    done = await openPhrase('create', 'Crie a frase-senha que vai criptografar seus dados antes de irem para a nuvem. Você vai digitá-la uma vez em cada aparelho novo. Ela precisa ser diferente da senha de login.', async phrase => {
      const kdf = Sync.newKdf(); ck = { uid, key: await Sync.deriveKey(phrase, kdf), kdf }; return '';
    });
  }
  if (!done || !ck) { renderSync(); return; }
  lastPassword = null;
  try { await keyStore.set(uid, { key: ck.key, kdf: ck.kdf }); } catch (e) { /* sem IndexedDB: pede a frase de novo na próxima vez */ }
  paused = false; syncNow(true);
}
async function logout() {
  const se = sess(), m = readMeta();
  const pending = !!(se && ck && m && m.uid === se.user.id && Sync.canon(S) !== m.base);
  const v = await choice('Sair da conta?',
    '<p>Neste aparelho, a sincronização para até você entrar de novo.</p>' +
    (pending ? '<p><b>Há mudanças deste aparelho que ainda não foram para a nuvem.</b> Sincronize antes, ou saia mantendo os dados aqui.</p>'
             : '<p>Se apagar os dados deste aparelho, eles continuam na nuvem e voltam quando você entrar de novo com a frase-senha.</p>'),
    [{ v: null, label: 'Cancelar', cls: 'ghost' },
     { v: 'wipe', label: 'Sair e apagar deste aparelho', cls: 'red ghost', hidden: pending || !m },
     { v: 'keep', label: 'Sair e manter os dados' }]);
  if (!v) return;
  const uid = se && se.user.id;
  await client.signOut();
  ck = null; paused = false; clearMeta();
  if (uid) { try { await keyStore.del(uid); } catch (e) {} }
  if (v === 'wipe') {
    try { Object.keys(localStorage).filter(k => k.startsWith('financas.') && k !== TKEY).forEach(k => localStorage.removeItem(k)); } catch (e) {}
    S = freshState(); save();
  }
  setSt('off'); render();
  toast(v === 'wipe' ? 'Você saiu. Os dados deste aparelho foram apagados.' : 'Você saiu da conta. Os dados continuam neste aparelho.');
}

/* conflitos */
const KIND = { tx: 'Lançamento', goals: 'Meta', rec: 'Recorrente', cats: 'Categoria', cards: 'Cartão', hospitals: 'Hospital', shifts: 'Plantão',
  invPaid: 'Fatura do cartão', tax: 'Imposto das NFs de plantão', opening: 'Saldo inicial', cardCap: 'Teto do cartão', minBalance: 'Saldo mínimo da projeção' };
const FIELD = { amount: 'valor', date: 'data', desc: 'descrição', status: 'situação', cat: 'categoria', card: 'cartão', n: 'parcelas', type: 'tipo',
  name: 'nome', budget: 'limite', color: 'cor', target: 'meta', saved: 'guardado', day: 'dia', done: 'meses lançados', end: 'fim', start: 'início',
  close: 'fechamento', due: 'vencimento', value: 'valor', payDay: 'dia de pagamento', delay: 'atraso', hosp: 'hospital', manual: 'ajuste manual', prior: 'parcelas já contratadas', cap: 'reserva do teto na previsão',
  dur: 'duração', st: 'situação do plantão', series: 'repetição', kind: 'estimativa do mês', notEst: 'mantido como plantão',
  tax: 'mês dos plantões do imposto', nf: 'emite NF', on: 'ligado', pct: 'percentual', from: 'primeiro vencimento' };
function descItem(key, v) {
  if (v === undefined || v === null) return key === 'invPaid' ? 'Não paga' : 'Apagado';
  const nm = x => x.desc || catById(x.cat).name;
  switch (key) {
    case 'tx': return `${nm(v)} · ${v.type === 'in' ? '+' : '−'}${money(v.amount)} · ${dmy(v.date)} · ${v.status === 'previsto' ? (v.type === 'in' ? 'a receber' : 'a pagar') : (v.type === 'in' ? 'recebido' : 'pago')}${v.card ? (v.type === 'in' ? ' · estorno no cartão' : ' · no cartão') : ''}`;
    case 'goals': return `${v.name} · meta ${money(v.target)} · guardado ${money(v.saved)}`;
    case 'rec': return `${nm(v)} · ${money(v.amount)} · todo dia ${v.day}`;
    case 'cats': return v.name + (v.budget ? ` · limite ${money(v.budget)}` : '');
    case 'cards': return `${v.name} · fecha dia ${v.close} · vence dia ${v.due}`;
    case 'hospitals': return `${v.name} · ${money(v.value)} por plantão`;
    case 'shifts': return `${(hospById(v.hosp) || {}).name || 'Hospital'} · ${dmy(v.date)} · ${money(v.value)}`;
    case 'invPaid': return typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? `Paga em ${dmy(v)}` : 'Paga';
    case 'opening': return money(v.amount) + (v.date ? ` em ${dmy(v.date)}` : '');
    case 'tax': return `${v.on ? 'Ligado' : 'Desligado'} · ${String(v.pct).replace('.', ',')}% · dia ${v.day} · ${v.delay} ${v.delay === 1 ? 'mês' : 'meses'} após o plantão${v.from ? ' · a partir de ' + Core.ymLabel(v.from) : ''} · ${catById(v.cat).name}`;
    case 'cardCap': case 'minBalance': return typeof v === 'number' ? money(v) : 'Sem valor';
    default: return JSON.stringify(v).slice(0, 80);
  }
}
function diffFields(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return '';
  const ks = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => k !== 'at' && Sync.canon(a[k]) !== Sync.canon(b[k]));
  return ks.length ? ' (diferença em: ' + ks.map(k => FIELD[k] || k).join(', ') + ')' : '';
}
function conflictTitle(c) {
  if (c.key === 'invPaid') { const [card, ym] = String(c.id).split('|'); return `${KIND.invPaid} ${(cardById(card) || {}).name || ''} · vence em ${ym ? Core.ymLabel(ym) : ''}`; }
  return KIND[c.key] || c.key;
}
function resolveDlg(conflicts) {
  return new Promise(res => {
    const d = $('conflictDlg'), other = remoteDevice ? `Outro aparelho (${remoteDevice})` : 'Outro aparelho';
    $('cfText').textContent = conflicts.length === 1 ? 'Um item foi mudado de jeitos diferentes neste aparelho e em outro. Escolha qual versão fica. O resto das mudanças já foi juntado sem perder nada.'
      : `${conflicts.length} itens foram mudados de jeitos diferentes neste aparelho e em outro. Escolha qual versão fica em cada um. O resto das mudanças já foi juntado sem perder nada.`;
    $('cfList').innerHTML = conflicts.map((c, i) => {
      let l = descItem(c.key, c.local), r = descItem(c.key, c.remote);
      if (l === r) { l += diffFields(c.local, c.remote); r += diffFields(c.remote, c.local); }
      return `<li><div class="k">${esc(conflictTitle(c))}</div>
        <label><input type="radio" name="cf${i}" value="local"><span>Este aparelho<small>${esc(l)}</small></span></label>
        <label><input type="radio" name="cf${i}" value="remote"><span>${esc(other)}<small>${esc(r)}</small></span></label></li>`;
    }).join('');
    let out = null;
    $('conflictForm').onsubmit = e => {
      e.preventDefault();
      const ch = conflicts.map((c, i) => (d.querySelector(`input[name="cf${i}"]:checked`) || {}).value);
      if (ch.some(x => !x)) { toast('Escolha uma versão em cada item'); return; }
      out = ch; d.close();
    };
    d.onclose = () => res(out);
    d.showModal();
  });
}

/* motor */
const syncUi = {
  beforeFirst: ({ local, remote }) => choice('Primeira sincronização deste aparelho',
    `<p>Antes de sincronizar, o app vai baixar um <b>backup .json</b> com os dados deste aparelho (${esc(countsTxt(local))}). Guarde o arquivo em um lugar seguro.</p>` +
    (remote ? `<p>A nuvem já tem dados de outro aparelho (${esc(countsTxt(remote))}).</p>` : '<p>A nuvem ainda está vazia: os dados deste aparelho vão subir criptografados.</p>'),
    [{ v: false, label: 'Agora não', cls: 'ghost' },
     { v: true, label: 'Baixar backup e continuar', run: () => { lsSet('financas.copia.antesSync', JSON.stringify(S)); downloadBackup(); } }]).then(v => !!v),
  chooseFirst: ({ local, remote }) => choice('Este aparelho e a nuvem têm dados diferentes',
    `<ul><li><b>Este aparelho:</b> ${esc(countsTxt(local))}</li><li><b>Nuvem:</b> ${esc(countsTxt(remote))}</li></ul>` +
    '<p><b>Juntar</b> mantém tudo dos dois lados (itens iguais não se repetem). <b>Usar os da nuvem</b> troca os dados deste aparelho pelos da nuvem; os daqui ficam no backup que você acabou de baixar.</p>',
    [{ v: null, label: 'Cancelar', cls: 'ghost' }, { v: 'cloud', label: 'Usar os da nuvem', cls: 'ghost' }, { v: 'merge', label: 'Juntar os dois' }]),
  emptyLocal: ({ remote }) => choice('Este aparelho está sem dados',
    `<p>A nuvem tem ${esc(countsTxt(remote))}. Para proteger seus dados, um aparelho vazio <b>nunca</b> apaga o que está na nuvem.</p>` +
    '<p>Você pode trazer os dados da nuvem para cá, ou deixar como está (este aparelho fica sem sincronizar).</p>',
    [{ v: null, label: 'Deixar como está', cls: 'ghost' }, { v: 'cloud', label: 'Trazer os dados da nuvem' }]),
  resolve: conflicts => resolveDlg(conflicts)
};
function makeEngine() {
  const uid = ck.uid, key = ck.key, kdf = ck.kdf;
  return Sync.createEngine({
    api: { getRow: async () => { const r = await client.getRow(); remoteDevice = r && r.device || ''; return r; },
           insertRow: (e, d) => client.insertRow(e, d), updateRow: (rev, e, d) => client.updateRow(rev, e, d) },
    device: devName(),
    seal: s => Sync.seal(key, kdf, s, uid),
    open: e => Sync.open(key, e, uid),
    getLocal: () => S,
    setLocal: st => { S = st; $('toast').classList.remove('show'); /* o "Desfazer" antigo não vale mais */ save(); render(); },
    getMeta: () => { const m = readMeta(); return m && m.uid === uid ? { rev: m.rev, base: m.base } : null; },
    setMeta: m => { if (!lsSet(META_KEY, JSON.stringify({ uid, rev: m.rev, base: m.base }))) toast('Pouco espaço neste navegador para a sincronização'); },
    normalize: st => fill(Core.migrate(st, today())),
    fresh: freshState,
    ui: syncUi
  });
}
const DONE_MSG = { uploaded: 'Dados enviados para a nuvem, criptografados', pulled: 'Dados atualizados com os da nuvem', merged: 'Mudanças deste e de outro aparelho foram juntadas' };
let running = null, again = false, soonT;
function syncNow(manual) {
  if (!sess() || !ck) { renderSync(); return Promise.resolve(); }
  if (manual) paused = false;
  if (paused) return Promise.resolve();
  if (running) { again = true; return running; }
  setSt('running');
  running = (async () => {
    try {
      const r = await makeEngine().run();
      if (r.status === 'cancelled') { paused = true; setSt('paused', 'Primeira sincronização deste aparelho não concluída.'); }
      else if (r.status === 'conflict') { paused = true; setSt('conflict', 'Há mudanças diferentes no mesmo item esperando sua escolha. Nada foi apagado.'); }
      else if (r.status === 'blocked') { paused = true; setSt('blocked', 'Este aparelho está sem dados e não vai apagar a nuvem.'); }
      else {
        syncAt = Date.now(); setSt('ok');
        if (DONE_MSG[r.status]) toast(DONE_MSG[r.status]); else if (manual) toast('Tudo sincronizado');
        if (r.later) again = true;
      }
    } catch (x) {
      if (x.code === 'offline') setSt('offline');
      else if (x.code === 'auth') { ck = null; setSt('expired', x.message); }
      else if (x.code === 'bad-phrase') {
        const uid = ck && ck.uid; ck = null;
        if (uid) { try { await keyStore.del(uid); } catch (e) {} }
        setSt('off', 'A frase-senha guardada neste aparelho não abre os dados da nuvem. Digite a frase-senha de novo.');
      }
      else setSt('error', x.message || 'erro desconhecido');
    } finally {
      running = null;
      if (again) { again = false; syncNow(); }
    }
  })();
  return running;
}
function syncSoon() { clearTimeout(soonT); soonT = setTimeout(() => syncNow(), 2500); }

/* links que chegam por e-mail (#access_token=…) */
const authLink = Sync.parseAuthHash(location.hash);
if (authLink) history.replaceState(null, '', location.pathname + location.search);
function handleAuthLink() {
  if (!authLink) return;
  if (authLink.error || authLink.error_code) {
    toast(authLink.error_code === 'otp_expired' ? 'Esse link expirou ou já foi usado. Peça outro.' : 'Não foi possível usar o link do e-mail.');
    return;
  }
  if (authLink.type !== 'recovery') { // confirmação de cadastro: não entra sozinho, a pessoa entra com e-mail e senha
    location.hash = 'ajustes';
    toast('E-mail confirmado! Agora toque em “Entrar ou criar conta” e entre com e-mail e senha.');
    return;
  }
  const claims = Sync.jwtSub(authLink.access_token) || {}, cur0 = sess();
  if (cur0 && cur0.user.id !== claims.sub) { toast('Esse link é de outra conta. Saia desta conta antes de usá-lo.'); return; }
  client.useSession({ ...authLink, user: { id: claims.sub, email: claims.email } });
  let changed = false;
  $('pwA').value = ''; $('pwErr').textContent = '';
  $('pwForm').onsubmit = async e => {
    e.preventDefault();
    try { await client.updatePassword($('pwA').value); changed = true; lastPassword = $('pwA').value; $('pwDlg').close(); toast('Senha de login alterada'); }
    catch (x) { $('pwErr').textContent = netMsg(x); }
  };
  $('pwDlg').onclose = () => { $('pwA').value = ''; if (changed) afterLogin(); else client.signOut().then(() => setSt('off')); };
  $('pwDlg').showModal();
}

function startSync() {
  afterSave = syncSoon;
  handleAuthLink();
  const se = sess();
  if (se && !(authLink && authLink.type === 'recovery')) {
    keyStore.get(se.user.id).then(k => { if (k && k.key) { ck = { uid: se.user.id, key: k.key, kdf: k.kdf }; syncNow(); } else renderSync(); })
      .catch(() => renderSync());
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  addEventListener('online', () => syncNow());
  addEventListener('focus', () => syncNow());
  setInterval(() => { if (!document.hidden) syncNow(); }, 120000);
  renderSync();
}

/* ---------- global clicks ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-cday],[data-shdel],[data-prior],[data-recv],[data-newshift],[data-shift],[data-newhosp],[data-hosp],[data-invpay],[data-newcard],[data-card],[data-pay],[data-run],[data-rec],[data-tx],[data-new],[data-goal],[data-goal-new],[data-dep],[data-close],[data-color],[data-delcat],[data-f],[data-m]');
  if (!el) return;
  const d = el.dataset;
  if ('prior' in d) { openPrior(); return; }
  if (d.recv) { const t = S.tx.find(x => x.id === d.recv); if ($('txDlg').open) $('txDlg').close(); if (t) openRecv(t); return; }
  if (d.cday) { calSel = calSel === d.cday ? null : d.cday; renderShifts(); return; }
  if (d.shdel) { const x = S.shifts.find(y => y.id === d.shdel); if (x) deleteShift(x); return; }
  if ('newshift' in d) { openShift(null, d.newshift || null); return; }
  if (d.shift) { const x = S.shifts.find(y => y.id === d.shift); if (x) openShift(x); return; }
  if ('newhosp' in d) { openHosp(); return; }
  if (d.hosp) { const h = hospById(d.hosp); if (h) openHosp(h); return; }
  if (d.invpay) {
    const before = snapshot(), was = S.invPaid[d.invpay];
    if (was) delete S.invPaid[d.invpay]; else S.invPaid[d.invpay] = today();
    commit(was ? 'Pagamento desmarcado' : 'Fatura marcada como paga', before); return;
  }
  if ('newcard' in d) { openCard(); return; }
  if (d.card) { const c = cardById(d.card); if (c) openCard(c); return; }
  if (d.pay) {
    const t = S.tx.find(x => x.id === d.pay); if (!t) return;
    const before = snapshot(); t.status = 'pago';
    commit(t.type === 'in' ? 'Marcado como recebido' : 'Marcado como pago', before); return;
  }
  if (d.run) {
    const r = S.rec.find(x => x.id === d.run); if (!r || r.done.includes(d.ym)) return;
    const before = snapshot(); recTx(r, d.ym); commit('Lançado', before); return;
  }
  if (d.rec) { const r = S.rec.find(x => x.id === d.rec); if (r) { if ($('txDlg').open) $('txDlg').close(); openRec(r); } return; }
  if (d.tx) openTx(S.tx.find(t => t.id === d.tx));
  else if (d.new) openTx(null, d.new);
  else if ('goalNew' in d) openGoal();
  else if (d.goal) openGoal(S.goals.find(g => g.id === d.goal));
  else if (d.dep) openDep(S.goals.find(g => g.id === d.dep));
  else if ('close' in d) el.closest('dialog').close();
  else if (d.color) { const c = S.cats.find(x => x.id === d.color); c.color = ((c.color | 0) + 1) % 9; commit(null); }
  else if (d.delcat) {
    const c = S.cats.find(x => x.id === d.delcat), n = S.tx.filter(t => t.cat === c.id).length;
    if (n && !await ask(`Excluir “${c.name}”?`, `${n} lançamento${n > 1 ? 's continuarão' : ' continuará'} salvo${n > 1 ? 's' : ''}, mas como “Sem categoria”.`)) return;
    const before = snapshot();
    S.cats = S.cats.filter(x => x.id !== c.id); commit('Categoria excluída', before);
  }
  else if (d.f) { filter = d.f; document.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', b === el)); renderTx(); }
  else if (d.m) { const [y, m] = d.m.split('-').map(Number); cur = new Date(y, m - 1, 1); render(); }
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-tx],[data-rec],[data-card],[data-shift],[data-hosp]')) { e.preventDefault(); e.target.click(); }
});
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('q').addEventListener('input', e => { query = e.target.value; renderTx(); });

/* tooltips (hover on pointer devices, tap-and-hold friendly via title fallback) */
const tip = $('tip');
document.addEventListener('pointermove', e => {
  if (e.target.id === 'phit') return; // tooltip do gráfico de projeção
  const el = e.target.closest?.('[data-tip]');
  if (!el || e.pointerType === 'touch') { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.style.whiteSpace = 'pre-line'; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(innerWidth - r.width - 8, e.clientX + 14) + 'px';
  tip.style.top = Math.max(8, e.clientY - r.height - 12) + 'px';
});
document.addEventListener('pointerleave', () => tip.hidden = true);

addEventListener('claude:export', e => e.detail.setRows('#txGroups', S.tx.slice().sort(byDateDesc).map(t => ({
  Data: t.date, Tipo: t.type === 'in' ? 'Receita' : 'Despesa', Categoria: catById(t.cat).name, 'Descrição': t.desc, Valor: money(t.amount)
}))));

if (S.sample) save();
render(); route();
if (migratedNow) toast('Seus dados foram atualizados para o novo formato. Uma cópia do formato antigo foi guardada.');
startSync();
}
