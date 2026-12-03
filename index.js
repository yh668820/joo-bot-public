// Personal WhatsApp helper for one owner. Only reacts to messages the OWNER sends
// from his own account (fromMe), never to other people's messages.
// Pairing-code request: WhatsApp rejects non-canonical companion labels (Baileys #2560). In Android mode the
// default label is "Android (13)", so for the pairing request only, send the canonical Chrome / Mac OS pair.
(function patchPairingLabel() {
  if (process.env.ANDROID_MODE !== '1') return;
  try {
    const fs = require('fs'), path = require('path');
    const f = path.join(__dirname, 'node_modules/@whiskeysockets/baileys/lib/Socket/socket.js');
    let t = fs.readFileSync(f, 'utf8');
    const a = 'content: getCompanionPlatformId(browser)';
    const b = 'content: `${browser[1]} (${browser[0]})`';
    if (t.includes(a) && t.includes(b)) {
      t = t.replace(a, "content: getCompanionPlatformId(['Mac OS', 'Chrome', '14.4.1'])").replace(b, "content: 'Chrome (Mac OS)'");
      fs.writeFileSync(f, t);
      console.log('pairing label patched');
    } else console.log('pairing label already patched or not found');
  } catch (e) { console.log('pairing label patch failed:', e.message); }
})();
const {
  default: makeWASocket, useMultiFileAuthState, DisconnectReason,
  Browsers, downloadMediaMessage, fetchLatestBaileysVersion, fetchLatestWaWebVersion,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const { handle } = require('./handler');
const { useKvAuthState, pgKv } = require('./dbauth');

const path = require('path');
const { createSessionManager } = require('./sessions');
const { handleAdmin } = require('./admin');
const { handleGame } = require('./games');
const { handleGroup } = require('./groupadmin');
const { handleJoin } = require('./joinowner');
const { handleMenu } = require('./menu');
const { createStore } = require('./store');
const { createScheduler } = require('./scheduler');
const { handleOwner } = require('./ownercmds');
const { handleAI } = require('./aicmds');
const { createAI } = require('./ai');
const registry = require('./registry');
const aiClient = createAI();
registry.setFlag('ai', aiClient.configured());
const { handleInbound, handleParticipants } = require('./inbound');
const { handleModCmd, lurkTick } = require('./moderation');
const { trackReaction, watch, handleMentionCmd } = require('./mention');
const { handleGames2 } = require('./games2');
const { SAFE_PUBLIC, createPerms, handlePerm, gate, cmdName, senderOf } = require('./access');
const { BOT_MARK, textOf } = require('./handler');

const AUTH_DIR = process.env.AUTH_DIR || './auth';
// Pairing is OFF unless PAIR_NUMBER is set (digits only, e.g. 201273597320).
const PAIR_NUMBER = (process.env.PAIR_NUMBER || '').replace(/\D/g, '');
// The owner's own chat number, when the bot account is a different number. Messages from it count as owner messages. Empty = owner is the bot account itself.
const OWNER_NUMBER = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const numOf = (j) => String(j || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const isPn = (j) => /@s\.whatsapp\.net$/.test(String(j || ''));
// Experimental: pretend to be an Android companion so view-once media may arrive.
const ANDROID_MODE = process.env.ANDROID_MODE === '1';
const log = pino({ level: 'warn' });
process.on('unhandledRejection', (e) => console.log('unhandledRejection:', e && e.message));
process.on('uncaughtException', (e) => console.log('uncaughtException:', e && e.message));

let kv = null;           // Postgres key/value store (null => local ./auth files, main session only)
let manager = null;      // friend sessions (needs Postgres)
let mainSock = null;
let mainJid = null;      // owner's own chat, where admin replies and codes go

// Live WhatsApp Web version, cached so many sessions do not hammer sw.js. Never the stale bundled version (405).
let versionCache = null;
async function getVersion() {
  if (versionCache && Date.now() - versionCache.at < 10 * 60 * 1000) return versionCache.v;
  let version;
  for (let i = 0; i < 4 && !version; i++) {
    try { const r = await fetchLatestWaWebVersion(); if (r && r.isLatest && r.version) version = r.version; else await new Promise((x) => setTimeout(x, 2000)); }
    catch (e) { await new Promise((x) => setTimeout(x, 2000)); }
  }
  if (!version) { version = [2, 3000, 1056665813]; console.log('live lookup failed, using last known good WA version'); }
  versionCache = { v: version, at: Date.now() };
  console.log('WA web version:', version.join('.'));
  return version;
}

// One WhatsApp session. isMain => the owner's bot (prefix 'wa', same keys as before). Otherwise a friend's copy.
async function runSession({ prefix, pairNumber, isMain, hooks = {} }) {
  let stopped = false, sock = null, codeIssued = false;
  let retry = 0, reopenTimer = null, lastOpenAt = Date.now(), connected = false, watchdog = null;
  const scheduleReopen = (baseMs) => {   // exponential backoff with jitter; always reschedules, never gives up while not stopped
    if (stopped || reopenTimer) return;
    const d = Math.min(60000, (baseMs || 2000) * Math.pow(2, Math.min(retry, 5))) + Math.floor(Math.random() * 1500); retry++;
    reopenTimer = setTimeout(() => { reopenTimer = null; open().catch((e) => { console.log(tag + 'reopen failed:', e.message); scheduleReopen(3000); }); }, d);
  };
  const tag = isMain ? '' : `[f${prefix.slice(-2)}] `;
  const { state, saveCreds } = kv
    ? await useKvAuthState(kv, prefix)
    : await useMultiFileAuthState(isMain ? AUTH_DIR : path.join(AUTH_DIR, prefix));

  const perms = createPerms({ kv, key: prefix + ':perm', defaultPublic: isMain ? SAFE_PUBLIC : [] }); await perms.load();
  const store = createStore({ kv, key: prefix + ':cfg' }); await store.load();
  // Extra owners (full owner rights on the main bot) live in the cfg doc and are managed only by the primary owner with .اضف_مالك / .شيل_مالك.
  // One-time cleanup: an earlier build pre-added a number by mistake; the owner wants to add owners himself, so undo that.
  if (store && store.data().ownersSeeded) { const d0 = store.data(); d0.owners = (d0.owners || []).filter((x) => x !== '201000000000'); delete d0.ownersSeeded; store.touch(); }
  const extraOwners = () => (store ? store.data().owners || [] : []);
  const sched = createScheduler({ store, send: (j, t) => sock.sendMessage(j, { text: t }) });
  const fetchJson = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); };
  const ownNum = () => String((sock && sock.user && sock.user.id) || '').split('@')[0].split(':')[0];
  const dl = (m) => downloadMediaMessage(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage });
  const octx = () => ({ ai: aiClient, sock, store, sched, download: dl, fetchJson, now: Date.now, info: () => ({ friends: manager ? manager.list().length : 0 }) });
  // Not linked yet and pairing not requested: do NOT open a socket (an unauthenticated socket reconnect-loops and risks flagging the number).
  if (!state.creds.registered && !pairNumber) {
    console.log(tag + 'Not linked and PAIR_NUMBER is not set. Idling; set PAIR_NUMBER and restart the worker to pair.');
    if (isMain) setInterval(() => {}, 1 << 30);
    return { stop: () => {} };
  }

  async function open() {
    if (stopped) return;
    const version = await getVersion();
    if (sock) { try { sock.ev.removeAllListeners(); } catch (e) { /* ignore */ } try { sock.end(undefined); } catch (e) { /* ignore */ } }
    connected = false; lastOpenAt = Date.now();
    sock = makeWASocket({
      version, auth: state, logger: log, printQRInTerminal: false,
      browser: ANDROID_MODE ? Browsers.android('13') : Browsers.macOS('Chrome'),
      markOnlineOnConnect: false, syncFullHistory: false,
      keepAliveIntervalMs: 25000, connectTimeoutMs: 60000, defaultQueryTimeoutMs: 60000, retryRequestDelayMs: 500,
    });
    if (isMain) mainSock = sock;
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (qr && pairNumber && !sock.authState.creds.registered && !codeIssued) {
        codeIssued = true; // socket handshake is done and WhatsApp is ready: ask for the code once per session
        try {
          const code = await sock.requestPairingCode(pairNumber);
          console.log(tag + 'PAIRING CODE:', isMain ? code : '(issued to owner)');
          if (hooks.onCode) hooks.onCode(code);
        } catch (e) { codeIssued = false; console.log(tag + 'pairing request failed:', e.message); }
      }
      if (connection === 'open') {
        console.log(tag + 'connected');
        connected = true; retry = 0;
        if (sched) sched.start(); if (isMain) { setInterval(() => lurkTick(sock, store, (t) => { if (OWNER_NUMBER) sock.sendMessage(OWNER_NUMBER + '@s.whatsapp.net', { text: BOT_MARK + t }).catch(() => {}); }).catch((e) => console.log('lurk tick:', e.message)), 3600 * 1000).unref(); sock.ev.on('group-participants.update', (ev) => handleParticipants(ev, { sock, store }).catch((e) => console.log('participants error:', e.message))); }
        if (isMain) mainJid = OWNER_NUMBER ? OWNER_NUMBER + '@s.whatsapp.net' : (sock.user && sock.user.id ? sock.user.id.replace(/:\d+@/, '@') : mainJid);
        if (hooks.onLinked && sock.authState.creds.registered) hooks.onLinked();
      }
      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        if (stopped) return;
        if (code === DisconnectReason.loggedOut) {
          console.log(tag + 'logged out: clearing stored session');
          if (isMain) {
            try { if (kv) await kv.clearPrefix(prefix); } catch (e) { console.log('clear failed', e.message); }
            process.exit(0);
          } else if (hooks.onGone) { hooks.onGone('logged out'); }
          return;
        }
        if (!isMain && !sock.authState.creds.registered && code !== DisconnectReason.restartRequired) {
          if (hooks.onGone) hooks.onGone('not linked');
          return;
        }
        console.log(tag + 'closed, status', code);
        connected = false;
        if (code === DisconnectReason.restartRequired) { retry = 0; scheduleReopen(300); } else scheduleReopen(code === DisconnectReason.connectionReplaced ? 30000 : 2000);
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      for (let msg of messages) {
        const ts = Number(msg.messageTimestamp || 0), age = Math.round(Date.now() / 1000 - ts);
        const jid = msg.key?.remoteJid || '';
        let viaExtra = false, viaOwner = false, ownerOnCopy = false;
        if (isMain && OWNER_NUMBER && !msg.key?.fromMe && msg.message && type === 'notify' && age <= 60) {   // owner writing from his own number to the bot account
          try {
            const k = msg.key, cand = [k.participantAlt, k.remoteJidAlt, k.participant, k.remoteJid].filter(Boolean);
            let pn = cand.find(isPn);
            if (!pn) { const lid = cand.find((j) => /@lid$/.test(j)); if (lid && sock.signalRepository?.lidMapping?.getPNForLID) pn = await sock.signalRepository.lidMapping.getPNForLID(lid); }
            if (pn && (numOf(pn) === OWNER_NUMBER || extraOwners().includes(numOf(pn)))) { viaExtra = numOf(pn) !== OWNER_NUMBER; viaOwner = numOf(pn) === OWNER_NUMBER; msg = { ...msg, key: { ...msg.key, fromMe: true } }; }
          } catch (e) { /* not resolvable: treated as another person */ }
        }
        console.log(tag + 'evt', type, 'fromMe=' + !!msg.key?.fromMe, 'chat=' + (jid.split('@')[1] || '?'), 'age=' + age + 's', 'hasMsg=' + !!msg.message, 'kind=' + Object.keys(msg.message || {})[0], 'stub=' + msg.messageStubType, 'stubp=' + String((msg.messageStubParameters || [])[0] || '').slice(0, 80));
        if (!msg.message && msg.messageStubType === 2 && msg.key?.fromMe && jid && !jid.endsWith('@newsletter') && jid !== 'status@broadcast') {
          sock.requestPlaceholderResend(msg.key, msg).then((id) => console.log(tag + 'placeholder resend:', id || 'dup')).catch((e) => console.log(tag + 'placeholder resend failed:', e.message));
          continue;
        }
        if (type !== 'notify' && !(type === 'append' && age >= -30 && age <= 90)) continue;
        try { trackReaction(msg); } catch (e) { /* ignore */ }
        if (!isMain) {   // friend copy: games only for everyone, except the main owner, who gets full owner access
          if (!msg.message || (type !== 'notify' && type !== 'append') || age > 60) continue;
          ownerOnCopy = false;
          if (OWNER_NUMBER && !msg.key?.fromMe && type === 'notify') {   // the main owner writing to the copy
            try {
              const k = msg.key, cand = [k.participantAlt, k.remoteJidAlt, k.participant, k.remoteJid].filter(Boolean);
              let pn = cand.find(isPn);
              if (!pn) { const lid = cand.find((j) => /@lid$/.test(j)); if (lid && sock.signalRepository?.lidMapping?.getPNForLID) pn = await sock.signalRepository.lidMapping.getPNForLID(lid); }
              if (pn && numOf(pn) === OWNER_NUMBER) { ownerOnCopy = true; msg = { ...msg, key: { ...msg.key, fromMe: true } }; }
            } catch (e) { /* not resolvable: treated as another person */ }
          }
          if (!ownerOnCopy && msg.key?.fromMe && OWNER_NUMBER && ownNum() === OWNER_NUMBER) ownerOnCopy = true;   // his own copy: his messages carry full owner rights
          { const jr = await handleJoin(msg, { sock, store, role: ownerOnCopy ? 'owner' : (msg.key?.fromMe ? 'friend' : null), ownerNumber: OWNER_NUMBER, ownNum: ownNum() }).catch((e) => 'join:error');
            if (!jr.startsWith('ignored')) { console.log(tag + 'result:', jr); continue; } }
          if (!ownerOnCopy) {
            const own = !!msg.key?.fromMe;
            let gm = msg, who;
            if (own) {
              const c0 = cmdName(textOf(msg.message)); who = ownNum();
              if (!c0 || !perms.can(who, c0)) {   // copy owner's own messages: games + whatever the main owner granted
                const r0 = await handleGame(msg, { sock }).catch(() => 'game:error');
                if (!r0.startsWith('ignored')) console.log(tag + 'result(game):', r0);
                continue;
              }
            } else {
              const gg = gate(msg, perms); if (!gg.run) continue; gm = gg.msg; who = gg.who;
            }
            let r = await handleGame(gm, { sock, store, who }).catch(() => 'game:error');
            if (r.startsWith('ignored')) r = await handleGames2(gm, { sock, store, who }).catch(() => 'game:error');
            if (r.startsWith('ignored')) {
              const mn = await handleMenu(gm, { sock, store }).catch(() => ({ kind: 'none' }));
              if (mn.kind === 'shown') r = 'menu';
              else if (mn.kind === 'usage') { await sock.sendMessage(jid, { text: BOT_MARK + mn.text }, { quoted: gm }); r = 'menu-usage'; }
              else if (mn.kind === 'run') {
                const c2 = cmdName(mn.text);
                if (c2 && perms.can(who, c2)) gm = { ...gm, message: { conversation: mn.text } };   // run only what they may
                else { await sock.sendMessage(jid, { text: BOT_MARK + 'الأمر ده مش مسموح ليك يا صاحبي 🙏 صاحب البوت يديهولك بـ .سماح' }, { quoted: gm }); r = 'menu-denied'; }
              }
            }
            if (r.startsWith('ignored')) r = await handleOwner(gm, octx()).catch(() => 'owner:error');
            if (r.startsWith('ignored')) r = await handle(gm, { sock, log: (...a) => console.log(...a), download: dl });
            console.log(tag + 'result(other):', r);
            continue;
          }
          console.log(tag + 'owner-on-copy');
        }
        if (!msg.key?.fromMe) {   // someone else: games only unless the owner granted more (see access.js)
          if (type !== 'notify' || age > 60) continue;
          { const ib = await handleInbound(msg, { sock, store, notify: (t) => { if (OWNER_NUMBER) sock.sendMessage(OWNER_NUMBER + '@s.whatsapp.net', { text: BOT_MARK + t }).catch(() => {}); } }).catch((e) => { console.log('inbound error:', e.message); return 'ignored:error'; });
            if (!ib.startsWith('ignored')) { console.log(tag + 'result(in):', ib); continue; } }
          const g = gate(msg, perms);
          if (!g.run) continue;
          let r = await handleGame(g.msg, { sock, store, who: g.who }).catch((e) => 'game:error');
          if (r.startsWith('ignored')) r = await handleGames2(g.msg, { sock, store, who: g.who }).catch(() => 'game:error');
          if (r.startsWith('ignored')) {
            const mn = await handleMenu(g.msg, { sock, store }).catch(() => ({ kind: 'none' }));
            if (mn.kind === 'shown') r = 'menu';
            else if (mn.kind === 'usage') { await sock.sendMessage(jid, { text: BOT_MARK + mn.text }, { quoted: g.msg }); r = 'menu-usage'; }
            else if (mn.kind === 'run') {
              const c2 = cmdName(mn.text);
              if (c2 && perms.can(g.who, c2)) g.msg = { ...g.msg, message: { conversation: mn.text } };   // run only what they may
              else { await sock.sendMessage(jid, { text: BOT_MARK + 'الأمر ده مش مسموح ليك يا صاحبي 🙏' }, { quoted: g.msg }); r = 'menu-denied'; }
            }
          }
          if (r.startsWith('ignored')) r = await handleOwner(g.msg, octx()).catch(() => 'owner:error');
          if (r.startsWith('ignored')) r = await handle(g.msg, { sock, log: (...a) => console.log(...a), download: (m) => downloadMediaMessage(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }) });
          console.log(tag + 'result(other):', r);
          continue;
        }
        { const t0 = textOf(msg.message || {}).trim(), om0 = t0.match(/^\.(اضف_مالك|إضف_مالك|ضيف_مالك|شيل_مالك|احذف_مالك|المالكين)(?:\s+(\S+))?$/), om = om0 ? [t0, /^(اضف|إضف|ضيف)/.test(om0[1]) ? 'اضف' : om0[1] === 'المالكين' ? 'قايمة' : 'حذف', om0[2]] : t0.match(/^\.(?:مالك|ملاك)(?:\s+(\S+)(?:\s+(\S+))?)?$/);
          if (isMain && om && store) {
            const say0 = (x) => sock.sendMessage(jid, { text: BOT_MARK + x }, { quoted: msg });
            const nrm = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (/^01\d{9}$/.test(d)) d = '20' + d.slice(1); return d; };
            const d0 = store.data(); d0.owners = d0.owners || [];
            if (!om[1] || om[1] === 'قايمة') await say0('👑 المالكين: ' + ([OWNER_NUMBER || ownNum(), ...d0.owners].join('، ')));
            else if (viaExtra) await say0('إدارة المالكين للمالك الأساسي بس 🙏');
            else if (/^(اضف|اضافة|إضافة|ضيف)$/.test(om[1]) && /^\d{10,15}$/.test(nrm(om[2]))) { const n = nrm(om[2]); if (!d0.owners.includes(n)) d0.owners.push(n); store.log('owner-add', n.slice(-4)); store.touch(); await say0('تمام 👑 ' + n + ' بقى مالك'); }
            else if (/^(حذف|شيل|ازالة|إزالة)$/.test(om[1]) && /^\d{10,15}$/.test(nrm(om[2]))) { const n = nrm(om[2]); d0.owners = d0.owners.filter((x) => x !== n); store.log('owner-del', n.slice(-4)); store.touch(); await say0('اتشال من المالكين ✅'); }
            else await say0('الاستخدام:\n.اضف_مالك 01012345678\n.شيل_مالك 01012345678\n.المالكين');
            console.log(tag + 'result: owners'); continue;
          } }
        if ((viaOwner || ownerOnCopy) && store) { try { watch(sock, store, msg, OWNER_NUMBER || ownNum()); } catch (e) { /* ignore */ } }
        { const mn = await handleMenu(msg, { sock, store }).catch((e) => ({ kind: 'none' }));
          if (mn.kind === 'shown') { console.log(tag + 'result: menu'); continue; }
          if (mn.kind === 'usage') { await sock.sendMessage(jid, { text: BOT_MARK + mn.text }, { quoted: msg }); continue; }
          if (mn.kind === 'run') msg = { ...msg, message: { conversation: mn.text } }; }
        { const mc = await handleModCmd(msg, { sock, store }).catch((e) => { console.log('modcmd error:', e.message); return 'mod:error'; });
          if (!mc.startsWith('ignored')) { console.log(tag + 'result:', mc); continue; } }
        { const xm = await handleMentionCmd(msg, { sock, store, ownerDigits: OWNER_NUMBER || ownNum() }).catch((e) => { console.log('mention error:', e.message); return 'mention:error'; });
          if (!xm.startsWith('ignored')) { console.log(tag + 'result:', xm); continue; } }
        { const gr = await handleGroup(msg, { sock }).catch((e) => 'group:error');
          if (!gr.startsWith('ignored')) { console.log(tag + 'result:', gr); continue; } }
        { const p = await handlePerm(msg, { perms, reply: (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg }) }).catch((e) => 'perm:error');
          if (!p.startsWith('ignored')) { console.log(tag + 'result:', p); continue; } }
        if (isMain && manager) {
          const a = await handleAdmin(msg, { manager, isMain, ownNumber: OWNER_NUMBER, reply: (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg }) }).catch((e) => { console.log('admin error:', e.message); return 'admin:error'; });
          if (!a.startsWith('ignored')) { console.log('result:', a); continue; }
        }
        { const g = await handleGame(msg, { sock, store, who: OWNER_NUMBER || ownNum() }).catch((e) => { console.log('game error:', e.message); return 'game:error'; });
          if (!g.startsWith('ignored')) { console.log(tag + 'result:', g); continue; } }
        { const g2 = await handleGames2(msg, { sock, store, who: OWNER_NUMBER || ownNum() }).catch((e) => 'game:error');
          if (!g2.startsWith('ignored')) { console.log(tag + 'result:', g2); continue; } }
        { const ai2 = await handleAI(msg, octx()).catch((e) => { console.log('ai error:', e.message); return 'ai:error'; });
          if (!ai2.startsWith('ignored')) { console.log(tag + 'result:', ai2); continue; } }
        { const ow = await handleOwner(msg, octx()).catch((e) => { console.log('owner error:', e.message); return 'owner:error'; });
          if (!ow.startsWith('ignored')) { console.log(tag + 'result:', ow); continue; } }
        const r = await handle(msg, {
          sock, log: (...a) => console.log(...a),
          download: (m) => downloadMediaMessage(m, 'buffer', {}, { logger: log, reuploadRequest: sock.updateMediaMessage }),
        });
        console.log(tag + 'result:', r);
      }
    });
  }
  try { await open(); } catch (e) { console.log(tag + 'first open failed:', e.message); scheduleReopen(3000); }
  // Watchdog: a socket stuck connecting, or one whose websocket silently died, is reopened (idle copies used to stay dead).
  watchdog = setInterval(() => {
    if (stopped || reopenTimer) return;
    const wsOpen = !!(sock && sock.ws && (sock.ws.readyState === 1 || sock.ws.isOpen));
    const stuck = !connected && !!(sock && sock.authState && sock.authState.creds.registered) && Date.now() - lastOpenAt > 150000;
    const dead = connected && sock && sock.ws && sock.ws.readyState !== undefined && !wsOpen;
    if (stuck || dead) { console.log(tag + 'watchdog reopen (' + (stuck ? 'stuck' : 'ws dead') + ')'); connected = false; scheduleReopen(1000); }
  }, 60000);
  if (watchdog.unref) watchdog.unref();
  return { stop: () => { stopped = true; clearTimeout(reopenTimer); clearInterval(watchdog); try { sock && sock.end(undefined); } catch (e) { /* ignore */ } } };
}

