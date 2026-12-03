// Friend-session manager: one worker, many WhatsApp sessions. Pure logic (the real socket is injected as `spawn`),
// so it is testable offline. Main (owner) session is NOT managed here; friends only.
// Rules: cap on friends, cooldown per number, hourly cap, pending pairings expire, removal wipes only that prefix.
const prefixFor = (number) => 'f' + number;

function createSessionManager({ kv, spawn, ownNumber = '', max = 3, cooldownMs = 10 * 60 * 1000, hourlyMax = 3,
  pendingTtlMs = 3 * 60 * 1000, codeWaitMs = 45 * 1000, now = Date.now, notify = () => {}, memOk = () => true }) {
  const live = new Map();      // number -> handle {stop()}
  const pending = new Map();   // number -> timeout
  const lastTry = new Map();   // number -> ts
  const tries = [];            // ts of recent installs
  let friends = [];            // [{number, linked, createdAt}]
  const save = () => kv.set('friends', JSON.stringify(friends));
  const find = (n) => friends.find((f) => f.number === n);

  async function wipe(number) {
    const h = live.get(number); live.delete(number);
    try { if (h) await h.stop(); } catch (e) { /* ignore */ }
    clearTimeout(pending.get(number)); pending.delete(number);
    await kv.clearPrefix(prefixFor(number));
    friends = friends.filter((f) => f.number !== number);
    await save();
  }

  function hooksFor(number, onCode) {
    return {
      onCode: (code) => onCode && onCode(code),
      onLinked: async () => {
        const f = find(number); if (!f || f.linked) return; // notify once, not on every reconnect
        f.linked = true; await save();
        clearTimeout(pending.get(number)); pending.delete(number);
        notify(`✅ كده تمام يا كبير، ${mask(number)} اتربط وبوته اشتغل 🎉`);
      },
      onGone: async (reason) => {
        const f = find(number); const was = f && f.linked;
        await wipe(number);
        notify(was ? `⚠️ ${mask(number)} فصل البوت (${reason}) فمسحتله جلسته 🧹` : `⌛ الكود خلص من غير ما حد يربط 😅 (${mask(number)}) اتلغى، اطلب واحد جديد لو عايز`);
      },
    };
  }

  const mask = (n) => n.slice(0, 4) + '****' + n.slice(-2);

  return {
    mask,
    async load() {
      const raw = await kv.get('friends');
      friends = raw ? JSON.parse(raw) : [];
      for (const f of [...friends]) {
        if (!f.linked) { await wipe(f.number); continue; } // unfinished pairing from a previous process: drop it
        live.set(f.number, await spawn({ number: f.number, prefix: prefixFor(f.number), pairNumber: '' }, hooksFor(f.number)));
      }
      return friends.length;
    },
    async install(raw) {
      const number = String(raw || '').replace(/\D/g, '');
      if (!/^\d{8,15}$/.test(number)) return { ok: false, reason: 'bad-number' };
      if ([].concat(ownNumber || []).includes(number)) return { ok: false, reason: 'own-number' };
      if (find(number)) return { ok: false, reason: 'exists' };
      if (friends.length >= max) return { ok: false, reason: 'cap' };
      if (!memOk()) return { ok: false, reason: 'memory' };
      const t = now();
      if (lastTry.has(number) && t - lastTry.get(number) < cooldownMs) return { ok: false, reason: 'cooldown' };
      while (tries.length && t - tries[0] > 3600 * 1000) tries.shift();
      if (tries.length >= hourlyMax) return { ok: false, reason: 'hourly' };
      lastTry.set(number, t); tries.push(t);
      friends.push({ number, linked: false, createdAt: t });
      await save();
      let resolveCode; const codeP = new Promise((r) => { resolveCode = r; });
      try {
        live.set(number, await spawn({ number, prefix: prefixFor(number), pairNumber: number }, hooksFor(number, resolveCode)));
      } catch (e) { await wipe(number); return { ok: false, reason: 'spawn-failed' }; }
      pending.set(number, setTimeout(() => { const f = find(number); if (f && !f.linked) hooksFor(number).onGone('expired'); }, pendingTtlMs));
      const code = await Promise.race([codeP, new Promise((r) => setTimeout(() => r(null), codeWaitMs))]);
      if (!code) { await wipe(number); return { ok: false, reason: 'no-code' }; }
      return { ok: true, code, number };
    },
    async remove(raw) {
      const number = String(raw || '').replace(/\D/g, '');
      if (!find(number)) return { ok: false, reason: 'not-found' };
      await wipe(number); return { ok: true, number };
    },
    list: () => friends.map((f) => ({ masked: mask(f.number), linked: !!f.linked })),
    count: () => friends.length,
  };
}
module.exports = { createSessionManager, prefixFor };
