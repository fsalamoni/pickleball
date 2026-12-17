/**
 * Um Firestore FALSO, em memória, só com o que a exclusão de cadastro usa.
 *
 * Existe porque o código de exclusão APAGA dados, e testar só as partes puras
 * deixaria de fora justamente o que mais importa: a ordem das operações, o
 * que acontece com uma conta bloqueada e se rodar duas vezes é seguro.
 * Não é um emulador — é o mínimo para exercitar a cascata.
 */

class FakeDocSnap {
  constructor(ref, data) { this.ref = ref; this.id = ref.id; this._data = data; }
  get exists() { return this._data !== undefined; }
  data() { return this._data === undefined ? undefined : JSON.parse(JSON.stringify(this._data)); }
}

class FakeDocRef {
  constructor(store, path) { this.store = store; this.path = path; this.id = path.split('/').pop(); }
  async get() { return new FakeDocSnap(this, this.store.docs.get(this.path)); }
  collection(name) { return new FakeQuery(this.store, `${this.path}/${name}`); }
  async delete() { this.store.log.push(['delete', this.path]); this.store.docs.delete(this.path); }
  async update(data) { aplicarUpdate(this.store, this, data); }
  async set(data, opts) { aplicarSet(this.store, this, data, opts); }
}

/** `set` (com `merge` e `increment` falsos, como no Firestore). */
function aplicarSet(store, ref, data, opts) {
  store.log.push(['set', ref.path]);
  const base = opts && opts.merge ? (store.docs.get(ref.path) || {}) : {};
  const novo = { ...base };
  Object.entries(data).forEach(([k, v]) => {
    novo[k] = v && typeof v === 'object' && '__increment' in v ? (Number(base[k]) || 0) + v.__increment : v;
  });
  store.docs.set(ref.path, novo);
}

/** Aplica um `update` (com `increment` falso) — usado pelo lote e pela transação. */
function aplicarUpdate(store, ref, data) {
  store.log.push(['update', ref.path]);
  const atual = store.docs.get(ref.path);
  if (atual === undefined) throw new Error(`update em documento ausente: ${ref.path}`);
  const novo = { ...atual };
  Object.entries(data).forEach(([k, v]) => {
    // Caminho com ponto (`modules.ranking`) mexe só no campo aninhado, como no Admin SDK.
    const partes = k.split('.');
    let alvo = novo;
    let antes = atual;
    partes.slice(0, -1).forEach((p) => {
      alvo[p] = alvo[p] && typeof alvo[p] === 'object' ? { ...alvo[p] } : {};
      alvo = alvo[p];
      antes = antes && typeof antes === 'object' ? antes[p] : undefined;
    });
    const ult = partes[partes.length - 1];
    if (v && typeof v === 'object' && v.__delete) { delete alvo[ult]; return; }
    if (v && typeof v === 'object' && v.__arrayUnion) {
      const lista = Array.isArray(antes?.[ult]) ? [...antes[ult]] : [];
      v.__arrayUnion.forEach((x) => { if (!lista.some((y) => JSON.stringify(y) === JSON.stringify(x))) lista.push(x); });
      alvo[ult] = lista;
      return;
    }
    if (v && typeof v === 'object' && v.__arrayRemove) {
      const fora = v.__arrayRemove.map((x) => JSON.stringify(x));
      alvo[ult] = (Array.isArray(antes?.[ult]) ? antes[ult] : []).filter((y) => !fora.includes(JSON.stringify(y)));
      return;
    }
    alvo[ult] = v && typeof v === 'object' && '__increment' in v ? (Number(antes?.[ult]) || 0) + v.__increment : v;
  });
  store.docs.set(ref.path, novo);
}

class FakeQuery {
  /** `group`: `colPath` é o NOME da coleção, em qualquer altura (`collectionGroup`). */
  constructor(store, colPath, filters = [], lim = Infinity, group = false) {
    this.store = store; this.colPath = colPath; this.filters = filters; this.lim = lim; this.group = group;
  }
  doc(id) {
    const novo = id || `auto${(this.store.seq = (this.store.seq || 0) + 1)}`;
    return new FakeDocRef(this.store, `${this.colPath}/${novo}`);
  }
  where(field, op, value) { return new FakeQuery(this.store, this.colPath, [...this.filters, [field, op, value]], this.lim, this.group); }
  limit(n) { return new FakeQuery(this.store, this.colPath, this.filters, n, this.group); }
  async add(data) {
    const id = `auto${this.store.docs.size}`;
    this.store.docs.set(`${this.colPath}/${id}`, data);
    this.store.log.push(['add', `${this.colPath}/${id}`]);
    return this.doc(id);
  }
  async get() {
    const prefix = `${this.colPath}/`;
    const naColecao = this.group
      ? (path) => { const p = path.split('/'); return p.length % 2 === 0 && p[p.length - 2] === this.colPath; }
      : (path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/');
    const docs = [...this.store.docs.entries()]
      .filter(([path]) => naColecao(path))
      .filter(([, data]) => this.filters.every(([f, op, v]) => {
        // `a.b` lê o campo `b` do mapa `a`, como no Firestore.
        const valor = String(f).split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), data);
        if (op === '==') return valor === v;
        if (op === 'array-contains') return Array.isArray(valor) && valor.includes(v);
        if (op === 'in') return Array.isArray(v) && v.includes(valor);
        // Faixas: como no Firestore, campo ausente ou de outro tipo não entra.
        if (['>', '>=', '<', '<='].includes(op)) {
          if (typeof valor !== typeof v || valor === null || valor === undefined) return false;
          return op === '>' ? valor > v : op === '>=' ? valor >= v : op === '<' ? valor < v : valor <= v;
        }
        throw new Error(`operador não suportado no falso: ${op}`);
      }))
      .slice(0, this.lim)
      .map(([path, data]) => new FakeDocSnap(new FakeDocRef(this.store, path), data));
    return { docs, size: docs.length, empty: docs.length === 0 };
  }
}

