// Access control. Owner = the account the session runs on (fromMe). Everyone else gets games only by default.
// The owner can grant/revoke per person (number) and per command, live, persisted in kv under '<prefix>:perm'.
// Scope: per number, whole session (not per chat). Friend copies: the friend owns their copy; the main owner's
// cross-copy control is limited to .قائمة / .الغاء (sessions), not to commands inside the copy.
const { textOf, BOT_MARK } = require('./handler');
const { find, norm: rnorm, REGISTRY } = require('./registry');

const norm = rnorm;
const OWNER_ONLY = new Set(REGISTRY.filter((c) => c.scope === 'owner' && !c.grantable).flatMap((c) => [c.name, ...c.aliases]).map(rnorm));
const isGame = (c) => { const r = find(c); return !!r && r.scope === 'public'; };
const cmdName = (text) => { const t = String(text || '').trim(); return t.startsWith('.') ? norm(t.slice(1).split(/\s+/)[0]) : null; };

function normalizeNumber(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^01\d{9}$/.test(d)) d = '20' + d.slice(1);
  return d;
}
// Sender number of an incoming message (DM: chat jid; group: participant). Prefers phone-number JIDs over @lid.
function senderOf(msg) {
  const k = msg.key || {};
  const cands = [k.participant, k.participantAlt, k.remoteJid, k.remoteJidAlt].filter(Boolean);
  const pn = cands.find((j) => /@s\.whatsapp\.net$/.test(j) && !(k.remoteJid || '').endsWith('@g.us') ? true : /@s\.whatsapp\.net$/.test(j));
  const j = pn || cands.find((x) => !x.endsWith('@g.us')) || '';
  return j.split('@')[0].split(':')[0].replace(/\D/g, '');
}

// Light commands the owner may open to everybody at once (.سماح الكل). Never admin / moderation / AI / install / profile.
const SAFE_PUBLIC = ['بوت', 'اوامر', 'هزار', 'اختار', 'المطور', 'وقت', 'تاريخ', 'طقس', 'menu', 'منيو', 'قسم', 'اقسام', 'بروفايل'];
const SAFE_N = new Set(SAFE_PUBLIC.map(rnorm));
function createPerms({ kv, key, defaultPublic = [] }) {
  let data = { allow: {}, deny: {} };
  const pubSet = () => new Set((data.public || defaultPublic).map(rnorm));
  const save = () => (kv ? kv.set(key, JSON.stringify(data)) : Promise.resolve());
  const arr = (o, n) => (o[n] = o[n] || []);
  return {
    async load() {
      try { const r = kv && await kv.get(key); if (r) data = JSON.parse(r); } catch (e) { console.log('perms load failed:', e.message); }
      // one-time: add commands opened later to an already-saved public list (a later .منع الكل <أمر> sticks)
      if (data.public && !data.seeded2) { for (const x of ['بروفايل', 'قسم', 'اقسام']) if (defaultPublic.includes(x) && !data.public.includes(x)) data.public.push(x); data.seeded2 = true; try { await save(); } catch (e) { /* ignore */ } }
    },
    // may a non-owner use this command?
    can(number, cmd) {
      const c = norm(cmd), n = String(number);
      if (OWNER_ONLY.has(c)) return false;
      if ((data.deny[n] || []).includes(c) || (data.deny[n] || []).includes('*')) return false;
      if (isGame(c)) return true;
      if (pubSet().has(c)) return true;
      return (data.allow[n] || []).includes(c) || (data.allow[n] || []).includes('*');
    },
    async grant(number, cmd) {
      const c = norm(cmd) === 'كله' ? '*' : norm(cmd), n = String(number);
      if (OWNER_ONLY.has(c)) return { ok: false, reason: 'owner-only' };
      data.deny[n] = (data.deny[n] || []).filter((x) => x !== c);
      if (!isGame(c) && !(data.allow[n] || []).includes(c)) arr(data.allow, n).push(c);
      if (c === '*') data.deny[n] = [];
      await save(); return { ok: true };
    },
    async revoke(number, cmd) {
      const c = norm(cmd) === 'كله' ? '*' : norm(cmd), n = String(number);
      data.allow[n] = (data.allow[n] || []).filter((x) => c === '*' || x !== c);
      if (!data.allow[n].length) delete data.allow[n];
      if ((isGame(c) || pubSet().has(c) || c === '*') && !(data.deny[n] || []).includes(c)) arr(data.deny, n).push(c === '*' ? '*' : c);
      await save(); return { ok: true };
    },
    async publicGrant(cmd) {
      const c = norm(cmd);
      if (c === 'كله') { data.public = [...SAFE_PUBLIC]; await save(); return { ok: true, all: true }; }
      if (!SAFE_N.has(c)) return { ok: false, reason: 'not-safe' };
      const p = pubSet(); p.add(c); data.public = [...p]; await save(); return { ok: true };
    },
    async publicRevoke(cmd) {
      const c = norm(cmd);
      if (c === 'كله') { data.public = []; await save(); return { ok: true, all: true }; }
      const p = pubSet(); p.delete(c); data.public = [...p]; await save(); return { ok: true };
    },
    publicList() { return [...pubSet()]; },
    describe(number) { const n = String(number); return { allow: data.allow[n] || [], deny: data.deny[n] || [] }; },
    all() { return data; },
  };
}

