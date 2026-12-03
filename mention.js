// "مين ماعملش ريأكت": after the owner posts a message or sticker in a group where the toggle
// (.تفعيل منشن [دقايق]) is on, the bot waits ch.mentionMin minutes (default 10), then sends ONE
// message @mentioning the members who did not react to it. .منشن (sent as a reply to one of his
// messages/stickers) runs the same check instantly. Reactions are tracked in memory since boot;
// a removed reaction (empty text) takes the member back off the reacted set.
const gi = require('./groupinfo');
const { norm } = require('./registry');
const { BOT_MARK, textOf } = require('./handler');

const DEFAULT_MIN = 10, MAX_TAGS = 40, RMAX = 5000;
const reacted = new Map();   // `${gid}:${targetMsgId}` -> Set(digits) of members who reacted
const pending = new Map();   // gid -> { msgId, timer }  (one pending auto-mention per group: latest message wins)

// Reactor identity is the OUTER key participant; reactionMessage.key points at the TARGET message.
function trackReaction(msg) {
  const r = msg?.message?.reactionMessage; if (!r?.key?.id) return;
  const gid = r.key.remoteJid || msg.key?.remoteJid || ''; if (!gid.endsWith('@g.us')) return;
  const k = gid + ':' + r.key.id;
  let s = reacted.get(k);
  if (!s) { s = new Set(); reacted.set(k, s); if (reacted.size > RMAX) reacted.delete(reacted.keys().next().value); }
  [msg.key?.participant, msg.key?.participantAlt].map(gi.digits).filter(Boolean)
    .forEach((d) => { if (r.text) s.add(d); else s.delete(d); });
}

async function missing(sock, gid, msgId, skip) {
  const meta = await gi.meta(sock, gid), me = gi.me(sock), s = reacted.get(gid + ':' + msgId) || new Set();
  return meta.participants.filter((p) => !gi.same(p, me)).filter((p) => {
    const ids = [p.id, p.phoneNumber, p.lid].map(gi.digits).filter(Boolean);
    return ids.length && !ids.some((d) => skip.has(d) || s.has(d));
  });
}

const skipSet = (store, ownerDigits) => new Set([ownerDigits, ...(store.data().owners || [])].map(gi.digits).filter(Boolean));

async function postMention(sock, gid, msgId, skip, quoted) {
  const list = (await missing(sock, gid, msgId, skip)).slice(0, MAX_TAGS);
  if (!list.length) return 0;
  await sock.sendMessage(gid, {
    text: BOT_MARK + '📣 اللي لسه ماعملوش ريأكت:\n' + list.map((p) => '@' + gi.digits(p.phoneNumber || p.id)).join(' '),
    mentions: list.map((p) => p.id),
  }, quoted ? { quoted } : undefined);
  return list.length;
}

// Called for the owner's own group messages (main session rewrite or owner-on-copy). delayMs is test-only.
function watch(sock, store, msg, ownerDigits, delayMs) {
  const gid = msg.key?.remoteJid || ''; if (!gid.endsWith('@g.us') || !msg.message || !msg.key?.id) return;
  if (msg.message.reactionMessage || msg.message.protocolMessage) return;
  const t = textOf(msg.message).trim(); if (t.startsWith('.') || t.startsWith(BOT_MARK)) return;   // commands and bot output don't count
  const ch = store.chat(gid); if (!ch.sec.mention) return;
  const old = pending.get(gid); if (old) clearTimeout(old.timer);
  const min = Math.min(120, Math.max(1, ch.mentionMin || DEFAULT_MIN));
  const msgId = msg.key.id;
  const timer = setTimeout(async () => {
    pending.delete(gid);
    try {
      if (!store.chat(gid).sec.mention) return;
      await postMention(sock, gid, msgId, skipSet(store, ownerDigits));
    } catch (e) { console.log('mention error:', e.message); }
  }, delayMs != null ? delayMs : min * 60000);
  if (timer.unref) timer.unref();
  pending.set(gid, { msgId, timer });
}

// .منشن as a reply to one of his messages: mention the non-reactors right now (works with the toggle off too).
async function handleMentionCmd(msg, { sock, store, ownerDigits }) {
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-mention';
  const t = String(msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
  if (t.startsWith(BOT_MARK) || !t.startsWith('.') || norm(t) !== 'منشن') return 'ignored:not-mention';
  const gid = msg.key.remoteJid || '', say = (x) => sock.sendMessage(gid, { text: BOT_MARK + x }, { quoted: msg });
  if (!gid.endsWith('@g.us')) { await say('الأمر ده جوه الجروبات بس 😄'); return 'mention:not-group'; }
  const msgId = msg.message.extendedTextMessage?.contextInfo?.stanzaId;
  if (!msgId) { await say('رد على الرسالة أو الملصق اللي عايز تشوف مين ماعملش عليه ريأكت 😉'); return 'mention:usage'; }
  try {
    const n = await postMention(sock, gid, msgId, skipSet(store, ownerDigits), msg);
    if (!n) await say('كل الناس عملت ريأكت 👏 مفيش حد ناقص');
    return 'mention:posted';
  } catch (e) { await say('معرفتش أجيب أعضاء الجروب دلوقتي 😕'); return 'mention:error'; }
}

module.exports = { trackReaction, watch, handleMentionCmd, missing };
