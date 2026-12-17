// Testes da sincronização: junção, criptografia, cliente REST e motor (dados fictícios).
const test = require('node:test');
const assert = require('node:assert/strict');
const Sync = require('../sync.js');
const Core = require('../core.js');

const tx = (id, desc, amount, extra) => ({ id, type: 'out', cat: 'out-x', desc, amount, date: '2027-01-10', status: 'pago', ...extra });
const state = extra => ({ v: Core.SCHEMA, sample: false, tx: [], goals: [], rec: [], cats: [{ id: 'out-x', name: 'Teste', type: 'out', color: 1 }],
  opening: { amount: 0, date: '' }, cards: [], invPaid: {}, cardCap: 0, hospitals: [], shifts: [], minBalance: null, ...extra });

/* ---------- junção ---------- */
test('canon ignora a ordem das chaves', () => {
  assert.equal(Sync.canon({ b: 1, a: [1, { d: 2, c: 3 }] }), Sync.canon({ a: [1, { c: 3, d: 2 }], b: 1 }));
});

test('vazio: sem lançamentos e sem saldo inicial; exemplo conta como vazio', () => {
  assert.ok(Sync.isEmpty(state()));
  assert.ok(Sync.isEmpty(state({ sample: true, tx: [tx('a', 'x', 1)] })));
  assert.ok(!Sync.isEmpty(state({ tx: [tx('a', 'x', 1)] })));
  assert.ok(!Sync.isEmpty(state({ opening: { amount: 10, date: '2027-01-01' } })));
  assert.ok(!Sync.isEmpty(state({ cards: [{ id: 'c' }] })));
});

test('mudanças em itens diferentes são juntadas sem perder nenhuma', () => {
  const base = state({ tx: [tx('a', 'Mercado', 100), tx('b', 'Luz', 80)] });
  const local = state({ tx: [tx('a', 'Mercado', 120), tx('b', 'Luz', 80), tx('c', 'Farmácia', 30)] });
  const remote = state({ tx: [tx('a', 'Mercado', 100), tx('d', 'Cinema', 40)] }); // apagou b, criou d
  const { merged, conflicts } = Sync.merge3(base, local, remote);
  assert.equal(conflicts.length, 0);
  assert.deepEqual(merged.tx.map(t => [t.id, t.amount]), [['a', 120], ['c', 30], ['d', 40]]);
});

test('o mesmo item mudado nos dois aparelhos vira conflito (nada é escolhido sozinho)', () => {
  const base = state({ tx: [tx('a', 'Mercado', 100)] });
  const local = state({ tx: [tx('a', 'Mercado', 110)] });
  const remote = state({ tx: [tx('a', 'Mercado', 130)] });
  const { merged, conflicts } = Sync.merge3(base, local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].key, 'tx'); assert.equal(conflicts[0].id, 'a');
  assert.equal(conflicts[0].local.amount, 110); assert.equal(conflicts[0].remote.amount, 130);
  assert.equal(Sync.resolve(merged, conflicts, ['remote']).tx[0].amount, 130);
  assert.equal(Sync.resolve(merged, conflicts, ['local']).tx[0].amount, 110);
});

test('apagado num aparelho e editado no outro também pergunta', () => {
  const base = state({ tx: [tx('a', 'Mercado', 100)] });
  const { merged, conflicts } = Sync.merge3(base, state(), state({ tx: [tx('a', 'Mercado', 150)] }));
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].local, undefined);
  assert.equal(Sync.resolve(merged, conflicts, ['local']).tx.length, 0);
  assert.equal(Sync.resolve(merged, conflicts, ['remote']).tx[0].amount, 150);
});

test('faturas pagas são juntadas por fatura; saldo inicial conflitante pergunta', () => {
  const base = state({ invPaid: { 'A|2027-01': '2027-01-17' } });
  const local = state({ invPaid: { 'A|2027-01': '2027-01-17', 'A|2027-02': '2027-02-17' }, opening: { amount: 100, date: '2027-01-01' } });
  const remote = state({ invPaid: { 'A|2027-01': '2027-01-17', 'B|2027-02': '2027-02-05' }, opening: { amount: 200, date: '2027-01-01' } });
  const { merged, conflicts } = Sync.merge3(base, local, remote);
  assert.deepEqual(Object.keys(merged.invPaid).sort(), ['A|2027-01', 'A|2027-02', 'B|2027-02']);
  assert.equal(conflicts.length, 1); assert.equal(conflicts[0].kind, 'field'); assert.equal(conflicts[0].key, 'opening');
});