async function start() {
  // DATABASE_URL set => sessions stored in Postgres (hosts with temporary disk); else ./auth files (main only).
  if (process.env.DATABASE_URL) {
    kv = await pgKv(process.env.DATABASE_URL);
    // One-shot session reset: when RESET_TOKEN changes, wipe the MAIN session once so a fresh pairing happens (friends untouched).
    const tok = process.env.RESET_TOKEN;
    if (tok && (await kv.get('reset_token')) !== tok) {
      await kv.clearPrefix('wa');
      await kv.set('reset_token', tok);
      console.log('session reset for token', tok);
    }
    const MAX_FRIENDS = Math.max(0, parseInt(process.env.MAX_FRIENDS || '30', 10) || 30);
    const MEM_LIMIT_MB = parseInt(process.env.MEM_LIMIT_MB || '0', 10) || 0; // 0 = no guard; set to the plan's RAM minus headroom once known
    manager = createSessionManager({
      kv, ownNumber: [PAIR_NUMBER].filter(Boolean), max: MAX_FRIENDS,   // only the bot's own number can never be a copy; the owner may install his own number
      memOk: () => !MEM_LIMIT_MB || process.memoryUsage().rss / 1048576 < MEM_LIMIT_MB,
      spawn: (entry, hooks) => runSession({ prefix: entry.prefix, pairNumber: entry.pairNumber, isMain: false, hooks }),
      notify: (t) => { if (mainSock && mainJid) mainSock.sendMessage(mainJid, { text: BOT_MARK + t }).catch(() => {}); },
    });
  }
  await runSession({ prefix: 'wa', pairNumber: PAIR_NUMBER, isMain: true });
  // Capacity telemetry (numbers only): memory and session count every 5 min, so the free-plan ceiling can be read from the logs.
  let lastRss = 0;
  setInterval(() => {
    const m = process.memoryUsage(), n = manager ? manager.count() : 0, rss = Math.round(m.rss / 1048576);
    console.log(`mem rss=${rss}MB heap=${Math.round(m.heapUsed / 1048576)}MB friends=${n} perSession~${n ? Math.round(rss / (n + 1)) : rss}MB delta=${rss - lastRss}MB`);
    lastRss = rss;
  }, 5 * 60 * 1000).unref();
  if (manager) console.log('friend sessions restored:', await manager.load());
}
start();
