// Lets the main owner join a group where a friend's copy is admin, ONLY if the copy's owner opted in for that group.
// Friend (copy owner), inside the group:  .اسمح_للمالك  /  .امنع_المالك
// Main owner, to the copy:               .ادخلني  (list)   then   .ادخلني <رقم>
// Every request is announced to the copy's owner first. Limits: 3 per hour, once per group per 24h, only the owner's number.
const { textOf, BOT_MARK } = require('./handler');
const norm = (s) => String(s || '').replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
const digits = (j) => String(j || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const isMe = (p, me) => me.some((x) => x && (p.id === x || digits(p.id) === digits(x) || (p.phoneNumber && digits(p.phoneNumber) === digits(x)) || (p.lid && digits(p.lid) === digits(x))));
const HOUR = 3600e3, DAY = 24 * HOUR, MAX_PER_HOUR = 3;
const lists = new WeakMap();

async function handleJoin(msg, { sock, store, role, ownerNumber, ownNum, now = Date.now } = {}) {
  if (!msg?.message || !role || !store) return 'ignored:not-join';
  const text = textOf(msg.message);
  if (!text || text.startsWith(BOT_MARK)) return 'ignored:not-join';
  const m = text.trim().match(/^\.(\S+)(?:\s+([\s\S]*))?$/); if (!m) return 'ignored:not-join';
  const cmd = norm(m[1]), arg = (m[2] || '').trim();
  const jid = msg.key.remoteJid || '';
  const say = (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg });
  if (role === 'friend' && (cmd === 'اسمح_للمالك' || cmd === 'امنع_المالك')) {
    if (!jid.endsWith('@g.us')) { await say('اكتب الأمر ده جوه الجروب اللي تقصده 🙂'); return 'join:not-group'; }
    const on = cmd === 'اسمح_للمالك';
    store.chat(jid).ownerJoin = on; store.log(on ? 'owner-join-allow' : 'owner-join-deny', jid.slice(0, 20));
    await say(on ? 'تمام ✅ سمحت لمالك البوت يدخل الجروب ده عن طريقي (هبلغك كل مرة). للإلغاء: .امنع_المالك' : 'تمام ✅ الغيت السماح لمالك البوت في الجروب ده.');
    return on ? 'join:allow' : 'join:deny';
  }
  if (role !== 'owner' || cmd !== 'ادخلني') return 'ignored:not-join';
  if (!ownerNumber || digits(ownNum) === digits(ownerNumber)) { await say('ده رقمك إنت أصلًا، استعمل الأوامر العادية 🙂'); return 'join:self'; }
  const me = [sock.user?.id, sock.user?.lid];
  const ownerJid = digits(ownerNumber) + '@s.whatsapp.net';
  const adminIn = (meta) => { const mine = (meta.participants || []).find((p) => isMe(p, me)); return !!(mine && mine.admin); };
  const ownerIn = (meta) => (meta.participants || []).some((p) => isMe(p, [ownerJid]));
  try {
    if (!arg) {
      const all = Object.values(await sock.groupFetchAllParticipating());
      const ok = all.filter((g) => adminIn(g) && store.chat(g.id).ownerJoin && !ownerIn(g)).slice(0, 20);
      lists.set(store, { ids: ok.map((g) => g.id), t: now() });
      if (!ok.length) { await say('مفيش جروبات متاحة. لازم صاحب النسخة يكتب .اسمح_للمالك جوه الجروب، والنسخة تبقى أدمن فيه.'); return 'join:empty'; }
      await say('الجروبات المتاحة:\n' + ok.map((g, i) => `${i + 1}. ${String(g.subject || '').slice(0, 40)}`).join('\n') + '\nاكتب .ادخلني ورقم الجروب');
      return 'join:list';
    }
    const n = parseInt(arg.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), 10), L = lists.get(store);
    if (!L || now() - L.t > 10 * 60e3) { await say('اكتب .ادخلني الأول عشان تشوف القايمة 🙂'); return 'join:nolist'; }
    const gid = L.ids[n - 1]; if (!gid) { await say('رقم غلط، اكتب .ادخلني تشوف القايمة'); return 'join:bad-number'; }
    const d = store.data(); d.ojLog = (d.ojLog || []).filter((t) => now() - t < HOUR);
    if (d.ojLog.length >= MAX_PER_HOUR) { await say('وصلنا الحد (3 طلبات في الساعة)، جرب بعد شوية ⏳'); return 'join:rate'; }
    const chat = store.chat(gid);
    if (!chat.ownerJoin) { await say('صاحب النسخة لغى السماح للجروب ده.'); return 'join:revoked'; }
    if (chat.ownerJoinAt && now() - chat.ownerJoinAt < DAY) { await say('طلبت الجروب ده قبل كده النهارده، جرب بكرة أو اطلب من صاحب النسخة 🙂'); return 'join:once'; }
    const meta = await sock.groupMetadata(gid);
    if (!adminIn(meta)) { await say('النسخة مش أدمن في الجروب ده دلوقتي.'); return 'join:not-admin'; }
    if (ownerIn(meta)) { await say('إنت موجود في الجروب ده أصلًا 🙂'); return 'join:already'; }
    const name = String(meta.subject || '').slice(0, 40);
    await sock.sendMessage(digits(ownNum) + '@s.whatsapp.net', { text: BOT_MARK + `🔔 مالك البوت (${digits(ownerNumber)}) طلب ينضم لجروب "${name}" عن طريق نسختك، بعد ما سمحتله. لو مش عايز: اكتب .امنع_المالك جوه الجروب.` });
    d.ojLog.push(now()); chat.ownerJoinAt = now(); store.log('owner-join', gid.slice(0, 20));
    let st = '';
    try { const r = await sock.groupParticipantsUpdate(gid, [ownerJid], 'add'); st = String((r && r[0] && r[0].status) || ''); } catch (e) { st = 'err'; }
    if (st === '200') { await say(`اتضفت لـ "${name}" ✅`); return 'join:added'; }
    const code = await sock.groupInviteCode(gid);
    await sock.sendMessage(ownerJid, { text: BOT_MARK + `الإضافة المباشرة مرفضتش (${st}). ده لينك "${name}": https://chat.whatsapp.com/${code}` });
    await say('بعتلك لينك الدعوة في الخاص ✅'); return 'join:link';
  } catch (e) {
    console.log('join error:', e && e.message);
    try { await say('واتساب رفض الأمر ده 😕'); } catch {}
    return 'join:error';
  }
}
module.exports = { handleJoin };
