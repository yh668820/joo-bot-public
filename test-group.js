const assert = require('assert'); const { handleGroup, parseGroup } = require('./groupadmin');
(async () => {
  assert.equal(parseGroup('.طرد 0101').cmd, 'طرد'); assert.equal(parseGroup('.اضافه').cmd, parseGroup('.اضافة').cmd);
  const calls = []; const mkSock = (admin) => ({ user: { id: '201273597320:5@s.whatsapp.net' },
    groupMetadata: async () => ({ participants: [{ id: '201273597320@s.whatsapp.net', admin }, { id: '201011111111@s.whatsapp.net' }, { id: '201099999999@s.whatsapp.net', admin: 'superadmin' }] }),
    groupParticipantsUpdate: async (g, l, a) => { calls.push([a, l]); return l.map(() => ({ status: '200' })); },
    groupSettingUpdate: async (g, s) => calls.push([s]), groupInviteCode: async () => 'ABC', sendMessage: async (j, c) => calls.push(['msg', c.text || 'x']) });
  const mk = (t, ctx, me = true, g = 'g@g.us') => ({ key: { fromMe: me, remoteJid: g }, message: ctx ? { extendedTextMessage: { text: t, contextInfo: ctx } } : { conversation: t } });
  assert.equal(await handleGroup(mk('.طرد', { participant: '201011111111@s.whatsapp.net', quotedMessage: {} }), { sock: mkSock('admin') }), 'group:remove:ok');
  assert.deepEqual(calls[0], ['remove', ['201011111111@s.whatsapp.net']]);
  assert.equal(await handleGroup(mk('.طرد', { participant: '201099999999@s.whatsapp.net', quotedMessage: {} }), { sock: mkSock('admin') }), 'group:protected'); // creator
  assert.equal(await handleGroup(mk('.طرد 01011111111'), { sock: mkSock(undefined) }), 'group:not-admin');
  assert.equal(await handleGroup(mk('.طرد 01011111111', null, false), { sock: mkSock('admin') }), 'ignored:not-group-cmd'); // others can't
  assert.equal(await handleGroup(mk('.طرد 01011111111', null, true, 'a@s.whatsapp.net'), { sock: mkSock('admin') }), 'group:not-group');
  assert.equal(await handleGroup(mk('.قفل'), { sock: mkSock('admin') }), 'group:lock');
  assert.equal(await handleGroup(mk('.لينك'), { sock: mkSock('superadmin') }), 'group:link');
  console.log('group tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
// regression: normalized command names must still reach their switch case (.ترقية and .اضافة used to fall through silently)
(async () => { const { handleGroup } = require('./groupadmin'); const calls = [];
  const sock = { user: { id: '111:1@s.whatsapp.net' }, groupMetadata: async () => ({ participants: [{ id: '111@s.whatsapp.net', admin: 'admin' }, { id: '222@s.whatsapp.net' }] }), groupParticipantsUpdate: async (g, l, a) => { calls.push(a); return l.map(() => ({ status: '200' })); }, sendMessage: async () => {} };
  for (const c of ['.ترقية', '.اضافة', '.تنزيل']) await handleGroup({ key: { fromMe: true, remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: c + ' @x', contextInfo: { mentionedJid: ['222@s.whatsapp.net'] } } } }, { sock });
  require('assert').deepEqual(calls, ['promote', 'add', 'demote']); console.log('group promote/add ok'); })();
