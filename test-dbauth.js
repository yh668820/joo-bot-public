const assert = require('assert');
const { useKvAuthState } = require('./dbauth');
const store = new Map();
const kv = { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); }, del: async (k) => { store.delete(k); } };
(async () => {
  const a = await useKvAuthState(kv);
  assert.ok(a.state.creds.noiseKey, 'fresh creds created');
  await a.saveCreds();
  await a.state.keys.set({ 'pre-key': { 1: { private: Buffer.from('abc'), public: Buffer.from('def') }, 2: null }, 'session': { 'x/y': Buffer.from('s') } });
  const b = await useKvAuthState(kv); // "restart"
  assert.deepStrictEqual(Buffer.from(b.state.creds.noiseKey.private), Buffer.from(a.state.creds.noiseKey.private));
  assert.equal(b.state.creds.registrationId, a.state.creds.registrationId);
  const got = await b.state.keys.get('pre-key', ['1', '2']);
  assert.equal(Buffer.from(got['1'].private).toString(), 'abc'); assert.equal(got['2'], null);
  await b.state.keys.set({ 'pre-key': { 1: null } });
  assert.equal((await b.state.keys.get('pre-key', ['1']))['1'], null); // deletion works
  assert.ok([...store.keys()].every((k) => !k.includes('/')), 'no slashes in keys');
  console.log('DB AUTH TESTS PASSED, keys stored:', store.size);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
