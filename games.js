// Chat-native mini-games: plain text and emoji only (no rich/forwarded/interactive message types), so they work on every
// current WhatsApp version, in DMs and groups. One game session per chat per game, kept in memory for 30 minutes.
// Moves are commands too: .اكس 5   .طائر 3   .سونيك 2   .بيانو 2 4 1   .كويز 3   .دينو نط
// Each state is sent as a picture card (normal photo). GAMES_MODE=text forces plain text, off disables; anything else = picture cards.
const { textOf, BOT_MARK } = require('./handler');
const { norm } = require('./registry');
let renderCard = null; try { renderCard = require('./cards').render; } catch (e) { console.log('cards unavailable, text fallback:', e.message); }

const GAMES = [
  { id: 'xo', page: 'xo', cmds: ['اكس', 'إكس'], title: '❌⭕ إكس أو ضدي' },
  { id: 'slots', page: 'slots', cmds: ['سلوت'], title: '🎰 ماكينة السلوت' },
  { id: 'dino', page: 'dino', cmds: ['دينو', 'ديناصور'], title: '🦖 جري الديناصور' },
  { id: 'flappy', page: 'flappy', cmds: ['طائر', 'فلابي'], title: '🐦 الطائر' },
  { id: 'sonic', page: 'sonic', cmds: ['سونيك'], title: '💨 سونيك والحلقات' },
  { id: 'piano', page: 'piano', cmds: ['بيانو'], title: '🎹 بيانو تايلز' },
  { id: 'quiz', cmds: ['كويز'], title: '🧠 الكويز' },
  { id: 'chess', page: 'chess', linkOnly: true, cmds: ['شطرنج', 'الشطرنج'], title: '♟️ شطرنج ضد الكمبيوتر' },
  { id: 'pong', page: 'pong', linkOnly: true, cmds: ['بنج', 'بونج'], title: '🏓 بنج بونج' },
  { id: 'drive', page: 'drive', linkOnly: true, cmds: ['اركيد', 'سباق', 'سيارات'], title: '🏎️ سباق Cyber Drive' },
];
const LIST = [
  'يلا نلعب 🎮 اختار واحدة:',
  '❌⭕ .اكس  إكس أو ضدي',
  '🎰 .سلوت  لفة حظ',
  '🦖 .دينو  اجري وتفادى',
  '🐦 .طائر  عدّي من الفتحة',
  '💨 .سونيك  حلقات وفخاخ',
  '🎹 .بيانو  كرر النغمات',
  '🧠 .كويز  سؤال وإجابة',
  '♟️ .شطرنج  ضد الكمبيوتر',
  '🏓 .بنج  بنج بونج',
  '🏎️ .اركيد  سباق سيارات',
  '🎯 .خمن  خمن الرقم',
  '🔥 .تحدي  🤔 .سؤال',
  '⭐ .نقاطي  🏆 .متصدرين',
].join('\n');
const MSG = { off: 'الألعاب لسه مقفولة يا زعيم 😄 لما تفتحها هتلاقيني جاهز', fail: 'حصلت مشكلة صغيرة في اللعبة 😕 جرّب تاني' };

const COLRED = '#ff8787';
const TTL = 30 * 60 * 1000;
const SESS = new Map();
const getS = (jid, id, now) => { const k = jid + '|' + id, s = SESS.get(k); if (s && now - s.t < TTL) return s; SESS.delete(k); return null; };
const putS = (jid, id, s, now) => { s.t = now; SESS.set(jid + '|' + id, s); if (SESS.size > 500) SESS.delete(SESS.keys().next().value); return s; };
const delS = (jid, id) => SESS.delete(jid + '|' + id);

const ar2en = (s) => String(s || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);
const firstInt = (s) => { const m = ar2en(s).match(/\d+/); return m ? Number(m[0]) : NaN; };
const digitList = (s) => ar2en(s).replace(/[^\d]/g, '').split('').map(Number);
const pick = (a, r) => a[Math.floor(r() * a.length)];
const shuffle = (a, r) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

