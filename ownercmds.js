// Owner-only commands for the main session (his own messages): basics, automation, security settings, media, system.
const { textOf, BOT_MARK } = require('./handler');
const { find, norm } = require('./registry');
const { parseWhen, fmt } = require('./timeparse');
const gi = require('./groupinfo');
const { MAX_WARNS } = require('./security');

const SEC = { 'رابط': 'antilink', 'روابط': 'antilink', 'سبام': 'antispam', 'فلود': 'antiflood', 'كلمات': 'badwords', 'ترحيب': 'welcome', 'اشراف': 'mod', 'سلوك': 'mod', 'صامتين': 'lurk', 'وداع': 'goodbye' };
const WCODE = { 0: 'صافي ☀️', 1: 'غالبًا صافي 🌤', 2: 'غيوم متفرقة ⛅', 3: 'غايم ☁️', 45: 'شبورة 🌫', 48: 'شبورة 🌫', 51: 'رذاذ 🌦', 53: 'رذاذ 🌦', 55: 'رذاذ 🌦', 61: 'مطر خفيف 🌧', 63: 'مطر 🌧', 65: 'مطر غزير 🌧', 80: 'زخات مطر 🌦', 81: 'زخات مطر 🌦', 82: 'زخات قوية ⛈', 95: 'عاصفة رعدية ⛈' };
const digitsAr = (s) => String(s || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);

function targetsOf(msg, arg) {
  const ctx = msg.message.extendedTextMessage?.contextInfo || {};
  if (ctx.mentionedJid?.length) return ctx.mentionedJid;
  if (ctx.participant && ctx.quotedMessage) return [ctx.participant];
  let d = String(arg || '').split(/\s+/)[0].replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (/^01\d{9}$/.test(d)) d = '20' + d.slice(1);
  return d.length >= 8 ? [d + '@s.whatsapp.net'] : [];
}
const quotedMedia = (msg, key) => {
  const m = msg.message, ctx = m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo;
  if (m[key]) return { key: msg.key, message: m };
  const q = ctx?.quotedMessage; if (q && q[key]) return { key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant }, message: q };
  return null;
};

