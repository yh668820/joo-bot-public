// Group admin commands: owner only (his own messages), main session only, groups only.
// Works only where the owner's account is an admin (checked first from group metadata).
const { textOf, BOT_MARK } = require('./handler');

const CMDS = ['طرد', 'اضافة', 'ترقية', 'تنزيل', 'قفل', 'فتح', 'تاج', 'لينك', 'حذف', 'اسم', 'وصف'];
const norm = (s) => String(s || '').replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
const CMD_SET = new Set(CMDS.map(norm));
const digits = (j) => String(j || '').split('@')[0].split(':')[0].replace(/\D/g, '');
function normalizeNumber(s) {
  let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2);
  if (/^01\d{9}$/.test(d)) d = '20' + d.slice(1); return d;
}
function parseGroup(text) {
  const m = String(text || '').trim().match(/^\.(\S+)(?:\s+([\s\S]*))?$/);
  if (!m) return null; const c = norm(m[1]);
  return CMD_SET.has(c) ? { cmd: c, arg: (m[2] || '').trim() } : null;
}
const isMe = (p, me) => me.some((x) => x && (p.id === x || digits(p.id) === digits(x) || (p.phoneNumber && digits(p.phoneNumber) === digits(x)) || (p.lid && digits(p.lid) === digits(x))));

async function handleGroup(msg, { sock }) {
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-group-cmd';
  const gid = msg.key.remoteJid || '';
  const text = textOf(msg.message);
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const c = parseGroup(text); if (!c) return 'ignored:not-group-cmd';
  const say = (t) => sock.sendMessage(gid, { text: BOT_MARK + t }, { quoted: msg });
  if (!gid.endsWith('@g.us')) { await say('أوامر الجروب بتشتغل جوه الجروبات بس يا صاحبي 😄'); return 'group:not-group'; }
  try {
    const meta = await sock.groupMetadata(gid);
    const me = [sock.user?.id, sock.user?.lid];
    const mine = meta.participants.find((p) => isMe(p, me));
    if (!mine || !mine.admin) { await say('إنت مش أدمن في الجروب ده، وواتساب مش هيسمحلي أعمل حاجة 😕'); return 'group:not-admin'; }
    const ctx = msg.message.extendedTextMessage?.contextInfo || {};
    // target: replied-to person, else mentions, else a number in the text
    const targets = [];
    if (ctx.mentionedJid?.length) targets.push(...ctx.mentionedJid);
    else if (ctx.participant && ctx.quotedMessage) targets.push(ctx.participant);
    else { const n = normalizeNumber(c.arg.split(/\s+/)[0]); if (n.length >= 8) targets.push(n + '@s.whatsapp.net'); }
    const needTarget = () => { if (!targets.length) { say('مين فيهم؟ 🤔 رد على رسالته أو منشنه أو اكتب رقمه'); return true; } return false; };
    const protect = (j) => isMe({ id: j }, me) || meta.participants.some((p) => isMe(p, [j]) && p.admin === 'superadmin');
    const upd = async (action) => {
      if (needTarget()) return 'group:no-target';
      const list = targets.filter((j) => !(action !== 'add' && protect(j)));
      if (!list.length) { await say('لا لا، ده مش هينفع على نفسك ولا على صاحب الجروب 😅'); return 'group:protected'; }
      const res = await sock.groupParticipantsUpdate(gid, list, action);
      const ok = (res || []).every((r) => String(r.status) === '200');
      await say(ok ? 'اتنفذ يا كبير ✅' : `واتساب رفض لبعضهم (${(res || []).map((r) => r.status).join(',')}) 😕 ممكن خصوصيتهم تمنع الإضافة أو مش موجودين`);
      return 'group:' + action + (ok ? ':ok' : ':partial');
    };
    switch (c.cmd) {
      case 'طرد': return upd('remove');
      case 'اضافه': return upd('add');
      case 'ترقيه': return upd('promote');
      case 'تنزيل': return upd('demote');
      case 'قفل': await sock.groupSettingUpdate(gid, 'announcement'); await say('قفلت الجروب، الأدمنز بس اللي يتكلموا 🔒'); return 'group:lock';
      case 'فتح': await sock.groupSettingUpdate(gid, 'not_announcement'); await say('فتحت الجروب، اتكلموا براحتكم 🔓'); return 'group:unlock';
      case 'تاج': {
        const ids = meta.participants.map((p) => p.id);
        await sock.sendMessage(gid, { text: BOT_MARK + '📢 ' + (c.arg || 'ركزوا يا شباب 👀'), mentions: ids }, { quoted: msg }); return 'group:tag';
      }
      case 'لينك': { const code = await sock.groupInviteCode(gid); await say('https://chat.whatsapp.com/' + code); return 'group:link'; }
      case 'حذف': {
        if (!ctx.stanzaId) { await say('رد على الرسالة اللي عايز تمسحها يا كبير'); return 'group:no-target'; }
        await sock.sendMessage(gid, { delete: { remoteJid: gid, fromMe: false, id: ctx.stanzaId, participant: ctx.participant } }); return 'group:delete';
      }
      case 'اسم': if (!c.arg) { await say('اكتب الاسم الجديد بعد الأمر: .اسم الاسم'); return 'group:usage'; }
        await sock.groupUpdateSubject(gid, c.arg.slice(0, 100)); await say('اتغير ✅ شكله حلو'); return 'group:subject';
      case 'وصف': if (!c.arg) { await say('اكتب الوصف الجديد بعد الأمر: .وصف الوصف'); return 'group:usage'; }
        await sock.groupUpdateDescription(gid, c.arg.slice(0, 2000)); await say('اتغير ✅ شكله حلو'); return 'group:desc';
    }
  } catch (e) {
    console.log('group error:', e && e.message);
    try { await say('واتساب رفض الأمر ده 😕 (' + String(e.message || '').slice(0, 60) + ')'); } catch {}
    return 'group:error';
  }
  return 'group:none';
}
module.exports = { handleGroup, parseGroup, CMDS };
