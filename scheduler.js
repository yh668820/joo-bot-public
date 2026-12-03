// Reminders and scheduled messages, persisted in the store. A 20s tick fires what is due (late after a restart, with a note).
const { BOT_MARK } = require('./handler');
const MAX_PENDING = 20, MIN_GAP = 30 * 1000;
function createScheduler({ store, send, now = Date.now }) {
  const list = () => store.data().reminders;
  let tickTimer = null;
  return {
    list,
    add({ kind, jid, at, text }) {
      if (list().length >= MAX_PENDING) return { ok: false, reason: 'cap' };
      if (at - now() < MIN_GAP - 1) return { ok: false, reason: 'too-soon' };
      const r = { id: store.id(), kind, jid, at, text: String(text).slice(0, 1000) }; list().push(r); store.touch(); return { ok: true, r };
    },
    cancel(id) { const a = list(), i = a.findIndex((r) => r.id === Number(id)); if (i < 0) return false; a.splice(i, 1); store.touch(); return true; },
    async tick() {
      const due = list().filter((r) => r.at <= now());
      for (const r of due) {
        const late = now() - r.at > 2 * 60 * 1000;
        try { await send(r.jid, BOT_MARK + (r.kind === 'reminder' ? '⏰ تذكير: ' : '') + r.text + (late && r.kind === 'reminder' ? '\n(اتأخر شوية بسبب إعادة تشغيل)' : '')); }
        catch (e) { console.log('scheduled send failed:', e.message); }
        const a = list(), i = a.indexOf(r); if (i >= 0) a.splice(i, 1);
      }
      if (due.length) store.touch();
      return due.length;
    },
    start() { if (!tickTimer) { tickTimer = setInterval(() => this.tick().catch(() => {}), 20000); if (tickTimer.unref) tickTimer.unref(); } },
    stop() { clearInterval(tickTimer); tickTimer = null; },
  };
}
module.exports = { createScheduler };
