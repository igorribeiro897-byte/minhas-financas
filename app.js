{
const KEY = 'financas.v2', OLD_KEY = 'financas.v1';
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
  return { v:Core.SCHEMA, sample:false, tx:[], goals:[], rec:[], opening:{ amount:0, date:'' },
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
  const B = { moradia:1800, alimentacao:1200, transporte:350, saude:250, lazer:150, educacao:200, compras:400, contas:400 };
  s.cats.forEach(c => { const k = c.id.slice(4); if (c.type === 'out' && B[k]) c.budget = B[k]; });
  return s;
}
let S;
const fill = s => { if (!s.cats.length) s.cats = freshState().cats; return s; };
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
let migratedNow = false;
// Ordem: formato novo (v2) → formato antigo (v1, migrado com cópia guardada) → dados de exemplo.
function load() {
  const t = today();
  const raw = lsGet(KEY);
  if (raw) {
    try { const d = JSON.parse(raw); if (d && Array.isArray(d.tx)) return fill(Core.migrate(d, t)); } catch (e) {}
    if (!lsGet(KEY + '.ilegivel')) lsSet(KEY + '.ilegivel', raw);
  }
  const raw1 = lsGet(OLD_KEY);
  if (raw1) {
    try {
      const d = JSON.parse(raw1);
      if (d && Array.isArray(d.tx)) {
        if (!lsGet(OLD_KEY + '.copia')) lsSet(OLD_KEY + '.copia', raw1);
        migratedNow = true;
        return fill(Core.migrate(d, t));
      }
    } catch (e) {}
  }
  return sampleState();
}
let storageOk = true;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
  catch (e) { if (storageOk) toast('Não foi possível salvar neste navegador'); storageOk = false; }
}
S = load();
if (migratedNow) save();

let cur = new Date(); cur.setDate(1);
let filter = 'all', query = '';

const catById = id => S.cats.find(c => c.id === id) || { id, name: 'Sem categoria', color: 8, type: 'out' };
const col = i => `var(--c${Math.max(0, Math.min(8, i | 0))})`;
const monthTx = d => { const k = ymKey(d); return S.tx.filter(t => t.date.slice(0,7) === k); };
const sum = (arr, type) => arr.reduce((a, t) => a + (t.type === type ? t.amount : 0), 0);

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
  if (genRecurring()) save();
  renderHome(); renderBudgets(); renderTx(); renderGoals(); renderSettings();
}

