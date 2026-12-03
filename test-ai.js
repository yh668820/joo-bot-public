const assert = require('assert'); const reg = require('./registry'); const { createAI } = require('./ai'); const { handleAI } = require('./aicmds'); const { createStore } = require('./store'); const { items } = require('./menu');
(async () => {
  const hiddenNow = items().some((i) => /اسأل|لخص/.test(i.label)); assert(!hiddenNow, 'AI hidden without key');
  const sent = []; const sock = { sendMessage: async (j, c) => sent.push(c) };
  const store = createStore({ kv: null, key: 'x' });
  const mk = (t, ctxInfo) => ({ key: { fromMe: true, remoteJid: 'a@s.whatsapp.net', id: 'm1' }, message: ctxInfo ? { extendedTextMessage: { text: t, contextInfo: ctxInfo } } : { conversation: t } });
  const noai = createAI({ env: {} });
  reg.setFlag('ai', false);
  assert((await handleAI(mk('.اسأل مرحبا'), { sock, store, ai: noai, now: Date.now })).startsWith('ignored'));
  // with key + mocked fetch
  const reqs = []; const fetchFn = async (url, o) => { reqs.push({ url, o }); if (/\/models\?/.test(url)) return { ok: true, json: async () => ({ models: [{ name: 'models/gemini-2.0-flash-lite', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) }; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'رد تجريبي' }] } }] }) }; };
  let t = 0; const ai = createAI({ fetchFn, env: { GEMINI_API_KEY: 'SECRET123' }, now: () => t }); reg.setFlag('ai', ai.configured());
  assert(items().some((i) => /اسأل/.test(i.label)), 'AI shown with key');
  const ctx = { sock, store, ai, now: Date.now, download: async () => Buffer.from('x') };
  assert.equal(await handleAI(mk('.اسأل ازيك'), ctx), 'ai:اسأل'); assert(sent.pop().text.includes('رد تجريبي'));
  assert(reqs.some((r) => /gemini-2\.5-flash:generateContent/.test(r.url)) && reqs.every((r) => !r.url.includes('SECRET123') && r.o.headers['x-goog-api-key'] === 'SECRET123'));
  assert.equal(await handleAI(mk('.اسأل'), ctx), 'ai:usage');
  assert.equal(await handleAI(mk('.ذاكرة تشغيل'), ctx), 'ai:memory'); await handleAI(mk('.اسأل س1'), ctx); await handleAI(mk('.اسأل س2'), ctx);
  const last = JSON.parse(reqs[reqs.length - 1].o.body); assert(last.contents.length === 3, 'memory included');
  assert.equal(await handleAI(mk('.شخصية مبرمج'), ctx), 'ai:persona');
  assert.equal(await handleAI(mk('.ترجم en ازيك'), ctx), 'ai:ترجم');
  assert.equal(await handleAI(mk('.لخص', { quotedMessage: { conversation: 'نص طويل' }, stanzaId: 'q' }), ctx), 'ai:لخص');
  const img = { quotedMessage: { imageMessage: { mimetype: 'image/png', fileLength: 10 } }, stanzaId: 'q' };
  assert.equal(await handleAI(mk('.حلل ايه ده', img), ctx), 'ai:حلل'); assert(JSON.parse(reqs[reqs.length - 1].o.body).contents[0].parts[1].inline_data.mime_type === 'image/png');
  // rate limit: 10/min
  t = 1; for (let i = 0; i < 12; i++) await handleAI(mk('.اسأل ' + i), ctx); assert(sent.some((s) => /استنى دقيقة/.test(s.text)));
  t = 100000; assert.equal(await handleAI(mk('.اسأل تاني'), ctx), 'ai:اسأل');
  // quota error
  const q = createAI({ fetchFn: async () => ({ ok: false, status: 429 }), env: { GEMINI_API_KEY: 'k', AI_MODEL: 'm' } }); sent.length = 0;
  assert.equal(await handleAI(mk('.اسأل x'), { ...ctx, ai: q }), 'ai:quota'); assert(/الحصة/.test(sent[0].text));
  // backup excludes nothing secret & restore round-trip
  store.data().tasks.push({ id: 1, text: 'مهمة' }); sent.length = 0;
  assert.equal(await handleAI(mk('.نسخة'), ctx), 'owner:backup'); const doc = sent[0]; assert(doc.fileName === 'joo-bot-backup.json' && !doc.document.toString().includes('SECRET123'));
  const s2 = createStore({ kv: null, key: 'y' }); const dl = async () => doc.document;
  const rq = { quotedMessage: { documentMessage: { mimetype: 'application/json', fileLength: 100 } }, stanzaId: 'q' };
  assert.equal(await handleAI(mk('.استرجاع', rq), { ...ctx, store: s2, download: dl }), 'owner:restore-confirm');
  assert.equal(await handleAI(mk('.استرجاع تأكيد', rq), { ...ctx, store: s2, download: dl }), 'owner:restore'); assert.equal(s2.data().tasks[0].text, 'مهمة');
  assert.equal(await handleAI(mk('.استرجاع تأكيد', rq), { ...ctx, store: s2, download: async () => Buffer.from('{"a":1}') }), 'owner:restore-bad');
  console.log('ai tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
