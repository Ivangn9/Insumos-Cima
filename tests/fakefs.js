// Firestore simulado, suficiente para probar la lógica de guardado.
const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
class Sentinel { constructor(kind, vals){ this.kind = kind; this.vals = vals; } }
const FieldValue = {
  arrayUnion: (...v) => new Sentinel('union', v),
  arrayRemove: (...v) => new Sentinel('remove', v),
  serverTimestamp: () => new Sentinel('ts'),
  delete: () => new Sentinel('del'),
};
class FieldPath { constructor(...segs){ this.segs = segs; } }
function applyVal(cur, v){
  if (v instanceof Sentinel){
    if (v.kind === 'union'){ const a = Array.isArray(cur) ? cur.slice() : []; v.vals.forEach(x => { if (!a.includes(x)) a.push(x); }); return a; }
    if (v.kind === 'remove'){ return (Array.isArray(cur) ? cur : []).filter(x => !v.vals.includes(x)); }
    if (v.kind === 'ts') return 'SERVER_TS';
  }
  return clone(v);
}
function deepMerge(a, b){
  const out = Object.assign({}, a);
  for (const k of Object.keys(b)){
    const v = b[k];
    if (v instanceof Sentinel && v.kind === 'del'){ delete out[k]; continue; }
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Sentinel) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = applyVal(out[k], v);
  }
  return out;
}
class Snap { constructor(id, data){ this.id = id; this._d = data; this.exists = data !== undefined; this.metadata = {fromCache:false}; } data(){ return clone(this._d); } }
class DB {
  constructor(){ this.store = new Map(); this.offline = false; this.log = []; this.beforeCommit = null; this.rules = null; }
  _get(p){ return this.store.get(p); }
  _check(){ if (this.offline) throw Object.assign(new Error('offline'), {code:'unavailable'}); }
  _apply(op){
    if (this.rules) this.rules(op, this);
    const cur = this.store.get(op.path);
    if (op.type === 'set'){
      let next;
      if (op.opts && op.opts.mergeFields){
        next = Object.assign({}, cur || {});
        op.opts.mergeFields.forEach(f => { const k = f instanceof FieldPath ? f.segs[0] : f; next[k] = applyVal(undefined, op.data[k]); });
      } else if (op.opts && op.opts.merge) next = deepMerge(cur || {}, op.data);
      else next = deepMerge({}, op.data);
      this.store.set(op.path, next);
    } else if (op.type === 'update'){
      if (!cur) throw Object.assign(new Error('not found'), {code:'not-found'});
      const next = Object.assign({}, cur);
      for (const k of Object.keys(op.data)) next[k] = applyVal(cur[k], op.data[k]);
      this.store.set(op.path, next);
    } else if (op.type === 'delete') this.store.delete(op.path);
    // Límite real de Firestore: 1 MiB por documento
    const after = this.store.get(op.path);
    if (after && JSON.stringify(after).length > 1048576)
      throw Object.assign(new Error('Document exceeds the maximum allowed size of 1,048,576 bytes'), {code:'invalid-argument'});
    this.log.push(op.path);
  }
  _commit(ops){
    this._check();
    if (this.beforeCommit){ const f = this.beforeCommit; this.beforeCommit = null; f(this); }
    // atómico: validar todo primero sobre una copia
    const backup = new Map(this.store);
    try { ops.forEach(o => this._apply(o)); }
    catch(e){ this.store = backup; throw e; }
  }
  collection(n){ return new Col(this, n); }
  batch(){ const ops = []; const self = this; return {
    set(r, d, o){ ops.push({type:'set', path:r.path, data:d, opts:o}); },
    update(r, d){ ops.push({type:'update', path:r.path, data:d}); },
    delete(r){ ops.push({type:'delete', path:r.path}); },
    commit(){ return Promise.resolve().then(() => self._commit(ops)); } }; }
  runTransaction(fn){
    const self = this;
    const attempt = () => {
      const ops = [];
      const txn = {
        get(r){ self._check(); return Promise.resolve(new Snap(r.id, clone(self._get(r.path)))); },
        set(r, d, o){ ops.push({type:'set', path:r.path, data:d, opts:o}); return txn; },
        update(r, d){ ops.push({type:'update', path:r.path, data:d}); return txn; },
        delete(r){ ops.push({type:'delete', path:r.path}); return txn; },
      };
      return Promise.resolve().then(() => self._check()).then(() => fn(txn)).then(res => { self._commit(ops); return res; });
    };
    return attempt();
  }
}
let autoId = 0;
class Col {
  constructor(db, path){ this.db = db; this.path = path; }
  doc(id){ return new Ref(this.db, this.path + '/' + (id || ('auto' + (++autoId)))); }
  where(f, op, v){ const self = this; return { get(){ self.db._check(); const docs = []; for (const [p, d] of self.db.store) if (p.startsWith(self.path + '/') && !p.slice(self.path.length + 1).includes('/') && d[f] === v) docs.push(new Snap(p.split('/').pop(), d)); return Promise.resolve({docs, size:docs.length}); } }; }
  get(){ return this.where('__any', '==', undefined).get().then(() => { const docs = []; for (const [p, d] of this.db.store) if (p.startsWith(this.path + '/') && !p.slice(this.path.length + 1).includes('/')) docs.push(new Snap(p.split('/').pop(), d)); return {docs, size:docs.length}; }); }
  add(d){ const r = this.doc(); return r.set(d).then(() => r); }
}
class Ref {
  constructor(db, path){ this.db = db; this.path = path; this.id = path.split('/').pop(); }
  collection(n){ return new Col(this.db, this.path + '/' + n); }
  get(){ return Promise.resolve().then(() => { this.db._check(); return new Snap(this.id, clone(this.db._get(this.path))); }); }
  set(d, o){ return Promise.resolve().then(() => this.db._commit([{type:'set', path:this.path, data:d, opts:o}])); }
  update(d){ return Promise.resolve().then(() => this.db._commit([{type:'update', path:this.path, data:d}])); }
  delete(){ return Promise.resolve().then(() => this.db._commit([{type:'delete', path:this.path}])); }
}
module.exports = { DB, FieldValue, FieldPath, clone };
