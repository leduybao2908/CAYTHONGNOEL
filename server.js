const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

// Nạp biến môi trường từ file .env nếu có (không ghi đè biến đã đặt sẵn)
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  }
} catch { /* bỏ qua nếu không đọc được .env */ }

const TOKEN = process.env.EDIT_TOKEN;
if (!TOKEN) {
  console.error('Thiếu biến môi trường EDIT_TOKEN. Hãy đặt EDIT_TOKEN hoặc tạo file .env (xem .env.example).');
  process.exit(1);
}

fs.mkdirSync(DIR, { recursive: true });
const FILE = path.join(DIR, 'orbs.json');
let orbs = [];
try {
  const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (Array.isArray(parsed)) orbs = parsed;
} catch { /* lần chạy đầu tiên */ }

function persist() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(orbs));
  fs.renameSync(tmp, FILE); // ghi nguyên tử, tránh hỏng file
}

const clients = new Set();
function safeWrite(client, msg) {
  if (client.res.writableEnded || client.res.destroyed) {
    client.cleanup();
    return;
  }
  try {
    client.res.write(msg);
  } catch {
    client.cleanup();
  }
}
function broadcast() {
  const msg = `data: ${JSON.stringify(orbs)}\n\n`;
  for (const client of [...clients]) safeWrite(client, msg);
}

function auth(req, res, next) {
  const a = Buffer.from(req.get('x-edit-token') || '');
  const b = Buffer.from(TOKEN);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.status(401).json({ error: 'Sai mã chỉnh sửa' });
}

const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';

const app = express();
app.use(express.json({ limit: '20kb' }));

// Công khai: ai cũng xem được
app.get('/api/orbs', (req, res) => res.json(orbs));
app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  let hb = null;
  const client = {
    res,
    cleanup() {
      if (hb) { clearInterval(hb); hb = null; }
      clients.delete(client);
    }
  };
  clients.add(client);
  safeWrite(client, `data: ${JSON.stringify(orbs)}\n\n`);
  hb = setInterval(() => safeWrite(client, ':hb\n\n'), 25000);
  res.on('close', client.cleanup);
  res.on('error', client.cleanup);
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
  orbs.push(orb);
  persist();
  broadcast();
  res.json(orbs);
});
app.delete('/api/orbs/:id', auth, (req, res) => {
  orbs = orbs.filter(o => o.id !== req.params.id);
  persist();
  broadcast();
  res.json(orbs);
});

app.use(express.static(path.join(__dirname, 'public')));
app.listen(PORT, '0.0.0.0', () => console.log('Chạy tại cổng ' + PORT));