test('receita prevista de plantão (recalculada pelo app) não gera pergunta', () => {
  const p = amount => tx('s-h|2027-01', 'Plantões', amount, { type: 'in', shift: 'h|2027-01', status: 'previsto' });
  const { conflicts } = Sync.merge3(state({ tx: [p(1000)] }), state({ tx: [p(2000)] }), state({ tx: [p(3000)] }));
  assert.equal(conflicts.length, 0);
});

test('recorrente lançado nos dois aparelhos gera o mesmo item (sem duplicar)', () => {
  const r = { id: 'r1', type: 'out', cat: 'out-x', desc: 'Aluguel', amount: 1500, day: 5, start: '2027-01', n: 0, end: '', done: [] };
  const a = state({ rec: [JSON.parse(JSON.stringify(r))] }), b = state({ rec: [JSON.parse(JSON.stringify(r))] });
  Core.genRecurring(a, '2027-02-10', {}); Core.genRecurring(b, '2027-02-10', {});
  const { merged, conflicts } = Sync.merge3(state({ rec: [r] }), a, b);
  assert.equal(conflicts.length, 0);
  assert.equal(merged.tx.length, 2);
});

/* ---------- criptografia ---------- */
const FAST = { name: 'PBKDF2-SHA256', iter: 1000, salt: 'AAECAwQFBgcICQoLDA0ODw==' };

test('criptografa e abre de volta; frase errada não abre', async () => {
  const k = await Sync.deriveKey('cavalo bateria grampo correto', FAST);
  const env = await Sync.seal(k, FAST, { segredo: 'valor fictício', n: 42 }, 'user-1');
  assert.ok(!JSON.stringify(env).includes('fictício'));
  assert.deepEqual(await Sync.open(k, env, 'user-1'), { segredo: 'valor fictício', n: 42 });
  const errada = await Sync.deriveKey('cavalo bateria grampo errado', FAST);
  await assert.rejects(Sync.open(errada, env, 'user-1'), e => e.code === 'bad-phrase');
});

test('dados de um usuário não abrem como se fossem de outro', async () => {
  const k = await Sync.deriveKey('cavalo bateria grampo correto', FAST);
  const env = await Sync.seal(k, FAST, { a: 1 }, 'user-1');
  await assert.rejects(Sync.open(k, env, 'user-2'), e => e.code === 'bad-phrase');
});

test('cada gravação usa um vetor novo (mesmo dado, cifra diferente)', async () => {
  const k = await Sync.deriveKey('cavalo bateria grampo correto', FAST);
  const a = await Sync.seal(k, FAST, { a: 1 }, 'u'), b = await Sync.seal(k, FAST, { a: 1 }, 'u');
  assert.notEqual(a.iv, b.iv); assert.notEqual(a.ct, b.ct);
  assert.equal(Sync.newKdf().iter, 600000);
  assert.notEqual(Sync.newKdf().salt, Sync.newKdf().salt);
});

test('regras da frase-senha', () => {
  assert.match(Sync.phraseProblem('curta'), /12 caracteres/);
  assert.match(Sync.phraseProblem(' espaço no começo 123'), /espaço/);
  assert.match(Sync.phraseProblem('MinhaSenha#2027!', 'MinhaSenha#2027!'), /diferente da senha/);
  assert.equal(Sync.phraseProblem('girafa azul pula muro', 'MinhaSenha#2027!'), '');
});

/* ---------- cliente REST ---------- */
function fakeFetch(handler) {
  const calls = [];
  const f = async (url, o) => {
    calls.push({ url, ...o, body: o.body && JSON.parse(o.body) });
    const [status, data] = await handler(url, o, calls.length);
    return { ok: status < 400, status, text: async () => data === undefined ? '' : JSON.stringify(data) };
  };
  f.calls = calls; return f;
}
const URL0 = 'https://exemplo.supabase.co', KEY0 = 'sb_publishable_teste';
const loginResp = (exp) => ({ access_token: 'tok1', refresh_token: 'ref1', expires_at: exp, user: { id: 'u1', email: 'pessoa@exemplo.com' } });

