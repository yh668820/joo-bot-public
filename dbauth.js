// Baileys auth state stored in a key/value store (Postgres in production), so the
// linked session survives restarts on hosts with temporary disks.
const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');

// kv: { get(key)->string|null, set(key,string), del(key) }
async function useKvAuthState(kv, prefix = 'wa') {
  const k = (n) => `${prefix}:${n}`.replace(/\//g, '__');
  const read = async (n) => {
    const raw = await kv.get(k(n));
    return raw ? JSON.parse(raw, BufferJSON.reviver) : null;
  };
  const write = (n, v) => kv.set(k(n), JSON.stringify(v, BufferJSON.replacer));
  const creds = (await read('creds')) || initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          await Promise.all(ids.map(async (id) => {
            let v = await read(`${type}-${id}`);
            if (type === 'app-state-sync-key' && v) v = proto.Message.AppStateSyncKeyData.fromObject(v);
            data[id] = v;
          }));
          return data;
        },
        set: async (data) => {
          const jobs = [];
          for (const type in data) for (const id in data[type]) {
            const v = data[type][id];
            jobs.push(v ? write(`${type}-${id}`, v) : kv.del(k(`${type}-${id}`)));
          }
          await Promise.all(jobs);
        },
      },
    },
    saveCreds: () => write('creds', creds),
  };
}

// Postgres adapter. DATABASE_URL must be set; uses a single small table.
async function pgKv(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString, max: 3, ssl: process.env.PGSSL === '1' ? (process.env.PG_CA ? { ca: process.env.PG_CA } : true) : undefined }); // verified TLS only
  pool.on('error', (e) => console.log('db pool error (will reconnect):', e.message)); // idle-connection drops must not crash the bot
  await pool.query('CREATE TABLE IF NOT EXISTS wa_kv (k text PRIMARY KEY, v text NOT NULL)');
  return {
    get: async (key) => (await pool.query('SELECT v FROM wa_kv WHERE k=$1', [key])).rows[0]?.v ?? null,
    set: (key, v) => pool.query('INSERT INTO wa_kv(k,v) VALUES($1,$2) ON CONFLICT (k) DO UPDATE SET v=EXCLUDED.v', [key, v]),
    del: (key) => pool.query('DELETE FROM wa_kv WHERE k=$1', [key]),
    clear: () => pool.query('DELETE FROM wa_kv'),
    // delete only one session's keys (prefix + ':'), never other sessions or the registry
    clearPrefix: (prefix) => pool.query("DELETE FROM wa_kv WHERE left(k, $2) = $1", [prefix + ':', prefix.length + 1]),
  };
}
module.exports = { useKvAuthState, pgKv };