async function handleOwner(msg, ctx) {
  const { sock, store, sched } = ctx;
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-owner-cmd';
  const text = textOf(msg.message).trim();
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const m = text.match(/^\.(\S+)(?:\s+([\s\S]*))?$/); if (!m) return 'ignored:not-owner-cmd';
  const c = find(m[1]); if (!c || !c.ready) return 'ignored:not-owner-cmd';
  const name = c.name, arg = (m[2] || '').trim(), jid = msg.key.remoteJid, isGroup = jid.endsWith('@g.us');
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return 'ignored:jid';
  const say = (t, extra = {}) => sock.sendMessage(jid, { text: BOT_MARK + t, ...extra }, { quoted: msg });
  const usage = () => say('اكتبها كده يا كبير 😄\n' + c.usage);
  const NEW = ['وقت', 'تاريخ', 'طقس', 'حالة', 'احصائيات', 'اعدادات', 'السجل', 'تفعيل', 'تعطيل', 'كلمات', 'ترحيب', 'وداع', 'تذكير', 'جدولة', 'ردود', 'تلقائي', 'مهام', 'تنبيهات', 'ملصق', 'صورة', 'ضغط', 'تحذير', 'كتم'];
  if (!NEW.includes(name)) return 'ignored:not-owner-cmd';
  store.stat('cmds');
  try {
    switch (name) {
      case 'وقت': await say('🕒 الساعة دلوقتي ' + new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date(ctx.now())) + ' بتوقيت القاهرة'); return 'owner:time';
      case 'تاريخ': await say('📅 النهارده ' + new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ctx.now()))); return 'owner:date';
      case 'طقس': {
        if (!arg) { await usage(); return 'owner:usage'; }
        const g = await ctx.fetchJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=' + encodeURIComponent(arg));
        const p = g?.results?.[0]; if (!p) { await say('مش لاقي مدينة بالاسم ده 🤷‍♂️'); return 'owner:weather-none'; }
        const w = await ctx.fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`);
        const cu = w?.current; if (!cu) { await say('الطقس مرضيش يفتح معايا دلوقتي 😕'); return 'owner:weather-fail'; }
        await say(`${p.name}: ${Math.round(cu.temperature_2m)}° ${WCODE[cu.weather_code] || ''}\nرطوبة ${cu.relative_humidity_2m}% ، رياح ${Math.round(cu.wind_speed_10m)} كم/س`); return 'owner:weather';
      }
      case 'حالة': { const mu = process.memoryUsage(), i = ctx.info ? ctx.info() : {}; await say(`🟢 شغال يا كبير\nمدة التشغيل: ${Math.floor(process.uptime() / 60)} دقيقة\nالذاكرة: ${Math.round(mu.rss / 1048576)} MB\nنسخ الأصحاب: ${i.friends ?? 0}`); return 'owner:status'; }
      case 'احصائيات': { const d = store.data(); await say(`📊 أوامر اتنفذت: ${d.stats.cmds || 0}\nتذكيرات منتظرة: ${d.reminders.length}\nمهام: ${d.tasks.filter((t) => !t.done).length}\nشاتات ليها إعدادات: ${Object.keys(d.chats).length}`); return 'owner:stats'; }
      case 'السجل': { const l = store.data().oplog.slice(-10); await say(l.length ? '🧾 آخر العمليات:\n' + l.map((x) => `${fmt(x.t)} ${x.op}${x.detail ? ' ' + x.detail : ''}`).join('\n') : 'السجل فاضي'); return 'owner:log'; }
      case 'اعدادات': { const ch = store.chat(jid), s = ch.sec, on = (b) => (b ? '✅' : '⬜'); await say(`⚙️ إعدادات الشات ده:\nردود تلقائية ${on(ch.auto)} (${ch.rules.length} ردود)\nمنع روابط ${on(s.antilink)}  سبام ${on(s.antispam)}  فلود ${on(s.antiflood)}\nكلمات ممنوعة ${on(s.badwords)} (${ch.words.length})\nترحيب ${on(s.welcome || !ch.welcomeOff)}  وداع ${on(s.goodbye)}\nمنشن اللي ماعملوش ريأكت ${on(s.mention)}${s.mention ? ` (${ch.mentionMin || 10} د)` : ''}\nمكتومين: ${ch.muted.length}`); return 'owner:settings'; }
      case 'تفعيل': case 'تعطيل': {
        const on = name === 'تفعيل', ch = store.chat(jid), what = norm(digitsAr(arg));
        if (!what) { await usage(); return 'owner:usage'; }
        const mw = what.match(/^منشن(?:\s+(\d{1,3}))?$/);
        if (mw) { if (!isGroup) { await say('الميزة دي للجروبات بس 😄'); return 'owner:not-group'; } ch.sec.mention = on; if (on && mw[1]) ch.mentionMin = Math.min(120, Math.max(1, parseInt(mw[1], 10) || 10)); store.log('security-' + name, 'منشن'); store.touch(); await say(on ? `تمام ✅ هستنى ${ch.mentionMin || 10} دقايق بعد كل رسالة أو ملصق تبعته في الجروب ده، وأعمل منشن للي لسه ماعملوش ريأكت 📣` : 'اتقفل ⬜ مش هعمل منشن بعد رسايلك'); return 'owner:sec-mention'; }
        if (what === norm('حماية')) { if (!isGroup) { await say('الحماية للجروبات بس 😄'); return 'owner:not-group'; } ['antilink', 'antispam', 'antiflood', 'mod'].forEach((k) => (ch.sec[k] = on)); store.log('security-' + name, 'حماية'); await say(on ? '🛡 الحماية اشتغلت (روابط + سبام + فلود). لازم أكون أدمن عشان أنفذ.' : 'الحماية اتقفلت'); return 'owner:sec-all'; }
        if (what === 'تلقائي') { ch.auto = on; store.touch(); await say(on ? 'الردود التلقائية اشتغلت في الشات ده ✅' : 'الردود التلقائية اتقفلت'); return 'owner:auto'; }
        const k = SEC[what]; if (!k) { await usage(); return 'owner:usage'; }
        if (!isGroup) { await say('الميزة دي للجروبات بس 😄'); return 'owner:not-group'; }
        ch.sec[k] = on; if (k === 'welcome') ch.welcomeOff = !on; store.log('security-' + name, what); store.touch(); await say((on ? 'اشتغل ✅ ' : 'اتقفل ⬜ ') + what); return 'owner:sec-' + k;
      }
      case 'تلقائي': { const on = /^(تشغيل|شغل|on)$/i.test(arg), off = /^(ايقاف|إيقاف|وقف|off)$/i.test(arg); if (!on && !off) { await usage(); return 'owner:usage'; } store.chat(jid).auto = on; store.touch(); await say(on ? 'الردود التلقائية اشتغلت في الشات ده ✅' : 'الردود التلقائية اتقفلت'); return 'owner:auto'; }
      case 'كلمات': {
        const ch = store.chat(jid), [sub, ...rest] = arg.split(/\s+/), w = rest.join(' ').trim();
        if (sub === 'اضف' && w) { if (ch.words.length >= 100) { await say('وصلت الحد (100 كلمة)'); return 'owner:cap'; } if (!ch.words.includes(w)) ch.words.push(w); store.touch(); await say('اتضافت 🚫'); return 'owner:word-add'; }
        if (sub === 'حذف' && w) { ch.words = ch.words.filter((x) => x !== w); store.touch(); await say('اتشالت ✅'); return 'owner:word-del'; }
        if (sub === 'قائمة') { await say(ch.words.length ? '🚫 الكلمات الممنوعة:\n' + ch.words.join('\n') : 'مفيش كلمات ممنوعة'); return 'owner:word-list'; }
        await usage(); return 'owner:usage';
      }
      case 'ترحيب': case 'وداع': {
        const ch = store.chat(jid), k = name === 'ترحيب' ? 'welcomeText' : 'goodbyeText';
        if (!arg) { await say(ch[k] ? `النص الحالي:\n${ch[k]}` : 'مفيش نص متسجل. ' + c.usage); return 'owner:greet-show'; }
        ch[k] = arg.slice(0, 500); store.touch(); await say('اتسجل ✅ ' + (ch.sec[name === 'ترحيب' ? 'welcome' : 'goodbye'] ? '' : `(فعّله بـ .تفعيل ${name})`)); return 'owner:greet-set';
      }
      case 'تذكير': case 'جدولة': {
        const w = parseWhen(arg, ctx.now());
        if (!w || !w.rest) { await usage(); return 'owner:usage'; }
        const r = sched.add({ kind: name === 'تذكير' ? 'reminder' : 'sched', jid, at: w.at, text: w.rest });
        if (!r.ok) { await say(r.reason === 'cap' ? 'عندك 20 تنبيه منتظرين، امسح واحد بـ .تنبيهات الغاء' : 'الوقت قريب أوي، خليه بعد نص دقيقة على الأقل 😄'); return 'owner:sched-' + r.reason; }
        store.log(name === 'تذكير' ? 'reminder-add' : 'schedule-add'); await say(name === 'تذكير' ? `تمام ⏰ هفكّرك ${fmt(w.at)} (رقم ${r.r.id})` : `تمام 📨 هبعت الرسالة دي في الشات ده ${fmt(w.at)} (رقم ${r.r.id})`); return 'owner:sched-ok';
      }
      case 'تنبيهات': {
        const [sub, id] = arg.split(/\s+/);
        if (sub === 'الغاء' && id) { await say(sched.cancel(id) ? 'اتلغى ✅' : 'مفيش تنبيه بالرقم ده'); return 'owner:alert-cancel'; }
        const l = sched.list(); await say(l.length ? '🔔 المنتظر:\n' + l.map((r) => `${r.id}. ${fmt(r.at)} ${r.kind === 'sched' ? '📨' : '⏰'} ${r.text.slice(0, 40)}`).join('\n') : 'مفيش تنبيهات منتظرة'); return 'owner:alerts';
      }
      case 'مهام': {
        const t = store.data().tasks, [sub, ...rest] = arg.split(/\s+/), v = rest.join(' ').trim(), n = Number(digitsAr(v));
        if (sub === 'اضف' && v) { if (t.length >= 100) { await say('المهام كتير، امسح شوية'); return 'owner:cap'; } const id = store.id(); t.push({ id, text: v.slice(0, 200), done: false }); store.touch(); await say(`اتسجلت رقم ${id} ✅`); return 'owner:task-add'; }
        if (sub === 'قائمة' || !sub) { await say(t.length ? '📝 مهامك:\n' + t.map((x) => `${x.id}. ${x.done ? '✅' : '⬜'} ${x.text}`).join('\n') : 'مفيش مهام، ضيف بـ .مهام اضف نص'); return 'owner:task-list'; }
        const x = t.find((y) => y.id === n);
        if ((sub === 'تم' || sub === 'حذف') && x) { if (sub === 'تم') x.done = true; else t.splice(t.indexOf(x), 1); store.touch(); await say(sub === 'تم' ? 'برافو عليك 👏' : 'اتمسحت'); return 'owner:task-' + sub; }
        await usage(); return 'owner:usage';
      }
      case 'ردود': {
        const ch = store.chat(jid), [sub, ...rest] = arg.split(/\s+/), v = rest.join(' ').trim();
        if (sub === 'اضف') {
          const [k, ...r] = v.split('|'), reply = r.join('|').trim(), key = (k || '').trim();
          if (!key || !reply) { await usage(); return 'owner:usage'; }
          if (ch.rules.length >= 30) { await say('وصلت الحد (30 رد) في الشات ده'); return 'owner:cap'; }
          ch.rules.push({ id: store.id(), key: key.slice(0, 60), reply: reply.slice(0, 500) }); store.touch(); store.log('rule-add');
          await say(`اتسجل ✅ ${ch.auto ? '' : '(الردود التلقائية مقفولة في الشات ده، شغّلها بـ .تلقائي تشغيل)'}`); return 'owner:rule-add';
        }
        if (sub === 'قائمة' || !sub) { await say(ch.rules.length ? '💬 الردود:\n' + ch.rules.map((r) => `${r.id}. ${r.key} ← ${r.reply.slice(0, 40)}`).join('\n') : 'مفيش ردود. ' + c.usage); return 'owner:rule-list'; }
        if (sub === 'حذف') { const id = Number(digitsAr(v)), i = ch.rules.findIndex((r) => r.id === id); if (i < 0) { await say('مفيش رد بالرقم ده'); return 'owner:rule-none'; } ch.rules.splice(i, 1); store.touch(); await say('اتمسح ✅'); return 'owner:rule-del'; }
        await usage(); return 'owner:usage';
      }
      case 'ملصق': case 'صورة': case 'ضغط': {
        const sharp = ctx.sharp || require('sharp');
        const src = quotedMedia(msg, name === 'صورة' ? 'stickerMessage' : 'imageMessage');
        if (!src) { await say(name === 'صورة' ? 'رد على ملصق بـ .صورة 😄' : 'رد على صورة بـ .' + name + ' 😄'); return 'owner:media-none'; }
        const buf = await ctx.download(src); if (!buf || !buf.length) { await say('معرفتش أنزّل الملف 😕'); return 'owner:media-fail'; }
        if (name === 'ملصق') { const out = await sharp(buf).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 80 }).toBuffer(); await sock.sendMessage(jid, { sticker: out }, { quoted: msg }); return 'owner:sticker'; }
        if (name === 'صورة') { const out = await sharp(buf).png().toBuffer(); await sock.sendMessage(jid, { image: out, caption: BOT_MARK + 'اتفضل 😎' }, { quoted: msg }); return 'owner:to-image'; }
        const out = await sharp(buf).rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 60 }).toBuffer();
        await sock.sendMessage(jid, { image: out, caption: BOT_MARK + `اتصغّرت من ${Math.round(buf.length / 1024)} لـ ${Math.round(out.length / 1024)} KB 👌` }, { quoted: msg }); return 'owner:compress';
      }
      case 'تحذير': case 'كتم': {
        if (!isGroup) { await say('ده للجروبات بس 😄'); return 'owner:not-group'; }
        if (!(await gi.botIsAdmin(sock, jid))) { await say('مش أدمن في الجروب ده، واتساب مش هيسمحلي 😕'); return 'owner:not-admin'; }
        const ch = store.chat(jid); const reset = /^مسح\b/.test(arg); const t = targetsOf(msg, reset ? arg.replace(/^مسح\s*/, '') : arg);
        if (!t.length) { await say('مين فيهم؟ 🤔 رد على رسالته أو منشنه أو اكتب رقمه'); return 'owner:no-target'; }
        const who = t[0];
        if (gi.same({ id: who }, gi.me(sock)) || await gi.isAdmin(sock, jid, who)) { await say('لا لا، ده أدمن 😅 مش هنقدر نحذّره أو نكتمه'); return 'owner:protected'; }
        if (name === 'كتم') { const i = ch.muted.indexOf(who); if (i >= 0) { ch.muted.splice(i, 1); await say('رجّعتله صوته 🔊'); } else { ch.muted.push(who); await say('اتكتم 🤐 همسح أي رسالة منه لحد ما تفكّه'); } store.touch(); store.log('mute-toggle'); return 'owner:mute'; }
        if (reset) { delete ch.warns[who]; store.touch(); await say('صفّرت تحذيراته ✅'); return 'owner:warn-reset'; }
        const n = (ch.warns[who] = (ch.warns[who] || 0) + 1); store.touch(); store.log('warn');
        if (n >= MAX_WARNS) { try { await sock.groupParticipantsUpdate(jid, [who], 'remove'); delete ch.warns[who]; await say('وصل 3 تحذيرات واتطرد 🚪'); return 'owner:warn-kick'; } catch { await say('واتساب رفض الطرد 😕'); return 'owner:warn-kick-failed'; } }
        await say(`⚠️ تحذير ${n}/${MAX_WARNS}`, { mentions: [who] }); return 'owner:warn';
      }
    }
  } catch (e) {
    console.log('owner cmd error:', name, e && e.message);
    try { await say('حصلت مشكلة وماقدرتش أنفّذ 😕'); } catch {}
    return 'owner:error';
  }
  return 'ignored:not-owner-cmd';
}
module.exports = { handleOwner, targetsOf };