function parseGame(text) {
  const t = String(text || '').trim();
  if (/^\.(العاب|ألعاب)$/.test(t)) return { kind: 'list' };
  const m = t.match(/^\.(\S+)(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  const g = GAMES.find((x) => x.cmds.some((c) => norm(c) === norm(m[1])));
  return g ? { kind: 'game', game: g, arg: (m[2] || '').trim() } : null;
}

// ---------- X O ----------
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const xoWinner = (b) => { for (const [x, y, z] of LINES) if (b[x] && b[x] === b[y] && b[x] === b[z]) return b[x]; return b.every(Boolean) ? 'draw' : null; };
const xoRender = (b) => [0, 3, 6].map((r) => [0, 1, 2].map((c) => (b[r + c] === 'X' ? '❌' : b[r + c] === 'O' ? '⭕' : NUM[r + c])).join('')).join('\n');
function xoComputer(b, r) {
  const free = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (r() < 0.2) return pick(free, r);   // sometimes plays loose, so it can be beaten
  const find = (who) => { for (const [x, y, z] of LINES) { const l = [x, y, z], mine = l.filter((i) => b[i] === who), empty = l.filter((i) => !b[i]); if (mine.length === 2 && empty.length === 1) return empty[0]; } return -1; };
  let m = find('O'); if (m < 0) m = find('X');
  if (m < 0 && !b[4]) m = 4;
  if (m < 0) { const c = [0, 2, 6, 8].filter((i) => !b[i]); if (c.length) m = pick(c, r); }
  return m >= 0 ? m : pick(free, r);
}

// ---------- slots ----------
const REELS = ['🍒', '🍋', '🍉', '🔔', '⭐', '7️⃣', '💎'], KEYS = ['cherry', 'lemon', 'melon', 'bell', 'star', 'seven', 'gem'];
const LOSE = ['الحظ مش معاك المرة دي 😅', 'قربت.. بس لأ 😄', 'ماكينة بخيلة النهارده 🤏', 'جرّب تاني يا بطل 💪'];

// ---------- dino ----------
const OBST = [{ e: '🌵', need: 1, word: 'نط', say: 'نط فوقها' }, { e: '🦅', need: 2, word: 'اتحني', say: 'اتحني تحتها' }];
const dinoAns = (a) => { const t = norm(a); if (/^1$/.test(ar2en(t)) || ['نط', 'اقفز', 'قفز', 'فوق', 'نطه'].includes(t)) return 1; if (/^2$/.test(ar2en(t)) || ['اتحني', 'انزل', 'تحت', 'اطي', 'احني'].includes(t)) return 2; return 0; };

// ---------- flappy ----------
const flapGap = (bird, r) => { const c = [1, 2, 3, 4].filter((g) => g <= bird + 2 && g + 1 >= bird - 2); return pick(c, r); };
const flapRender = (bird, gap) => [1, 2, 3, 4, 5].map((row) => (row === bird ? '🐦' : '▫️') + '▫️▫️' + (row === gap || row === gap + 1 ? '⬜' : '🟩') + ' ' + row).join('\n');

// ---------- piano ----------
const pianoRender = (seq) => seq.map((l) => [1, 2, 3, 4].map((i) => (i === l ? '⬛' : '⬜')).join('')).join('\n');

// ---------- quiz ----------
const QUIZ = [
  ['أطول نهر بيعدي في مصر؟', ['النيل', 'الفرات', 'الدانوب', 'الراين'], 0], ['عدد أضلاع المثلث؟', ['3', '4', '5', '6'], 0],
  ['الكوكب الأحمر هو؟', ['المريخ', 'الزهرة', 'زحل', 'عطارد'], 0], ['أكبر محيط في العالم؟', ['الهادي', 'الأطلسي', 'الهندي', 'المتجمد'], 0],
  ['مين بنى الهرم الأكبر في الجيزة؟', ['خوفو', 'خفرع', 'منكاورع', 'رمسيس'], 0], ['عاصمة فرنسا؟', ['باريس', 'لندن', 'روما', 'مدريد'], 0],
  ['٧ × ٨ = ؟', ['56', '54', '63', '48'], 0], ['أسرع حيوان بري؟', ['الفهد', 'الأسد', 'الحصان', 'النمر'], 0],
  ['أكبر كوكب في المجموعة الشمسية؟', ['المشتري', 'زحل', 'الأرض', 'نبتون'], 0], ['كام يوم في السنة الكبيسة؟', ['366', '365', '364', '360'], 0],
  ['عاصمة السعودية؟', ['الرياض', 'جدة', 'مكة', 'الدمام'], 0], ['لو خلطت الأزرق والأصفر بيطلع؟', ['أخضر', 'برتقالي', 'بنفسجي', 'بني'], 0],
  ['أكتر غاز في الهواء؟', ['النيتروجين', 'الأكسجين', 'الهيدروجين', 'ثاني أكسيد الكربون'], 0], ['كام لاعب من كل فريق جوه ملعب الكورة؟', ['11', '10', '9', '12'], 0],
  ['أصغر قارة بالمساحة؟', ['أستراليا', 'أوروبا', 'أنتاركتيكا', 'أمريكا الجنوبية'], 0], ['عاصمة اليابان؟', ['طوكيو', 'كيوتو', 'أوساكا', 'سيول'], 0],
  ['كام دقيقة في ساعتين؟', ['120', '90', '100', '150'], 0], ['مين كتب رواية «أولاد حارتنا»؟', ['نجيب محفوظ', 'طه حسين', 'توفيق الحكيم', 'يوسف إدريس'], 0],
  ['أعلى قمة جبل فوق سطح البحر؟', ['إيفرست', 'كيليمنجارو', 'مون بلان', 'فوجي'], 0], ['عدد قارات العالم المتعارف عليها؟', ['7', '5', '6', '8'], 0],
];

async function handleGame(msg, { sock, store, who, mode = process.env.GAMES_MODE || 'link', rand = Math.random, now = Date.now } = {}) {
  if (!msg?.key?.fromMe || !msg.message) return 'ignored:not-game';
  const text = textOf(msg.message);
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const cmd = parseGame(text);
  if (!cmd) return 'ignored:not-game';
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return 'ignored:jid';
  const say = (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg });
  // Sends the state as a picture card (normal photo message). Falls back to the plain-text version if drawing fails or GAMES_MODE=text.
  const show = async (spec, cap, full) => {
    let buf = null;
    if (mode !== 'text' && renderCard) { try { buf = renderCard(spec); } catch (e) { console.log('card render failed:', e && e.message); } }
    if (!buf) return say(full);
    return sock.sendMessage(jid, { image: buf, mimetype: 'image/png', caption: BOT_MARK + cap }, { quoted: msg });
  };
  const award = (n) => (store && who && n > 0 ? store.points.add(who, n) : 0);
  const pts = (n) => (n > 0 && store && who ? `\n+${n} نقطة ⭐ (مجموعك ${award(n)})` : '');
  if (cmd.kind === 'list') { await say(mode === 'off' ? MSG.off : LIST); return 'game:list'; }
  if (mode === 'off') { await say(MSG.off); return 'game:off'; }
  const id = cmd.game.id, arg = cmd.arg, t0 = now();
  const lineOf = (b) => { for (const l of LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return l; return null; };
  if ((mode === 'link' || cmd.game.linkOnly) && cmd.game.page) {
    const base = (process.env.GAMES_BASE_URL || 'https://yh668820.github.io/joo-games').replace(/\/+$/, '');
    await say(`${cmd.game.title}\nافتح اللعبة وإلعب من هنا 👇\n${base}/${cmd.game.page}.html`);
    return 'game:link:' + id;
  }
  try {
    switch (id) {
      case 'xo': {
        let s = getS(jid, id, t0);
        if (!arg) {
          s = putS(jid, id, { b: Array(9).fill(null) }, t0);
          await show({ type: 'xo', board: s.b, status: 'إنت X وأنا O، ابدأ يا زعيم' }, 'إكس أو 🎮 اكتب .اكس ورقم الخانة (مثلًا .اكس 5)', `❌⭕ إكس أو يا زعيم، إنت ❌ وأنا ⭕\n${xoRender(s.b)}\nاكتب .اكس ورقم الخانة (مثلًا .اكس 5)`); return 'game:xo:start';
        }
        if (!s) { await say('مفيش لعبة شغالة 😄 ابدأ بـ .اكس'); return 'game:xo:nogame'; }
        const n = firstInt(arg);
        if (!(n >= 1 && n <= 9)) { await say('رقم من 1 لـ 9 بس 😅'); return 'game:xo:bad'; }
        if (s.b[n - 1]) { await say('الخانة دي مشغولة 🙈'); return 'game:xo:taken'; }
        s.b[n - 1] = 'X'; putS(jid, id, s, t0);
        let w = xoWinner(s.b);
        if (!w) { s.b[xoComputer(s.b, rand)] = 'O'; w = xoWinner(s.b); }
        const base = { type: 'xo', board: s.b, line: lineOf(s.b) }, board = xoRender(s.b);
        if (w === 'X') { delS(jid, id); const p = pts(5); await show({ ...base, status: 'خلصت اللعبة', banner: 'كسبتني! برافو' }, '🎉 كسبتني! برافو عليك' + p, `${board}\n🎉 كسبتني! برافو عليك${p}`); return 'game:xo:win'; }
        if (w === 'O') { delS(jid, id); await show({ ...base, status: 'خلصت اللعبة', banner: 'أنا كسبت المرة دي', bannerColor: COLRED }, '😎 أنا كسبت المرة دي! جرّب .اكس تاني', `${board}\n😎 أنا كسبت المرة دي! جرّب .اكس تاني`); return 'game:xo:lose'; }
        if (w === 'draw') { delS(jid, id); const p = pts(1); await show({ ...base, status: 'خلصت اللعبة', banner: 'تعادل!' }, '🤝 تعادل!' + p, `${board}\n🤝 تعادل!${p}`); return 'game:xo:draw'; }
        await show({ ...base, status: 'دورك يا زعيم' }, 'دورك.. اكتب .اكس ورقم', `${board}\nدورك.. اكتب .اكس ورقم`); return 'game:xo:move';
      }
      case 'slots': {
        const idx = [0, 1, 2].map(() => Math.floor(rand() * REELS.length)), r3 = idx.map((i) => REELS[i]);
        const gridOf = (c) => [-1, 0, 1].map((d) => [0, 1, 2].map((col) => KEYS[(idx[col] + d + REELS.length) % REELS.length]));
        const same = new Set(idx).size === 1, two = new Set(idx).size === 2, head = `🎰 ┃ ${r3.join(' ┃ ')} ┃`;
        if (same) { const big = r3[0] === '7️⃣' || r3[0] === '💎', p = pts(big ? 20 : 8); await show({ type: 'slots', grid: gridOf(), status: 'لفة حظ', banner: big ? 'جاكبوت يا وحش!!' : 'كسبت!', win: true, points: p.trim() }, (big ? '🤑 جاكبوت يا وحش!!' : '🎉 كسبت!') + p, `${head}\n${big ? '🤑 جاكبوت يا وحش!!' : '🎉 كسبت!'}${p}`); return 'game:slots:win'; }
        if (two) { const p = pts(2); await show({ type: 'slots', grid: gridOf(), status: 'لفة حظ', banner: 'اتنين زي بعض، قربت', win: true, points: p.trim() }, 'اتنين زي بعض، قربت 😉' + p, `${head}\nاتنين زي بعض، قربت 😉${p}`); return 'game:slots:two'; }
        const l = pick(LOSE, rand); await show({ type: 'slots', grid: gridOf(), status: 'لفة حظ', banner: l.replace(/[^\u0600-\u06FF\s.]/g, '').trim() }, l, `${head}\n${l}`); return 'game:slots:lose';
      }
      case 'dino': {
        let s = getS(jid, id, t0);
        if (!arg || !s) {
          if (arg && !s) { await say('مفيش جري شغال 😄 ابدأ بـ .دينو'); return 'game:dino:nogame'; }
          s = putS(jid, id, { score: 0, o: pick([0, 1], rand) }, t0);
          const o = OBST[s.o];
          await show({ type: 'dino', score: 0, o: s.o, status: 'عدّي 10 عقبات' }, `🦖 يلا نجري! جاي ${o.e}، اكتب .دينو ${o.word}`, `🦖 يلا نجري! عدّي 10 عقبات.\n🌵 كاكتس = نط (1)   🦅 نسر = اتحني (2)\n\n🦖▫️▫️▫️${o.e}\nجاي ${o.e}! اكتب .دينو ${o.word}`); return 'game:dino:start';
        }
        const a = dinoAns(arg);
        if (!a) { await say(`اكتب .دينو ${OBST[s.o].word} (أو 1 للنط و2 للانحناء)`); return 'game:dino:bad'; }
        if (a !== OBST[s.o].need) {
          delS(jid, id); const sc = s.score, p = pts(Math.floor(sc / 2));
          await show({ type: 'dino', score: sc, o: s.o, status: 'خبطت!', banner: 'خبطت! وصلت لـ ' + sc, bannerColor: COLRED }, `💥 خبطت في ${OBST[s.o].e}! وصلت لـ ${sc} عقبة${p}\nجرّب .دينو تاني`, `💥 خبطت في ${OBST[s.o].e}! وصلت لـ ${sc} عقبة${p}\nجرّب .دينو تاني`); return 'game:dino:over';
        }
        s.score++;
        if (s.score >= 10) { delS(jid, id); const p = pts(10); await show({ type: 'dino', score: 10, o: s.o, status: 'عديت كله', banner: 'عديت الـ10 عقبات! بطل' }, '🏁 عديت الـ10 عقبات! بطل 🦖🔥' + p, `🏁 عديت الـ10 عقبات! بطل 🦖🔥${p}`); return 'game:dino:win'; }
        s.o = pick([0, 1], rand); putS(jid, id, s, t0);
        await show({ type: 'dino', score: s.score, o: s.o, status: 'كمّل' }, `✅ عدّيت (${s.score}/10) جاي ${OBST[s.o].e}، اكتب .دينو ${OBST[s.o].word}`, `✅ عدّيت (${s.score}/10)\n\n🦖▫️▫️▫️${OBST[s.o].e}\nجاي ${OBST[s.o].e}! اكتب .دينو ${OBST[s.o].word}`); return 'game:dino:move';
      }
      case 'flappy': {
        let s = getS(jid, id, t0);
        if (!arg) {
          s = putS(jid, id, { bird: 3, score: 0 }, t0); s.gap = flapGap(s.bird, rand);
          await show({ type: 'flappy', bird: s.bird, gap: s.gap, score: 0, status: 'عدّي من الفتحة' }, '🐦 عدّي من الفتحة 10 مرات. اكتب .طائر ورقم الصف (1 فوق .. 5 تحت)', `🐦 عدّي من الفتحة ⬜ في الأنابيب 🟩 (10 مرات).\nتقدر تحرك الطائر لحد صفين فوق أو تحت.\n\n${flapRender(s.bird, s.gap)}\nاكتب .طائر ورقم الصف (1 فوق .. 5 تحت)`); return 'game:flappy:start';
        }
        if (!s) { await say('مفيش لعبة شغالة 😄 ابدأ بـ .طائر'); return 'game:flappy:nogame'; }
        const n = firstInt(arg);
        if (!(n >= 1 && n <= 5)) { await say('رقم صف من 1 لـ 5 😅'); return 'game:flappy:bad'; }
        if (Math.abs(n - s.bird) > 2) { await say('الطائر مش بيطير بعيد كده 😄 حرك لحد صفين بس'); return 'game:flappy:far'; }
        if (n !== s.gap && n !== s.gap + 1) {
          delS(jid, id); const sc = s.score, p = pts(Math.floor(sc / 2));
          await show({ type: 'flappy', bird: n, gap: s.gap, score: sc, status: 'خبط!', banner: 'خبط في الأنبوبة! عديت ' + sc, bannerColor: COLRED }, `💥 خبط في الأنبوبة! عديت ${sc}${p}\nجرّب .طائر تاني`, `💥 خبط في الأنبوبة! عديت ${sc}${p}\nجرّب .طائر تاني`); return 'game:flappy:over';
        }
        s.score++; s.bird = n;
        if (s.score >= 10) { delS(jid, id); const p = pts(10); await show({ type: 'flappy', bird: n, gap: s.gap, score: 10, status: 'كسبت', banner: 'عديت 10 أنابيب!' }, '🏆 عديت 10 أنابيب! 🐦🔥' + p, `🏆 عديت 10 أنابيب! 🐦🔥${p}`); return 'game:flappy:win'; }
        s.gap = flapGap(s.bird, rand); putS(jid, id, s, t0);
        await show({ type: 'flappy', bird: s.bird, gap: s.gap, score: s.score, status: 'كمّل' }, `✅ عدّيت (${s.score}/10) اكتب .طائر ورقم الصف`, `✅ عدّيت (${s.score}/10)\n\n${flapRender(s.bird, s.gap)}\nاكتب .طائر ورقم الصف`); return 'game:flappy:move';
      }
      case 'sonic': {
        let s = getS(jid, id, t0);
        const round = (st) => { st.o = shuffle(['trap', 'r3', 'r1'], rand); };
        if (!arg) {
          s = putS(jid, id, { rings: 0, round: 1 }, t0); round(s);
          await show({ type: 'sonic', rings: 0, round: 1, status: 'اختار نفق' }, '💨 سونيك! 3 أنفاق: واحد فيه فخ، واحد 3 حلقات، واحد حلقة. اكتب .سونيك 1/2/3 أو .سونيك خلاص عشان تحتفظ بحلقاتك (8 جولات)', `💨 سونيك! 3 أنفاق 🌀 في كل جولة: واحد فيه فخ ⚙️، وواحد فيه 3 حلقات 💍، وواحد فيه حلقة.\nلو وقعت في الفخ بتخسر الحلقات. اكتب .سونيك خلاص عشان تحتفظ بيهم. (8 جولات)\n\nجولة 1/8\n🌀1  🌀2  🌀3\nاختار نفق: .سونيك 1/2/3`); return 'game:sonic:start';
        }
        if (!s) { await say('مفيش جري شغال 😄 ابدأ بـ .سونيك'); return 'game:sonic:nogame'; }
        if (norm(arg) === 'خلاص') {
          delS(jid, id); const p = pts(Math.floor(s.rings / 2)); await show({ type: 'sonic', rings: s.rings, round: s.round, status: 'خلصت', banner: 'أخدت ' + s.rings + ' حلقة' }, `🏁 أخدت حلقاتك: ${s.rings} 💍${p}`, `🏁 أخدت حلقاتك: ${s.rings} 💍${p}`); return 'game:sonic:cash';
        }
        const n = firstInt(arg);
        if (!(n >= 1 && n <= 3)) { await say('اختار نفق من 1 لـ 3، أو اكتب .سونيك خلاص 😄'); return 'game:sonic:bad'; }
        const got = s.o[n - 1];
        if (got === 'trap') { delS(jid, id); await show({ type: 'sonic', rings: 0, round: s.round, status: 'وقعت في الفخ', reveal: s.o, pick: n - 1, banner: 'ضاعت الـ' + s.rings + ' حلقة', bannerColor: COLRED }, `⚙️💥 وقعت في الفخ! ضاعت الـ${s.rings} حلقة 💍\nجرّب .سونيك تاني`, `⚙️💥 وقعت في الفخ! ضاعت الـ${s.rings} حلقة 💍\nجرّب .سونيك تاني`); return 'game:sonic:over'; }
        s.rings += got === 'r3' ? 3 : 1;
        if (s.round >= 8) { delS(jid, id); const p = pts(Math.floor(s.rings / 2)); await show({ type: 'sonic', rings: s.rings, round: s.round, status: 'خلصت', reveal: s.o, pick: n - 1, banner: 'خلصت الـ8 جولات!' }, `🏆 خلصت الـ8 جولات بـ ${s.rings} حلقة 💍🔥${p}`, `🏆 خلصت الـ8 جولات بـ ${s.rings} حلقة 💍🔥${p}`); return 'game:sonic:win'; }
        const prev = { reveal: s.o, pick: n - 1 };
        s.round++; round(s); putS(jid, id, s, t0);
        await show({ type: 'sonic', rings: s.rings, round: s.round - 1, status: got === 'r3' ? '+3 حلقات' : '+1 حلقة', ...prev }, `${got === 'r3' ? '💍💍💍 +3' : '💍 +1'} (معاك ${s.rings}). جولة ${s.round}/8، اختار نفق أو .سونيك خلاص`, `${got === 'r3' ? '💍💍💍 +3' : '💍 +1'} (معاك ${s.rings})\n\nجولة ${s.round}/8\n🌀1  🌀2  🌀3\nاختار نفق، أو .سونيك خلاص`); return 'game:sonic:move';
      }
      case 'piano': {
        let s = getS(jid, id, t0);
        if (!arg) {
          s = putS(jid, id, { seq: [1, 2, 3].map(() => 1 + Math.floor(rand() * 4)) }, t0);
          await show({ type: 'piano', seq: s.seq, status: 'مستوى 1' }, '🎹 كرر النغمات! اكتب .بيانو وأرقام الأعمدة (1 لـ 4) من فوق لتحت (مثلًا .بيانو 2 4 1)', `🎹 كرر النغمات! اكتب أرقام الأعمدة (1 لـ 4) بنفس الترتيب من فوق لتحت.\nمستوى 1\n${pianoRender(s.seq)}\nاكتب .بيانو ورقم كل صف (مثلًا .بيانو 2 4 1)`); return 'game:piano:start';
        }
        if (!s) { await say('مفيش لعبة شغالة 😄 ابدأ بـ .بيانو'); return 'game:piano:nogame'; }
        const a = digitList(arg);
        if (!a.length) { await say('اكتب الأرقام بالترتيب 😅'); return 'game:piano:bad'; }
        const lvl = s.seq.length - 2;
        if (a.length !== s.seq.length || a.some((x, i) => x !== s.seq[i])) {
          delS(jid, id); const p = pts(lvl - 1); await show({ type: 'piano', seq: s.seq, status: 'غلط!', banner: 'وصلت لمستوى ' + lvl, bannerColor: COLRED }, `❌ غلط! كانت: ${s.seq.join(' ')}\nوصلت لمستوى ${lvl}${p}\nجرّب .بيانو تاني`, `❌ غلط! كانت: ${s.seq.join(' ')}\nوصلت لمستوى ${lvl}${p}\nجرّب .بيانو تاني`); return 'game:piano:over';
        }
        if (lvl >= 8) { delS(jid, id); const p = pts(10); await show({ type: 'piano', seq: s.seq, status: 'كسبت', banner: 'خلصت كل المستويات!' }, '🏆 خلصت كل المستويات! إنت موسيقار 🎹🔥' + p, `🏆 خلصت كل المستويات! إنت موسيقار 🎹🔥${p}`); return 'game:piano:win'; }
        s.seq.push(1 + Math.floor(rand() * 4)); putS(jid, id, s, t0);
        await show({ type: 'piano', seq: s.seq, status: 'مستوى ' + (lvl + 1) }, `✅ صح! مستوى ${lvl + 1}. اكتب .بيانو والأرقام`, `✅ صح! مستوى ${lvl + 1}\n${pianoRender(s.seq)}\nاكتب .بيانو والأرقام`); return 'game:piano:move';
      }
      case 'quiz': {
        let s = getS(jid, id, t0);
        if (!arg) {
          const q = pick(QUIZ, rand), opts = shuffle(q[1].map((o, i) => ({ o, ok: i === q[2] })), rand);
          const st = putS(jid, id, { q: q[0], opts }, t0);
          await show({ type: 'quiz', q: st.q, opts: st.opts.map((x) => x.o), status: 'سؤال' }, '🧠 اكتب .كويز ورقم الإجابة', `🧠 ${st.q}\n` + st.opts.map((x, i) => `${NUM[i]} ${x.o}`).join('\n') + '\nاكتب .كويز ورقم الإجابة'); return 'game:quiz:ask';
        }
        if (!s) { await say('مفيش سؤال شغال 😄 ابدأ بـ .كويز'); return 'game:quiz:nogame'; }
        const n = firstInt(arg);
        if (!(n >= 1 && n <= 4)) { await say('اكتب رقم من 1 لـ 4 😅'); return 'game:quiz:bad'; }
        delS(jid, id);
        const right = s.opts.findIndex((x) => x.ok), o = s.opts.map((x) => x.o);
        if (n - 1 === right) { const p = pts(3); await show({ type: 'quiz', q: s.q, opts: o, status: 'برافو', right, picked: right, banner: 'إجابة صح!' }, '✅ إجابة صح!' + p + '\nعايز سؤال تاني؟ .كويز', `✅ إجابة صح!${p}\nعايز سؤال تاني؟ .كويز`); return 'game:quiz:win'; }
        await show({ type: 'quiz', q: s.q, opts: o, status: 'غلط', right, picked: n - 1, banner: 'غلط', bannerColor: COLRED }, `❌ غلط. الإجابة الصح: ${NUM[right]} ${o[right]}\nجرّب .كويز تاني`, `❌ غلط. الإجابة الصح: ${NUM[right]} ${o[right]}\nجرّب .كويز تاني`); return 'game:quiz:lose';
      }
    }
  } catch (e) {
    console.log('game error:', e && e.message);
    try { await say(MSG.fail); } catch {}
    return 'game:error';
  }
  return 'ignored:not-game';
}
module.exports = { handleGame, parseGame, GAMES, xoWinner, xoComputer, flapGap, QUIZ, _sess: SESS };
