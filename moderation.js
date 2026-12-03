// Group moderation (main session, groups only). Rules approved by the owner on 2026-12-02:
//  1 profanity: warn, kick on 2nd | 2 insulting religion/parents: kick at once | 3 ad/group links: warn, kick on 3rd (security.js)
//  4 spam/flood: warn, kick on repeat (security.js) | 5 sexual content: kick at once (text/captions only, images cannot be scanned)
//  6 mass-mention or threats: warn, kick on 2nd | 7 any 3 warnings: kick | reaction with the middle-finger emoji: kick at once.
// Owners (his own messages arrive as fromMe) and group admins are never touched. Kicks need the bot to be admin.
// Lurkers: members with no message or reaction for 7 days get ONE @mention warning with a 48h grace. Warn-only unless sec.lurkkick is on.
const { norm } = require('./registry');
const gi = require('./groupinfo');
const { BOT_MARK } = require('./handler');

const PROFANE = ['كسمك', 'كس امك', 'كسم', 'متناك', 'منيوك', 'شرموط', 'شرموطه', 'عرص', 'معرص', 'خول', 'ابن الكلب', 'ولاد الكلب', 'ابن الوسخه', 'احا', 'يلعن ابوك', 'ينعل ابوك', 'زبي', 'طيزك', 'يا كلب', 'يا حمار', 'يا ابن'];
const SERIOUS = ['يلعن دين', 'ينعل دين', 'كسم الدين', 'كسم دين', 'دين امك', 'دين ابوك', 'سب الدين', 'كس امك', 'كسمك', 'كس اختك', 'امك شرموطه', 'ابن شرموطه', 'ابن المتناكه', 'يلعن ربك', 'يلعن الله', 'يلعن النبي'];
const SEXUAL = ['سكس', 'سيكس', 'بورن', 'porn', 'xxx', 'nudes', 'نودز', 'sex', 'عريانه', 'صور عاريه'];
const THREAT = ['هقتلك', 'هدبحك', 'هموتك', 'هخلص عليك', 'هكسر دماغك', 'هولعك', 'هحرقك'];
const MENTION_LIMIT = 8;
const PROFANE_SOFT = new Set(['يا كلب', 'يا حمار', 'يا ابن']);   // only count when directed (2+ words) - kept short on purpose
const FINGER_RE = /\uD83D\uDD95/;                              // 🖕 with any skin tone (the tone is a separate code point after it)
const LURK_DAYS = 7, GRACE_MS = 48 * 3600 * 1000, DAY = 24 * 3600 * 1000;

const pad = (s) => ' ' + norm(s).replace(/[^\u0600-\u06FFa-z0-9]+/gi, ' ').trim() + ' ';
const hit = (n, list) => list.find((w) => n.includes(' ' + norm(w) + ' '));
function classifyText(text, mentions = 0) {
  const n = pad(text);
  if (hit(n, SERIOUS)) return { type: 'insult-serious', why: 'سب الدين أو الأهالي', kickAt: 1 };
  if (hit(n, SEXUAL)) return { type: 'sexual', why: 'محتوى جنسي', kickAt: 1 };
  if (hit(n, THREAT)) return { type: 'threat', why: 'تهديد لأعضاء', kickAt: 2 };
  if (mentions >= MENTION_LIMIT) return { type: 'mass-mention', why: 'منشن جماعي مزعج', kickAt: 2 };
  const p = hit(n, PROFANE.filter((w) => !PROFANE_SOFT.has(w)));
  if (p) return { type: 'profanity', why: 'شتيمة', kickAt: 2 };
  return null;
}
const classifyReaction = (emoji) => (FINGER_RE.test(String(emoji || '')) ? { type: 'bad-emoji', why: 'إيموجي مسيء', kickAt: 1, noDelete: true } : null);

// ---------- activity tracking (members' own messages/reactions since tracking started; no content is stored) ----------
function track(ch, ids, now) {
  if (!ch.trackSince) ch.trackSince = now; if (!ch.act) ch.act = {};
  ids.map(gi.digits).filter(Boolean).forEach((d) => { ch.act[d] = now; });
  const keys = Object.keys(ch.act); if (keys.length > 3000) keys.slice(0, 500).forEach((k) => delete ch.act[k]);
}
const idsOf = (p) => [p.id, p.phoneNumber, p.lid].map(gi.digits).filter(Boolean);
function silentMembers(ch, meta, sock, now, days = LURK_DAYS) {
  const since = ch.trackSince || now, act = ch.act || {}, me = gi.me(sock);
  return meta.participants.filter((p) => !p.admin && !gi.same(p, me)).filter((p) => {
    const last = Math.max(since, ...idsOf(p).map((d) => act[d] || 0));
    return now - last >= days * DAY;
  });
}