// Owner commands: .سماح <number> <command> | .منع <number> <command> | .صلاحيات [number]
async function handlePerm(msg, { perms, reply }) {
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-perm';
  const text = textOf(msg.message);
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const m = text.trim().match(/^\.(سماح|منع|صلاحيات)(?:\s+(.*))?$/);
  if (!m) return 'ignored:not-perm';
  const parts = (m[2] || '').trim().split(/\s+/).filter(Boolean);
  if (m[1] === 'صلاحيات') {
    if (!parts[0]) {
      await reply('🌍 مفتوح للكل: ' + (perms.publicList().map((x) => '.' + x).join(' ') || '-'));
      const a = perms.all(); const ns = [...new Set([...Object.keys(a.allow), ...Object.keys(a.deny)])];
      await reply(ns.length ? ns.map((n) => { const d = perms.describe(n); return `${n}: ✅ ${d.allow.join(' ') || '-'} | 🚫 ${d.deny.join(' ') || '-'}`; }).join('\n') : 'مفيش صلاحيات مخصوصة لحد، الناس بتاخد الألعاب بس 🎮');
      return 'perm:list';
    }
    const d = perms.describe(normalizeNumber(parts[0]));
    await reply(`✅ مسموح لهم: ${d.allow.join(' ') || '-'}\n🚫 ممنوع عليهم: ${d.deny.join(' ') || '-'}\n(الألعاب مفتوحة للكل إلا لو منعتها 🎮)`);
    return 'perm:show';
  }
  if (parts[0] === 'الكل') {   // open / close light commands for everybody
    if (!parts[1]) { await reply(`اكتبها كده 😄 .${m[1]} الكل اسم_الأمر (أو: كله)\nالمفتوح للكل دلوقتي: ${perms.publicList().map((x) => '.' + x).join(' ') || '-'}`); return 'perm:public-usage'; }
    const r = m[1] === 'سماح' ? await perms.publicGrant(parts[1]) : await perms.publicRevoke(parts[1]);
    if (!r.ok) { await reply('الأمر ده مينفعش يتفتح للكل 🙏 المسموح بس: ' + SAFE_PUBLIC.map((x) => '.' + x).join(' ')); return 'perm:public-denied'; }
    await reply((m[1] === 'سماح' ? 'تمام ✅ اتفتح للكل: ' : 'اتقفل على الكل 🚫: ') + (r.all ? (m[1] === 'سماح' ? SAFE_PUBLIC.map((x) => '.' + x).join(' ') : 'كل الأوامر الخفيفة') : '.' + parts[1]));
    return 'perm:public-' + (m[1] === 'سماح' ? 'grant' : 'revoke');
  }
  const number = normalizeNumber(parts[0]), cmd = parts[1];
  if (number.length < 8 || !cmd) { await reply(`اكتبها كده يا كبير 😄 .${m[1]} 010xxxxxxxx اسم_الأمر (مثلًا: .${m[1]} 01012345678 هزار)`); return 'perm:usage'; }
  const r = m[1] === 'سماح' ? await perms.grant(number, cmd) : await perms.revoke(number, cmd);
  if (!r.ok) { await reply('الأمر ده ليك إنت بس يا زعيم 😎 مينفعش يتدّي لحد'); return 'perm:owner-only'; }
  await reply(m[1] === 'سماح' ? `تمام يا كبير ✅ ${number} بقى يقدر يستخدم ${cmd}` : `اتنفذ 🚫 ${number} مبقاش يقدر يستخدم ${cmd}`);
  return 'perm:' + (m[1] === 'سماح' ? 'grant' : 'revoke');
}

// Incoming message from someone else. Returns {run:true, msg:<clone to run as a command>} or {run:false}. Never replies to non-commands.
const lastBy = new Map();
const capWin = new WeakMap(); const CAP_PER_MIN = 20;
function gate(msg, perms, { now = Date.now, cooldownMs = 3000 } = {}) {
  if (!msg?.message || msg.key?.fromMe) return { run: false, why: 'own' };
  const jid = msg.key?.remoteJid || '';
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return { run: false, why: 'jid' };
  const c = cmdName(textOf(msg.message)); if (!c) return { run: false, why: 'not-command' };
  const who = senderOf(msg); if (!who) return { run: false, why: 'no-sender' };
  if (!perms.can(who, c)) return { run: false, why: 'denied' };
  const t = now(); if (t - (lastBy.get(who) || 0) < cooldownMs) return { run: false, why: 'throttled' };
  const win = (capWin.get(perms) || []).filter((x) => t - x < 60000);   // global cap: at most CAP_PER_MIN replies per minute per bot
  if (win.length >= CAP_PER_MIN) { capWin.set(perms, win); return { run: false, why: 'cap' }; }
  win.push(t); capWin.set(perms, win);
  lastBy.set(who, t); if (lastBy.size > 2000) lastBy.clear();
  return { run: true, who, cmd: c, msg: { ...msg, gated: true, key: { ...msg.key, fromMe: true } } };
}
module.exports = { SAFE_PUBLIC, createPerms, handlePerm, gate, senderOf, cmdName, normalizeNumber, isGame, norm };
