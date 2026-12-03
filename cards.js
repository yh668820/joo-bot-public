// Renders each game state as a PNG card (sent as a normal photo). Pure drawing, no network. Needs @napi-rs/canvas;
// if it cannot load, render() throws and games.js falls back to plain text.
const path = require('path');
let C = null;
function lib() {
  if (C) return C;
  C = require('@napi-rs/canvas');
  try { C.GlobalFonts.registerFromPath(path.join(__dirname, 'assets', 'Cairo.ttf'), 'Cairo'); } catch (e) { console.log('font load failed:', e.message); }
  return C;
}
const W = 720, F = 'Cairo, sans-serif';
const COL = { bg: '#0f1b24', card: '#16262f', cell: '#22363f', teal: '#12b886', gold: '#f5c542', red: '#ff5d5d', blue: '#4dabf7', text: '#f1f5f9', dim: '#8fa3ad' };

function rr(x, px, py, w, h, r, fill, stroke) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = 3; x.stroke(); }
}
function T(x, s, px, py, size, color = COL.text, align = 'center', weight = 'bold') {
  x.font = `${weight} ${size}px ${F}`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'middle'; x.direction = /[\u0600-\u06FF]/.test(String(s)) ? 'rtl' : 'ltr'; x.fillText(String(s), px, py);
}
function base(h, title, sub) {
  const { createCanvas } = lib(); const cv = createCanvas(W, h), x = cv.getContext('2d');
  x.fillStyle = COL.bg; x.fillRect(0, 0, W, h); rr(x, 16, 16, W - 32, h - 32, 28, COL.card, '#2c4450');
  T(x, title, W - 48, 62, 40, COL.text, 'right'); T(x, 'JOO BOT', 48, 62, 26, COL.teal, 'left');
  if (sub) T(x, sub, W / 2, 112, 28, COL.dim);
  x.fillStyle = '#2c4450'; x.fillRect(48, 90 - 4, W - 96, 2);
  return { cv, x };
}
function banner(x, y, text, color) { rr(x, 110, y, W - 220, 64, 32, color); T(x, text, W / 2, y + 33, 34, '#0b1218'); }
function foot(x, h, s) { T(x, s, W / 2, h - 50, 25, COL.dim); }

// ----- xo -----
function xo(s) {
  const { cv, x } = base(860, 'إكس أو', s.status);
  const S = 190, ox = (W - S * 3 - 20) / 2, oy = 160;
  for (let i = 0; i < 9; i++) {
    const cx = ox + (i % 3) * (S + 10), cy = oy + Math.floor(i / 3) * (S + 10);
    const win = s.line && s.line.includes(i);
    rr(x, cx, cy, S, S, 24, win ? '#1b5e4a' : COL.cell);
    const mx = cx + S / 2, my = cy + S / 2, v = s.board[i];
    if (v === 'X') { x.strokeStyle = COL.red; x.lineWidth = 18; x.lineCap = 'round'; x.beginPath(); x.moveTo(mx - 46, my - 46); x.lineTo(mx + 46, my + 46); x.moveTo(mx + 46, my - 46); x.lineTo(mx - 46, my + 46); x.stroke(); }
    else if (v === 'O') { x.strokeStyle = COL.blue; x.lineWidth = 18; x.beginPath(); x.arc(mx, my, 50, 0, Math.PI * 2); x.stroke(); }
    else T(x, i + 1, mx, my, 64, '#4d6672');
  }
  if (s.banner) banner(x, 770, s.banner, s.bannerColor || COL.gold);
  else foot(x, 860, 'اكتب .اكس ورقم الخانة');
  return cv.toBuffer('image/png');
}

