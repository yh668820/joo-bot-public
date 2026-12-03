// Parse the start of a text into a time: "30د" "2س" "45ث" "1ي" (durations), "21:30" (next time in Cairo), "بكرة 09:00" (tomorrow, Cairo).
const TZ = 'Africa/Cairo';
const UNIT = { 'ث': 1e3, 'ثانيه': 1e3, 'ثواني': 1e3, 's': 1e3, 'د': 6e4, 'دقيقه': 6e4, 'دقايق': 6e4, 'دقائق': 6e4, 'm': 6e4, 'س': 36e5, 'ساعه': 36e5, 'ساعات': 36e5, 'h': 36e5, 'ي': 864e5, 'يوم': 864e5, 'ايام': 864e5, 'أيام': 864e5, 'd': 864e5 };
const toLatin = (s) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
function cairoParts(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
const offsetAt = (ms) => { const c = cairoParts(ms); return Date.UTC(c.y, c.mo - 1, c.d, c.h, c.mi, c.s) - Math.floor(ms / 1000) * 1000; };
function cairoToUtc(y, mo, d, h, mi) { let g = Date.UTC(y, mo - 1, d, h, mi); g -= offsetAt(g); return g - (offsetAt(g) - offsetAt(g + 0)); }
function parseWhen(text, nowMs = Date.now()) {
  let t = toLatin(String(text || '').trim()), m, dayShift = 0;
  if ((m = t.match(/^(بكره|بكرة|غدا|غدًا)\s+(.*)$/))) { dayShift = 1; t = m[2]; }
  if ((m = t.match(/^(\d{1,2}):(\d{2})\s*(.*)$/s))) {
    const H = +m[1], M = +m[2]; if (H > 23 || M > 59) return null;
    const c = cairoParts(nowMs); let at = cairoToUtc(c.y, c.mo, c.d + dayShift, H, M);
    if (!dayShift && at <= nowMs) at = cairoToUtc(c.y, c.mo, c.d + 1, H, M);
    return { at, rest: m[3].trim() };
  }
  if (dayShift) return null;
  if ((m = t.match(/^(\d+(?:\.\d+)?)\s*([^\s\d.]+)\s*(.*)$/s))) {
    const u = UNIT[m[2].toLowerCase()]; if (!u) return null;
    const ms = Number(m[1]) * u; if (!(ms >= 1e3) || ms > 30 * 864e5) return null;
    return { at: nowMs + ms, rest: m[3].trim() };
  }
  return null;
}
const fmt = (ms) => new Intl.DateTimeFormat('ar-EG', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
module.exports = { parseWhen, fmt, cairoParts };
