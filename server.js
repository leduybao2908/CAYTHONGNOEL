const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const TOKEN = process.env.EDIT_TOKEN;
if (!TOKEN) { console.error('Thiếu biến môi trường EDIT_TOKEN'); process.exit(1); }

fs.mkdirSync(DIR, { recursive: true });
const FILE = path.join(DIR, 'orbs.json');
const IMG = path.join(DIR, 'img');
const MUSIC = path.join(DIR, 'music.bin');
let orbs = [];
try { orbs = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* lần chạy đầu tiên */ }

function persist() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(orbs));
  fs.renameSync(tmp, FILE); // ghi nguyên tử, tránh hỏng file
}

const WISHES = path.join(DIR, 'pending.json');
const CFGF = path.join(DIR, 'config.json');
const DEFAULT_CFG = {
  title: 'Góp điều ước',
  intro: 'Điền thông tin của bạn. Điều ước sẽ được gửi đến ban tổ chức và treo lên cây thông sau khi được duyệt.',
  nameLabel: 'Tên của bạn',
  thanksOn: true, thanksLabel: 'Lời cảm ơn',
  wishOn: true, wishLabel: 'Lời chúc / điều ước',
  photoOn: true, photoLabel: 'Ảnh (tùy chọn)',
  submit: 'Gửi điều ước',
  success: 'Cảm ơn bạn! Điều ước đã được gửi và đang chờ duyệt 🎄',
  guideTitle: 'Cách góp điều ước',
  guide: [
    'Bấm nút “Góp điều ước” ở cuối màn hình.',
    'Điền tên, lời cảm ơn và lời chúc của bạn (có thể kèm ảnh).',
    'Bấm “Gửi điều ước”. Ban tổ chức sẽ xem và duyệt.',
    'Sau khi được duyệt, quả cầu của bạn sẽ xuất hiện trên cây thông. Chạm vào để xem!'
  ]
};
let pending = [];
try { pending = JSON.parse(fs.readFileSync(WISHES, 'utf8')); } catch { /* chưa có */ }
let cfg = { ...DEFAULT_CFG };
try { cfg = { ...DEFAULT_CFG, ...JSON.parse(fs.readFileSync(CFGF, 'utf8')) }; } catch { /* mặc định */ }
function saveJson(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}
function broadcastPending() {
  const msg = `event: pending\ndata: ${pending.length}\n\n`;
  clients.forEach(res => res.write(msg));
}
const COLORS = [0xd62839, 0xf5c542, 0x3a86ff, 0xc77dff, 0xff7b00, 0x2ec4b6, 0xff5d8f];
function autoPos() { // chọn vị trí trên cây cách xa các quả cầu hiện có
  let best = null, bd = -1;
  for (let k = 0; k < 40; k++) {
    const y = 1.5 + Math.random() * 4.3, a = Math.random() * Math.PI * 2, r = 2.5 * (1 - (y - 1) / 5.8) + 0.4;
    const p = [+(r * Math.cos(a)).toFixed(2), +y.toFixed(2), +(r * Math.sin(a)).toFixed(2)];
    const d = orbs.reduce((m, o) => Math.min(m, Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2])), 9);
    if (d > bd) { bd = d; best = p; }
  }
  return best;
}
const hits = new Map();
function limited(ip) { // tối đa 5 điều ước / 10 phút / người
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 600000);
  a.push(now); hits.set(ip, a);
  return a.length > 5;
}
const clients = new Set();
function broadcast() {
  const msg = `data: ${JSON.stringify(orbs)}\n\n`;
  clients.forEach(res => res.write(msg));
}

function auth(req, res, next) {
  const a = Buffer.from(req.get('x-edit-token') || '');
  const b = Buffer.from(TOKEN);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.status(401).json({ error: 'Sai mã chỉnh sửa' });
}

const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '900kb' }));

// Công khai: ai cũng xem được
app.get('/api/orbs', (req, res) => res.json(orbs));
app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`data: ${JSON.stringify(orbs)}\n\n`);
  res.write(`event: pending\ndata: ${pending.length}\n\n`);
  clients.add(res);
  const hb = setInterval(() => res.write(':hb\n\n'), 25000);
  req.on('close', () => { clearInterval(hb); clients.delete(res); });
});

