/* Minhas finanças: sincronização entre aparelhos.
 * - Cliente REST do Supabase (login com e-mail e senha + tabela financas), sem bibliotecas externas.
 * - Criptografia no aparelho (Web Crypto): AES-256-GCM com chave derivada da frase-senha (PBKDF2-SHA256).
 *   A frase-senha nunca sai do aparelho e nunca é salva.
 * - Junção em três vias (base = última versão sincronizada) e o motor de sincronização.
 * Funciona no navegador (window.Sync) e no Node (testes).
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.Sync = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const subtle = () => globalThis.crypto.subtle;
  const te = new TextEncoder(), td = new TextDecoder();
  const err = (code, message, extra) => Object.assign(new Error(message || code), { code }, extra || {});

  /* ---------- JSON canônico (chaves ordenadas) ---------- */
  function canon(x) {
    if (x === undefined) return 'null';
    if (x === null || typeof x !== 'object') return JSON.stringify(x);
    if (Array.isArray(x)) return '[' + x.map(v => v === undefined ? 'null' : canon(v)).join(',') + ']';
    return '{' + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}';
  }
  const same = (a, b) => canon(a) === canon(b);
  const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));

  /* ---------- estado vazio ---------- */
  const DATA_LISTS = ['tx', 'goals', 'rec', 'cards', 'hospitals', 'shifts'];
  // Vazio = sem nenhum dado lançado pela pessoa (dados de exemplo contam como vazio).
  function isEmpty(S) {
    if (!S || typeof S !== 'object' || S.sample) return true;
    if (DATA_LISTS.some(k => Array.isArray(S[k]) && S[k].length)) return false;
    return !(S.opening && Number(S.opening.amount));
  }
  function counts(S) {
    const n = k => (S && Array.isArray(S[k]) ? S[k].length : 0);
    return { tx: n('tx'), goals: n('goals'), rec: n('rec'), cards: n('cards'), hospitals: n('hospitals'), shifts: n('shifts') };
  }

  /* ---------- junção em três vias ---------- */
  const MAPS = ['invPaid'];
  const isColl = a => Array.isArray(a) && a.every(x => x && typeof x === 'object' && typeof x.id === 'string');
  const isMap = o => o && typeof o === 'object' && !Array.isArray(o);
  // Receitas de plantão e impostos das NFs ainda previstos são recalculados pelo app: não vale perguntar sobre eles.
  const defaultDerived = (key, it) => key === 'tx' && (!!it.shift || !!it.tax) && it.status !== 'pago' && !it.manual;

  // Devolve { merged, conflicts }. Em conflito, merged fica com a versão deste aparelho até a pessoa escolher.
  function merge3(base, local, remote, opts) {
    opts = opts || {};
    const derived = opts.derived || defaultDerived;
    base = base || {}; local = local || {}; remote = remote || {};
    const out = {}, conflicts = [];
    const keys = [...new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)])];
    for (const k of keys) {
      const b = base[k], l = local[k], r = remote[k];
      if (same(l, r)) { if (l !== undefined) out[k] = clone(l); continue; }
      const okColl = v => v === undefined || isColl(v);
      if ((isColl(l) || isColl(r)) && okColl(l) && okColl(r) && okColl(b)) {
        out[k] = mergeColl(k, b || [], l || [], r || [], conflicts, derived);
      } else if (MAPS.includes(k) && [b, l, r].every(v => v === undefined || isMap(v))) {
        out[k] = mergeMap(k, b || {}, l || {}, r || {}, conflicts);
      } else if (same(l, b)) { if (r !== undefined) out[k] = clone(r); }
      else if (same(r, b)) { if (l !== undefined) out[k] = clone(l); }
      else { conflicts.push({ kind: 'field', key: k, base: clone(b), local: clone(l), remote: clone(r) }); if (l !== undefined) out[k] = clone(l); }
    }
    return { merged: out, conflicts };
  }
  function mergeColl(key, b, l, r, conflicts, derived) {
    const B = new Map(b.map(x => [x.id, x])), L = new Map(l.map(x => [x.id, x])), R = new Map(r.map(x => [x.id, x]));
    const order = [...l.map(x => x.id), ...r.filter(x => !L.has(x.id)).map(x => x.id)];
    const out = [];
    for (const id of order) {
      const bi = B.get(id), li = L.get(id), ri = R.get(id);
      let v;
      if (same(li, ri)) v = li;
      else if (same(li, bi)) v = ri;
      else if (same(ri, bi)) v = li;
      else if (li && ri && derived(key, li) && derived(key, ri)) v = ri;
      else { conflicts.push({ kind: 'item', key, id, base: clone(bi), local: clone(li), remote: clone(ri) }); v = li || ri; }
      if (v !== undefined) out.push(clone(v));
    }
    return out;
  }
  function mergeMap(key, b, l, r, conflicts) {
    const out = {};
    for (const id of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const bi = b[id], li = l[id], ri = r[id];
      let v;
      if (same(li, ri)) v = li;
      else if (same(li, bi)) v = ri;
      else if (same(ri, bi)) v = li;
      else { conflicts.push({ kind: 'map', key, id, base: clone(bi), local: clone(li), remote: clone(ri) }); v = li !== undefined ? li : ri; }
      if (v !== undefined) out[id] = clone(v);
    }
    return out;
  }
  // choices[i] = 'local' | 'remote' para cada conflito.
  function resolve(merged, conflicts, choices) {
    const out = clone(merged);
    conflicts.forEach((c, i) => {
      const v = clone(choices[i] === 'remote' ? c.remote : c.local);
      if (c.kind === 'field') { if (v === undefined) delete out[c.key]; else out[c.key] = v; return; }
      if (c.kind === 'map') { out[c.key] = out[c.key] || {}; if (v === undefined) delete out[c.key][c.id]; else out[c.key][c.id] = v; return; }
      const arr = out[c.key] = out[c.key] || [];
      const at = arr.findIndex(x => x.id === c.id);
      if (v === undefined) { if (at >= 0) arr.splice(at, 1); }
      else if (at >= 0) arr[at] = v; else arr.push(v);
    });
    return out;
  }

  /* ---------- criptografia ---------- */
  const ITER = 600000;
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  const rand = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
  const newKdf = iter => ({ name: 'PBKDF2-SHA256', iter: iter || ITER, salt: b64(rand(16)) });
  // Problema com a frase-senha escolhida, ou '' se estiver boa.
  function phraseProblem(phrase, password) {
    phrase = String(phrase || '');
    if (phrase !== phrase.trim()) return 'A frase-senha não pode começar nem terminar com espaço.';
    if ([...phrase].length < 12) return 'Use pelo menos 12 caracteres. Dica: 4 palavras que só você saiba juntar.';
    if (password && phrase === password) return 'A frase-senha precisa ser diferente da senha de login.';
    return '';
  }
  async function deriveKey(phrase, kdf) {
    if (!kdf || kdf.name !== 'PBKDF2-SHA256' || !(kdf.iter >= 1) || !kdf.salt) throw err('format', 'Formato de criptografia desconhecido');
    const base = await subtle().importKey('raw', te.encode(String(phrase).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'PBKDF2', salt: unb64(kdf.salt), iterations: kdf.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const aadFor = uid => te.encode('minhas-financas|v1|' + uid);
  async function seal(key, kdf, data, uid) {
    const iv = rand(12);
    const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aadFor(uid) }, key, te.encode(JSON.stringify(data)));
    return { v: 1, alg: 'AES-256-GCM', kdf: { name: kdf.name, iter: kdf.iter, salt: kdf.salt }, iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  }
  async function open(key, env, uid) {
    if (!env || env.v !== 1 || env.alg !== 'AES-256-GCM') throw err('format', 'Formato de criptografia desconhecido');
    let pt;
    try { pt = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(env.iv), additionalData: aadFor(uid) }, key, unb64(env.ct)); }
    catch (e) { throw err('bad-phrase', 'Frase-senha incorreta'); }
    return JSON.parse(td.decode(pt));
  }

  /* ---------- cliente do Supabase (REST) ---------- */
  const AUTH_MSG = {
    invalid_credentials: 'E-mail ou senha incorretos.',
    invalid_grant: 'E-mail ou senha incorretos.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar: abra o link que enviamos.',
    over_email_send_rate_limit: 'Muitos e-mails enviados. Espere cerca de uma hora e tente de novo.',
    over_request_rate_limit: 'Muitas tentativas. Espere alguns minutos e tente de novo.',
    weak_password: 'Senha fraca. Use pelo menos 12 caracteres, com maiúsculas, minúsculas, números e símbolos.',
    user_already_exists: 'Já existe uma conta com esse e-mail. Use Entrar.',
    email_exists: 'Já existe uma conta com esse e-mail. Use Entrar.',
    signup_disabled: 'Novos cadastros estão desligados neste projeto.',
    same_password: 'A nova senha precisa ser diferente da anterior.',
    reauthentication_needed: 'Por segurança, entre de novo antes de trocar a senha.',
    session_not_found: 'Sua sessão expirou. Entre de novo.',
    refresh_token_not_found: 'Sua sessão expirou. Entre de novo.',
    refresh_token_already_used: 'Sua sessão expirou. Entre de novo.',
    user_not_found: 'Sua sessão expirou. Entre de novo.'
  };
  function createClient(cfg) {
    const base = String(cfg.url).replace(/\/+$/, ''), apikey = cfg.key;
    const doFetch = cfg.fetch || ((...a) => globalThis.fetch(...a));
    const store = cfg.store || (() => { let s = null; return { get: () => s, set: v => { s = v; } }; })();
    const now = cfg.now || (() => Date.now());
    let refreshing = null;

    async function call(path, o) {
      o = o || {};
      const headers = { apikey, 'Content-Type': 'application/json', ...(o.headers || {}) };
      if (o.token) headers.Authorization = 'Bearer ' + o.token;
      let res;
      try { res = await doFetch(base + path, { method: o.method || 'GET', headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }); }
      catch (e) { throw err('offline', 'Sem conexão com a internet'); }
      const text = await res.text();
      let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      if (!res.ok) {
        const ecode = data && (data.error_code || data.code || data.error) || String(res.status);
        const msg = AUTH_MSG[ecode] || (data && (data.msg || data.message || data.error_description)) || ('Erro ' + res.status);
        throw err('http', msg, { status: res.status, ecode: String(ecode) });
      }
      return data;
    }
    function keep(d) {
      if (!d || !d.access_token || !d.user) throw err('http', 'Resposta de login inválida');
      const s = { access_token: d.access_token, refresh_token: d.refresh_token,
        expires_at: d.expires_at || Math.floor(now() / 1000) + (d.expires_in || 3600), user: { id: d.user.id, email: d.user.email } };
      store.set(s); return s;
    }
    async function refresh() {
      const s = store.get(); if (!s) throw err('auth', 'Entre na sua conta');
      if (!refreshing) refreshing = (async () => {
        try { return keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })); }
        catch (e) { if (e.code === 'http' && e.status >= 400 && e.status < 500) { store.set(null); throw err('auth', 'Sua sessão expirou. Entre de novo.'); } throw e; }
        finally { refreshing = null; }
      })();
      return refreshing;
    }
    async function token() {
      let s = store.get(); if (!s) throw err('auth', 'Entre na sua conta');
      if (s.expires_at - now() / 1000 < 60) s = await refresh();
      return s.access_token;
    }
    async function authed(path, o) {
      try { return await call(path, { ...o, token: await token() }); }
      catch (e) {
        if (e.code === 'http' && e.status === 401) { await refresh(); return call(path, { ...o, token: await token() }); }
        throw e;
      }
    }
    const q = s => encodeURIComponent(s);
    const uidNow = () => { const s = store.get(); if (!s) throw err('auth', 'Entre na sua conta'); return s.user.id; };
    return {
      session: () => store.get(),
      async signUp(email, password, redirectTo) {
        const d = await call('/auth/v1/signup' + (redirectTo ? '?redirect_to=' + q(redirectTo) : ''), { method: 'POST', body: { email, password } });
        if (d && d.access_token) keep(d); // só acontece se a confirmação de e-mail estiver desligada
        return d;
      },
      async signIn(email, password) { return keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })); },
      async recover(email, redirectTo) { await call('/auth/v1/recover' + (redirectTo ? '?redirect_to=' + q(redirectTo) : ''), { method: 'POST', body: { email } }); },
      async updatePassword(password) { return authed('/auth/v1/user', { method: 'PUT', body: { password } }); },
      async user() { return authed('/auth/v1/user'); },
      useSession(d) { return keep(d); },
      async signOut() {
        const s = store.get(); store.set(null);
        if (s) { try { await call('/auth/v1/logout?scope=local', { method: 'POST', token: s.access_token }); } catch (e) { /* a sessão local já foi apagada */ } }
      },
      // Linha do usuário logado (o RLS do banco só devolve a dele) ou null.
      async getRow() {
        const rows = await authed('/rest/v1/financas?select=rev,enc,device,updated_at&user_id=eq.' + q(uidNow()));
        return rows && rows[0] || null;
      },
      // Cria a linha. Devolve null se outra já existir (outro aparelho chegou antes).
      async insertRow(enc, device) {
        try {
          const rows = await authed('/rest/v1/financas', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { enc, device } });
          return rows[0];
        } catch (e) { if (e.code === 'http' && (e.status === 409 || e.ecode === '23505')) return null; throw e; }
      },
      // Grava só se a nuvem ainda estiver na versão rev. Devolve null se outro aparelho gravou antes.
      async updateRow(rev, enc, device) {
        try {
          const rows = await authed(`/rest/v1/financas?user_id=eq.${q(uidNow())}&rev=eq.${rev}`,
            { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { enc, device, rev: rev + 1 } });
          return rows && rows[0] || null;
        } catch (e) { if (e.code === 'http' && e.ecode === '40001') return null; throw e; }
      },
      _call: call, _authed: authed
    };
  }
  // Lê o retorno dos links de e-mail do Supabase (#access_token=…&type=… ou #error=…).
  function parseAuthHash(hash) {
    const h = String(hash || '').replace(/^#/, '');
    if (!/(^|&)(access_token|error|error_code)=/.test(h)) return null;
    const p = new URLSearchParams(h), o = {};
    p.forEach((v, k) => { o[k] = v; });
    if (o.expires_at) o.expires_at = Number(o.expires_at);
    if (o.expires_in) o.expires_in = Number(o.expires_in);
    return o;
  }
  function jwtSub(token) {
    try { const p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(td.decode(unb64(p + '==='.slice((p.length + 3) % 4)))); }
    catch (e) { return null; }
  }

  /* ---------- motor de sincronização ----------
   * deps:
   *   api: { getRow(), insertRow(enc, device), updateRow(rev, enc, device) }
   *   seal(state) / open(enc) — criptografia já ligada à chave e ao usuário
   *   getLocal() / setLocal(state) — estado do app neste aparelho
   *   getMeta() / setMeta({rev, base}) — última versão sincronizada (base = JSON canônico)
   *   normalize(state) — migra/ajusta um estado vindo da nuvem
   *   fresh() — estado vazio (para não subir dados de exemplo)
   *   device — nome do aparelho
   *   ui.beforeFirst({local, remote}) → true para seguir (baixa o backup .json antes)
   *   ui.chooseFirst({local, remote}) → 'merge' | 'cloud' | null
   *   ui.emptyLocal({remote}) → 'cloud' | null
   *   ui.resolve(conflicts, {local, remote}) → choices[] | null
   * Regras: nunca sobe um aparelho vazio por cima de dados da nuvem; nunca apaga um dos lados num conflito sem perguntar.
   */
  function createEngine(deps) {
    const ui = deps.ui;
    async function run() {
      const RETRY = {};
      for (let attempt = 0; attempt < 5; attempt++) {
       try {
        const meta = deps.getMeta();
        let local = deps.getLocal();
        const localC = canon(local);
        const row = await deps.api.getRow();
        const remote = row ? deps.normalize(await deps.open(row.enc)) : null;
        const untouched = () => canon(deps.getLocal()) === localC; // ninguém mexeu nos dados durante a espera
        const apply = (state, rev, status, extra) => {
          if (!untouched()) throw RETRY;
          if (canon(state) !== localC) deps.setLocal(state);
          deps.setMeta({ rev, base: canon(state) });
          return Object.assign({ status }, extra || {});
        };
        const push = async (state, from, status, extra) => {
          if (!untouched()) throw RETRY;
          const enc = await deps.seal(state);
          const saved = from ? await deps.api.updateRow(from.rev, enc, deps.device) : await deps.api.insertRow(enc, deps.device);
          if (!saved) return null;
          if (!untouched()) {
            // A pessoa mexeu nos dados durante o envio: marca a versão de antes do envio como base,
            // para a próxima rodada juntar o que foi enviado com as mudanças novas, sem perder nada.
            deps.setMeta({ rev: from ? from.rev : -1, base: localC });
            return Object.assign({ status, later: true }, extra || {});
          }
          return apply(state, saved.rev, status, extra);
        };

        /* primeira sincronização deste aparelho */
        if (!meta) {
          if (!await ui.beforeFirst({ local, remote })) return { status: 'cancelled' };
          if (!untouched()) continue;
          if (!remote) {
            if (local.sample) local = deps.fresh();
            const r = await push(local, null, 'uploaded'); if (r) return r; continue;
          }
          if (isEmpty(local)) return apply(remote, row.rev, 'pulled');
          if (same(local, remote)) return apply(remote, row.rev, 'same');
          const choice = await ui.chooseFirst({ local, remote });
          if (!untouched()) continue;
          if (choice === 'cloud') return apply(remote, row.rev, 'pulled');
          if (choice !== 'merge') return { status: 'cancelled' };
          const m = merge3({}, local, remote);
          let out = m.merged;
          if (m.conflicts.length) {
            const ch = await ui.resolve(m.conflicts, { local, remote });
            if (!ch) return { status: 'conflict', conflicts: m.conflicts.length };
            if (!untouched()) continue;
            out = resolve(m.merged, m.conflicts, ch);
          }
          if (same(out, remote)) return apply(out, row.rev, 'merged');
          const r = await push(out, row, 'merged'); if (r) return r; continue;
        }

        /* sincronizações seguintes */
        const dirty = localC !== meta.base;
        if (!row) { // a linha sumiu da nuvem (apagada no painel): sobe de novo, se houver dados
          if (isEmpty(local)) return { status: 'idle' };
          const r = await push(local, null, 'uploaded'); if (r) return r; continue;
        }
        const remoteChanged = row.rev !== meta.rev;
        if (!dirty && !remoteChanged) return { status: 'idle' };
        if (!dirty) return apply(remote, row.rev, 'pulled');
        if (isEmpty(local) && !isEmpty(remote)) {
          const c = await ui.emptyLocal({ remote });
          if (!untouched()) continue;
          if (c === 'cloud') return apply(remote, row.rev, 'pulled');
          return { status: 'blocked' };
        }
        let out = local, conflicts = 0;
        if (remoteChanged) {
          const m = merge3(JSON.parse(meta.base), local, remote);
          out = m.merged;
          if (m.conflicts.length) {
            const ch = await ui.resolve(m.conflicts, { local, remote });
            if (!ch) return { status: 'conflict', conflicts: m.conflicts.length };
            if (!untouched()) continue;
            out = resolve(m.merged, m.conflicts, ch); conflicts = m.conflicts.length;
          }
        }
        const status = remoteChanged ? 'merged' : 'pushed';
        if (same(out, remote)) return apply(out, row.rev, status, { conflicts });
        const r = await push(out, row, status, { conflicts }); if (r) return r;
       } catch (e) { if (e === RETRY) continue; throw e; }
      }
      throw err('busy', 'Outro aparelho está gravando ao mesmo tempo. Tente de novo.');
    }
    return { run };
  }

  return { canon, same, isEmpty, counts, merge3, resolve, ITER, newKdf, phraseProblem, deriveKey, seal, open, b64, unb64,
    createClient, parseAuthHash, jwtSub, createEngine, AUTH_MSG };
});
