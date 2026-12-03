const assert = require('assert'); const { handleJoin } = require('./joinowner'); const { createStore } = require('./store');
(async () => {
  const store = createStore({ kv: null, key: 'x' }); const sent = [], upd = [];
  const meta = (admin, owner) => ({ id: 'g1@g.us', subject: 'جروب', participants: [{ id: '201111111111@s.whatsapp.net', admin }, ...(owner ? [{ id: '201273597320@s.whatsapp.net' }] : [])] });
  let st = '200';
  const sock = { user: { id: '201111111111:3@s.whatsapp.net' }, groupFetchAllParticipating: async () => ({ 'g1@g.us': meta('admin') }), groupMetadata: async () => meta('admin'),
    groupParticipantsUpdate: async (g, l, a) => { upd.push([a, l]); return [{ status: st }]; }, groupInviteCode: async () => 'ABC', sendMessage: async (j, c) => { sent.push([j, c.text]); } };
  const mk = (t, j) => ({ key: { remoteJid: j, fromMe: true }, message: { conversation: t } });
  const base = { sock, store, ownerNumber: '201273597320', ownNum: '201111111111' };
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:empty');
  assert.equal(await handleJoin(mk('.اسمح_للمالك', 'g1@g.us'), { ...base, role: 'friend' }), 'join:allow');
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'friend' }), 'ignored:not-join');
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:list');
  assert.equal(await handleJoin(mk('.ادخلني 1', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:added');
  assert.deepEqual(upd[0], ['add', ['201273597320@s.whatsapp.net']]); assert(sent.some((s) => s[0] === '201111111111@s.whatsapp.net' && s[1].includes('طلب ينضم')));
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:list');
  assert.equal(await handleJoin(mk('.ادخلني 1', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:once');
  st = '403'; delete store.chat('g1@g.us').ownerJoinAt;
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:list');
  assert.equal(await handleJoin(mk('.ادخلني 1', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:link');
  assert.equal(await handleJoin(mk('.امنع_المالك', 'g1@g.us'), { ...base, role: 'friend' }), 'join:deny');
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'owner' }), 'join:empty');
  assert.equal(await handleJoin(mk('.ادخلني', 'o@s.whatsapp.net'), { ...base, role: 'owner', ownNum: '201273597320' }), 'join:self');
  console.log('join tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
