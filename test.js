const { parse } = require('./commands');
const t = (s) => console.log(JSON.stringify(s), '=>', JSON.stringify(parse(s)));
['.بوت','.اوامر','.هزار','.المطور','.اختار شاي ولا قهوة','.اختار شاي','.بروفايل','.عرض','.حاجة','hello','.بُوت'].forEach(t);

// ---- handler tests with mocks ----
const assert = require('assert');
const { handle, BOT_MARK } = require('./handler');
const mk = () => { const sent = []; return { sent, sock: { sendMessage: async (j, c, o) => { sent.push(c); }, profilePictureUrl: async () => 'http://x/p.jpg' } }; };
const m = (text, over = {}, ctx) => ({ key: { fromMe: true, remoteJid: '2012@s.whatsapp.net', id: 'A' }, message: ctx ? { extendedTextMessage: { text, contextInfo: ctx } } : { conversation: text }, ...over });
(async () => {
  let d;
  d = mk(); assert.equal(await handle(m('.بوت', { key: { fromMe: false, remoteJid: 'x@s.whatsapp.net' } }), { sock: d.sock }), 'ignored:not-owner'); assert.equal(d.sent.length, 0); // owner-only
  d = mk(); assert.equal(await handle(m('.بوت'), { sock: d.sock }), 'text'); assert.equal(d.sent.length, 1);
  d = mk(); assert.equal(await handle(m(d.sent[0]?.text || BOT_MARK + 'x'), { sock: d.sock }), 'ignored:own-output'); // no loop
  d = mk(); await handle(m('.بوت'), { sock: d.sock }); assert.equal(await handle(m(d.sent[0].text), { sock: d.sock }), 'ignored:own-output');
  d = mk(); assert.equal(await handle(m('.اوامر', { key: { fromMe: true, remoteJid: 'status@broadcast' } }), { sock: d.sock }), 'ignored:jid');
  d = mk(); assert.equal(await handle(m('.عرض'), { sock: d.sock }), 'view:no-quote');
  const q = (part) => ({ stanzaId: 'S', participant: 'p', quotedMessage: { viewOnceMessageV2: { message: part } } });
  d = mk(); assert.equal(await handle(m('.عرض', {}, q({ imageMessage: { mediaKey: new Uint8Array(0) } })), { sock: d.sock }), 'view:unavailable'); // Nov 2026 stub
  d = mk(); assert.equal(await handle(m('.عرض', {}, q({})), { sock: d.sock }), 'view:unavailable');
  d = mk(); assert.equal(await handle(m('.عرض', {}, q({ imageMessage: { mediaKey: new Uint8Array([1]) } })), { sock: d.sock, download: async () => { throw new Error('boom'); } }), 'view:download-failed');
  d = mk(); assert.equal(await handle(m('.عرض', {}, q({ imageMessage: { mediaKey: new Uint8Array([1]) } })), { sock: d.sock, download: async () => Buffer.alloc(0) }), 'view:download-failed');
  for (const k of ['imageMessage', 'videoMessage', 'audioMessage']) {
    d = mk(); const r = await handle(m('.عرض', {}, q({ [k]: { mediaKey: new Uint8Array([1]) } })), { sock: d.sock, download: async () => Buffer.from('ok') });
    assert.ok(r.startsWith('view:sent'), r); assert.ok(JSON.stringify(d.sent).includes('𝑱𝑶𝑶'));
  }
  d = mk(); d.sock.profilePictureUrl = async () => { throw new Error('408'); }; assert.equal(await handle(m('.بروفايل'), { sock: d.sock }), 'profile:none');
  d = mk(); assert.equal(await handle(m('.بروفايل'), { sock: d.sock }), 'profile:sent');
  d = mk(); assert.equal(await handle(m('.بروفايل', { key: { fromMe: true, remoteJid: 'g@g.us' } }), { sock: d.sock }), 'profile:group');
  d = mk(); d.sock.sendMessage = async () => { throw new Error('send fail'); }; assert.equal(await handle(m('.بوت'), { sock: d.sock }), 'error'); // no crash
  console.log('ALL HANDLER TESTS PASSED');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
