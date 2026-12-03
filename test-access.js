const assert = require('assert');
const { createPerms, handlePerm, gate, senderOf } = require('./access');
(async () => {
  const store = {}; const kv = { get: async (k) => store[k] ?? null, set: async (k, v) => { store[k] = v; } };
  const p = createPerms({ kv, key: 'wa:perm' });
  assert(p.can('201011111111', '.سلوت')); assert(!p.can('201011111111', 'هزار')); assert(!p.can('201011111111', 'بروفايل'));
  await p.grant('201011111111', 'هزار'); assert(p.can('201011111111', 'هزار')); assert(!p.can('201022222222', 'هزار'));
  await p.revoke('201011111111', 'هزار'); assert(!p.can('201011111111', 'هزار'));
  await p.revoke('201011111111', 'سلوت'); assert(!p.can('201011111111', 'سلوت')); assert(p.can('201022222222', 'سلوت'));
  await p.grant('201011111111', 'سلوت'); assert(p.can('201011111111', 'سلوت'));
  assert.equal((await p.grant('201011111111', 'تنصيب')).ok, false); assert(!p.can('201011111111', 'سماح'));
  await p.grant('201011111111', 'بروفايل');
  const p2 = createPerms({ kv, key: 'wa:perm' }); await p2.load(); assert(p2.can('201011111111', 'بروفايل')); // persisted
  const sent = []; const reply = async (t) => sent.push(t);
  const own = (t) => ({ key: { fromMe: true, remoteJid: 'x@s.whatsapp.net' }, message: { conversation: t } });
  assert.equal(await handlePerm(own('.سماح 01033333333 هزار'), { perms: p, reply }), 'perm:grant');
  assert(p.can('201033333333', 'هزار'));
  assert.equal(await handlePerm(own('.منع 01033333333 هزار'), { perms: p, reply }), 'perm:revoke'); assert(!p.can('201033333333', 'هزار'));
  assert.equal(await handlePerm(own('.سماح 01033333333 تنصيب'), { perms: p, reply }), 'perm:owner-only');
  assert.equal(await handlePerm({ key: { fromMe: false }, message: { conversation: '.سماح 01033333333 هزار' } }, { perms: p, reply }), 'ignored:not-perm'); // others can't grant
  const other = (t, j = '201044444444@s.whatsapp.net', g) => ({ key: { fromMe: false, remoteJid: g || j, participant: g ? j : undefined }, message: { conversation: t } });
  assert(gate(other('.سلوت'), p, { now: () => 1e6 }).run);
  assert(!gate(other('.سلوت'), p, { now: () => 1e6 + 100 }).run); // throttled
  assert(!gate(other('.هزار'), p, { now: () => 2e6 }).run); assert(!gate(other('.تنصيب 0101'), p, { now: () => 3e6 }).run);
  assert(!gate(other('hello'), p, { now: () => 4e6 }).run);
  const g = gate(other('.سلوت', '201055555555@s.whatsapp.net', '123@g.us'), p, { now: () => 5e6 }); assert(g.run && g.who === '201055555555' && g.msg.key.fromMe);
  assert(gate(other('.بروفايل', '201011111111@s.whatsapp.net'), p, { now: () => 6e6 }).run); // granted
  assert.equal(senderOf({ key: { remoteJid: '9@lid', remoteJidAlt: '201066666666@s.whatsapp.net' } }), '201066666666');
  console.log('access tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