// ----- slots -----
function sym(x, k, cx, cy, r) {
  x.lineWidth = 3; x.lineCap = 'round';
  if (k === 'cherry') { x.strokeStyle = '#3a8f3a'; x.beginPath(); x.moveTo(cx - r * .4, cy + r * .2); x.quadraticCurveTo(cx, cy - r, cx + r * .5, cy - r * .8); x.moveTo(cx + r * .4, cy + r * .3); x.quadraticCurveTo(cx + r * .5, cy - r * .3, cx + r * .5, cy - r * .8); x.stroke(); x.fillStyle = '#e03131'; [[-.45, .45], [.4, .55]].forEach(([a, b]) => { x.beginPath(); x.arc(cx + a * r, cy + b * r, r * .38, 0, 7); x.fill(); }); }
  else if (k === 'lemon') { x.fillStyle = '#ffe066'; x.beginPath(); x.ellipse(cx, cy, r * .85, r * .6, -.4, 0, 7); x.fill(); x.fillStyle = '#f2c94c'; x.beginPath(); x.ellipse(cx + r * .1, cy + r * .1, r * .45, r * .25, -.4, 0, 7); x.fill(); }
  else if (k === 'melon') { x.fillStyle = '#2f9e44'; x.beginPath(); x.arc(cx, cy - r * .2, r * .9, 0, Math.PI); x.fill(); x.fillStyle = '#ff6b6b'; x.beginPath(); x.arc(cx, cy - r * .2, r * .72, 0, Math.PI); x.fill(); x.fillStyle = '#222'; [-.35, 0, .35].forEach((a) => { x.beginPath(); x.ellipse(cx + a * r, cy + r * .25, 4, 7, 0, 0, 7); x.fill(); }); }
  else if (k === 'bell') { x.fillStyle = COL.gold; x.beginPath(); x.moveTo(cx - r * .8, cy + r * .5); x.quadraticCurveTo(cx - r * .8, cy - r * .9, cx, cy - r * .9); x.quadraticCurveTo(cx + r * .8, cy - r * .9, cx + r * .8, cy + r * .5); x.closePath(); x.fill(); x.fillRect(cx - r * .9, cy + r * .45, r * 1.8, r * .18); x.beginPath(); x.arc(cx, cy + r * .85, r * .18, 0, 7); x.fill(); }
  else if (k === 'star') { x.fillStyle = '#ffd43b'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .4 : r * .95; x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } x.closePath(); x.fill(); }
  else if (k === 'seven') { T(x, '7', cx, cy + 4, r * 2, '#fa5252'); }
  else if (k === 'gem') { x.fillStyle = '#66d9e8'; x.beginPath(); x.moveTo(cx - r * .8, cy - r * .3); x.lineTo(cx - r * .4, cy - r * .8); x.lineTo(cx + r * .4, cy - r * .8); x.lineTo(cx + r * .8, cy - r * .3); x.lineTo(cx, cy + r * .9); x.closePath(); x.fill(); x.strokeStyle = '#e3fafc'; x.beginPath(); x.moveTo(cx - r * .8, cy - r * .3); x.lineTo(cx + r * .8, cy - r * .3); x.stroke(); }
}
function slots(s) {
  const { cv, x } = base(900, 'ماكينة السلوت', s.status);
  rr(x, 70, 150, W - 140, 480, 30, '#0b1218', COL.gold);
  const R = 170;
  for (let c = 0; c < 3; c++) {
    const px = 100 + c * (R + 12); rr(x, px, 175, R, 430, 20, '#f8f5ee');
    [0, 1, 2].forEach((row) => { const k = s.grid[row][c], cy = 175 + 72 + row * 143; x.globalAlpha = row === 1 ? 1 : .45; sym(x, k, px + R / 2, cy, 52); x.globalAlpha = 1; });
  }
  x.strokeStyle = COL.red; x.lineWidth = 4; x.beginPath(); x.moveTo(82, 390); x.lineTo(W - 82, 390); x.stroke();
  banner(x, 660, s.banner, s.win ? COL.gold : '#6b7f89');
  if (s.points) T(x, s.points, W / 2, 765, 30, COL.teal);
  foot(x, 900, 'اكتب .سلوت للفة جديدة');
  return cv.toBuffer('image/png');
}

