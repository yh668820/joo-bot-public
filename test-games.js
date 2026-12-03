process.env.GAMES_MODE = 'image';
const assert = require('assert');
const { handleGame, parseGame, GAMES, xoWinner, flapGap, QUIZ, _sess } = require('./games');
const { createStore } = require('./store');
(async () => {
  assert.equal(parseGame('.سلوت').game.id, 'slots'); assert.equal(parseGame('.إكس 5').game.id, 'xo'); assert.equal(parseGame('.اكس 5').arg, '5'); assert.equal(parseGame('سلوت'), null);
  assert.equal(parseGame('.بيانو 2 4 1').arg, '2 4 1'); assert.equal(parseGame('.العاب').kind, 'list'); assert.equal(parseGame('.هزار'), null);
  assert(QUIZ.every((q) => q[1].length === 4 && q[2] === 0));
  const sent = []; const sock = { sendMessage: async (j, c, o) => { if (c.image) { assert(Buffer.isBuffer(c.image) && c.image.slice(1, 4).toString() === 'PNG' && c.caption.startsWith('\u200B')); sent.push(c.caption); } else { assert(c.text); sent.push(c.text); } }, relayMessage: async () => { throw new Error('relay must not be used'); } };
  const store = createStore({}); let n = 0;
  const mk = (t, fromMe = true, jid = 'a@s.whatsapp.net') => ({ key: { fromMe, remoteJid: jid }, message: { conversation: t } });
  const run = async (t, o = {}) => { const r = await handleGame(mk(t), { sock, store, who: 'u1', mode: 'image', now: () => 1000 + (n++), ...o }); return [r, sent[sent.length - 1]]; };
  assert.equal(await handleGame(mk('.سلوت', false), { sock }), 'ignored:not-game');
  { const r = await run('.دينو', { mode: 'link' }); assert.equal(r[0], 'game:link:dino'); assert(r[1].includes('https://yh668820.github.io/joo-games/dino.html')); const q = await run('.كويز', { mode: 'link' }); assert.equal(q[0], 'game:quiz:ask'); }
  assert.equal((await run('.سلوت', { mode: 'off' }))[0], 'game:off');
  // slots
  assert((await run('.سلوت', { rand: () => 0 }))[0] === 'game:slots:win' && store.points.get('u1') === 8);
  assert((await run('.العاب'))[1].includes('.اكس'));
  { const before = sent.length; await run('.كويز', { mode: 'text' }); assert(sent.length === before + 1); }
  // xo: always pick first free cell, computer deterministic (rand 0.5 -> no random move)
  let r = await run('.اكس'); assert.equal(r[0], 'game:xo:start'); assert(r[1].includes('.اكس'));
  assert.equal((await run('.اكس 11'))[0], 'game:xo:bad');
  assert.equal((await run('.اكس ٥', { rand: () => 0.5 }))[0], 'game:xo:move');
  assert.equal((await run('.اكس 5'))[0], 'game:xo:taken');
  // full XO playthroughs below
  assert.equal(xoWinner(['X','X','X',null,null,null,null,null,null]), 'X');
  // dino
  r = await run('.دينو', { rand: () => 0 }); assert.equal(r[0], 'game:dino:start'); // cactus -> نط
  assert.equal((await run('.دينو اتحني', { rand: () => 0 }))[0], 'game:dino:over');
  await run('.دينو', { rand: () => 0 }); for (let i = 0; i < 9; i++) assert.equal((await run('.دينو نط', { rand: () => 0 }))[0], 'game:dino:move'); assert.equal((await run('.دينو 1', { rand: () => 0 }))[0], 'game:dino:win');
  // flappy
  r = await run('.طائر', { rand: () => 0 }); assert.equal(r[0], 'game:flappy:start'); // gap rows 1-2
  assert.equal((await run('.طائر 9'))[0], 'game:flappy:bad'); assert.equal((await run('.طائر 1', { rand: () => 0 }))[0], 'game:flappy:move');
  assert.equal((await run('.طائر 5'))[0], 'game:flappy:far'); assert.equal((await run('.طائر 4'))[0], 'game:flappy:far');
  for (let b = 1; b <= 5; b++) for (let k = 0; k < 20; k++) { const g = flapGap(b, Math.random); assert(g >= 1 && g <= 4 && g <= b + 2 && g + 1 >= b - 2); }
  // sonic: rand 0 -> shuffle keeps order [trap, r3, r1] reversed? just test flow via cash/over
  await run('.سونيك'); const s0 = [..._sess.entries()].find(([k]) => k.endsWith('|sonic'))[1]; const tunnel = s0.o.indexOf('r3') + 1;
  assert.equal((await run('.سونيك ' + tunnel))[0], 'game:sonic:move'); assert.equal((await run('.سونيك خلاص'))[0], 'game:sonic:cash');
  await run('.سونيك'); const s1 = [..._sess.entries()].find(([k]) => k.endsWith('|sonic'))[1]; assert.equal((await run('.سونيك ' + (s1.o.indexOf('trap') + 1)))[0], 'game:sonic:over');
  // piano
  await run('.بيانو'); const sp = [..._sess.entries()].find(([k]) => k.endsWith('|piano'))[1];
  assert.equal((await run('.بيانو ' + sp.seq.join(' ')))[0], 'game:piano:move'); assert.equal((await run('.بيانو 9 9 9 9'))[0], 'game:piano:over');
  // quiz
  await run('.كويز'); const sq = [..._sess.entries()].find(([k]) => k.endsWith('|quiz'))[1]; const ok = sq.opts.findIndex((x) => x.ok) + 1;
  const before = store.points.get('u1'); assert.equal((await run('.كويز ' + ok))[0], 'game:quiz:win'); assert.equal(store.points.get('u1'), before + 3);
  await run('.كويز'); assert.equal((await run('.كويز 9'))[0], 'game:quiz:bad');
  assert.equal((await run('.كويز'))[0] , 'game:quiz:ask');
  assert.equal((await handleGame(mk('.اكس 3', true, 'b@g.us'), { sock, store, who: 'u1' })), 'game:xo:nogame'); // sessions are per chat
  assert(GAMES.length === 10);
  console.log('games tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
