// New main menu (.menu / .منيو): banner image card with bot info + numbered sections, and a tappable "الأقسام" list button.
// Sections are JOO BOT's own (from the registry). The image card is a normal photo, so the menu always works; the list button is an
// extra unofficial native-flow message, sent best-effort (if it doesn't render, the numbered text + .قسم <رقم> still work).
// Switch back to the old menu exactly as it was: .شكل_القائمة قديم   (and .شكل_القائمة جديد to return). Stored in store.data().menuOld.
const { BOT_MARK } = require('./handler');
const { ready } = require('./registry');
const { banner, runtime } = require('./menucard');

const SECTIONS = [
  { k: 'games', t: '🎮 الألعاب' }, { k: 'basic', t: '⚡ الأساسية' }, { k: 'ai', t: '🧠 الذكاء الاصطناعي' }, { k: 'group', t: '👥 الجروب' },
  { k: 'security', t: '🛡 الحماية' }, { k: 'automation', t: '🤖 الأتمتة' }, { k: 'media', t: '🖼 الميديا' }, { k: 'system', t: '⚙️ النظام' },
  { k: 'control', t: '🔑 التحكم' }, { k: 'install', t: '📲 التنصيب' },
];
const LINE = '────────────────────';
const cmdsOf = (k) => ready().filter((c) => c.cat === k && c.name !== 'menu');
const sections = () => SECTIONS.map((s) => ({ ...s, cmds: cmdsOf(s.k) })).filter((s) => s.cmds.length);
const dateAr = () => { try { return new Date().toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };

function mainCaption(name) {
  const S = sections(), total = S.reduce((a, s) => a + s.cmds.length, 0);
  return BOT_MARK + [
    '*𝑱𝑶𝑶 𝑩𝑶𝑻*', '', LINE,
    `│ HELLO : ${name || 'صاحبي'}`, `│ RUNTIME : ${runtime(process.uptime())}`, `│ DATE : ${dateAr()}`, `│ COMMANDS : ${total}`, LINE, '',
    '📂 *الأقسام*', ...S.map((s, i) => `${i + 1}. ${s.t}  (${s.cmds.length})`), '',
    'اضغط زر *الأقسام* أو اكتب  .قسم 1  (أو  .قسم العاب)',
  ].join('\n');
}
function sectionText(arg) {
  const S = sections(), a = String(arg || '').trim().replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);
  if (!a) return BOT_MARK + '📂 الأقسام:\n' + S.map((s, i) => `${i + 1}. ${s.t}`).join('\n') + '\n\nاكتب  .قسم رقم  (مثلًا .قسم 1)';
  const n = /^\d{1,2}$/.test(a) ? S[Number(a) - 1] : S.find((s) => s.t.includes(a) || s.k === a.toLowerCase() || (a === 'العاب' && s.k === 'games'));
  if (!n) return BOT_MARK + 'مفيش قسم بالاسم ده 😄 اكتب .قسم عشان تشوف الأقسام';
  return BOT_MARK + `${n.t}\n${LINE}\n` + n.cmds.map((c) => '│ .' + c.name + (c.desc ? '  ' + c.desc : '')).join('\n') + `\n${LINE}\n𝑱𝑶𝑶 𝑩𝑶𝑻`;
}
const buttonContent = () => ({ viewOnceMessage: { message: {
  messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
  interactiveMessage: {
    body: { text: BOT_MARK + 'اختار قسم 👇' }, footer: { text: '𝑱𝑶𝑶 𝑩𝑶𝑻' },
    nativeFlowMessage: { buttons: [{ name: 'single_select', buttonParamsJson: JSON.stringify({
      title: 'الأقسام', sections: [{ title: 'الأقسام', rows: sections().map((s, i) => ({ id: 'sec:' + (i + 1), title: s.t.slice(0, 24), description: s.cmds.length + ' أمر' })) }],
    }) }] },
  },
} } });
async function sendMain(sock, jid, quoted, { name } = {}) {
  let img = null; try { img = await banner(); } catch (e) { console.log('menu banner failed:', e.message); }
  if (img) await sock.sendMessage(jid, { image: img, caption: mainCaption(name) }, { quoted });
  else await sock.sendMessage(jid, { text: mainCaption(name) }, { quoted });
  if (process.env.MENU_BUTTON !== 'off') { try { await sock.relayMessage(jid, buttonContent(), {}); } catch (e) { console.log('menu button failed:', e.message); } }
}
const tapSection = (m) => {
  const r = m?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson; if (!r) return null;
  try { const mm = String(JSON.parse(r).id || '').match(/^sec:(\d+)$/); return mm ? mm[1] : null; } catch { return null; }
};
module.exports = { sendMain, sectionText, mainCaption, sections, tapSection, buttonContent };