test('login: chave pública no apikey, sem Authorization; erros em português', async () => {
  const f = fakeFetch(async (url, o, n) => n === 1 ? [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }] : [200, loginResp(9e9)]);
  const c = Sync.createClient({ url: URL0, key: KEY0, fetch: f });
  await assert.rejects(c.signIn('pessoa@exemplo.com', 'x'), e => e.message === 'E-mail ou senha incorretos.');
  const s = await c.signIn('pessoa@exemplo.com', 'senha');
  assert.equal(f.calls[1].url, URL0 + '/auth/v1/token?grant_type=password');
  assert.equal(f.calls[1].headers.apikey, KEY0);
  assert.equal(f.calls[1].headers.Authorization, undefined);
  assert.equal(s.user.id, 'u1');
});

test('leitura usa o token do usuário e renova a sessão quando vai vencer', async () => {
  let t = 1000;
  const f = fakeFetch(async url => {
    if (url.includes('grant_type=refresh_token')) return [200, { ...loginResp(5000), access_token: 'tok2', refresh_token: 'ref2' }];
    return [200, [{ rev: 3, enc: { v: 1 }, device: 'iPhone' }]];
  });
  const c = Sync.createClient({ url: URL0, key: KEY0, fetch: f, now: () => t * 1000 });
  c.useSession(loginResp(1030)); // vence em 30 s
  const row = await c.getRow();
  assert.equal(row.rev, 3);
  assert.equal(f.calls[0].body.refresh_token, 'ref1');
  assert.equal(f.calls[1].headers.Authorization, 'Bearer tok2');
  assert.match(f.calls[1].url, /\/rest\/v1\/financas\?select=rev,enc,device,updated_at&user_id=eq\.u1$/);
});

test('gravação só acontece se a nuvem ainda estiver na versão esperada', async () => {
  const f = fakeFetch(async (url, o) => o.method === 'PATCH' ? [200, []] : [409, { code: '23505', message: 'duplicate key' }]);
  const c = Sync.createClient({ url: URL0, key: KEY0, fetch: f });
  c.useSession(loginResp(9e9));
  assert.equal(await c.updateRow(7, { v: 1 }, 'iPhone'), null);
  assert.match(f.calls[0].url, /user_id=eq\.u1&rev=eq\.7$/);
  assert.equal(f.calls[0].body.rev, 8);
  assert.equal(await c.insertRow({ v: 1 }, 'iPhone'), null);
});

test('sem internet vira erro "offline"; sessão inválida desloga', async () => {
  const off = Sync.createClient({ url: URL0, key: KEY0, fetch: async () => { throw new TypeError('Failed to fetch'); } });
  off.useSession(loginResp(9e9));
  await assert.rejects(off.getRow(), e => e.code === 'offline');
  const f = fakeFetch(async url => url.includes('refresh') ? [400, { error_code: 'refresh_token_not_found' }] : [401, { message: 'JWT expired' }]);
  const c = Sync.createClient({ url: URL0, key: KEY0, fetch: f });
  c.useSession(loginResp(9e9));
  await assert.rejects(c.getRow(), e => e.code === 'auth');
  assert.equal(c.session(), null);
});

test('links de e-mail do Supabase são reconhecidos', () => {
  assert.equal(Sync.parseAuthHash('#lancamentos'), null);
  assert.equal(Sync.parseAuthHash('#access_token=a&refresh_token=b&type=recovery&expires_in=3600').type, 'recovery');
  assert.equal(Sync.parseAuthHash('#error=access_denied&error_code=otp_expired').error_code, 'otp_expired');
});

