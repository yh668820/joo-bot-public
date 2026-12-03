const assert = require('assert'); const { handleMenu, items } = require('./menu');
const ITEMS = null;
const { pages } = require('./menucard');
(async () => {
  const idx = (cmd) => items().findIndex((i) => i.cmd === cmd) + 1; // 1-based for the owner's reply
  const usageIdx = items().findIndex((i) => i.usage && /اختار/.test(i.usage)) + 1;
  const sent = []; const sock = { sendMessage: async (j, c) => sent.push(c.text), relayMessage: async () => { throw new Error('x'); } };
  const mk = (t, j = 'a@s.whatsapp.net', me = true) => ({ key: { fromMe: me, remoteJid: j }, message: { conversation: t } });
  let t = 1000; const now = () => t;
  assert.equal((await handleMenu(mk('5'), { sock, now })).kind, 'none');
  assert.equal((await handleMenu(mk('.منيو'), { sock, now })).kind, 'shown'); assert(sent[0].includes('1.'));
  assert.equal((await handleMenu(mk('.menu', 'a@s.whatsapp.net', false), { sock, now })).kind, 'none');
  assert.deepEqual(await handleMenu(mk(String(idx('.هزار'))), { sock, now }), { kind: 'run', text: '.هزار' });
  assert.equal((await handleMenu(mk(String(idx('.هزار'))), { sock, now })).kind, 'none'); // consumed
  await handleMenu(mk('.منيو'), { sock, now }); assert.equal((await handleMenu(mk(String(usageIdx)), { sock, now })).kind, 'usage');
  await handleMenu(mk('.منيو'), { sock, now }); t += 130000; assert.equal((await handleMenu(mk(String(idx('.هزار'))), { sock, now })).kind, 'none');
  assert.equal((await handleMenu(mk('.منيو'), { sock, mode: 'native', now })).kind, 'shown');
  const tap = { key: { fromMe: true, remoteJid: 'a@s.whatsapp.net' }, message: { interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: JSON.stringify({ id: 'menu:' + (idx('.سلوت') - 1) }) } } } };
  assert.deepEqual(await handleMenu(tap, { sock, now }), { kind: 'run', text: '.سلوت' });
  const imgs = []; const s2 = { sendMessage: async (j, c) => imgs.push(c) };
  assert.equal((await handleMenu(mk('.menu'), { sock: s2, now, store: { data: () => ({ menuOld: true }), touch() {} } })).kind, 'shown'); assert.equal(imgs.length, pages().length);
  assert(Buffer.isBuffer(imgs[0].image) && imgs[pages().length - 1].caption.includes('Page ' + pages().length + ' of ' + pages().length) && imgs[0].caption.includes('HELLO'));
  assert(imgs.some((i) => i.caption.includes('│ .تذكير')) && imgs.every((i) => !i.caption.includes('اعادة_تشغيل'))); // hidden (not-ready) command stays out
  console.log('menu tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
