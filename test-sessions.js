const assert = require('assert');
const { createSessionManager } = require('./sessions');
const { parseAdmin, normalizeNumber, handleAdmin } = require('./admin');
const { useKvAuthState } = require('./dbauth');

const store = new Map();
const kv = {
  get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); }, del: async (k) => { store.delete(k); },
  clearPrefix: async (p) => { for (const k of [...store.keys()]) if (k.startsWith(p + ':')) store.delete(k); },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // --- parsing
  assert.deepStrictEqual(parseAdmin('.تنصيب 0101 234 5678'), { kind: 'install', arg: '0101 234 5678' });
  assert.deepStrictEqual(parseAdmin('.قائمة'), { kind: 'list' });
  assert.equal(parseAdmin('.بوت'), null); assert.equal(parseAdmin('.اختار شاي ولا قهوة'), null);
  assert.equal(normalizeNumber('01012345678'), '201012345678');
  assert.equal(normalizeNumber('+20 101 234 5678'), '201012345678');
  assert.equal(normalizeNumber('0044 7700 900123'), '447700900123');

  // --- prefix isolation in the key store
  const main = await useKvAuthState(kv, 'wa'); await main.saveCreds();
  const fr = await useKvAuthState(kv, 'f201012345678'); await fr.saveCreds();
  await fr.state.keys.set({ 'pre-key': { 1: { private: Buffer.from('a'), public: Buffer.from('b') } } });
  const before = [...store.keys()].filter((k) => k.startsWith('wa:')).length;
  await kv.clearPrefix('f201012345678');
  assert.ok(![...store.keys()].some((k) => k.startsWith('f201012345678:')), 'friend keys wiped');
  assert.equal([...store.keys()].filter((k) => k.startsWith('wa:')).length, before, 'main keys untouched');

  // --- manager with a fake socket
  const events = []; const handles = new Map(); const notes = [];
  let t = 1_000_000;
  const mgr = createSessionManager({
    kv, ownNumber: '201285853482', max: 2, cooldownMs: 600000, hourlyMax: 6, pendingTtlMs: 150, codeWaitMs: 100, now: () => t,
    notify: (x) => notes.push(x),
    spawn: async (entry, hooks) => {
      events.push(entry); handles.set(entry.number, hooks);
      if (entry.pairNumber) setTimeout(() => hooks.onCode('ABCD1234'), 10);
      return { stop: async () => { events.push({ stopped: entry.number }); } };
    },
  });
  assert.equal((await mgr.install('abc')).reason, 'bad-number');
  assert.equal((await mgr.install('+20 128 585 3482')).reason, 'own-number');   // the bot's own number stays blocked
  { const ro = await mgr.install('+20 127 359 7320'); assert.ok(ro.ok && ro.code === 'ABCD1234', 'owner may install his own number');
    await handles.get('201273597320').onLinked();
    assert.equal((await mgr.remove('201273597320')).ok, true); notes.length = 0; }   // freed again for the cap flow below
  let r = await mgr.install('201011111111');
  assert.ok(r.ok && r.code === 'ABCD1234');
  assert.equal((await mgr.install('201011111111')).reason, 'exists');
  await handles.get('201011111111').onLinked(); await handles.get('201011111111').onLinked();
  assert.equal(notes.filter((n) => n.includes('اتربط')).length, 1, 'linked notice once');
  r = await mgr.install('201022222222'); assert.ok(r.ok);
  assert.equal((await mgr.install('201033333333')).reason, 'cap');
  // unlinked pending pairing expires and is wiped, freeing a slot
  await sleep(300);
  assert.equal(mgr.count(), 1, 'expired pending removed');
  assert.ok(notes.some((n) => n.includes('الكود خلص')));
  assert.equal((await mgr.install('201022222222')).reason, 'cooldown');
  t += 11 * 60 * 1000;
  assert.ok((await mgr.install('201022222222')).ok === true);
  await handles.get('201022222222').onLinked();
  assert.equal((await mgr.install('201044444444')).reason, 'cap');
  assert.equal(mgr.list().length, 2);
  assert.ok(!JSON.stringify(mgr.list()).includes('2010111'), 'numbers masked in list');
  // logout of one friend does not touch the other or main
  await handles.get('201011111111').onGone('logged out');
  assert.equal(mgr.count(), 1);
  assert.ok([...store.keys()].some((k) => k.startsWith('wa:')), 'main still stored');
  // restart: only linked friends are re-spawned, with no pairing request
  events.length = 0;
  const mgr2 = createSessionManager({ kv, spawn: async (e) => { events.push(e); return { stop() {} }; } });
  assert.equal(await mgr2.load(), 1);
  assert.equal(events[0].pairNumber, '');

  // --- admin handler: owner + main only, code goes to the owner's chat only
  const sent = []; const reply = async (x) => sent.push(x);
  const msg = (text, fromMe = true) => ({ key: { fromMe, remoteJid: 'x@s.whatsapp.net' }, message: { conversation: text } });
  assert.equal(await handleAdmin(msg('.تنصيب 01099999999', false), { manager: mgr, reply, isMain: true }), 'ignored:not-admin');
  assert.equal(await handleAdmin(msg('.تنصيب 01099999999'), { manager: mgr, reply, isMain: false }), 'ignored:not-admin');
  assert.equal(await handleAdmin(msg('\u200B.تنصيب 01099999999'), { manager: mgr, reply, isMain: true }), 'ignored:own-output');
  assert.equal(await handleAdmin(msg('.بوت'), { manager: mgr, reply, isMain: true }), 'ignored:not-admin');
  const res = await handleAdmin(msg('.تنصيب 01099999999'), { manager: mgr, reply, isMain: true });
  assert.equal(res, 'admin:install:ok'); assert.ok(sent[0].includes('ABCD1234'));
  assert.equal(await handleAdmin(msg('.قائمة'), { manager: mgr, reply, isMain: true }), 'admin:list');
  // memory guard
  const mgr4 = createSessionManager({ kv: { ...kv }, max: 30, memOk: () => false, spawn: async () => ({ stop() {} }) });
  assert.equal((await mgr4.install('201066660001')).reason, 'memory');
  // cap 30
  const mgr5 = createSessionManager({ kv: { ...kv }, max: 30, hourlyMax: 1000, cooldownMs: 0, pendingTtlMs: 5000, codeWaitMs: 50, spawn: async (e, h) => { setTimeout(() => h.onCode('Z'), 1); return { stop() {} }; } });
  for (let i = 0; i < 30; i++) assert.ok((await mgr5.install('2010777' + String(10000 + i))).ok);
  assert.equal((await mgr5.install('201077799999')).reason, 'cap');
  // hourly cap
  const kv3 = { ...kv }; const mgr3 = createSessionManager({ kv: kv3, max: 10, hourlyMax: 2, cooldownMs: 0, pendingTtlMs: 1000, codeWaitMs: 50,
    spawn: async (e, h) => { setTimeout(() => h.onCode('Z'), 5); return { stop() {} }; } });
  assert.ok((await mgr3.install('201055550001')).ok); assert.ok((await mgr3.install('201055550002')).ok);
  assert.equal((await mgr3.install('201055550003')).reason, 'hourly');
  console.log('SESSION TESTS PASSED');
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