// ---------- enforcement ----------
const noAdminNote = new Map();
async function punish(sock, { msg, gid, who, violation, ch, store, notify, now }) {
  const isBotAdmin = await gi.botIsAdmin(sock, gid);
  const tag = '@' + gi.digits(who);
  if (!isBotAdmin) {
    if (now - (noAdminNote.get(gid) || 0) > 6 * 3600 * 1000) { noAdminNote.set(gid, now); await sock.sendMessage(gid, { text: BOT_MARK + 'شايف مخالفات بس مش أدمن في الجروب فمش هقدر أطرد حد 😕 خليني أدمن وأشتغل.' }); }
    return 'mod:not-admin';
  }
  if (!violation.noDelete && msg) { try { await sock.sendMessage(gid, { delete: msg.key }); } catch {} }
  ch.warns = ch.warns || {};
  const n = (ch.warns[who] = (ch.warns[who] || 0) + 1);
  const kick = n >= Math.min(3, violation.kickAt || 3);
  store.touch();
  if (!kick) { store.log('mod-warn', violation.type); await sock.sendMessage(gid, { text: `⚠️ ${tag} تحذير ${n}/3: ${violation.why}`, mentions: [who] }); return 'mod:warned'; }
  try { await sock.groupParticipantsUpdate(gid, [who], 'remove'); } catch (e) { return 'mod:remove-failed'; }
  delete ch.warns[who]; store.log('mod-kick', violation.type);
  await sock.sendMessage(gid, { text: `🚪 ${tag} اتطرد (${violation.why})`, mentions: [who] });
  if (notify) { let subj = ''; try { subj = (await gi.meta(sock, gid)).subject || ''; } catch {} notify(`🚪 طردت ${gi.digits(who)} من "${subj}" بسبب: ${violation.why}`); }
  return 'mod:kicked';
}

// Called from inbound.js for other people's group messages and reactions. Returns a result string or null.
async function handleModInbound(msg, { sock, store, notify, now = Date.now }) {
  const gid = msg.key?.remoteJid || ''; if (!gid.endsWith('@g.us') || !msg.message) return null;
  const ch = store.chat(gid); if (!(ch.sec.mod || ch.sec.lurk)) return null;
  const who = msg.key.participant || msg.key.participantAlt || ''; if (!who) return null;
  const alt = msg.key.participantAlt || '';
  const react = msg.message.reactionMessage;
  track(ch, [who, alt], now()); store.touch();
  if (!ch.sec.mod) return null;
  if (await gi.isAdmin(sock, gid, who)) return null;
  let v = null;
  if (react) v = classifyReaction(react.text);
  else {
    const m = msg.message, ext = m.extendedTextMessage, cap = m.imageMessage?.caption || m.videoMessage?.caption || '';
    const text = m.conversation || ext?.text || cap || '';
    const ctx = ext?.contextInfo || m.imageMessage?.contextInfo || m.videoMessage?.contextInfo || {};
    v = classifyText(text, (ctx.mentionedJid || []).length);
  }
  if (!v) return null;
  return punish(sock, { msg: react ? null : msg, gid, who, violation: v, ch, store, notify, now: now() });
}

// ---------- lurkers ----------
async function postLurkWarning(sock, gid, list, ch, now) {
  const fresh = list.filter((p) => !(ch.lurk.warnedAt || {})[idsOf(p)[0]]).slice(0, 30);
  if (!fresh.length) return 0;
  const ids = fresh.map((p) => p.id);
  await sock.sendMessage(gid, { text: BOT_MARK + `📢 يا جماعة ${fresh.map((p) => '@' + gi.digits(p.id)).join(' ')}\nبقالكم ${LURK_DAYS} أيام ساكتين خالص 😄 اتفاعلوا ولو برسالة أو ريأكشن خلال 48 ساعة، وإلا ممكن تتطردوا.`, mentions: ids });
  ch.lurk.warnedAt = ch.lurk.warnedAt || {}; fresh.forEach((p) => { ch.lurk.warnedAt[idsOf(p)[0]] = now; });
  return fresh.length;
}
async function lurkTick(sock, store, notify, now = Date.now()) {
  const chats = store.data().chats;
  for (const gid of Object.keys(chats)) {
    const ch = chats[gid]; if (!gid.endsWith('@g.us') || !ch.sec || !ch.sec.lurk) continue;
    try {
      ch.lurk = ch.lurk || { approved: false, warnedAt: {} };
      if (now - (ch.lurk.lastRun || 0) < DAY - 3600e3) continue;
      const meta = await gi.meta(sock, gid, () => now), list = silentMembers(ch, meta, sock, now);
      // anyone who spoke again is cleared
      Object.keys(ch.lurk.warnedAt || {}).forEach((k) => { if (!list.some((p) => idsOf(p)[0] === k)) delete ch.lurk.warnedAt[k]; });
      if (!list.length) { store.touch(); continue; }
      ch.lurk.lastRun = now;
      if (!ch.lurk.approved) { if (notify) notify(`👀 مراجعة الصامتين في "${meta.subject || gid}": ${list.length} عضو ساكتين ${LURK_DAYS} أيام.\nابعت .الصامتين جوه الجروب تشوف الأسماء، و .اعتماد_الصامتين عشان أبدأ أنبههم تلقائي.`); store.touch(); continue; }
      const n = await postLurkWarning(sock, gid, list, ch, now);
      const overdue = list.filter((p) => { const t = (ch.lurk.warnedAt || {})[idsOf(p)[0]]; return t && now - t >= GRACE_MS; });
      if (overdue.length && ch.sec.lurkkick && await gi.botIsAdmin(sock, gid)) {
        for (const p of overdue) { try { await sock.groupParticipantsUpdate(gid, [p.id], 'remove'); store.log('lurk-kick', gi.digits(p.id)); } catch {} }
        if (notify) notify(`🚪 طردت ${overdue.length} ساكتين من "${meta.subject || gid}"`);
      } else if (overdue.length && notify) notify(`⏳ ${overdue.length} عضو لسه ساكتين بعد مهلة الـ48 ساعة في "${meta.subject || gid}" (التنبيه بس، مفيش طرد). عايزني أطردهم؟ ابعت .طرد_الصامتين في الجروب.`);
      if (n) store.log('lurk-warn', String(n)); store.touch();
    } catch (e) { console.log('lurk error:', e.message); }
  }
}

