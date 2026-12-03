// Group security. check() is pure (testable); enforce() acts only when the bot is admin. Owner and group admins are exempt.
const { norm } = require('./registry');
const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|\b[a-z0-9-]+\.(com|net|org|io|me|gg|ly|xyz|app|info|co|tv)\b)/i;
const MAX_WARNS = 3;
const state = new Map(); // `${group}|${sender}` -> {times:[], last:'', lastN:0}
function check({ text, group, sender, cfg, now = Date.now() }) {
  const s = cfg.sec, t = String(text || '');
  const k = group + '|' + sender; const st = state.get(k) || { times: [], last: '', lastN: 0 };
  st.times = st.times.filter((x) => now - x < 8000); st.times.push(now);
  if (norm(t) && norm(t) === st.last && now - (st.lastAt || 0) < 30000) st.lastN++; else st.lastN = 1;
  st.last = norm(t); st.lastAt = now; state.set(k, st); if (state.size > 3000) state.clear();
  if (s.antilink && LINK_RE.test(t)) return { type: 'link', why: 'ممنوع اللينكات هنا' };
  if (s.badwords && cfg.words.length) { const n = norm(t); if (cfg.words.some((w) => w && n.includes(norm(w)))) return { type: 'badword', why: 'ألفاظ ممنوعة' }; }
  if (s.antiflood && st.times.length >= 7) return { type: 'flood', why: 'رسايل ورا بعض بسرعة', kickAt: 2 };
  if (s.antispam && st.lastN >= 4) return { type: 'spam', why: 'تكرار نفس الرسالة', kickAt: 2 };
  return null;
}
async function enforce(sock, { msg, violation, cfg, store, isBotAdmin, mention }) {
  const gid = msg.key.remoteJid, who = msg.key.participant || msg.key.participantAlt;
  if (!isBotAdmin) return 'sec:not-admin';
  try { await sock.sendMessage(gid, { delete: msg.key }); } catch (e) { /* maybe already gone */ }
  const n = (cfg.warns[who] = (cfg.warns[who] || 0) + 1); store.touch();
  if (n >= Math.min(MAX_WARNS, violation.kickAt || MAX_WARNS)) {
    try { await sock.groupParticipantsUpdate(gid, [who], 'remove'); } catch (e) { return 'sec:remove-failed'; }
    delete cfg.warns[who]; store.log('security-kick', violation.type);
    await sock.sendMessage(gid, { text: `🚪 ${mention} طلع برا بعد 3 تحذيرات (${violation.why})`, mentions: [who] });
    return 'sec:removed';
  }
  store.log('security-warn', violation.type);
  await sock.sendMessage(gid, { text: `⚠️ ${mention} تحذير ${n}/${MAX_WARNS}: ${violation.why}`, mentions: [who] });
  return 'sec:warned';
}
module.exports = { check, enforce, MAX_WARNS, LINK_RE };