function renderHome() {
  const tx = monthTx(cur), T = Core.monthTotals(S, ymKey(cur));
  const inc = T.inc, out = T.out, bal = T.bal;
  const all = Core.accountBalance(S, Core.endOfMonth(ymKey(cur)));
  $('hBal').textContent = money(bal);
  $('hIn').textContent = money(inc);
  $('hOut').textContent = money(out);
  $('hAll').textContent = all === null ? '—' : money(all);
  $('hAll').title = all === null ? 'Antes da data do saldo inicial' : 'Saldo inicial + lançamentos pagos até o fim do mês';
  const isNow = ymKey(cur) === ymKey(new Date());
  $('hBalNote').textContent = !tx.length ? 'Nenhum lançamento neste mês ainda.'
    : bal >= 0 ? (isNow ? 'Você ainda tem ' + money(bal) + ' para usar este mês.' : 'Sobraram ' + money(bal) + ' neste mês.')
    : 'Você gastou ' + money(-bal) + ' a mais do que recebeu.';
  const pend = ymKey(cur) >= ymKey(new Date()) ? pendingFor(ymKey(cur)) : [];
  const pIn = pend.reduce((a, p) => a + (p.r.type === 'in' ? p.r.amount : 0), 0), pOut = pend.reduce((a, p) => a + (p.r.type === 'out' ? p.r.amount : 0), 0);
  const sig = (a, b) => [a ? '+' + money(a) : '', b ? '−' + money(b) : ''].filter(Boolean).join(' / ');
  const lines = [];
  if (T.pendCount) lines.push(`Ainda não pagos: ${sig(T.pendIn, T.pendOut)}.`);
  if (pend.length) lines.push(`Com os recorrentes que ainda vão entrar (${sig(pIn, pOut)}), o mês deve fechar em ${money(bal + pIn - pOut)}.`);
  $('hProj').textContent = lines.join(' ');
  const pct = inc ? Math.min(100, out / inc * 100) : (out ? 100 : 0);
  $('hSpentBar').style.width = pct + '%';
  $('hSpentTxt').textContent = inc ? `Gastou ${Math.round(out / inc * 100)}% do que recebeu` : (out ? 'Sem receitas lançadas neste mês' : '');

  // categories (ranked horizontal bars)
  const by = {};
  tx.filter(t => t.type === 'out').forEach(t => by[t.cat] = (by[t.cat] || 0) + t.amount);
  let rows = Object.entries(by).map(([id, v]) => ({ c: catById(id), v })).sort((a, b) => b.v - a.v);
  if (rows.length > 7) {
    const rest = rows.slice(6).reduce((a, r) => a + r.v, 0);
    rows = rows.slice(0, 6).concat({ c: { name: 'Demais categorias', color: 8 }, v: rest });
  }
  const max = rows[0]?.v || 1;
  $('catHint').textContent = rows.length ? `${money(out)} em despesas, por categoria` : '';
  $('catChart').innerHTML = rows.length ? rows.map(r => `
    <div class="cat" data-tip="${esc(r.c.name)}: ${esc(money(r.v))} (${(r.v / out * 100).toFixed(1).replace('.', ',')}% das despesas)">
      <span class="n"><i class="dot" style="background:${col(r.c.color)}"></i>${esc(r.c.name)}</span>
      <span class="v">${esc(money(r.v))}<small>${Math.round(r.v / out * 100)}%</small></span>
      <span class="b"><i style="width:${(r.v / max * 100).toFixed(1)}%;background:${col(r.c.color)}"></i></span>
    </div>`).join('') : `<div class="empty">Sem despesas neste mês.<br><button type="button" class="btn sm em" data-new="out">Lançar despesa</button></div>`;

  // last 6 months
  const ms = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(cur.getFullYear(), cur.getMonth() - i, 1); const t = monthTx(d); ms.push({ d, i: sum(t, 'in'), o: sum(t, 'out') }); }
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
    <span><div class="d">${esc(t.desc || c.name)}</div><div class="m">${esc(c.name)} · ${d.getDate()} ${MESES[d.getMonth()].slice(0,3)}${t.rec ? '<span class="rc" title="Recorrente">↻ mensal</span>' : ''}${prev ? `<span class="rc">${t.type === 'in' ? 'a receber' : 'a pagar'}</span>` : ''}</div></span>
    <span class="a ${prev ? '' : t.type}">${t.type === 'in' ? '+' : '−'} ${esc(money(t.amount))}</span>
    ${prev ? `<button type="button" class="btn sm ghost" data-pay="${esc(t.id)}" aria-label="Marcar ${esc(t.desc || c.name)} como ${t.type === 'in' ? 'recebido' : 'pago'}">${t.type === 'in' ? 'Recebi' : 'Paguei'}</button>` : ''}
  </li>`;
}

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
const VIEWS = ['inicio', 'lancamentos', 'metas', 'ajustes'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio';
  VIEWS.forEach(x => $('v-' + x).hidden = x !== v);
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  document.querySelector('.top').hidden = v === 'ajustes' || v === 'metas';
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
  $('fDateW').hidden = on; $('fDate').required = !on;
  $('fDayW').hidden = !on; $('fDay').required = on;
  $('fRep').closest('.chk').hidden = on;
}
$('fRep').addEventListener('change', () => { $('repNW').hidden = !$('fRep').checked; });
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
  $('fRecNote').innerHTML = fromRec ? `Este lançamento é de um recorrente; a mudança vale só para este mês. <button type="button" class="link" data-rec="${esc(fromRec.id)}">Editar o recorrente</button>` : '';
  $('txTitle').textContent = t ? 'Editar lançamento' : 'Novo lançamento';
  $(((t ? t.type : type) || 'out') === 'in' ? 'tIn' : 'tOut').checked = true;
  $('fAmt').value = t ? fmtInput(t.amount) : '';
  $('fDesc').value = t ? t.desc : '';
  const isNow = ymKey(cur) === ymKey(new Date());
  $('fDate').value = t ? t.date : (isNow ? today() : ymd(cur));
  statusTouched = !!t;
  setStatus(t ? t.status : Core.defaultStatus($('fDate').value, today()));
  statusLabels();
  pickCat = t ? t.cat : null;
  $('txDel').hidden = !t; $('txErr').textContent = '';
  drawCatChips();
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
  const nRaw = $('fRepN').value.trim(), n = nRaw ? Math.round(Number(nRaw)) : 0;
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
  const data = { type: txType(), amount, desc: $('fDesc').value.trim(), cat: pickCat, date, status: $('sPrev').checked ? 'previsto' : 'pago' };
  let tx;
  if (editTx) tx = Object.assign(S.tx.find(t => t.id === editTx.id) || {}, data);
  else S.tx.push(tx = { id: uid(), at: Date.now(), ...data });
  let msg = editTx ? 'Lançamento atualizado' : (data.type === 'in' ? 'Receita lançada' : 'Despesa lançada');
  if ($('fRep').checked && !tx.rec) {
    const ym = date.slice(0, 7);
    const r = { id: uid(), type: data.type, amount, desc: data.desc, cat: pickCat, day: parseDate(date).getDate(), start: ym, n, end: n ? addYm(ym, n - 1) : '', done: [ym] };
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

$('copyBk').onclick = async () => {
  const txt = JSON.stringify(S);
  try { await navigator.clipboard.writeText(txt); toast('Backup copiado. Cole em um arquivo ou nota.'); }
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

/* ---------- global clicks ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-pay],[data-run],[data-rec],[data-tx],[data-new],[data-goal],[data-goal-new],[data-dep],[data-close],[data-color],[data-delcat],[data-f],[data-m]');
  if (!el) return;
  const d = el.dataset;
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
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-tx],[data-rec]')) { e.preventDefault(); e.target.click(); }
});
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('q').addEventListener('input', e => { query = e.target.value; renderTx(); });

/* tooltips (hover on pointer devices, tap-and-hold friendly via title fallback) */
const tip = $('tip');
document.addEventListener('pointermove', e => {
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
}