// ---------- owner commands (his own messages, in a group) ----------
const CMD = new Map([['الصامتين', 'list'], ['نبه_الصامتين', 'warn'], ['اعتماد_الصامتين', 'approve'], ['طرد_الصامتين', 'kick']]);
async function handleModCmd(msg, { sock, store, now = Date.now }) {
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-mod';
  const t = String(msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
  if (t.startsWith(BOT_MARK)) return 'ignored:own-output';
  const m = t.match(/^\.(\S+)(?:\s+(\S+))?$/); const c = m && CMD.get(norm(m[1]).replace(/\s/g, '')); if (!c) return 'ignored:not-mod';
  const gid = msg.key.remoteJid || '', say = (x) => sock.sendMessage(gid, { text: BOT_MARK + x }, { quoted: msg });
  if (!gid.endsWith('@g.us')) { await say('الأمر ده جوه الجروبات بس 😄'); return 'mod:not-group'; }
  const ch = store.chat(gid); ch.lurk = ch.lurk || { approved: false, warnedAt: {} };
  if (!ch.sec.lurk) { ch.sec.lurk = true; if (!ch.trackSince) ch.trackSince = now(); store.touch(); }
  const meta = await gi.meta(sock, gid, now), list = silentMembers(ch, meta, sock, now());
  if (c === 'list') {
    const days = Math.max(0, Math.floor((now() - (ch.trackSince || now())) / DAY));
    await say(list.length ? `🤫 الصامتين (${list.length}) بقالهم ${LURK_DAYS} أيام من غير رسالة ولا ريأكشن:\n` + list.slice(0, 40).map((p) => '@' + gi.digits(p.id)).join(' ') + `\n(بعد ما بدأت أراقب من ${days} يوم)` : `مفيش حد ساكت ${LURK_DAYS} أيام لسه 👌 (بدأت أراقب من ${days} يوم)`);
    return 'mod:lurk-list';
  }
  if (c === 'approve') { ch.lurk.approved = true; store.touch(); await say('تمام، هنبه الصامتين تلقائي مرة كل يوم لو لقيت حد (تنبيه بس من غير طرد) ✅'); return 'mod:lurk-approved'; }
  if (c === 'warn') { ch.lurk.approved = true; const n = await postLurkWarning(sock, gid, list, ch, now()); store.touch(); if (!n) await say('مفيش حد جديد أنبهه دلوقتي 👌'); return 'mod:lurk-warn'; }
  if (c === 'kick') {
    if (!(await gi.botIsAdmin(sock, gid))) { await say('مش أدمن في الجروب فمش هقدر أطرد 😕'); return 'mod:not-admin'; }
    const old = list.filter((p) => { const x = (ch.lurk.warnedAt || {})[idsOf(p)[0]]; return x && now() - x >= GRACE_MS; });
    for (const p of old) { try { await sock.groupParticipantsUpdate(gid, [p.id], 'remove'); store.log('lurk-kick', gi.digits(p.id)); } catch {} }
    await say(old.length ? `طردت ${old.length} من الصامتين اللي خدوا تنبيه وعدّت 48 ساعة ✅` : 'مفيش حد خد تنبيه وعدّت عليه 48 ساعة'); return 'mod:lurk-kick';
  }
  return 'ignored:not-mod';
}
module.exports = { classifyText, classifyReaction, handleModInbound, handleModCmd, lurkTick, silentMembers, track, punish, LURK_DAYS };
