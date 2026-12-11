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
app.use(express.json({ limit: '900kb' }));

// Công khai: ai cũng xem được
app.get('/api/orbs', (req, res) => res.json(orbs));
app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`data: ${JSON.stringify(orbs)}\n\n`);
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