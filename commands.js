// Pure command logic (no network), so it can be tested without WhatsApp.
const SIGNATURE = 'المطور: 𝑱𝑶𝑶';

const JOKES = [
  'واحد راح للدكتور قاله صوتك تعبان، قاله لا ده صوت الدكتور اللي قبلك 😂',
  'مرة واحد غبي اشترى ساعة تقول الوقت، فضل يسألها كل شوية: صح؟ 😂',
  'قالوا للكسلان: الشغل عبادة. قال: خلاص هعبد من البيت 😴',
  'واحد بخيل عزم صاحبه على الغدا، قاله بس هات الأكل معاك 😂',
  'الواي فاي ضعيف عندي لدرجة إني بستنى الضحكة توصل بعد الإفيه 😅',
];
const GREETS = [
  'أيوه يا صاحبي 😂 مين مزعلك النهارده؟',
  'إيه يا زعيم! صاحي ولا لسه بتحلم؟ 😂 قول عايز إيه',
  'نعم يا كبير، تحت أمرك 😎',
];
const FALLBACK = [
  'مش فاهم بس هضحك معاك 😂 جرّب .اوامر',
  'بتقول إيه يا عم 😂 اكتب .اوامر وأنا أظبطك',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const HELP = (() => {
  const { ready } = require('./registry');
  const T = [['games', '🎮 الألعاب (للكل):'], ['basic', '⚡ الأساسية:'], ['group', '👥 الجروب (وإنت أدمن):'], ['security', '🛡 الحماية:'], ['automation', '🤖 الأتمتة:'], ['media', '🖼 الميديا:'], ['system', '⚙️ النظام:'], ['control', '🛠 التحكم:'], ['install', '📦 التنصيب:']];
  const out = ['الأوامر يا باشا 😎'];
  for (const [cat, title] of T) { const l = ready().filter((c) => c.cat === cat).map((c) => '.' + c.name); if (l.length) out.push('', title, l.join(' ')); }
  return out.join('\n');
})();

// Returns { kind, text } or null if the text is not a command.
function parse(text) {
  const t = (text || '').trim();
  if (!t.startsWith('.')) return null;
  const [cmdRaw, ...rest] = t.slice(1).split(/\s+/);
  const cmd = cmdRaw.replace(/[\u064B-\u0652]/g, '');
  const arg = rest.join(' ').trim();
  switch (cmd) {
    case 'بوت': return { kind: 'text', text: pick(GREETS) };
    case 'اوامر': case 'أوامر': return { kind: 'text', text: HELP };
    case 'هزار': return { kind: 'text', text: pick(JOKES) };
    case 'المطور': return { kind: 'text', text: `كبيرنا 𝑱𝑶𝑶، وأنا واخد الشيفت عنه 😂\n${SIGNATURE}` };
    case 'اختار': {
      const opts = arg.split(/\s+(?:ولا|او|أو)\s+/).map((s) => s.trim()).filter(Boolean);
      if (opts.length < 2) return { kind: 'text', text: 'اكتب كده: .اختار شاي ولا قهوة 😄' };
      return { kind: 'text', text: `${pick(opts)} يا معلم، دي مفيهاش نقاش 😎` };
    }
    case 'بروفايل': return { kind: 'profile' };
    case 'عرض': return { kind: 'view' };
    default: return null; // ignore unknown dot-text, don't spam chats
  }
}
module.exports = { parse, SIGNATURE, FALLBACK, pick };
