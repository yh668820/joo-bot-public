// Image-card menu in the style he picked: banner on top, caption with a header block and │-prefixed commands, "Page X of N".
// Banner: env MENU_BANNER (file path or http(s) URL), default assets/banner.jpg. Optional link: env MENU_LINK (plain text at the bottom).
const fs = require('fs'), path = require('path');
const { BOT_MARK } = require('./handler');

const { ready } = require('./registry');
const GROUPS = [
  { title: 'GAMES MENU', cats: ['games'] }, { title: 'BASIC MENU', cats: ['basic'] }, { title: 'AI ASSISTANT', cats: ['ai'] }, { title: 'GROUP MENU', cats: ['group'] },
  { title: 'AUTOMATION & SECURITY', cats: ['automation', 'security'] }, { title: 'MEDIA & SYSTEM', cats: ['media', 'system', 'control', 'install'] },
];
// Built from the registry: only commands marked ready appear (unfinished ones stay hidden).
const pages = () => GROUPS.map((g) => ({ title: g.title, blocks: g.cats.map((c) => ready().filter((x) => x.cat === c).map((x) => '.' + x.name)).filter((b) => b.length) })).filter((p) => p.blocks.length);
const LINE = '────────────────────';
function runtime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  const parts = []; if (d) parts.push(d + ' days'); if (h % 24) parts.push((h % 24) + ' hours'); if (m % 60) parts.push((m % 60) + ' minutes'); parts.push(s + ' seconds');
  return parts.join(', ');
}
function captionFor(i, { name = '𝑱𝑶𝑶', uptimeSec = process.uptime(), link = process.env.MENU_LINK || '' } = {}) {
  const p = pages()[i];
  const out = [`*${p.title}*`, '', LINE, `│ HELLO : ${name}`, `│ RUNTIME : ${runtime(uptimeSec)}`, '│ 𝑱𝑶𝑶-BOT', LINE];
  p.blocks.forEach((b) => { out.push(...b.map((c) => '│ ' + c), LINE); });
  out.push('', `📖 Page ${i + 1} of ${pages().length}`);
  if (link) out.push('🔗 ' + link);
  return BOT_MARK + out.join('\n');
}
let bannerBuf = null;
async function banner(src = process.env.MENU_BANNER || path.join(__dirname, 'assets', 'banner.jpg')) {
  if (bannerBuf && bannerBuf.src === src) return bannerBuf.v;
  let v;
  if (/^https?:\/\//.test(src)) { const r = await fetch(src); if (!r.ok) throw new Error('banner fetch ' + r.status); v = Buffer.from(await r.arrayBuffer()); }
  else v = fs.readFileSync(src);
  bannerBuf = { src, v }; return v;
}
// Sends all pages as image messages (one per page), in order.
async function sendCards(sock, jid, quoted, opts = {}) {
  const img = await banner(opts.banner);
  const N = pages().length;
  for (let i = 0; i < N; i++) {
    await sock.sendMessage(jid, { image: img, caption: captionFor(i, opts) }, i === 0 ? { quoted } : {});
  }
  return N;
}
// Swipeable carousel (interactiveMessage.carouselMessage): one card per page, cards side by side. Standard native-flow message, sent as the bot's own account.
// Not verifiable offline: if the client cannot render it the caller falls back to the image cards.
async function sendCarousel(sock, jid, quoted, opts = {}) {
  const baileys = opts.baileys || require('@whiskeysockets/baileys');
  const img = await banner(opts.banner);
  const N = pages().length;
  const cards = [];
  for (let i = 0; i < N; i++) {
    const media = await baileys.prepareWAMessageMedia({ image: img }, { upload: sock.waUploadToServer });
    const link = opts.link || process.env.MENU_LINK || '';
    cards.push({
      header: { imageMessage: media.imageMessage, hasMediaAttachment: true },
      body: { text: captionFor(i, opts).replace(BOT_MARK, '').replace(/\n\n📖.*$/s, '') },
      footer: { text: `📖 Page ${i + 1} of ${N}` },
      nativeFlowMessage: { buttons: [link
        ? { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: 'COMMUNITY', url: link, merchant_url: link }) }
        : { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '𝑱𝑶𝑶 𝑩𝑶𝑻', id: 'joo_menu_' + (i + 1) }) }] },
    });
  }
  const content = { viewOnceMessage: { message: {
    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
    interactiveMessage: { body: { text: BOT_MARK + '𝑱𝑶𝑶 𝑩𝑶𝑻 😎 اسحب يمين وشمال' }, footer: { text: 'المطور: 𝑱𝑶𝑶' }, carouselMessage: { cards, messageVersion: 1 } },
  } } };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user && sock.user.id, quoted });
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }] });
  return N;
}
module.exports = { sendCards, sendCarousel, captionFor, pages, runtime, banner };