/** `FieldValue.increment` falso: guarda o delta e o lote aplica. */
const FakeFieldValue = {
  increment: (n) => ({ __increment: n }),
  serverTimestamp: () => ({ __serverTimestamp: true }),
  delete: () => ({ __delete: true }),
  arrayUnion: (...itens) => ({ __arrayUnion: itens }),
  arrayRemove: (...itens) => ({ __arrayRemove: itens }),
};

function createFakeDb(seed = {}) {
  const store = { docs: new Map(Object.entries(seed)), log: [] };
  const db = {
    store,
    collection: (name) => new FakeQuery(store, name),
    collectionGroup: (name) => new FakeQuery(store, name, [], Infinity, true),
    getAll: (...refs) => Promise.all(refs.map((r) => r.get())),
    /**
     * Transação falsa: lê e escreve direto (sem isolamento) — basta para
     * exercitar a LÓGICA; a exclusão mútua de verdade é do Firestore.
     */
    async runTransaction(fn) {
      const escritas = [];
      // Como o Admin SDK: toda leitura antes de toda escrita — ler depois de
      // escrever é "Firestore transactions require all reads to be executed
      // before all writes" em produção, e o falso tem de reprovar igual.
      const leitura = (ler) => {
        if (escritas.length) throw new Error('Firestore transactions require all reads to be executed before all writes.');
        return ler();
      };
      const tx = {
        get: (alvo) => leitura(() => alvo.get()),
        getAll: (...refs) => leitura(() => Promise.all(refs.map((r) => r.get()))),
        update: (ref, data) => escritas.push(() => aplicarUpdate(store, ref, data)),
        set: (ref, data, opts) => escritas.push(() => aplicarSet(store, ref, data, opts)),
        delete: (ref) => escritas.push(() => { store.log.push(['delete', ref.path]); store.docs.delete(ref.path); }),
      };
      const r = await fn(tx);
      escritas.forEach((w) => w());
      return r;
    },
    batch() {
      const ops = [];
      return {
        update: (ref, data) => ops.push(['update', ref, data]),
        set: (ref, data, opts) => ops.push(['set', ref, data, opts]),
        delete: (ref) => ops.push(['delete', ref]),
        async commit() {
          ops.forEach(([tipo, ref, data, opts]) => {
            if (tipo === 'update') { aplicarUpdate(store, ref, data); return; }
            if (tipo === 'set' && opts && opts.merge) { aplicarSet(store, ref, data, opts); return; }
            store.log.push([tipo, ref.path]);
            if (tipo === 'delete') { store.docs.delete(ref.path); return; }
            store.docs.set(ref.path, data);
          });
        },
      };
    },
  };
  return db;
}

/** Auth falso: `users` é o conjunto de uids com conta de login. */
function createFakeAuth(uids = [], { failOn = [], log = [] } = {}) {
  const contas = new Set(uids);
  return {
    log,
    contas,
    async getUser(uid) {
      if (!contas.has(uid)) { const e = new Error('nao'); e.code = 'auth/user-not-found'; throw e; }
      return { uid };
    },
    async deleteUser(uid) {
      log.push(['deleteUser', uid]);
      if (failOn.includes(uid)) { const e = new Error('falhou'); e.code = 'auth/internal-error'; throw e; }
      if (!contas.has(uid)) { const e = new Error('nao'); e.code = 'auth/user-not-found'; throw e; }
      contas.delete(uid);
    },
  };
}

function createFakeBucket(files = []) {
  let arquivos = [...files];
  return {
    get arquivos() { return arquivos; },
    async getFiles({ prefix }) {
      return [arquivos.filter((f) => f.startsWith(prefix)).map((name) => ({
        name,
        async delete() { arquivos = arquivos.filter((f) => f !== name); },
      }))];
    },
    async deleteFiles({ prefix }) { arquivos = arquivos.filter((f) => !f.startsWith(prefix)); },
  };
}

module.exports = { createFakeDb, createFakeAuth, createFakeBucket, FakeFieldValue };
