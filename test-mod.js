const assert = require('assert');
const { classifyText, classifyReaction, handleModInbound, handleModCmd, lurkTick, silentMembers } = require('./moderation');
const { createStore } = require('./store');
(async () => {
  const gid = 'g1@g.us', DAY = 86400000; let t = 1000000000000;
  const parts = [{ id: 'bot@s.whatsapp.net', admin: 'admin' }, { id: '201111@s.whatsapp.net', admin: 'admin' }, { id: '202222@s.whatsapp.net' }, { id: '203333@s.whatsapp.net' }, { id: '204444@s.whatsapp.net' }];
  const out = [], removed = [];
  const sock = { user: { id: 'bot@s.whatsapp.net' }, groupMetadata: async () => ({ subject: 'G', participants: parts }),
    sendMessage: async (j, c) => { out.push(c); }, groupParticipantsUpdate: async (j, ids, a) => { removed.push([ids[0], a]); return [{ status: '200' }]; } };
  const gi = require('./groupinfo'); gi.forget(gid);
  const store = createStore({}); const ch = store.chat(gid); ch.sec.mod = true; ch.sec.lurk = true;
  const notes = []; const notify = (x) => notes.push(x);
  const text = (who, tx) => ({ key: { remoteJid: gid, participant: who, fromMe: false, id: 'm' + t }, message: { conversation: tx } });
  const react = (who, e) => ({ key: { remoteJid: gid, participant: who, fromMe: false, id: 'r' + t }, message: { reactionMessage: { text: e } } });
  const run = (m) => handleModInbound(m, { sock, store, notify, now: () => t });
  assert.equal(await run(text('202222@s.whatsapp.net', 'صباح الخير')), null);
  assert.equal(await run(text('202222@s.whatsapp.net', 'يا خول')), 'mod:warned');
  assert.equal(await run(text('202222@s.whatsapp.net', 'يا خول')), 'mod:kicked'); assert.deepEqual(removed.pop(), ['202222@s.whatsapp.net', 'remove']);
  assert.equal(await run(text('203333@s.whatsapp.net', 'يلعن دين امك')), 'mod:kicked'); removed.pop();
  assert.equal(await run(react('204444@s.whatsapp.net', '🖕🏻')), 'mod:kicked'); removed.pop();
  assert.equal(await run(react('204444@s.whatsapp.net', '👍')), null);
  assert.equal(await run(text('201111@s.whatsapp.net', 'يا خول')), null);   // admin exempt
  assert(notes.length === 3);
  // bot not admin: nothing happens
  parts[0].admin = null; gi.forget(gid); const before = removed.length;
  assert.equal(await run(text('203333@s.whatsapp.net', 'سكس')), 'mod:not-admin'); assert.equal(removed.length, before); parts[0].admin = 'admin'; gi.forget(gid);
  // lurkers: silent after 7 days, review first, then warn-only
  t += 8 * DAY; gi.forget(gid);
  await lurkTick(sock, store, notify, t); assert(/مراجعة الصامتين/.test(notes[notes.length - 1]));
  ch.lurk.approved = true; ch.lurk.lastRun = 0; out.length = 0; await lurkTick(sock, store, notify, t);
  assert(out.some((c) => c.mentions && c.mentions.includes('203333@s.whatsapp.net')));
  t += 3 * DAY; ch.lurk.lastRun = 0; removed.length = 0; await lurkTick(sock, store, notify, t); assert.equal(removed.length, 0);   // warn-only
  console.log('mod tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