// ----- dino -----
function dinoSprite(x, px, gy) {
  x.fillStyle = '#51cf66'; x.fillRect(px, gy - 70, 46, 56); x.fillRect(px + 22, gy - 98, 44, 34); x.fillRect(px - 20, gy - 50, 24, 14); x.fillRect(px + 4, gy - 16, 14, 16); x.fillRect(px + 28, gy - 16, 14, 16);
  x.fillStyle = '#0b1218'; x.fillRect(px + 52, gy - 90, 8, 8);
}
function dino(s) {
  const { cv, x } = base(700, 'جري الديناصور', s.status);
  x.fillStyle = '#1c313c'; rr(x, 48, 140, W - 96, 380, 24, '#1c313c');
  const gy = 430; x.fillStyle = '#4d6672'; x.fillRect(60, gy, W - 120, 5);
  if (s.o === 1) { x.fillStyle = '#845ef7'; dinoSprite(x, 120, gy); } else dinoSprite(x, 120, gy);
  if (s.o === 0) { x.fillStyle = '#2f9e44'; x.fillRect(520, gy - 70, 22, 70); x.fillRect(496, gy - 50, 14, 26); x.fillRect(496, gy - 50, 40, 12); x.fillRect(550, gy - 60, 14, 28); x.fillRect(530, gy - 60, 34, 12); }
  else { x.fillStyle = '#e8590c'; x.beginPath(); x.moveTo(470, gy - 70); x.lineTo(560, gy - 90); x.lineTo(520, gy - 54); x.closePath(); x.fill(); x.beginPath(); x.moveTo(500, gy - 70); x.lineTo(540, gy - 120); x.lineTo(540, gy - 70); x.closePath(); x.fill(); }
  T(x, s.score + ' / 10', 120, 180, 44, COL.gold, 'left');
  if (s.banner) banner(x, 545, s.banner, s.bannerColor || COL.gold); else T(x, s.o === 0 ? 'كاكتس: .دينو نط' : 'نسر: .دينو اتحني', W / 2, 575, 36, COL.text);
  foot(x, 700, '1 = نط   |   2 = اتحني');
  return cv.toBuffer('image/png');
}