/* ---------- motor (Supabase falso com as mesmas regras do banco) ---------- */
function fakeCloud() {
  const rows = {}; // user -> { rev, enc, device }
  const writes = [];
  return {
    rows, writes,
    api(user) {
      return {
        async getRow() { return rows[user] ? JSON.parse(JSON.stringify(rows[user])) : null; },
        async insertRow(enc, device) { if (rows[user]) return null; rows[user] = { rev: 1, enc, device }; writes.push(['insert', user]); return { ...rows[user] }; },
        async updateRow(rev, enc, device) {
          if (!rows[user] || rows[user].rev !== rev) return null;
          rows[user] = { rev: rev + 1, enc, device }; writes.push(['update', user]); return { ...rows[user] };
        }
      };
    }
  };
}
// Um aparelho: estado local + metadados + respostas da pessoa nos diálogos.
function device(cloud, user, S, answers) {
  const d = { S, meta: null, asked: [], answers: answers || {}, backups: 0 };
  const ui = {
    async beforeFirst() { d.asked.push('backup'); d.backups++; return d.answers.backup !== false; },
    async chooseFirst() { d.asked.push('first'); return d.answers.first || null; },
    async emptyLocal() { d.asked.push('empty'); return d.answers.empty || null; },
    async resolve(conflicts) { d.asked.push('conflict:' + conflicts.length); d.lastConflicts = conflicts; return d.answers.resolve ? conflicts.map(() => d.answers.resolve) : null; }
  };
  d.engine = Sync.createEngine({
    api: cloud.api(user), device: 'teste',
    seal: async s => ({ plain: JSON.parse(JSON.stringify(s)) }), open: async e => JSON.parse(JSON.stringify(e.plain)),
    getLocal: () => d.S, setLocal: s => { d.S = JSON.parse(JSON.stringify(s)); },
    getMeta: () => d.meta, setMeta: m => { d.meta = m; },
    normalize: s => s, fresh: () => state(), ui
  });
  d.run = () => d.engine.run();
  return d;
}
const cloudState = (cloud, user) => cloud.rows[user] && cloud.rows[user].enc.plain;

test('primeira sincronização: pede o backup antes de qualquer gravação e sobe os dados', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }));
  A.answers.backup = false;
  assert.equal((await A.run()).status, 'cancelled');
  assert.equal(cloud.writes.length, 0);
  A.answers.backup = true;
  assert.equal((await A.run()).status, 'uploaded');
  assert.deepEqual(A.asked, ['backup', 'backup']);
  assert.equal(cloudState(cloud, 'u1').tx[0].desc, 'Mercado');
});

test('aparelho novo e vazio recebe os dados da nuvem e não grava nada', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  const B = device(cloud, 'u1', state(), { backup: true });
  assert.equal((await B.run()).status, 'pulled');
  assert.equal(B.S.tx[0].desc, 'Mercado');
  assert.equal(cloud.writes.length, 1); // só o envio do aparelho A
});

test('dados de exemplo nunca sobem para a nuvem', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ sample: true, tx: [tx('a', 'Exemplo', 1)] }), { backup: true });
  await A.run();
  assert.equal(cloudState(cloud, 'u1').tx.length, 0);
  assert.equal(A.S.sample, false);
});

test('aparelho que ficou vazio nunca sobrescreve a nuvem', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  A.S = state(); // apagou tudo neste aparelho
  assert.equal((await A.run()).status, 'blocked');
  assert.deepEqual(A.asked.at(-1), 'empty');
  assert.equal(cloudState(cloud, 'u1').tx.length, 1);
  assert.equal(cloud.writes.length, 1);
  A.answers.empty = 'cloud';
  assert.equal((await A.run()).status, 'pulled');
  assert.equal(A.S.tx.length, 1);
});

test('primeira sincronização com dados nos dois lados pergunta: nuvem ou juntar', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  const B = device(cloud, 'u1', state({ tx: [tx('b', 'Farmácia', 30)] }), { backup: true });
  assert.equal((await B.run()).status, 'cancelled'); // não respondeu: nada muda
  assert.deepEqual(B.asked, ['backup', 'first']);
  assert.equal(cloud.writes.length, 1);
  B.answers.first = 'merge';
  assert.equal((await B.run()).status, 'merged');
  assert.deepEqual(cloudState(cloud, 'u1').tx.map(t => t.id).sort(), ['a', 'b']);
  const C = device(cloud, 'u1', state({ tx: [tx('c', 'Cinema', 40)] }), { backup: true, first: 'cloud' });
  assert.equal((await C.run()).status, 'pulled');
  assert.deepEqual(C.S.tx.map(t => t.id).sort(), ['a', 'b']);
});

test('mudanças diferentes nos dois aparelhos são juntadas; ninguém perde nada', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  const B = device(cloud, 'u1', state(), { backup: true });
  await B.run();
  A.S = { ...A.S, tx: [...A.S.tx, tx('x', 'Luz', 80)] };       // offline no aparelho A
  B.S = { ...B.S, tx: [...B.S.tx, tx('y', 'Cinema', 40)] };    // offline no aparelho B
  assert.equal((await A.run()).status, 'pushed');
  assert.equal((await B.run()).status, 'merged');
  assert.equal((await A.run()).status, 'pulled');
  for (const d of [A, B]) assert.deepEqual(d.S.tx.map(t => t.id).sort(), ['a', 'x', 'y']);
  assert.equal(cloud.rows.u1.rev, 3);
});

