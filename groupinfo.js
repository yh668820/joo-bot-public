// Cached group metadata + "is this person an admin / am I" helpers.
const cache = new Map(); // gid -> {at, meta}
const digits = (j) => String(j || '').split('@')[0].split(':')[0].replace(/\D/g, '');
async function meta(sock, gid, now = Date.now) {
  const c = cache.get(gid); if (c && now() - c.at < 60000) return c.meta;
  const m = await sock.groupMetadata(gid); cache.set(gid, { at: now(), meta: m }); if (cache.size > 200) cache.clear(); return m;
}
const same = (p, ids) => ids.some((x) => x && (p.id === x || digits(p.id) === digits(x) || (p.phoneNumber && digits(p.phoneNumber) === digits(x)) || (p.lid && digits(p.lid) === digits(x))));
const me = (sock) => [sock.user?.id, sock.user?.lid];
async function botIsAdmin(sock, gid) { try { const m = await meta(sock, gid); const p = m.participants.find((x) => same(x, me(sock))); return !!(p && p.admin); } catch { return false; } }
async function isAdmin(sock, gid, jid) { try { const m = await meta(sock, gid); const p = m.participants.find((x) => same(x, [jid])); return !!(p && p.admin); } catch { return false; } }
const forget = (gid) => cache.delete(gid);
module.exports = { meta, botIsAdmin, isAdmin, same, me, digits, forget };
