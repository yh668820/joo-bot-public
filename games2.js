// Extra public games: .تحدي .سؤال .خمن .نقاطي .متصدرين (points kept in the store). Main bot only.
const { textOf, BOT_MARK } = require('./handler');
const { find, norm } = require('./registry');
const DARES = ['قول آخر صورة في معرض صورك بصراحة 😂', 'ابعت ڤويس بتقلد فيه صوت حيوان 🐔', 'غيّر اسمك في الجروب لاسم مضحك لمدة ساعة', 'احكي أكتر موقف إحراج حصلك', 'اكتب جملة كاملة من غير حرف الألف ✍️', 'ابعت آخر إيموجي استخدمته من غير ما تشرح', 'قول رأيك الصريح في آخر حد كلمك من غير اسمه 😅', 'اتكلم بالفصحى 3 رسايل ورا بعض 🎩'];
const QUESTIONS = ['لو معاك مليون جنيه النهارده هتعمل بيهم إيه أول حاجة؟ 💰', 'أكتر أكلة ممكن تاكلها كل يوم من غير ما تزهق؟ 🍕', 'لو ترجع بالزمن سنة، هتغير إيه؟ ⏳', 'إيه أسوأ نصيحة اتقالتلك وسمعتها؟', 'شاي ولا قهوة، ودافع عن اختيارك ☕', 'مين الشخص اللي بتتصل بيه لما تحتاج مساعدة؟', 'أحسن فيلم اتفرجت عليه السنة دي؟ 🎬', 'لو تقدر تتعلم مهارة في يوم واحد، هتختار إيه؟'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const guesses = new Map(); // chat -> {n, tries}
const mask = (n) => (String(n).length > 6 ? String(n).slice(0, 3) + '****' + String(n).slice(-3) : String(n));

async function handleGames2(msg, { sock, store, who, rand = Math.random }) {
  if (!msg?.message) return 'ignored:not-game2';
  const text = textOf(msg.message).trim();
  if (text.startsWith(BOT_MARK)) return 'ignored:own-output';
  const m = text.match(/^\.(\S+)(?:\s+(.*))?$/); if (!m) return 'ignored:not-game2';
  const c = find(m[1]); if (!c || c.cat !== 'games' || !['تحدي', 'سؤال', 'خمن', 'نقاطي', 'متصدرين'].includes(c.name)) return 'ignored:not-game2';
  const jid = msg.key.remoteJid, say = (t) => sock.sendMessage(jid, { text: BOT_MARK + t }, { quoted: msg });
  const arg = (m[2] || '').trim();
  switch (c.name) {
    case 'تحدي': await say('🔥 تحديك: ' + pick(DARES)); return 'game2:dare';
    case 'سؤال': await say('🤔 سؤال النهارده: ' + pick(QUESTIONS)); return 'game2:question';
    case 'نقاطي': await say(`نقاطك يا بطل: ${store.points.get(who)} ⭐`); return 'game2:points';
    case 'متصدرين': {
      const top = store.points.top(5);
      await say(top.length ? '🏆 المتصدرين:\n' + top.map(([w, p], i) => `${i + 1}. ${mask(w)} — ${p} ⭐`).join('\n') : 'لسه مفيش نقاط، العب .خمن وابدأ 😎'); return 'game2:top';
    }
    case 'خمن': {
      const g = guesses.get(jid); const n = Number(arg.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660));
      if (!arg) { guesses.set(jid, { n: 1 + Math.floor(rand() * 20), tries: 0 }); await say('🎯 فكرت في رقم من 1 لـ 20، عندك 5 محاولات. اكتب .خمن ورقمك'); return 'game2:guess-start'; }
      if (!g) { await say('ابدأ الأول بـ .خمن 😄'); return 'game2:guess-nogame'; }
      if (!Number.isInteger(n) || n < 1 || n > 20) { await say('رقم من 1 لـ 20 بس 😅'); return 'game2:guess-bad'; }
      g.tries++;
      if (n === g.n) { guesses.delete(jid); const p = store.points.add(who, 10); await say(`🎉 صح! الرقم ${g.n}. خدت 10 نقاط (مجموعك ${p} ⭐)`); return 'game2:guess-win'; }
      if (g.tries >= 5) { guesses.delete(jid); await say(`خلصت محاولاتك 😅 الرقم كان ${g.n}. جرّب .خمن تاني`); return 'game2:guess-lose'; }
      await say(`${n < g.n ? 'أكبر ⬆️' : 'أصغر ⬇️'} (محاولة ${g.tries}/5)`); return 'game2:guess-hint';
    }
  }
  return 'ignored:not-game2';
}
module.exports = { handleGames2 };
