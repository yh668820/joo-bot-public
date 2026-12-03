const assert = require('assert');
const { trackReaction, watch, handleMentionCmd } = require('./mention');
const { createStore } = require('./store');
const gi = require('./groupinfo');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const gid = 'g2@g.us', OWNER = '201273597320';
  const parts = [
    { id: 'bot@s.whatsapp.net', admin: 'admin' },
    { id: OWNER + '@s.whatsapp.net' },
    { id: '202222@s.whatsapp.net' },
    { id: '203333@s.whatsapp.net' },
  ];
  const out = [];
  const sock = { user: { id: 'bot@s.whatsapp.net' }, groupMetadata: async () => ({ subject: 'G', participants: parts }), sendMessage: async (j, c) => { out.push(c); } };
  const store = createStore({}); const ch = store.chat(gid);
  gi.forget(gid);
  const his = (id, text) => ({ key: { remoteJid: gid, fromMe: true, id }, message: { conversation: text || 'صباح الخير' } });
  const react = (who, target, emoji) => ({ key: { remoteJid: gid, participant: who, fromMe: false, id: 'r1' }, message: { reactionMessage: { key: { remoteJid: gid, id: target }, text: emoji } } });

  // toggle off: nothing happens
  watch(sock, store, his('m0'), OWNER, 30); await sleep(80); assert.equal(out.length, 0);

  // toggle on: after the delay, mention only the ones who did not react (not him, not the bot, not reactors)
  ch.sec.mention = true; ch.mentionMin = 1;
  watch(sock, store, his('m1'), OWNER, 30);
  trackReaction(react('202222@s.whatsapp.net', 'm1', '❤️'));
  await sleep(120);
  assert.equal(out.length, 1);
  assert(out[0].mentions.includes('203333@s.whatsapp.net'));
  assert(!out[0].mentions.includes('202222@s.whatsapp.net'));
  assert(!out[0].mentions.includes(OWNER + '@s.whatsapp.net'));
  assert(!out[0].mentions.includes('bot@s.whatsapp.net'));
  out.length = 0;

  // a removed reaction takes the member off the reacted set
  trackReaction(react('202222@s.whatsapp.net', 'm2', '❤️'));
  trackReaction(react('202222@s.whatsapp.net', 'm2', ''));
  watch(sock, store, his('m2'), OWNER, 30); await sleep(120);
  assert.equal(out.length, 1);
  assert(out[0].mentions.includes('202222@s.whatsapp.net') && out[0].mentions.includes('203333@s.whatsapp.net'));
  out.length = 0;

  // latest message wins: only one pending per group
  watch(sock, store, his('m3'), OWNER, 60);
  watch(sock, store, his('m4'), OWNER, 60);
  await sleep(150); assert.equal(out.length, 1);
  out.length = 0;

  // commands and bot output never schedule a mention
  watch(sock, store, his('m5', '.تفعيل منشن'), OWNER, 30);
  watch(sock, store, his('m6', '​⚙️ إعدادات'), OWNER, 30);
  await sleep(100); assert.equal(out.length, 0);

  // everyone reacted: no message at all
  watch(sock, store, his('m7'), OWNER, 30);
  trackReaction(react('202222@s.whatsapp.net', 'm7', '👍'));
  trackReaction(react('203333@s.whatsapp.net', 'm7', '👍'));
  await sleep(120); assert.equal(out.length, 0);

  // .منشن as a reply: instant check, works with the toggle off
  ch.sec.mention = false;
  trackReaction(react('202222@s.whatsapp.net', 'm8', '🔥'));
  const reply = { key: { remoteJid: gid, fromMe: true, id: 'c1' }, message: { extendedTextMessage: { text: '.منشن', contextInfo: { stanzaId: 'm8' } } } };
  assert.equal(await handleMentionCmd(reply, { sock, store, ownerDigits: OWNER }), 'mention:posted');
  assert.equal(out.length, 1); assert(out[0].mentions.includes('203333@s.whatsapp.net'));
  // without a quoted message it explains the usage
  const bare = { key: { remoteJid: gid, fromMe: true, id: 'c2' }, message: { conversation: '.منشن' } };
  assert.equal(await handleMentionCmd(bare, { sock, store, ownerDigits: OWNER }), 'mention:usage');
  // not a group: refused politely
  const dm = { key: { remoteJid: '202222@s.whatsapp.net', fromMe: true, id: 'c3' }, message: { conversation: '.منشن' } };
  assert.equal(await handleMentionCmd(dm, { sock, store, ownerDigits: OWNER }), 'mention:not-group');
  // someone else's message (not fromMe): ignored
  const other = { key: { remoteJid: gid, fromMe: false, id: 'c4' }, message: { conversation: '.منشن' } };
  assert.equal(await handleMentionCmd(other, { sock, store, ownerDigits: OWNER }), 'ignored:not-mention');
  console.log('mention tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