// Cần mã chỉnh sửa
app.get('/api/check', auth, (req, res) => res.json({ ok: true }));
app.get('/api/export', auth, (req, res) => {
  res.set('Content-Disposition', 'attachment; filename="orbs-backup.json"');
  res.json(orbs);
});
app.post('/api/orbs', auth, (req, res) => {
  const b = req.body || {};
  const n = str(b.n, 40);
  const p = Array.isArray(b.p) ? b.p.map(Number) : [];
  if (!n) return res.status(400).json({ error: 'Vui lòng nhập tên' });
  if (p.length !== 3 || !p.every(Number.isFinite)) return res.status(400).json({ error: 'Vị trí không hợp lệ' });
  if (orbs.length >= 2000) return res.status(400).json({ error: 'Cây đã đầy' });
  const orb = {
    id: crypto.randomUUID().slice(0, 8),
    n,
    t: str(b.t, 200),
    w: str(b.w, 240),
    c: Number.isInteger(b.c) && b.c >= 0 && b.c <= 0xffffff ? b.c : 0xd62839,
    p
  };
  if (typeof b.i === 'string' && /^data:image\/jpeg;base64,/.test(b.i) && b.i.length < 700000) {
    fs.mkdirSync(IMG, { recursive: true });
    fs.writeFileSync(path.join(IMG, orb.id + '.jpg'), Buffer.from(b.i.split(',')[1], 'base64'));
    orb.h = 1;
  }
  orbs.push(orb);
  persist();
  broadcast();
  res.json(orbs);
});
app.delete('/api/orbs/:id', auth, (req, res) => {
  orbs = orbs.filter(o => o.id !== req.params.id);
  fs.rmSync(path.join(IMG, path.basename(req.params.id) + '.jpg'), { force: true });
  persist();
  broadcast();
  res.json(orbs);
});

// Form góp điều ước
app.get('/api/config', (req, res) => res.json(cfg));
app.put('/api/config', auth, (req, res) => {
  const b = req.body || {}, c = { ...cfg };
  for (const k of ['title', 'intro', 'nameLabel', 'thanksLabel', 'wishLabel', 'photoLabel', 'submit', 'success', 'guideTitle'])
    if (typeof b[k] === 'string' && b[k].trim()) c[k] = b[k].trim().slice(0, 300);
  for (const k of ['thanksOn', 'wishOn', 'photoOn']) if (typeof b[k] === 'boolean') c[k] = b[k];
  if (Array.isArray(b.guide)) {
    const g = b.guide.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 200)).slice(0, 8);
    if (g.length) c.guide = g;
  }
  cfg = c; saveJson(CFGF, cfg); res.json(cfg);
});
// Người dùng gửi điều ước -> hàng chờ
app.post('/api/wishes', (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Bạn gửi hơi nhanh, vui lòng thử lại sau ít phút' });
  const b = req.body || {}, n = str(b.n, 40);
  if (!n) return res.status(400).json({ error: 'Vui lòng nhập tên' });
  if (pending.length >= 150) return res.status(400).json({ error: 'Hàng chờ đang đầy, vui lòng quay lại sau' });
  const w = { id: crypto.randomUUID().slice(0, 8), n, t: cfg.thanksOn ? str(b.t, 200) : '', w: cfg.wishOn ? str(b.w, 240) : '', i: '', at: Date.now() };
  if (cfg.photoOn && typeof b.i === 'string' && /^data:image\/jpeg;base64,/.test(b.i) && b.i.length < 500000) w.i = b.i;
  pending.push(w); saveJson(WISHES, pending); broadcastPending();
  res.json({ ok: true });
});
// Admin: xem, duyệt, từ chối
app.get('/api/wishes', auth, (req, res) => res.json(pending));
app.delete('/api/wishes/:id', auth, (req, res) => {
  pending = pending.filter(w => w.id !== req.params.id);
  saveJson(WISHES, pending); broadcastPending(); res.json(pending);
});
app.post('/api/wishes/:id/approve', auth, (req, res) => {
  const w = pending.find(x => x.id === req.params.id);
  if (!w) return res.status(404).json({ error: 'Không tìm thấy điều ước' });
  const b = req.body || {};
  const orb = { id: w.id, n: str(b.n, 40) || w.n, t: str(b.t, 200), w: str(b.w, 240), c: COLORS[Math.floor(Math.random() * COLORS.length)], p: autoPos() };
  if (w.i) {
    fs.mkdirSync(IMG, { recursive: true });
    fs.writeFileSync(path.join(IMG, orb.id + '.jpg'), Buffer.from(w.i.split(',')[1], 'base64'));
    orb.h = 1;
  }
  orbs.push(orb); persist();
  pending = pending.filter(x => x !== w); saveJson(WISHES, pending);
  broadcast(); broadcastPending();
  res.json({ orbs, pending });
});

// Nhạc nền do bạn chọn (tải lên từ chế độ chỉnh sửa)
app.get('/api/music', (req, res) => {
  if (!fs.existsSync(MUSIC)) return res.sendStatus(404);
  let type = 'audio/mpeg';
  try { type = fs.readFileSync(MUSIC + '.type', 'utf8'); } catch { /* mặc định */ }
  res.set({ 'Content-Type': type, 'Cache-Control': 'no-cache' });
  res.sendFile(MUSIC);
});
app.post('/api/music', auth, express.raw({ type: () => true, limit: '25mb' }), (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'File rỗng' });
  fs.writeFileSync(MUSIC, req.body);
  fs.writeFileSync(MUSIC + '.type', req.get('content-type') || 'audio/mpeg');
  res.json({ ok: true });
});
app.use('/img', express.static(IMG, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.listen(PORT, '0.0.0.0', () => console.log('Chạy tại cổng ' + PORT));