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
const PROOF = path.join(DIR, 'proof'); // ảnh chuyển khoản: riêng tư, chỉ admin xem
const RECORDS = path.join(DIR, 'records.json');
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
  siteTitle: 'Cây thông tri ân',
  siteSub: 'Mỗi tấm lòng là một món quà trên cây thông Giáng Sinh',
  logos: [''],
  aboutTitle: 'Giới thiệu chương trình',
  about: 'Cây thông tri ân là nơi lưu giữ những tấm lòng sẻ chia trong mùa Giáng Sinh này.\nMỗi người góp sức sẽ có một món quà riêng trên cây, kèm lời chúc yêu thương được gửi đến mọi người.',
  giftMin: 29000,
  showAmount: false,
  title: 'Góp điều ước',
  intro: 'Điền thông tin, quét mã QR để chuyển khoản rồi gửi ảnh chuyển khoản để ban tổ chức ghi nhận điều ước của bạn.',
  headerImg: '',
  submit: 'Gửi điều ước',
  success: 'Cảm ơn bạn! Điều ước đã được gửi và đang chờ duyệt 🎄',
  fields: [
    fld('f_name', 'text', 'Tên của bạn', { required: true, role: 'name' }),
    fld('f_phone', 'text', 'Số điện thoại', { required: true }),
    fld('f_qr', 'image', 'Mã QR chuyển khoản'),
    fld('f_proof', 'photo', 'Gửi ảnh chuyển khoản', { desc: 'Chụp màn hình giao dịch và gửi tại đây. Chỉ ban tổ chức xem, không hiển thị công khai.', required: true, role: 'proof' }),
    fld('f_wish', 'long', 'Điều ước của bạn', { required: true, role: 'wish' }),
    fld('f_end', 'title', 'Cảm ơn bạn đã góp điều ước 💝', { size: 's' })
  ],
  guideTitle: 'Cách góp điều ước',
  guide: [
    'Bấm “Góp điều ước” rồi điền tên và số điện thoại của bạn.',
    'Quét mã QR để chuyển khoản, sau đó chụp màn hình giao dịch và gửi ảnh đó trong form.',
    'Viết điều ước của bạn rồi bấm “Gửi điều ước”.',
    'Ban tổ chức đối chiếu và duyệt. Dưới 29.000đ bạn có một quả châu trên cây, từ 29.000đ trở lên bạn có một hộp quà dưới gốc cây. Điều ước của bạn sẽ chạy bên cạnh cây thông!'
  ]
};
let pending = [];
try { pending = JSON.parse(fs.readFileSync(WISHES, 'utf8')); } catch { /* chưa có */ }
let records = [];
try { records = JSON.parse(fs.readFileSync(RECORDS, 'utf8')); } catch { /* chưa có */ }
let cfg = { ...DEFAULT_CFG };
try { cfg = { ...DEFAULT_CFG, ...JSON.parse(fs.readFileSync(CFGF, 'utf8')) }; } catch { /* mặc định */ }
// Nâng cấp form mặc định cũ (chưa chỉnh sửa) lên form có số tiền + ảnh chuyển khoản
if (['f_name,f_thx,f_wish,f_photo', 'f_bank,f_name,f_amt,f_proof,f_thx,f_wish,f_photo'].includes(cfg.fields.map(f => f.id).join(','))) {
  cfg.fields = DEFAULT_CFG.fields; cfg.intro = DEFAULT_CFG.intro; cfg.guide = DEFAULT_CFG.guide;
}
cfg.fields.forEach(f => { if (f.id === 'f_end' && !f.size) f.size = 's'; }); // dòng cảm ơn cuối form: cỡ nhỏ
cfg.logos = [(Array.isArray(cfg.logos) && cfg.logos.find(Boolean)) || '']; // chỉ còn 1 logo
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
    const d = orbs.filter(o => o.k !== 'g').reduce((m, o) => Math.min(m, Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2])), 9);
    if (d > bd) { bd = d; best = p; }
  }
  return best;
}
function autoGiftPos() { // hộp quà đặt dưới gốc cây, cách xa các hộp khác
  const gs = orbs.filter(o => o.k === 'g');
  let best = null, bd = -1;
  for (let k = 0; k < 80; k++) {
    const a = Math.random() * Math.PI * 2, r = 2.4 + Math.random() * 3.0;
    const p = [+(r * Math.cos(a)).toFixed(2), 0, +(r * Math.sin(a)).toFixed(2)];
    const d = gs.reduce((m, o) => Math.min(m, Math.hypot(o.p[0] - p[0], o.p[2] - p[2])), 9);
    if (d > bd) { bd = d; best = p; }
  }
  return best;
}
const money = v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d ? Math.min(parseInt(d, 10), 1e10) : null; };
const hits = new Map();
const recent = ip => (hits.get(ip) || []).filter(t => Date.now() - t < 600000);
const limited = ip => recent(ip).length >= 5;           // kiểm tra trước khi nhận
const noteHit = ip => hits.set(ip, [...recent(ip), Date.now()]); // chỉ tính khi gửi thành công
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
app.put('/api/orbs/:id', auth, (req, res) => { // sửa chữ trên thẻ đã duyệt
  const o = orbs.find(x => x.id === req.params.id);
  if (!o) return res.status(404).json({ error: 'Không tìm thấy' });
  const b = req.body || {};
  if (typeof b.n === 'string' && b.n.trim()) o.n = str(b.n, 40);
  if (typeof b.t === 'string') o.t = str(b.t, 200);
  if (typeof b.w === 'string') o.w = str(b.w, 240);
  persist(); broadcast(); res.json(orbs);
});
app.delete('/api/orbs/:id', auth, (req, res) => {
  orbs = orbs.filter(o => o.id !== req.params.id);
  fs.rmSync(path.join(IMG, path.basename(req.params.id) + '.jpg'), { force: true });
  persist();
  broadcast();
  res.json(orbs);
});

