// Small persistent JSON document (settings, rules, reminders, tasks, points, op log) kept in kv under '<prefix>:cfg'.
// Saved with a short debounce; flush() on demand. No message content is stored except what the owner explicitly saves.
function createStore({ kv, key, now = Date.now }) {
  let d = { chats: {}, reminders: [], tasks: [], points: {}, oplog: [], stats: { cmds: 0, since: now() }, nextId: 1 };
  let timer = null;
  const save = async () => { timer = null; if (kv) await kv.set(key, JSON.stringify(d)); };
  const touch = () => { if (!timer) { timer = setTimeout(() => save().catch((e) => console.log('store save failed:', e.message)), 500); if (timer.unref) timer.unref(); } };
  const defChat = () => ({ auto: false, rules: [], sec: { antilink: false, antispam: false, antiflood: false, badwords: false, welcome: false, goodbye: false, mod: false, lurk: false, lurkkick: false, mention: false }, welcomeText: '', goodbyeText: '', words: [], warns: {}, muted: [] });
  return {
    async load() { try { const r = kv && await kv.get(key); if (r) d = { ...d, ...JSON.parse(r) }; } catch (e) { console.log('store load failed:', e.message); } },
    flush: save,
    replace(nd) { d = { chats: {}, reminders: [], tasks: [], points: {}, oplog: [], stats: { cmds: 0, since: now() }, nextId: 1, ...nd }; touch(); },
    data: () => d,
    touch,
    chat(jid) { const c = d.chats[jid] || (d.chats[jid] = defChat()); c.sec = { ...defChat().sec, ...c.sec }; touch(); return c; },
    id() { const n = d.nextId++; touch(); return n; },
    // log of sensitive operations (kept to the last 200); never stores message text beyond the command name and target
    log(op, detail = '') { d.oplog.push({ t: now(), op, detail: String(detail).slice(0, 80) }); if (d.oplog.length > 200) d.oplog.shift(); touch(); },
    stat(name) { d.stats[name] = (d.stats[name] || 0) + 1; touch(); },
    points: { add(who, n) { d.points[who] = (d.points[who] || 0) + n; touch(); return d.points[who]; }, get: (who) => d.points[who] || 0, top: (k = 5) => Object.entries(d.points).sort((a, b) => b[1] - a[1]).slice(0, k) },
  };
}
module.exports = { createStore };
