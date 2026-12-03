// AI provider client (Gemini REST, Groq OpenAI-compatible). Keys come only from env; never logged or stored.
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
function createAI({ fetchFn = globalThis.fetch, env = process.env, now = Date.now } = {}) {
  let gModel = env.AI_MODEL && !/^llama|^mixtral/.test(env.AI_MODEL) ? env.AI_MODEL : '';
  const calls = [];
  const keys = () => ({ gemini: env.GEMINI_API_KEY || '', groq: env.GROQ_API_KEY || '' });
  const available = () => Object.entries(keys()).filter(([, k]) => k).map(([p]) => p);
  const configured = () => available().length > 0;
  const limited = () => { const t = now(); while (calls.length && t - calls[0] > 60000) calls.shift(); return calls.length >= 10; };
  async function pickGemini() {
    if (gModel) return gModel;
    const r = await fetchFn(GEMINI + '/models?pageSize=100', { headers: { 'x-goog-api-key': keys().gemini } });
    if (!r.ok) throw new Error('models:' + r.status);
    const ms = ((await r.json()).models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
    const good = (n) => /flash/.test(n) && !/lite|preview|exp|thinking|image|tts|live|audio/.test(n);
    gModel = ms.filter(good).sort().reverse()[0] || ms.find((n) => /flash/.test(n)) || ms[0];
    if (!gModel) throw new Error('no-model');
    return gModel;
  }
  async function gemini({ system, messages, image }) {
    const model = await pickGemini();
    const contents = messages.map((m, i) => {
      const parts = [{ text: m.text }];
      if (image && i === messages.length - 1) parts.push({ inline_data: { mime_type: image.mime, data: image.data.toString('base64') } });
      return { role: m.role === 'assistant' ? 'model' : 'user', parts };
    });
    const r = await fetchFn(`${GEMINI}/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': keys().gemini }, body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents }) });
    if (!r.ok) throw Object.assign(new Error('gemini:' + r.status), { status: r.status });
    const j = await r.json(); const t = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    if (!t) throw new Error('empty');
    return t;
  }
  async function groq({ system, messages, image }) {
    if (image) throw new Error('no-vision');
    const r = await fetchFn('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + keys().groq }, body: JSON.stringify({ model: env.GROQ_MODEL || 'llama-3.3-70b-versatile', messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))] }) });
    if (!r.ok) throw Object.assign(new Error('groq:' + r.status), { status: r.status });
    const t = ((await r.json()).choices?.[0]?.message?.content || '').trim(); if (!t) throw new Error('empty'); return t;
  }
  // provider: preferred one if available, else the other. Returns { text } or { error: 'nokey'|'limit'|'quota'|'fail'|'novision' }
  async function ask({ system, messages, image, provider }) {
    const av = available(); if (!av.length) return { error: 'nokey' };
    let order = av.slice(); if (provider && av.includes(provider)) order = [provider, ...av.filter((p) => p !== provider)];
    if (image) order = order.filter((p) => p === 'gemini'); if (!order.length) return { error: 'novision' };
    if (limited()) return { error: 'limit' };
    calls.push(now());
    let last = 'fail';
    for (const p of order) {
      try { return { text: await (p === 'gemini' ? gemini : groq)({ system, messages, image }), provider: p }; }
      catch (e) { last = e.status === 429 ? 'quota' : 'fail'; }
    }
    return { error: last };
  }
  return { ask, configured, available };
}
module.exports = { createAI };