test('mesmo lançamento editado nos dois aparelhos: pergunta e só grava depois da escolha', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  const B = device(cloud, 'u1', state(), { backup: true });
  await B.run();
  A.S = { ...A.S, tx: [tx('a', 'Mercado', 111)] };
  B.S = { ...B.S, tx: [tx('a', 'Mercado', 222)] };
  await A.run();
  const r = await B.run();
  assert.equal(r.status, 'conflict');
  assert.equal(B.asked.at(-1), 'conflict:1');
  assert.equal(cloudState(cloud, 'u1').tx[0].amount, 111); // nada foi apagado nem sobrescrito
  assert.equal(B.S.tx[0].amount, 222);
  B.answers.resolve = 'local';
  assert.equal((await B.run()).status, 'merged');
  assert.equal(cloudState(cloud, 'u1').tx[0].amount, 222);
});

test('se outro aparelho gravar no meio do caminho, tenta de novo sem perder dados', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  const B = device(cloud, 'u1', state(), { backup: true });
  await B.run();
  B.S = { ...B.S, tx: [...B.S.tx, tx('b', 'Farmácia', 30)] };
  const api = cloud.api('u1'), orig = api.getRow;
  let first = true;
  const engine = Sync.createEngine({
    api: { ...api, async getRow() { const r = await orig(); if (first) { first = false; // A grava logo depois desta leitura
      cloud.rows.u1 = { rev: r.rev + 1, enc: { plain: { ...r.enc.plain, tx: [...r.enc.plain.tx, tx('c', 'Cinema', 40)] } }, device: 'A' }; } return r; } },
    device: 'B', seal: async s => ({ plain: JSON.parse(JSON.stringify(s)) }), open: async e => JSON.parse(JSON.stringify(e.plain)),
    getLocal: () => B.S, setLocal: s => { B.S = s; }, getMeta: () => B.meta, setMeta: m => { B.meta = m; },
    normalize: s => s, fresh: () => state(), ui: {}
  });
  assert.equal((await engine.run()).status, 'merged');
  assert.deepEqual(cloudState(cloud, 'u1').tx.map(t => t.id).sort(), ['a', 'b', 'c']);
});

test('edição feita durante o envio não se perde', async () => {
  const cloud = fakeCloud();
  const A = device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true });
  await A.run();
  const B = device(cloud, 'u1', state(), { backup: true });
  await B.run();
  B.S = { ...B.S, tx: [...B.S.tx, tx('c', 'Cinema', 40)] }; await B.run(); // nuvem ganha c
  A.S = { ...A.S, tx: [...A.S.tx, tx('x', 'Luz', 80)] };
  const api = cloud.api('u1');
  const engine = Sync.createEngine({
    api: { ...api, async updateRow(rev, enc, dev) { const r = await api.updateRow(rev, enc, dev); A.S = { ...A.S, tx: [...A.S.tx, tx('z', 'Táxi', 25)] }; return r; } },
    device: 'A', seal: async s => ({ plain: JSON.parse(JSON.stringify(s)) }), open: async e => JSON.parse(JSON.stringify(e.plain)),
    getLocal: () => A.S, setLocal: s => { A.S = s; }, getMeta: () => A.meta, setMeta: m => { A.meta = m; },
    normalize: s => s, fresh: () => state(), ui: {}
  });
  const r = await engine.run();
  assert.equal(r.later, true);
  assert.equal((await A.run()).status, 'merged');
  assert.deepEqual(A.S.tx.map(t => t.id).sort(), ['a', 'c', 'x', 'z']);
  assert.deepEqual(cloudState(cloud, 'u1').tx.map(t => t.id).sort(), ['a', 'c', 'x', 'z']);
});

test('cada conta só enxerga a própria linha', async () => {
  const cloud = fakeCloud();
  await device(cloud, 'u1', state({ tx: [tx('a', 'Mercado', 100)] }), { backup: true }).run();
  const outra = device(cloud, 'u2', state(), { backup: true });
  assert.equal((await outra.run()).status, 'uploaded');
  assert.equal(outra.S.tx.length, 0);
  assert.equal(cloudState(cloud, 'u1').tx.length, 1);
});
