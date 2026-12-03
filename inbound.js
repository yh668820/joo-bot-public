// Main session, messages from OTHER people: mute / security (groups), keyword auto-replies (opt-in per chat), welcome/goodbye.
const { textOf, BOT_MARK } = require('./handler');
const { norm } = require('./registry');
const security = require('./security');
const gi = require('./groupinfo');
const { handleModInbound } = require('./moderation');

const lastFired = new Map(); // `${chat}|${ruleId}` -> ts
async function handleInbound(msg, { sock, store, now = Date.now, notify }) {
  if (!msg?.message || msg.key?.fromMe) return 'ignored:own';
  const jid = msg.key.remoteJid || '';
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return 'ignored:jid';
  const text = textOf(msg.message); if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const ch = store.chat(jid), isGroup = jid.endsWith('@g.us');
  if (isGroup) {
    const who = msg.key.participant || msg.key.participantAlt || '';
    if (ch.muted.length && ch.muted.some((m) => gi.same({ id: who }, [m]))) {
      if (await gi.botIsAdmin(sock, jid)) { try { await sock.sendMessage(jid, { delete: msg.key }); } catch {} return 'sec:muted-delete'; }
    }
    { const mr = await handleModInbound(msg, { sock, store, notify, now }).catch((e) => { console.log('mod error:', e.message); return null; }); if (mr) return mr; }
    const s = ch.sec;
    if (s.antilink || s.antispam || s.antiflood || s.badwords) {
      if (!(await gi.isAdmin(sock, jid, who))) {
        const v = security.check({ text, group: jid, sender: who, cfg: ch, now: now() });
        if (v) return security.enforce(sock, { msg, violation: v, cfg: ch, store, isBotAdmin: await gi.botIsAdmin(sock, jid), mention: '@' + gi.digits(who) });
      }
    }
  }
  if (ch.auto && ch.rules.length && text) {
    const n = norm(text);
    for (const r of ch.rules) {
      if (!n.includes(norm(r.key))) continue;
      const k = jid + '|' + r.id; if (now() - (lastFired.get(k) || 0) < 30000) continue;
      lastFired.set(k, now()); if (lastFired.size > 2000) lastFired.clear();
      await sock.sendMessage(jid, { text: BOT_MARK + r.reply }, { quoted: msg }); return 'rule:' + r.id;
    }
  }
  return 'ignored:inbound';
}
// group-participants.update: {id, participants, action}; participants may be strings or objects
const DEFAULT_WELCOME = '*نورت الجروب يا {name} 🌹*\n\n> *هنا بنعمل ستيكرات صوتية*\n\n𝑱𝑶𝑶 𝑩𝑶𝑻';
async function handleParticipants(ev, { sock, store }) {
  const ch = store.chat(ev.id); const add = ev.action === 'add', rem = ev.action === 'remove' || ev.action === 'leave';
  // Built-in default welcome: on for every group unless the owner turned it off (.تعطيل ترحيب); a custom .ترحيب text overrides it.
  const welcomeOn = !!ch.sec.welcome || !ch.welcomeOff;
  const welcomeTxt = ch.welcomeText || DEFAULT_WELCOME;
  if (!((add && welcomeOn) || (rem && ch.sec.goodbye && ch.goodbyeText))) return 'ignored:participants';
  const selfNum = gi.digits(String((sock.user && sock.user.id) || ''));
  const ids = (ev.participants || []).map((p) => (typeof p === 'string' ? p : p.id || p.phoneNumber)).filter(Boolean).filter((x) => !selfNum || gi.digits(x) !== selfNum).slice(0, 5);
  if (!ids.length) return 'ignored:participants';
  let subject = ''; try { subject = (await gi.meta(sock, ev.id)).subject || ''; } catch {}
  for (const id of ids) {
    const txt = (add ? welcomeTxt : ch.goodbyeText).replace(/\{name\}/g, '@' + gi.digits(id)).replace(/\{group\}/g, subject);
    await sock.sendMessage(ev.id, { text: BOT_MARK + txt, mentions: [id] });
  }
  return add ? 'welcome' : 'goodbye';
}
module.exports = { handleInbound, handleParticipants };
