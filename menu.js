// .menu = new sections menu (menunew.js; .شكل_القائمة قديم restores the old carousel). Owner menu (.menu / .منيو). Default mode 'text': numbered list, owner replies with the number (works everywhere).
// Optional MENU_MODE=native: tappable WhatsApp list (nativeFlow single_select). UNVERIFIED on personal accounts:
// WhatsApp may show nothing or "not supported", so it is off by default. Taps come back as interactiveResponseMessage.
const { textOf, BOT_MARK } = require('./handler');
const { sendCards, sendCarousel } = require('./menucard');

const { ready, REGISTRY } = require('./registry');
const NOARG = new Set(['بوت', 'اوامر', 'هزار', 'المطور', 'بروفايل', 'وقت', 'تاريخ', 'حالة', 'احصائيات', 'اعدادات', 'السجل', 'تنبيهات', 'قائمة', 'صلاحيات', 'العاب', 'طائر', 'سونيك', 'بيانو', 'دينو', 'اكس', 'سلوت', 'كويز', 'نسخة', 'تحدي', 'سؤال', 'نقاطي', 'متصدرين']);
const SECT = { ai: '🧠 الذكاء الاصطناعي', games: '🎮 الألعاب', basic: '⚡ الأساسية', group: '👥 الجروب (وإنت أدمن)', security: '🛡 الحماية', automation: '🤖 الأتمتة', media: '🖼 الميديا', system: '⚙️ النظام', control: '🛠 التحكم', install: '📦 التنصيب' };
const ORDER = ['games', 'basic', 'ai', 'group', 'security', 'automation', 'media', 'system', 'control', 'install'];
const items = () => {
  const out = [];
  ORDER.forEach((cat) => {
    ready().filter((c) => c.cat === cat && c.name !== 'menu').forEach((c, i) => {
      const it = { label: '.' + c.name + (c.desc ? '  ' + c.desc : '') };
      if (i === 0) it.sec = SECT[cat];
      if (NOARG.has(c.name)) it.cmd = '.' + c.name; else it.usage = 'اكتبها كده يا كبير 😄\n' + c.usage;
      out.push(it);
    });
  });
  return out;
};
const TTL = 2 * 60 * 1000;
const pending = new Map(); // chat jid -> expiry

const menuText = () => ['القايمة اهي يا زعيم 😎 رد برقم اللي عايزه:', ...items().map((it, i) => (it.sec ? `\n${it.sec}\n` : '') + `${i + 1}. ${it.label}`)].join('\n');

function buildNative() {
  return { viewOnceMessage: { message: {
    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
    interactiveMessage: {
      body: { text: 'اختار اللي عايزه 😎' }, footer: { text: 'المطور: 𝑱𝑶𝑶' },
      nativeFlowMessage: { buttons: [{ name: 'single_select', buttonParamsJson: JSON.stringify({
        title: 'القايمة', sections: items().reduce((a, it, i) => { if (it.sec) a.push({ title: it.sec, rows: [] }); a[a.length - 1].rows.push({ id: 'menu:' + i, title: it.label.slice(0, 24), description: '' }); return a; }, []),
      }) }] },
    },
  } } };
}
const tapOf = (m) => {
  const r = m?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson; if (!r) return null;
  try { const id = JSON.parse(r).id || ''; const mm = String(id).match(/^menu:(\d+)$/); return mm ? Number(mm[1]) : null; } catch { return null; }
};

// Returns { kind:'none' } | { kind:'shown' } | { kind:'run', text } | { kind:'usage' }
async function handleMenu(msg, { sock, store, mode = process.env.MENU_MODE || 'text', now = Date.now }) {
  if (!msg?.key?.fromMe || !msg.message) return { kind: 'none' };
  const jid = msg.key.remoteJid; if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return { kind: 'none' };
  const text = textOf(msg.message).trim();
  if (text.startsWith(BOT_MARK)) return { kind: 'none' };
  const say = (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg });
  const pick = (i) => {
    const it = items()[i]; if (!it) return { kind: 'none' };
    pending.delete(jid);
    if (it.usage) return { kind: 'usage', text: it.usage };
    return { kind: 'run', text: it.cmd };
  };
  const MN = require('./menunew');
  const dd = store && store.data ? store.data() : null;
  const sw = text.match(/^\.شكل_القائمة\s+(قديم|جديد)$/);
  if (sw) { if (!dd) return { kind: 'none' }; dd.menuNew = sw[1] === 'جديد'; store.touch(); await say(!dd.menuNew ? 'رجعت القايمة القديمة زي ما كانت ✅' : 'القايمة الجديدة اشتغلت ✅'); return { kind: 'shown' }; }
  const useNew = !!(dd && dd.menuNew);   // old menu is the default; .شكل_القائمة جديد opts in
  if (/^\.(قسم|اقسام|أقسام)(?:\s+(.*))?$/.test(text)) { await say(MN.sectionText((text.match(/^\.\S+\s+(.*)$/) || [])[1]).replace(BOT_MARK, '')); return { kind: 'shown' }; }
  { const ts = MN.tapSection(msg.message); if (ts !== null) { await say(MN.sectionText(ts).replace(BOT_MARK, '')); return { kind: 'shown' }; } }
  if (useNew && /^\.menu$/i.test(text)) { try { await MN.sendMain(sock, jid, msg, { name: msg.pushName }); } catch (e) { console.log('new menu failed:', e.message); pending.set(jid, now() + TTL); await say(menuText()); } return { kind: 'shown' }; }
  if (/^\.menu2$/i.test(text)) { try { await sendCards(sock, jid, msg); } catch (e) { await say(menuText()); } return { kind: 'shown' }; }
  if (/^\.menu$/i.test(text)) {   // swipeable carousel (default; MENU_CAROUSEL=off disables); falls back to image cards, then the numbered text list
    try {
      if (process.env.MENU_CAROUSEL !== 'off') { try { await sendCarousel(sock, jid, msg); return { kind: 'shown' }; } catch (e) { console.log('carousel failed, image cards:', e.message); } }
      await sendCards(sock, jid, msg); return { kind: 'shown' }; }
    catch (e) { console.log('menu cards failed:', e.message); pending.set(jid, now() + TTL); await say(menuText()); return { kind: 'shown' }; }
  }
  if (/^\.(منيو|المنيو)$/i.test(text)) {
    pending.set(jid, now() + TTL);
    if (mode === 'native') { try { await sock.relayMessage(jid, buildNative(), {}); return { kind: 'shown' }; } catch (e) { console.log('native menu failed:', e.message); } }
    await say(menuText()); return { kind: 'shown' };
  }
  const tap = tapOf(msg.message); if (tap !== null) return pick(tap);
  if (/^\d{1,2}$/.test(text) && (pending.get(jid) || 0) > now()) return pick(Number(text) - 1);
  return { kind: 'none' };
}
module.exports = { handleMenu, items, menuText, buildNative };
