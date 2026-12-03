const assert = require('assert');
const { createStore } = require('./store'); const { createScheduler } = require('./scheduler'); const { handleOwner } = require('./ownercmds');
const { handleInbound, handleParticipants } = require('./inbound'); const { handleGames2 } = require('./games2'); const security = require('./security');
const { parseWhen } = require('./timeparse'); const { REGISTRY } = require('./registry');
(async () => {
  // --- time parsing (Cairo = UTC+2 in December)
  const n0 = Date.parse('2026-12-01T19:50:00Z');
  assert.equal(parseWhen('30د اشرب', n0).at, n0 + 30 * 60000); assert.equal(parseWhen('٢ س x', n0).at, n0 + 2 * 36e5);
  assert.equal(new Date(parseWhen('21:30 x', n0).at).toISOString(), '2026-12-02T19:30:00.000Z'); assert.equal(new Date(parseWhen('بكرة 09:00 y', n0).at).toISOString(), '2026-12-02T07:00:00.000Z');
  assert.equal(parseWhen('blah', n0), null); assert.equal(parseWhen('25:00 x', n0), null);
  // --- harness
  const kvs = {}; const kv = { get: async (k) => kvs[k] ?? null, set: async (k, v) => { kvs[k] = v; }, del: async (k) => { delete kvs[k]; } };
  let clock = n0; const now = () => clock;
  const store = createStore({ kv, key: 'wa:cfg', now }); await store.load();
  const out = []; const sock = { user: { id: '201273597320:5@s.whatsapp.net' },
    sendMessage: async (j, c) => { out.push({ j, ...c }); }, groupMetadata: async () => ({ subject: 'الشلة', participants: [{ id: '201273597320@s.whatsapp.net', admin: 'admin' }, { id: '201011111111@s.whatsapp.net', admin: 'admin' }, { id: '201022222222@s.whatsapp.net' }] }),
    groupParticipantsUpdate: async (g, l, a) => { out.push({ upd: a, l }); return l.map(() => ({ status: '200' })); } };
  const sched = createScheduler({ store, send: (j, t) => sock.sendMessage(j, { text: t }), now });
  const octx = { sock, store, sched, now, download: async () => Buffer.from(''), fetchJson: async (u) => (u.includes('geocoding') ? { results: [{ name: 'القاهرة', latitude: 30, longitude: 31 }] } : { current: { temperature_2m: 24.4, relative_humidity_2m: 50, wind_speed_10m: 9, weather_code: 0 } }) };
  const own = (t, j = 'a@s.whatsapp.net', ctx) => ({ key: { fromMe: true, remoteJid: j }, message: ctx ? { extendedTextMessage: { text: t, contextInfo: ctx } } : { conversation: t } });
  const last = () => out[out.length - 1];
  const run = async (t, j, ctx) => handleOwner(own(t, j, ctx), octx);
  // --- basics
  assert.equal(await run('.وقت'), 'owner:time'); assert(last().text.includes('الساعة'));
  assert.equal(await run('.تاريخ'), 'owner:date');
  assert.equal(await run('.طقس القاهرة'), 'owner:weather'); assert(last().text.includes('24°'));
  assert.equal(await run('.حالة'), 'owner:status'); assert.equal(await run('.احصائيات'), 'owner:stats'); assert.equal(await run('.اعدادات'), 'owner:settings');
  // not owner / not new commands ignored
  assert.equal(await handleOwner({ key: { fromMe: false, remoteJid: 'a@s.whatsapp.net' }, message: { conversation: '.وقت' } }, octx), 'ignored:not-owner-cmd');
  assert.equal(await run('.بوت'), 'ignored:not-owner-cmd'); assert.equal(await run('hello'), 'ignored:not-owner-cmd');
  // --- reminders / schedule
  assert.equal(await run('.تذكير 30د اشرب مياه'), 'owner:sched-ok'); assert.equal(sched.list().length, 1);
  assert.equal(await run('.تذكير 5ث x'), 'owner:sched-too-soon'); assert.equal(await run('.تذكير'), 'owner:usage');
  assert.equal(await run('.جدولة 1س صباح الخير'), 'owner:sched-ok'); assert.equal(await run('.تنبيهات'), 'owner:alerts');
  clock += 31 * 60000; assert.equal(await sched.tick(), 1); assert(out.some((o) => o.text && o.text.includes('⏰ تذكير: اشرب مياه'))); assert.equal(sched.list().length, 1);
  const id = sched.list()[0].id; assert.equal(await run('.تنبيهات الغاء ' + id), 'owner:alert-cancel'); assert.equal(sched.list().length, 0);
  for (let i = 0; i < 20; i++) sched.add({ kind: 'sched', jid: 'a', at: clock + 1e6, text: 'x' }); assert.equal(await run('.تذكير 1س y'), 'owner:sched-cap'); sched.list().length = 0;
  // --- tasks
  assert.equal(await run('.مهام اضف اشتري لبن'), 'owner:task-add'); assert.equal(await run('.مهام'), 'owner:task-list'); assert(last().text.includes('اشتري لبن'));
  const tid = store.data().tasks[0].id; assert.equal(await run('.مهام تم ' + tid), 'owner:task-تم'); assert.equal(await run('.مهام حذف ' + tid), 'owner:task-حذف');
  // --- rules + auto-reply (opt-in, per chat, cooldown)
  const chat = '201022222222@s.whatsapp.net';
  assert.equal(await run('.ردود اضف سعر | بـ 100 جنيه', chat), 'owner:rule-add');
  const inc = (t, j = chat, p) => ({ key: { fromMe: false, remoteJid: j, participant: p }, message: { conversation: t } });
  assert.equal(await handleInbound(inc('كام السعر؟'), { sock, store, now }), 'ignored:inbound'); // auto is off
  assert.equal(await run('.تلقائي تشغيل', chat), 'owner:auto');
  assert(( await handleInbound(inc('كام السعر؟'), { sock, store, now })).startsWith('rule:')); assert(last().text.includes('100 جنيه'));
  assert.equal(await handleInbound(inc('السعر ايه'), { sock, store, now }), 'ignored:inbound'); // cooldown
  clock += 31000; assert(( await handleInbound(inc('السعر'), { sock, store, now })).startsWith('rule:'));
  assert.equal(await handleInbound({ key: { fromMe: true, remoteJid: chat }, message: { conversation: 'السعر' } }, { sock, store, now }), 'ignored:own');
  const rid = store.chat(chat).rules[0].id; assert.equal(await run('.ردود حذف ' + rid, chat), 'owner:rule-del');
  // --- security in groups
  const g = '120@g.us', spammer = '201022222222@s.whatsapp.net', adm = '201011111111@s.whatsapp.net';
  assert.equal(await run('.تفعيل رابط', 'a@s.whatsapp.net'), 'owner:not-group');
  assert.equal(await run('.تفعيل حماية', g), 'owner:sec-all');
  const gm = (t, p = spammer) => ({ key: { fromMe: false, remoteJid: g, participant: p, id: 'M' + Math.random() }, message: { conversation: t } });
  assert.equal(await handleInbound(gm('اتفضلوا https://spam.example'), { sock, store, now }), 'sec:warned');
  assert(out.some((o) => o.delete)); assert(last().text.includes('1/3'));
  assert.equal(await handleInbound(gm('اتفضلوا https://spam.example', adm), { sock, store, now }), 'ignored:inbound'); // admins exempt
  assert.equal(await handleInbound(gm('www.x.com'), { sock, store, now }), 'sec:warned'); assert.equal(await handleInbound(gm('a.io'), { sock, store, now }), 'sec:removed');
  assert(out.some((o) => o.upd === 'remove')); assert.equal(store.chat(g).warns[spammer], undefined);
  // flood + spam
  let r; for (let i = 0; i < 7; i++) { clock += 500; r = await handleInbound(gm('رسالة رقم ' + i), { sock, store, now }); } assert(r === 'sec:warned' || r === 'sec:removed');
  clock += 60000; store.chat(g).warns = {}; for (let i = 0; i < 4; i++) { clock += 2000; r = await handleInbound(gm('كرر'), { sock, store, now }); } assert.equal(r, 'sec:warned');
  // bad words
  assert.equal(await run('.كلمات اضف ممنوعة', g), 'owner:word-add'); assert.equal(await run('.تفعيل كلمات', g), 'owner:sec-badwords'); clock += 60000;
  assert.equal(await handleInbound(gm('دي كلمة ممنوعة'), { sock, store, now }), 'sec:warned');
  // bot not admin => no action
  const sock2 = { ...sock, groupMetadata: async () => ({ participants: [{ id: '201273597320@s.whatsapp.net' }, { id: spammer }] }) };
  require('./groupinfo').forget(g); clock += 60000; assert.equal(await handleInbound(gm('https://z.com'), { sock: sock2, store: store, now }), 'sec:not-admin');
  require('./groupinfo').forget(g);
  // mute
  assert.equal(await run('.كتم ' + '01022222222', g, undefined), 'owner:mute'); assert.equal(await handleInbound(gm('هاي'), { sock, store, now }), 'sec:muted-delete');
  assert.equal(await run('.كتم 01022222222', g), 'owner:mute'); assert.equal(await run('.كتم 01011111111', g), 'owner:protected');
  store.chat(g).warns = {};
  // manual warn
  assert.equal(await run('.تحذير 01022222222', g), 'owner:warn'); assert.equal(await run('.تحذير 01022222222', g), 'owner:warn'); assert.equal(await run('.تحذير 01022222222', g), 'owner:warn-kick');
  assert.equal(await run('.تحذير 01022222222', 'a@s.whatsapp.net'), 'owner:not-group');
  // welcome / goodbye
  assert.equal(await handleParticipants({ id: g, participants: [spammer], action: 'add' }, { sock, store }), 'welcome');
  await run('.ترحيب أهلا {name} في {group}', g); await run('.تفعيل ترحيب', g); await run('.وداع مع السلامة {name}', g); await run('.تفعيل وداع', g);
  assert.equal(await handleParticipants({ id: g, participants: [{ id: spammer }], action: 'add' }, { sock, store }), 'welcome'); assert(last().text.includes('في الشلة') && last().mentions[0] === spammer);
  assert.equal(await handleParticipants({ id: g, participants: [spammer], action: 'remove' }, { sock, store }), 'goodbye');
  // log + persistence
  assert.equal(await run('.السجل'), 'owner:log'); assert(last().text.includes('security'));
  await store.flush(); const s2 = createStore({ kv, key: 'wa:cfg', now }); await s2.load(); assert(s2.chat(g).sec.welcome && s2.chat(g).words.includes('ممنوعة'));
  // --- media with real sharp
  const sharp = require('sharp'); const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#ff0000' } }).png().toBuffer();
  const mctx = { ...octx, download: async () => png };
  const qimg = { key: { fromMe: true, remoteJid: 'a@s.whatsapp.net' }, message: { extendedTextMessage: { text: '.ملصق', contextInfo: { stanzaId: 'Q', quotedMessage: { imageMessage: { mediaKey: Buffer.from('k') } } } } } };
  assert.equal(await handleOwner(qimg, mctx), 'owner:sticker'); const st = last().sticker; assert(Buffer.isBuffer(st)); assert.equal((await sharp(st).metadata()).width, 512);
  const ownImg = { key: { fromMe: true, remoteJid: 'a@s.whatsapp.net' }, message: { imageMessage: { caption: '.ضغط', mediaKey: Buffer.from('k') } } };
  assert.equal(await handleOwner(ownImg, mctx), 'owner:compress'); assert(Buffer.isBuffer(last().image));
  const qst = { key: { fromMe: true, remoteJid: 'a@s.whatsapp.net' }, message: { extendedTextMessage: { text: '.صورة', contextInfo: { stanzaId: 'S', quotedMessage: { stickerMessage: { mediaKey: Buffer.from('k') } } } } } };
  const webp = await sharp(png).webp().toBuffer(); assert.equal(await handleOwner(qst, { ...octx, download: async () => webp }), 'owner:to-image');
  assert.equal(await run('.ملصق'), 'owner:media-none');
  // --- games2
  const gmsg = (t, j = 'c@g.us') => ({ key: { remoteJid: j, fromMe: false }, message: { conversation: t } });
  assert.equal(await handleGames2(gmsg('.تحدي'), { sock, store, who: '1' }), 'game2:dare'); assert.equal(await handleGames2(gmsg('.سؤال'), { sock, store, who: '1' }), 'game2:question');
  assert.equal(await handleGames2(gmsg('.خمن'), { sock, store, who: '201055555555', rand: () => 0.4 }), 'game2:guess-start'); // number 9
  assert.equal(await handleGames2(gmsg('.خمن 3'), { sock, store, who: '201055555555' }), 'game2:guess-hint'); assert(last().text.includes('أكبر'));
  assert.equal(await handleGames2(gmsg('.خمن 9'), { sock, store, who: '201055555555' }), 'game2:guess-win'); assert.equal(store.points.get('201055555555'), 10);
  assert.equal(await handleGames2(gmsg('.نقاطي'), { sock, store, who: '201055555555' }), 'game2:points'); assert.equal(await handleGames2(gmsg('.متصدرين'), { sock, store, who: '1' }), 'game2:top'); assert(last().text.includes('201****555'));
  assert.equal(await handleGames2(gmsg('.بوت'), { sock, store, who: '1' }), 'ignored:not-game2');
  // --- registry sanity: every ready command has a handler somewhere
  const handled = new Set(['مالك', 'الصامتين', 'نبه_الصامتين', 'اعتماد_الصامتين', 'طرد_الصامتين', 'منشن', 'كويز', 'طائر', 'سونيك', 'بيانو', 'دينو', 'اكس', 'سلوت', 'العاب', 'تحدي', 'سؤال', 'خمن', 'نقاطي', 'متصدرين', 'بوت', 'اوامر', 'هزار', 'اختار', 'المطور', 'بروفايل', 'عرض', 'وقت', 'تاريخ', 'طقس', 'طرد', 'اضافة', 'ترقية', 'تنزيل', 'قفل', 'فتح', 'تاج', 'لينك', 'حذف', 'اسم', 'وصف', 'تحذير', 'كتم', 'تفعيل', 'تعطيل', 'كلمات', 'ترحيب', 'وداع', 'تذكير', 'جدولة', 'ردود', 'تلقائي', 'مهام', 'تنبيهات', 'ملصق', 'صورة', 'ضغط', 'حالة', 'احصائيات', 'اعدادات', 'السجل', 'menu', 'سماح', 'منع', 'صلاحيات', 'تنصيب', 'الغاء', 'قائمة', 'ai', 'اسأل', 'لخص', 'ترجم', 'صحح', 'كود', 'حلل', 'شخصية', 'ذاكرة', 'نموذج', 'نسخة', 'استرجاع']);
  REGISTRY.filter((c) => c.ready).forEach((c) => assert(handled.has(c.name), 'no handler for ' + c.name));
  console.log('features tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