// Form góp điều ước (kiểu Google Form)
const TYPES = ['text', 'long', 'number', 'radio', 'check', 'select', 'photo', 'title', 'image'];
const imgOk = s => (typeof s === 'string' && /^[0-9a-f]{8}$/.test(s) ? s : '');
const logoOk = s => (typeof s === 'string' && /^[0-9a-f]{8}\.png$/.test(s) ? s : '');
function cleanFields(arr) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 200) return { error: 'Form cần từ 1 đến 200 mục' };
  const out = [], roles = new Set(), ids = new Set();
  let photo = 0, proofCount = 0;
  for (const f of arr) {
    if (!f || !TYPES.includes(f.type)) continue;
    let id = typeof f.id === 'string' && /^[a-z0-9_]{1,16}$/i.test(f.id) ? f.id : '';
    if (!id || ids.has(id)) id = 'f' + crypto.randomUUID().slice(0, 8);
    ids.add(id);
    const o = fld(id, f.type, str(f.label, 200), { desc: str(f.desc, 300), required: f.required === true, img: imgOk(f.img), show: f.show === true, size: ['s', 'm', 'l'].includes(f.size) ? f.size : 'm' });
    if (f.type !== 'image' && !o.label) return { error: 'Mỗi mục cần có tiêu đề hoặc câu hỏi' };
    if (['radio', 'check', 'select'].includes(o.type)) {
      o.options = (Array.isArray(f.options) ? f.options : []).map(x => str(x, 100)).filter(Boolean).slice(0, 100);
      if (!o.options.length) return { error: `Câu “${o.label}” cần ít nhất 1 lựa chọn` };
    }
    if (['text', 'long'].includes(o.type) && ['name', 'thanks', 'wish'].includes(f.role) && !roles.has(f.role)) { o.role = f.role; roles.add(f.role); }
    if (o.type === 'number' && f.role === 'amount' && !roles.has('amount')) { o.role = 'amount'; roles.add('amount'); }
    if (o.type === 'photo') {
      if (f.role === 'proof') { if (++proofCount > 1) return { error: 'Chỉ được có một mục “Ảnh chuyển khoản”' }; o.role = 'proof'; }
      else if (++photo > 1) return { error: 'Chỉ được có một ảnh hiển thị công khai (ảnh còn lại hãy đặt là “Ảnh chuyển khoản” hoặc xóa)' };
      o.show = false;
    }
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
    const used = new Set([...(cfg.headerImg ? [cfg.headerImg + '.jpg'] : []), ...cfg.logos.filter(Boolean), ...cfg.fields.filter(f => f.img).map(f => f.img + '.jpg')]);
    for (const f of fs.readdirSync(FIMG)) if (!used.has(f)) fs.rmSync(path.join(FIMG, f), { force: true });
  } catch { /* chưa có thư mục */ }
}
app.get('/api/config', (req, res) => res.json(cfg));
app.put('/api/config', auth, (req, res) => {
  const b = req.body || {}, c = { ...cfg };
  for (const k of ['title', 'intro', 'submit', 'success', 'guideTitle', 'siteTitle', 'aboutTitle'])
    if (typeof b[k] === 'string' && b[k].trim()) c[k] = b[k].trim().slice(0, 300);
  if (b.headerImg !== undefined) c.headerImg = imgOk(b.headerImg);
  for (const k of ['siteSub', 'about']) if (typeof b[k] === 'string') c[k] = b[k].trim().slice(0, k === 'about' ? 2000 : 300);
  if (Array.isArray(b.logos)) c.logos = [logoOk(b.logos.find(Boolean))];
  if (b.giftMin !== undefined && b.giftMin !== '' && Number.isFinite(+b.giftMin) && +b.giftMin >= 0) c.giftMin = Math.floor(Math.min(+b.giftMin, 1e9));
  if (typeof b.showAmount === 'boolean') c.showAmount = b.showAmount;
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
  const jpg = Buffer.isBuffer(b) && b.length > 4 && b[0] === 0xff && b[1] === 0xd8;
  const png = Buffer.isBuffer(b) && b.length > 4 && b[0] === 0x89 && b[1] === 0x50;
  if (!jpg && !png) return res.status(400).json({ error: 'Chỉ nhận ảnh JPEG hoặc PNG' });
  const id = crypto.randomUUID().slice(0, 8), ext = png ? 'png' : 'jpg';
  fs.mkdirSync(FIMG, { recursive: true });
  fs.writeFileSync(path.join(FIMG, id + '.' + ext), b);
  res.json({ id, ext });
});
// Người dùng gửi điều ước -> hàng chờ
app.post('/api/wishes', (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Bạn gửi hơi nhanh, vui lòng thử lại sau ít phút' });
  if (pending.length >= 150) return res.status(400).json({ error: 'Hàng chờ đang đầy, vui lòng quay lại sau' });
  const b = req.body || {}, a = b.a && typeof b.a === 'object' ? b.a : {};
  const w = { id: crypto.randomUUID().slice(0, 8), n: '', t: '', w: '', x: [], i: '', pfh: 0, a: null, at: Date.now() };
  let proof = null;
  for (const f of cfg.fields) {
    if (f.type === 'title' || f.type === 'image') continue;
    if (f.type === 'photo') {
      const isProof = f.role === 'proof', src = isProof ? b.pf : b.i, max = isProof ? 900000 : 500000;
      if (typeof src === 'string' && /^data:image\/jpeg;base64,/.test(src) && src.length < max) { if (isProof) proof = src; else w.i = src; }
      else if (f.required) return res.status(400).json({ error: 'Vui lòng chọn ảnh: ' + f.label });
      continue;
    }
    let val = a[f.id];
    if (f.type === 'check') val = (Array.isArray(val) ? val.filter(x => f.options.includes(x)) : []).join(', ');
    else if (f.type === 'radio' || f.type === 'select') val = typeof val === 'string' && f.options.includes(val) ? val : '';
    else if (f.type === 'number') { val = str(val, 20); if (val && !/\d/.test(val)) return res.status(400).json({ error: 'Số không hợp lệ: ' + f.label }); }
    else val = str(val, f.type === 'long' ? 600 : 200);
    if (!val) { if (f.required) return res.status(400).json({ error: 'Vui lòng điền: ' + f.label }); continue; }
    if (f.role === 'name') w.n = str(val, 40);
    else if (f.role === 'amount') w.a = money(val);
    else if (f.role === 'thanks') w.t = str(val, 200);
    else if (f.role === 'wish') w.w = str(val, 240);
    else w.x.push({ l: f.label, v: val, s: f.show });
  }
  if (!w.n) return res.status(400).json({ error: 'Vui lòng nhập tên' });
  if (proof) {
    fs.mkdirSync(PROOF, { recursive: true });
    fs.writeFileSync(path.join(PROOF, w.id + '.jpg'), Buffer.from(proof.split(',')[1], 'base64'));
    w.pfh = 1;
  }
  noteHit(req.ip);
  pending.push(w); saveJson(WISHES, pending); broadcastPending();
  res.json({ ok: true });
});
// Admin: xem, duyệt, từ chối
app.get('/api/wishes', auth, (req, res) => res.json(pending));
app.delete('/api/wishes/:id', auth, (req, res) => {
  fs.rmSync(path.join(PROOF, path.basename(req.params.id) + '.jpg'), { force: true });
  pending = pending.filter(w => w.id !== req.params.id);
  saveJson(WISHES, pending); broadcastPending(); res.json(pending);
});
app.post('/api/wishes/:id/approve', auth, (req, res) => {
  const w = pending.find(x => x.id === req.params.id);
  if (!w) return res.status(404).json({ error: 'Không tìm thấy điều ước' });
  const b = req.body || {};
  const amt = b.a === undefined ? w.a : money(b.a);
  const gift = amt !== null && amt >= cfg.giftMin; // >= mức quy định: hộp quà, thấp hơn: quả châu
  const orb = { id: w.id, n: str(b.n, 40) || w.n, t: str(b.t, 200), w: str(b.w, 240), c: COLORS[Math.floor(Math.random() * COLORS.length)], p: gift ? autoGiftPos() : autoPos() };
  if (gift) orb.k = 'g';
  if (cfg.showAmount && amt !== null) orb.a = amt;
  const ex = (w.x || []).filter(e => e.s).slice(0, 10).map(e => ({ l: str(e.l, 200), v: str(e.v, 300) }));
  if (ex.length) orb.x = ex;
  if (w.i) {
    fs.mkdirSync(IMG, { recursive: true });
    fs.writeFileSync(path.join(IMG, orb.id + '.jpg'), Buffer.from(w.i.split(',')[1], 'base64'));
    orb.h = 1;
  }
  orbs.push(orb); persist();
  records.push({ id: w.id, n: orb.n, a: amt, k: gift ? 'g' : 'o', at: Date.now(), pf: w.pfh ? 1 : 0, x: (w.x || []).map(e => ({ l: str(e.l, 100), v: str(e.v, 200) })) });
  saveJson(RECORDS, records);
  pending = pending.filter(x => x !== w); saveJson(WISHES, pending);
  broadcast(); broadcastPending();
  res.json({ orbs, pending });
});
// Admin: ảnh chuyển khoản (riêng tư), sổ đóng góp, form mặc định
app.get('/api/proof/:id', auth, (req, res) => {
  const f = path.join(PROOF, path.basename(req.params.id) + '.jpg');
  if (!fs.existsSync(f)) return res.sendStatus(404);
  res.sendFile(f);
});
app.get('/api/records', auth, (req, res) => res.json(records));
app.get('/api/config/default', auth, (req, res) => res.json({ fields: DEFAULT_CFG.fields, intro: DEFAULT_CFG.intro, guide: DEFAULT_CFG.guide }));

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
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, f) => { if (f.endsWith('.txt')) res.set('Cache-Control', 'no-store'); } // sửa mẫu là có hiệu lực ngay
}));
app.listen(PORT, '0.0.0.0', () => console.log('Chạy tại cổng ' + PORT));