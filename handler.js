// Message handling with injected dependencies (sock, download) so it can be tested offline.
const { parse, SIGNATURE } = require('./commands');

const textOf = (m) => m?.conversation || m?.extendedTextMessage?.text ||
  m?.imageMessage?.caption || m?.videoMessage?.caption || '';
const unwrap = (m) => m?.viewOnceMessageV2?.message || m?.viewOnceMessage?.message ||
  m?.viewOnceMessageV2Extension?.message || m;

// Bot's own output is tagged so it is never parsed as a command again (no loops).
const BOT_MARK = '\u200B'; // zero-width space prefix on every bot text
const mark = (s) => BOT_MARK + s;

async function handle(msg, { sock, download, log = () => {} }) {
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-owner';
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return 'ignored:jid';
  const text = textOf(msg.message);
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  if (msg.message.imageMessage?.caption && (msg.message.imageMessage.caption.includes(SIGNATURE) || msg.message.imageMessage.caption.includes('《✅ تم الكشف》'))) return 'ignored:own-output';
  const cmd = parse(text);
  if (!cmd) return 'ignored:not-command';
  const q = { quoted: msg };
  const say = (t) => sock.sendMessage(jid, { text: mark(t) }, q);
  try {
    if (cmd.kind === 'text') { await say(cmd.text); return 'text'; }

    if (cmd.kind === 'profile') {
      const ci = msg.message.extendedTextMessage?.contextInfo;
      const men = (ci?.mentionedJid || []).filter(Boolean);
      const isG = jid.endsWith('@g.us');
      if (msg.gated && !men.length) { await say('منشن الشخص اللي عايز صورته: .بروفايل @فلان 😄'); return 'profile:need-mention'; }
      if (!men.length && isG) { await say('منشن الشخص: .بروفايل @فلان 😄'); return 'profile:group'; }
      const targets = men.length ? [men[0]] : [jid];
      let url;
      for (const t of targets) {
        try { url = await sock.profilePictureUrl(t, 'image'); } catch { url = undefined; }
        if (!url && /@lid$/.test(t)) { /* LID with no picture: nothing else to try */ }
      }
      if (!url) { await say('مفيش صورة أو هو مخبّيها 🤷‍♂️\n' + SIGNATURE); return 'profile:none'; }
      await sock.sendMessage(jid, { image: { url }, caption: `《✅ تم الكشف》 👁️\nــــــــــــ\n\n🤖 البوت: 𝑱𝑶𝑶 𝑩𝑶𝑻\nــــــــــــ\nتم تطوير بواسطة 💻\n𝑱𝑶𝑶 𝑫𝒆𝒗𝒆𝒍𝒐𝒑𝒆𝒓` }, q);
      return 'profile:sent';
    }

    // EXPERIMENTAL view-once: since Nov 2026 media may be withheld from linked devices.
    const ctx = msg.message.extendedTextMessage?.contextInfo;
    if (!ctx?.quotedMessage) { await say('رد على الرسالة بـ .عرض الأول 😄'); return 'view:no-quote'; }
    const quoted = unwrap(ctx.quotedMessage);
    const kind = quoted?.imageMessage ? 'image' : quoted?.videoMessage ? 'video' : quoted?.audioMessage ? 'audio' : null;
    const part = kind && quoted[kind + 'Message'];
    if (!part || !part.mediaKey || part.mediaKey.length === 0) {
      await say('مقدرتش أجيبها 😕 واتساب مش مدّيني الملف.'); return 'view:unavailable';
    }
    let buf;
    try {
      buf = await download({ key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted });
    } catch (e) { log('download failed', e?.message); buf = null; }
    if (!buf || buf.length === 0) { await say('مقدرتش أنزّلها 😕 جرّب تاني.'); return 'view:download-failed'; }
    const cap = `تم العرض ✅\n${SIGNATURE}`;
    if (kind === 'image') await sock.sendMessage(jid, { image: buf, caption: cap }, q);
    else if (kind === 'video') await sock.sendMessage(jid, { video: buf, caption: cap }, q);
    else { await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true }, q); await say(cap); }
    return 'view:sent:' + kind;
  } catch (e) {
    log('command error', e?.message);
    try { await say('حصلت مشكلة وماقدرتش أنفّذ 😕'); } catch {}
    return 'error';
  }
}
module.exports = { handle, textOf, BOT_MARK };