// ----- flappy -----
function flappy(s) {
  const H = 860, { cv, x } = base(H, 'الطائر', s.status);
  const top = 140, rowH = 100, left = 60;
  const g = x.createLinearGradient(0, top, 0, top + rowH * 5); g.addColorStop(0, '#74c0fc'); g.addColorStop(1, '#d0ebff'); rr(x, left, top, W - 2 * left, rowH * 5, 20, g);
  for (let r = 1; r <= 5; r++) T(x, r, left + 26, top + (r - 0.5) * rowH, 30, 'rgba(15,27,36,.55)');
  const px = 470;
  for (let r = 1; r <= 5; r++) if (!(r === s.gap || r === s.gap + 1)) { x.fillStyle = '#2f9e44'; x.fillRect(px, top + (r - 1) * rowH, 90, rowH); x.strokeStyle = '#1b6b2c'; x.lineWidth = 3; x.strokeRect(px, top + (r - 1) * rowH, 90, rowH); }
  const by = top + (s.bird - 0.5) * rowH; x.fillStyle = '#ffd43b'; x.beginPath(); x.arc(190, by, 32, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(202, by - 8, 11, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(205, by - 8, 5, 0, 7); x.fill(); x.fillStyle = '#ff922b'; x.beginPath(); x.moveTo(218, by + 2); x.lineTo(250, by + 10); x.lineTo(218, by + 18); x.fill(); x.fillStyle = '#f08c00'; x.beginPath(); x.ellipse(176, by + 8, 16, 10, -.3, 0, 7); x.fill();
  T(x, s.score + ' / 10', W - 100, top + 36, 36, '#0f1b24', 'right');
  if (s.banner) banner(x, 670, s.banner, s.bannerColor || COL.gold); else T(x, 'اكتب .طائر ورقم الصف', W / 2, 700, 36);
  foot(x, H, 'تتحرك لحد صفين فوق أو تحت');
  return cv.toBuffer('image/png');
}

// ----- sonic -----
function sonic(s) {
  const H = 840, { cv, x } = base(H, 'سونيك والحلقات', s.status);
  const g = x.createLinearGradient(0, 130, 0, 520); g.addColorStop(0, '#4dabf7'); g.addColorStop(1, '#b2f2bb'); rr(x, 48, 130, W - 96, 400, 24, g);
  x.fillStyle = '#37b24d'; x.fillRect(48, 470, W - 96, 60);
  const pos = [150, 360, 570];
  for (let i = 0; i < 3; i++) {
    x.fillStyle = '#0b1218'; x.beginPath(); x.ellipse(pos[i], 400, 78, 95, 0, Math.PI, 0); x.lineTo(pos[i] + 78, 480); x.lineTo(pos[i] - 78, 480); x.closePath(); x.fill();
    const k = s.reveal ? s.reveal[i] : null;
    if (k === 'trap') { x.strokeStyle = '#ff6b6b'; x.lineWidth = 8; x.beginPath(); x.arc(pos[i], 420, 34, 0, 7); x.stroke(); for (let a = 0; a < 8; a++) { x.beginPath(); x.moveTo(pos[i] + Math.cos(a * .785) * 34, 420 + Math.sin(a * .785) * 34); x.lineTo(pos[i] + Math.cos(a * .785) * 52, 420 + Math.sin(a * .785) * 52); x.stroke(); } }
    else if (k) { x.strokeStyle = COL.gold; x.lineWidth = 8; const n = k === 'r3' ? 3 : 1; for (let j = 0; j < n; j++) { x.beginPath(); x.arc(pos[i] + (j - (n - 1) / 2) * 44, 420, 18, 0, 7); x.stroke(); } }
    else T(x, '?', pos[i], 420, 70, COL.dim);
    T(x, i + 1, pos[i], 570, 54, i === s.pick ? COL.gold : COL.text);
  }
  T(x, s.rings + ' حلقة', 90, 175, 40, COL.gold, 'left'); T(x, 'جولة ' + s.round + '/8', W - 90, 175, 34, '#0f1b24', 'right');
  if (s.banner) banner(x, 640, s.banner, s.bannerColor || COL.gold); else T(x, '.سونيك 1 / 2 / 3', W / 2, 668, 38);
  foot(x, H, 'فيه فخ في نفق. اكتب .سونيك خلاص عشان تحتفظ بحلقاتك');
  return cv.toBuffer('image/png');
}

// ----- piano -----
function piano(s) {
  const rows = s.seq.length, rh = Math.min(110, Math.floor(560 / rows)), H = 220 + rows * rh + 150, { cv, x } = base(H, 'بيانو تايلز', s.status);
  const lw = 150, ox = (W - lw * 4) / 2;
  rr(x, ox - 8, 135, lw * 4 + 16, rows * rh + 16, 16, '#0b1218');
  s.seq.forEach((l, i) => { for (let c = 1; c <= 4; c++) rr(x, ox + (c - 1) * lw + 4, 143 + i * rh + 4, lw - 8, rh - 8, 10, c === l ? '#0b1218' : '#e9eef1', c === l ? '#12b886' : null); T(x, i + 1, ox - 30, 143 + i * rh + rh / 2, 26, COL.dim); });
  [1, 2, 3, 4].forEach((c) => T(x, c, ox + (c - 1) * lw + lw / 2, 143 + rows * rh + 40, 44, COL.gold));
  if (s.banner) banner(x, H - 130, s.banner, s.bannerColor || COL.gold);
  foot(x, H, 'اكتب .بيانو وأرقام الأعمدة بالترتيب');
  return cv.toBuffer('image/png');
}

// ----- quiz -----
function wrap(x, s, maxW) { const w = String(s).split(' '), lines = []; let cur = ''; for (const t of w) { const n = cur ? cur + ' ' + t : t; if (x.measureText(n).width > maxW && cur) { lines.push(cur); cur = t; } else cur = n; } if (cur) lines.push(cur); return lines; }
function quiz(s) {
  const H = 900, { cv, x } = base(H, 'الكويز', s.status);
  x.font = `bold 40px ${F}`; const ls = wrap(x, s.q, W - 160);
  ls.forEach((l, i) => T(x, l, W / 2, 190 + i * 56, 40, COL.text));
  const y0 = 190 + ls.length * 56 + 40;
  s.opts.forEach((o, i) => {
    const y = y0 + i * 110; const good = s.right === i, bad = s.picked === i && s.right !== i;
    rr(x, 60, y, W - 120, 92, 24, good ? '#1b5e4a' : bad ? '#7a2a2a' : COL.cell, good ? COL.teal : bad ? COL.red : null);
    T(x, o, W - 140, y + 47, 36, COL.text, 'right'); T(x, i + 1, 110, y + 47, 44, COL.gold, 'center');
  });
  if (s.banner) banner(x, H - 130, s.banner, s.bannerColor || COL.gold);
  foot(x, H, 'اكتب .كويز ورقم الإجابة');
  return cv.toBuffer('image/png');
}

const R = { xo, slots, dino, flappy, sonic, piano, quiz };
function render(spec) { lib(); return R[spec.type](spec); }
module.exports = { render };
