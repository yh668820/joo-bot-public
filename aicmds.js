// AI commands (owner only, hidden until an AI key exists) + settings backup/restore.
const { textOf, BOT_MARK } = require('./handler');
const { find, isReady } = require('./registry');
const NAMES = new Set(['ai', 'اسأل', 'لخص', 'ترجم', 'صحح', 'كود', 'حلل', 'شخصية', 'ذاكرة', 'نموذج', 'نسخة', 'استرجاع']);
const PERSONAS = { صاحب: 'إنت صاحب مصري جدع، بتتكلم بالعامية المصرية بدفا وخفة دم، وبتجاوب بشكل مختصر ومفيد.', مبرمج: 'إنت مهندس برمجيات خبير بتشرح بالعامية المصرية وبتدي أكواد نضيفة مع شرح قصير.', مدرس: 'إنت مدرس صبور بتشرح بالعامية المصرية بخطوات بسيطة وأمثلة.', رسمي: 'You are a formal, concise professional assistant. Reply in the language of the question.' };
const BASE = 'جاوب بإيجاز ووضوح. لو السؤال بالعربي رد بالعامية المصرية إلا لو طلب غير كده. متخترعش معلومات.';
const ERR = { nokey: 'الذكاء الاصطناعي لسه مش متفعّل (مفيش مفتاح) 🔑', limit: 'استنى دقيقة يا كبير، بعتّ طلبات كتير 😅', quota: 'الحصة المجانية خلصت دلوقتي، جرب بعد شوية ⏳', novision: 'تحليل الصور محتاج Gemini 🖼', fail: 'الذكاء الاصطناعي مردّش دلوقتي 😕 جرب تاني' };
const MAXQ = 4000, CHUNK = 3500;
const chunks = (t) => { const o = []; for (let i = 0; i < t.length; i += CHUNK) o.push(t.slice(i, i + CHUNK)); return o; };
const quoted = (msg) => { const m = msg.message, c = m.extendedTextMessage?.contextInfo; const q = c?.quotedMessage; return q ? { key: { remoteJid: msg.key.remoteJid, id: c.stanzaId, participant: c.participant }, message: q } : null; };
const mediaOf = (qm) => { const m = qm?.message; if (!m) return null; for (const k of ['imageMessage', 'documentMessage']) if (m[k]) return { k, mime: m[k].mimetype, size: Number(m[k].fileLength || 0), m: qm }; if (m.documentWithCaptionMessage) { const d = m.documentWithCaptionMessage.message?.documentMessage; if (d) return { k: 'documentMessage', mime: d.mimetype, size: Number(d.fileLength || 0), m: { key: qm.key, message: m.documentWithCaptionMessage.message } }; } return null; };

