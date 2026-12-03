// Owner-only admin commands (.تنصيب / .الغاء / .قائمة). Used ONLY on the main session, only for the owner's own
// messages. The original command set (commands.js / handler.js) is untouched.
const { textOf, BOT_MARK } = require('./handler');

// Egyptian numbers are often typed locally (010...): turn 0XXXXXXXXXX into 20XXXXXXXXXX. Anything else must be international.
function normalizeNumber(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^01\d{9}$/.test(d)) d = '20' + d.slice(1);
  return d;
}

function parseAdmin(text) {
  const t = String(text || '').trim();
  let m;
  if ((m = t.match(/^\.تنصيب(?:\s+(.+))?$/))) return { kind: 'install', arg: m[1] || '' };
  if ((m = t.match(/^\.الغاء(?:\s+(.+))?$/))) return { kind: 'remove', arg: m[1] || '' };
  if (/^\.قائمة$/.test(t)) return { kind: 'list' };
  return null;
}

const REASONS = {
  'bad-number': 'الرقم ده شكله غلط يا كبير 🤔 اكتبه كامل بكود الدولة، مثلًا: .تنصيب 201012345678',
  'own-number': 'ده رقمي أنا يا معلم 😄 أنا شغال أصلًا، مش محتاج نسخة مني 😂',
  exists: 'الرقم ده متركب عليه بوت قبل كده 😉 لو عايز تعيده اعمل .الغاء الأول',
  cap: 'الدنيا زحمة، وصلنا الحد الأقصى للنسخ 😅 امسح واحدة بـ .الغاء وبعدين زوّد',
  cooldown: 'على مهلك 😄 لسه طالب كود للرقم ده من أقل من 10 دقايق، استنى شوية',
  hourly: 'هديّ اللعب شوية 😅 طلبات كتير في ساعة، واتساب ممكن يزعل ويقيّد الرقم. جرّب بعد شوية',
  memory: 'الاستضافة المجانية قربت تتخنق 😵 امسح نسخة بـ .الغاء الأول',
  'spawn-failed': 'معرفتش أفتح الجلسة المرة دي 😕 جرّب تاني بعد شوية',
  'no-code': 'واتساب مرضيش يدّيني كود 😒 جرّب تاني بعد شوية',
  'not-found': 'مفيش نسخة على الرقم ده يا صاحبي 🤷‍♂️',
};

async function handleAdmin(msg, { manager, reply, isMain, ownNumber }) {
  if (!isMain || !msg?.key?.fromMe || !msg.message) return 'ignored:not-admin';
  const text = textOf(msg.message);
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const cmd = parseAdmin(text);
  if (!cmd) return 'ignored:not-admin';
  if (cmd.kind === 'list') {
    const l = manager.list();
    await reply(l.length ? 'النسخ:\n' + l.map((f) => `${f.masked} ${f.linked ? '✅ مربوط' : '⏳ مستني الكود'}`).join('\n') : 'لسه مفيش نسخ متركبة يا زعيم، ابدأ بـ .تنصيب 😎');
    return 'admin:list';
  }
  const number = normalizeNumber(cmd.arg);
  if (cmd.kind === 'remove') {
    const r = await manager.remove(number);
    await reply(r.ok ? `تمام يا كبير 🗑 النسخة ${manager.mask(number)} اتمسحت وجلستها اتشالت خالص.` : REASONS[r.reason]);
    return 'admin:remove:' + (r.ok ? 'ok' : r.reason);
  }
  const r = await manager.install(number);
  if (!r.ok) { await reply(REASONS[r.reason]); return 'admin:install:' + r.reason; }
  const ownInstall = ownNumber && number === ownNumber;
  await reply([
    `الكود جه يا معلم 🔑 للرقم ${manager.mask(number)} (صالح حوالي دقيقتين):`,
    r.code,
    ownInstall
      ? 'افتح واتساب بتاعك إنت > الأجهزة المرتبطة > ربط برقم الهاتف وادخل الكود بسرعة قبل ما يخلص ⏳ وهتلاقيني شغال من رقمك بكل الصلاحيات 😎'
      : 'ابعته إنت لصاحبك، وهو يفتح واتساب > الأجهزة المرتبطة > ربط برقم الهاتف ويدخل الكود بسرعة قبل ما يخلص ⏳',
  ].join('\n'));
  return 'admin:install:ok';
}
module.exports = { handleAdmin, parseAdmin, normalizeNumber };
