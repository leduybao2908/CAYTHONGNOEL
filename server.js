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
const FIMG = path.join(DIR, 'fimg');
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
const fld = (id, type, label, extra = {}) => ({ id, type, label, desc: '', required: false, options: [], img: '', role: '', show: false, ...extra });
const DEFAULT_CFG = {
  title: 'Góp điều ước',
  intro: 'Điền thông tin của bạn. Điều ước sẽ được gửi đến ban tổ chức và treo lên cây thông sau khi được duyệt.',
  headerImg: '',
  submit: 'Gửi điều ước',
  success: 'Cảm ơn bạn! Điều ước đã được gửi và đang chờ duyệt 🎄',
  fields: [
    fld('f_name', 'text', 'Tên của bạn', { required: true, role: 'name' }),
    fld('f_thx', 'long', 'Lời cảm ơn', { desc: 'Để trống nếu muốn hệ thống tự soạn', role: 'thanks' }),
    fld('f_wish', 'long', 'Lời chúc / điều ước', { role: 'wish' }),
    fld('f_photo', 'photo', 'Ảnh (tùy chọn)')
  ],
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
app.use(express.json({ limit: '3mb' }));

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

// Form góp điều ước (kiểu Google Form)
const TYPES = ['text', 'long', 'radio', 'check', 'select', 'photo', 'title', 'image'];
const imgOk = s => (typeof s === 'string' && /^[0-9a-f]{8}$/.test(s) ? s : '');
function cleanFields(arr) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 200) return { error: 'Form cần từ 1 đến 200 mục' };
  const out = [], roles = new Set(), ids = new Set();
  let photo = 0;
  for (const f of arr) {
    if (!f || !TYPES.includes(f.type)) continue;
    let id = typeof f.id === 'string' && /^[a-z0-9_]{1,16}$/i.test(f.id) ? f.id : '';
    if (!id || ids.has(id)) id = 'f' + crypto.randomUUID().slice(0, 8);
    ids.add(id);
    const o = fld(id, f.type, str(f.label, 200), { desc: str(f.desc, 300), required: f.required === true, img: imgOk(f.img), show: f.show === true });
    if (f.type !== 'image' && !o.label) return { error: 'Mỗi mục cần có tiêu đề hoặc câu hỏi' };
    if (['radio', 'check', 'select'].includes(o.type)) {
      o.options = (Array.isArray(f.options) ? f.options : []).map(x => str(x, 100)).filter(Boolean).slice(0, 100);
      if (!o.options.length) return { error: `Câu “${o.label}” cần ít nhất 1 lựa chọn` };
    }
    if (['text', 'long'].includes(o.type) && ['name', 'thanks', 'wish'].includes(f.role) && !roles.has(f.role)) { o.role = f.role; roles.add(f.role); }
    if (o.type === 'photo') { if (++photo > 1) return { error: 'Chỉ được có một mục “Tải ảnh lên”' }; o.show = false; }
    if (o.type === 'title' || o.type === 'image') { o.required = false; o.show = false; }
    if (o.role) o.show = false;
    if (o.role === 'name') o.required = true;
    out.push(o);
  }
  if (!roles.has('name')) return { error: 'Cần một ô văn bản được gắn làm “Tên người quyên góp”' };
  return { fields: out };
}
function cleanImgs() { // xóa ảnh form không còn dùng
  try {
    const used = new Set([cfg.headerImg, ...cfg.fields.map(f => f.img)]);
    for (const f of fs.readdirSync(FIMG)) if (!used.has(f.replace('.jpg', ''))) fs.rmSync(path.join(FIMG, f), { force: true });
  } catch { /* chưa có thư mục */ }
}
app.get('/api/config', (req, res) => res.json(cfg));
app.put('/api/config', auth, (req, res) => {
  const b = req.body || {}, c = { ...cfg };
  for (const k of ['title', 'intro', 'submit', 'success', 'guideTitle'])
    if (typeof b[k] === 'string' && b[k].trim()) c[k] = b[k].trim().slice(0, 300);
  if (b.headerImg !== undefined) c.headerImg = imgOk(b.headerImg);
  if (Array.isArray(b.guide)) {
    const g = b.guide.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 200)).slice(0, 8);
    if (g.length) c.guide = g;
  }
  if (b.fields !== undefined) {
    const r = cleanFields(b.fields);
    if (r.error) return res.status(400).json({ error: r.error });
    c.fields = r.fields;
  }
  cfg = c; saveJson(CFGF, cfg); cleanImgs();
  res.json(cfg);
});
app.post('/api/formimg', auth, express.raw({ type: () => true, limit: '3mb' }), (req, res) => {
  const b = req.body;
  if (!Buffer.isBuffer(b) || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return res.status(400).json({ error: 'Chỉ nhận ảnh JPEG' });
  const id = crypto.randomUUID().slice(0, 8);
  fs.mkdirSync(FIMG, { recursive: true });
  fs.writeFileSync(path.join(FIMG, id + '.jpg'), b);
  res.json({ id });
});
// Người dùng gửi điều ước -> hàng chờ
app.post('/api/wishes', (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Bạn gửi hơi nhanh, vui lòng thử lại sau ít phút' });
  if (pending.length >= 150) return res.status(400).json({ error: 'Hàng chờ đang đầy, vui lòng quay lại sau' });
  const b = req.body || {}, a = b.a && typeof b.a === 'object' ? b.a : {};
  const w = { id: crypto.randomUUID().slice(0, 8), n: '', t: '', w: '', x: [], i: '', at: Date.now() };
  for (const f of cfg.fields) {
    if (f.type === 'title' || f.type === 'image') continue;
    if (f.type === 'photo') {
      if (typeof b.i === 'string' && /^data:image\/jpeg;base64,/.test(b.i) && b.i.length < 500000) w.i = b.i;
      else if (f.required) return res.status(400).json({ error: 'Vui lòng chọn ảnh: ' + f.label });
      continue;
    }
    let val = a[f.id];
    if (f.type === 'check') val = (Array.isArray(val) ? val.filter(x => f.options.includes(x)) : []).join(', ');
    else if (f.type === 'radio' || f.type === 'select') val = typeof val === 'string' && f.options.includes(val) ? val : '';
    else val = str(val, f.type === 'long' ? 600 : 200);
    if (!val) { if (f.required) return res.status(400).json({ error: 'Vui lòng điền: ' + f.label }); continue; }
    if (f.role === 'name') w.n = str(val, 40);
    else if (f.role === 'thanks') w.t = str(val, 200);
    else if (f.role === 'wish') w.w = str(val, 240);
    else w.x.push({ l: f.label, v: val, s: f.show });
  }
  if (!w.n) return res.status(400).json({ error: 'Vui lòng nhập tên' });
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
  const ex = (w.x || []).filter(e => e.s).slice(0, 10).map(e => ({ l: str(e.l, 200), v: str(e.v, 300) }));
  if (ex.length) orb.x = ex;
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
app.use('/fimg', express.static(FIMG, { maxAge: '7d' }));
app.use('/img', express.static(IMG, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.listen(PORT, '0.0.0.0', () => console.log('Chạy tại cổng ' + PORT));