async function handleAI(msg, ctx) {
  const { sock, store, ai } = ctx;
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-ai';
  const text = textOf(msg.message).trim(); if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const m = text.match(/^\.(\S+)(?:\s+([\s\S]*))?$/); if (!m) return 'ignored:not-ai';
  const c = find(m[1]); if (!c || !isReady(c) || !NAMES.has(c.name)) return 'ignored:not-ai';
  const name = c.name, arg = (m[2] || '').trim(), jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return 'ignored:jid';
  const say = (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg });
  const usage = async () => { await say('اكتبها كده يا كبير 😄\n' + c.usage); return 'ai:usage'; };
  const d = store.data(); const A = d.ai || (d.ai = { provider: '', persona: {}, memOn: {}, mem: {} });
  const qm = quoted(msg); const qt = qm ? textOf(qm.message).trim() : '';

  if (name === 'نسخة') {
    const out = { app: 'joo-bot', v: 1, at: new Date(ctx.now()).toISOString(), data: d };
    await sock.sendMessage(jid, { document: Buffer.from(JSON.stringify(out, null, 1)), mimetype: 'application/json', fileName: 'joo-bot-backup.json', caption: BOT_MARK + 'نسخة إعداداتك (ردود، تذكيرات، مهام، نقاط). مفيهاش مفاتيح ولا جلسة واتساب.' }, { quoted: msg });
    store.log('backup'); return 'owner:backup';
  }
  if (name === 'استرجاع') {
    const dm = mediaOf(qm); if (!dm || dm.k !== 'documentMessage' || !/\.json|json/.test(dm.mime || '') || dm.size > 2e6) { await say('رد على ملف النسخة (JSON) بـ .استرجاع تأكيد'); return 'owner:restore-usage'; }
    if (arg !== 'تأكيد' && arg !== 'تاكيد') { await say('ده هيستبدل إعداداتك الحالية بالنسخة. لو متأكد رد على الملف بـ .استرجاع تأكيد'); return 'owner:restore-confirm'; }
    let j; try { j = JSON.parse((await ctx.download(dm.m)).toString('utf8')); } catch (e) { await say('الملف مش نسخة صالحة 😕'); return 'owner:restore-bad'; }
    if (j?.app !== 'joo-bot' || !j.data || typeof j.data !== 'object' || !j.data.chats || !Array.isArray(j.data.reminders)) { await say('الملف مش نسخة صالحة 😕'); return 'owner:restore-bad'; }
    store.replace(j.data); await store.flush(); store.log('restore'); await say('اتسترجعت ✅ (التذكيرات هتشتغل بعد إعادة التشغيل)'); return 'owner:restore';
  }
  if (name === 'شخصية') {
    if (!arg) { await say('الشخصية الحالية: ' + (A.persona[jid] ? A.persona[jid].slice(0, 80) : 'افتراضي') + '\nجاهز: ' + Object.keys(PERSONAS).join(' | ') + ' | مخصص نص | مسح'); return 'ai:persona-show'; }
    if (arg === 'مسح') { delete A.persona[jid]; store.touch(); await say('رجعت للشخصية الافتراضية'); return 'ai:persona'; }
    if (PERSONAS[arg]) A.persona[jid] = PERSONAS[arg]; else if (arg.startsWith('مخصص ') && arg.length > 6) A.persona[jid] = arg.slice(6).slice(0, 500); else return usage();
    store.touch(); await say('تمام، الشخصية اتغيرت ✅'); return 'ai:persona';
  }
  if (name === 'ذاكرة') {
    if (arg === 'تشغيل') { A.memOn[jid] = true; store.touch(); await say('الذاكرة اشتغلت في الشات ده (آخر 10 تبادلات بتتحفظ). 🧠'); }
    else if (arg === 'ايقاف') { A.memOn[jid] = false; delete A.mem[jid]; store.touch(); await say('الذاكرة اتقفلت واتمسحت'); }
    else if (arg === 'مسح') { delete A.mem[jid]; store.touch(); await say('مسحت الذاكرة'); }
    else if (arg === 'عرض') await say(`الذاكرة ${A.memOn[jid] ? 'شغالة' : 'مقفولة'} ، محفوظ ${(A.mem[jid] || []).length / 2 | 0} تبادل`);
    else return usage();
    return 'ai:memory';
  }
  if (name === 'نموذج') {
    const av = ai.available();
    if (arg === 'gemini' || arg === 'groq') { if (!av.includes(arg)) { await say('المفتاح ده مش متضاف'); return 'ai:model-none'; } A.provider = arg; store.touch(); await say('تمام، هستخدم ' + arg + ' الأول ✅'); return 'ai:model'; }
    await say(`المزوّدين المتاحين: ${av.join('، ') || 'ولا واحد'}\nالحالي: ${A.provider || av[0] || '-'}`); return 'ai:model-show'; 
  }

  // question-style commands
  let system = A.persona[jid] || PERSONAS.صاحب, user = '', image = null;
  system += '\n' + BASE;
  const body = arg || qt;
  if (name === 'ai' || name === 'اسأل') { if (!arg && !qt) return usage(); user = arg && qt ? `${arg}\n\n"""${qt}"""` : body; }
  else if (name === 'كود') { if (!body) return usage(); system = PERSONAS.مبرمج + '\n' + BASE; user = arg && qt ? `${arg}\n\n${qt}` : body; }
  else if (name === 'ترجم') {
    const mm = arg.match(/^([A-Za-z]{2,3}|عربي|انجليزي|فرنسي|الماني|اسباني|تركي)(?:\s+([\s\S]+))?$/); const lang = mm ? mm[1] : ''; const t = mm ? (mm[2] || qt) : (arg || qt);
    if (!t) return usage(); system = 'You are a translator. Output only the translation.'; user = `Translate to ${lang || 'Arabic if the text is not Arabic, otherwise English'}:\n\n${t}`;
  }
  else if (name === 'صحح') { if (!body) return usage(); system = 'Fix spelling and grammar. Keep the meaning, dialect and language. Output only the corrected text.'; user = body; }
  else if (name === 'لخص' || name === 'حلل') {
    const dm = mediaOf(qm);
    if (dm) {
      if (dm.size > 5 * 1048576) { await say('الملف كبير (أكتر من 5MB) 😕'); return 'ai:too-big'; }
      const okm = dm.k === 'imageMessage' || dm.mime === 'application/pdf'; if (!okm) { await say('بقدر أقرا صور و PDF بس 😕'); return 'ai:bad-type'; }
      const buf = await ctx.download(dm.m); if (!buf || !buf.length || buf.length > 5 * 1048576) { await say('معرفتش أنزّل الملف 😕'); return 'ai:media-fail'; }
      image = { mime: dm.k === 'imageMessage' ? (dm.mime || 'image/jpeg') : 'application/pdf', data: buf };
      user = name === 'لخص' ? 'لخّص المحتوى ده في نقط قصيرة.' + (arg ? '\n' + arg : '') : (arg || 'حلل المحتوى ده واشرحه.');
    } else if (name === 'حلل') { await say('رد على صورة أو PDF بـ .حلل'); return 'ai:usage'; }
    else { if (!body) return usage(); system = 'لخّص النص في نقط قصيرة بنفس لغته.'; user = body; }
  }
  if (user.length > MAXQ) user = user.slice(0, MAXQ);
  const mem = A.memOn[jid] && (name === 'ai' || name === 'اسأل') ? (A.mem[jid] || []) : [];
  const r = await ai.ask({ system, messages: [...mem.map((x) => ({ role: x.role, text: x.text })), { role: 'user', text: user }], image, provider: A.provider });
  if (r.error) { await say(ERR[r.error] || ERR.fail); return 'ai:' + r.error; }
  if (A.memOn[jid] && (name === 'ai' || name === 'اسأل')) { A.mem[jid] = [...mem, { role: 'user', text: user.slice(0, 600) }, { role: 'assistant', text: r.text.slice(0, 800) }].slice(-20); store.touch(); }
  store.stat('ai');
  for (const p of chunks(r.text).slice(0, 3)) await say(p);
  return 'ai:' + name;
}
module.exports = { handleAI };
