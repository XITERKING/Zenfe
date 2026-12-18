const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PASS = process.env.ADMIN_PASSWORD;
if (!PASS || PASS.length < 8) {
  console.error('Falta ADMIN_PASSWORD (mínimo 8 caracteres).\nEjemplo: ADMIN_PASSWORD="tu-clave-larga" npm start');
  process.exit(1);
}
const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, 'data.json');
const PUBLIC = path.join(__dirname, 'public');
const UPLOADS = path.join(PUBLIC, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

/* ---------- sesiones y login ---------- */
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const passOk = p => crypto.timingSafeEqual(sha(p), sha(PASS));
const sessions = new Map();            // token -> vencimiento
const fails = new Map();               // ip -> { n, t }
const TTL = 7 * 24 * 3600 * 1000;
const LOCK = 15 * 60 * 1000;

const cookies = req => Object.fromEntries(
  (req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(a => a[0])
    .map(([k, ...v]) => [k, v.join('=')]));
const authed = req => {
  const t = cookies(req).zsid, exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
};
const guard = (req, res, next) => authed(req) ? next() : res.status(401).json({ error: 'No autorizado' });

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use(express.json({ limit: '1mb' }));

app.post('/api/login', (req, res) => {
  const ip = req.ip, f = fails.get(ip) || { n: 0, t: 0 };
  const locked = f.n >= 5 && Date.now() - f.t < LOCK;
  if (locked) return res.status(429).json({ error: 'Demasiados intentos. Probá en 15 minutos.' });
  if (typeof req.body?.password === 'string' && passOk(req.body.password)) {
    fails.delete(ip);
    const t = crypto.randomBytes(32).toString('hex');
    sessions.set(t, Date.now() + TTL);
    res.set('Set-Cookie', `zsid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL / 1000}${req.secure ? '; Secure' : ''}`);
    return res.json({ ok: true });
  }
  fails.set(ip, { n: (Date.now() - f.t > LOCK ? 0 : f.n) + 1, t: Date.now() });
  res.status(401).json({ error: 'Contraseña incorrecta' });
});
app.get('/api/me', guard, (req, res) => res.json({ ok: true }));
app.post('/api/logout', (req, res) => {
  sessions.delete(cookies(req).zsid);
  res.set('Set-Cookie', 'zsid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0').json({ ok: true });
});

/* ---------- datos del sitio ---------- */
const read = () => JSON.parse(fs.readFileSync(DATA, 'utf8'));
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function validate(d) {
  if (!isObj(d)) return 'Formato inválido';
  for (const k of ['negocio', 'hero', 'turnos', 'tema']) if (!isObj(d[k])) return `Falta la sección ${k}`;
  for (const k of ['stats', 'servicios', 'horarios', 'galeria', 'resenas', 'redes']) if (!Array.isArray(d[k])) return `Falta la lista ${k}`;
  if (d.horarios.length !== 7) return 'Los horarios deben tener 7 días';
  if (!/^#[0-9a-f]{6}$/i.test(d.tema.acento)) return 'Color inválido';
  return null;
}

// El sitio público lee el contenido siempre fresco desde acá
app.get('/data.js', (req, res) => {
  try {
    res.set({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
      .send('window.ZENFE_DEFAULT = ' + JSON.stringify(read()).replace(/</g, '\\u003c') + ';');
  } catch (e) { res.status(500).send('/* error */'); }
});

app.put('/api/admin/data', guard, (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  try {
    if (fs.existsSync(DATA)) fs.copyFileSync(DATA, DATA + '.bak');
    const tmp = DATA + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(req.body, null, 2));
    fs.renameSync(tmp, DATA);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'No se pudo guardar' }); }
});


/* ---------- reservas ---------- */
const BOOK = path.join(__dirname, 'turnos.json');
const readB = () => { try { return JSON.parse(fs.readFileSync(BOOK, 'utf8')); } catch { return []; } };
const writeB = a => { const t = BOOK + '.tmp'; fs.writeFileSync(t, JSON.stringify(a, null, 2)); fs.renameSync(t, BOOK); };
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
const num = (v, d) => (v === '' || v == null || !Number.isFinite(+v)) ? d : +v;
const pad = n => String(n).padStart(2, '0');
const hm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const mins = s => { const [a, b] = String(s).split(':'); return (+a || 0) * 60 + (+b || 0); };
const nowAR = () => new Date(Date.now() - 3 * 3600 * 1000);            // Argentina: UTC-3 todo el año
const isoDay = d => d.toISOString().slice(0, 10);
const minsOf = d => d.getUTCHours() * 60 + d.getUTCMinutes();
const validDate = f => /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(new Date(f + 'T00:00:00Z')) && isoDay(new Date(f + 'T00:00:00Z')) === f;
const dow = f => (new Date(f + 'T00:00:00Z').getUTCDay() + 6) % 7;     // 0 = lunes
const fechaTxt = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const when = t => `${fechaTxt(t.fecha)} ${t.hora} hs`;

// Un turno "pendiente" (seña sin confirmar) bloquea el horario solo por holdHoras; después se libera.
const holdMs = D => num(D.turnos.holdHoras, 6) * 3600 * 1000;
const activo = (t, D) => t.estado === 'confirmado' || (t.estado === 'pendiente' && Date.now() - t.creado < holdMs(D));
const estadoEf = (t, D) => (t.estado === 'pendiente' && !activo(t, D)) ? 'vencido' : t.estado;
const ocupado = (B, D, barbero, fecha, ini, fin, ignorar) =>
  B.some(t => t.id !== ignorar && t.fecha === fecha && (t.barbero || '') === (barbero || '') && activo(t, D) && ini < t.fin && fin > t.ini);

// Horarios libres de un día para un servicio. Con "Cualquiera" asigna el primer barbero libre.
function libres(D, B, fecha, dur, sel, todos) {
  if (!validDate(fecha)) return [];
  const h = D.horarios[dow(fecha)];
  if (!h || h.cerrado) return [];
  const bs = list(D.turnos.barberos);
  if (bs.length && sel && sel !== 'Cualquiera' && !bs.includes(sel)) return [];
  const pool = !bs.length ? [''] : (sel && sel !== 'Cualquiera' ? [sel] : bs);
  const step = Math.max(10, num(D.turnos.intervalo, 30)), ant = num(D.turnos.anticipacion, 60);
  const now = nowAR(), hoy = isoDay(now), m0 = minsOf(now);
  const out = [];
  for (let m = mins(h.abre); m + dur <= mins(h.cierra); m += step) {
    if (fecha < hoy || (fecha === hoy && m < m0 + ant)) continue;
    const b = pool.find(x => !ocupado(B, D, x, fecha, m, m + dur));
    if (b !== undefined) out.push({ hora: hm(m), barbero: b, libre: true });
    else if (todos) out.push({ hora: hm(m), libre: false });   // ocupado: se muestra en rojo
  }
  return out;
}

// Crea el turno. Es síncrono (lee, verifica y escribe sin pausas), por eso dos personas no pueden quedarse con el mismo horario.
function crear(D, p, manual) {
  const s = D.servicios.find(x => x.nombre === p.servicio);
  if (!s) return { error: 'Servicio inválido' };
  const nombre = String(p.nombre || '').trim().slice(0, 60), tel = String(p.tel || '').replace(/\D/g, '');
  if (nombre.length < 3) return { error: 'Poné el nombre' };
  if (!manual && (tel.length < 8 || tel.length > 15)) return { error: 'Poné un WhatsApp válido' };
  const fecha = String(p.fecha), hora = String(p.hora);
  if (!validDate(fecha) || !/^\d{2}:\d{2}$/.test(hora)) return { error: 'Fecha u hora inválida' };
  if (!manual && fecha > isoDay(new Date(nowAR().getTime() + 30 * 864e5))) return { error: 'Todavía no abrimos turnos para esa fecha' };
  const B = readB(), dur = num(s.duracion, 30), ini = mins(hora), fin = ini + dur;
  const bs = list(D.turnos.barberos), sel = String(p.barbero || '');
  let barbero = '';
  if (manual) {
    if (bs.length && !bs.includes(sel)) return { error: 'Elegí un barbero' };
    barbero = bs.length ? sel : '';
    if (ocupado(B, D, barbero, fecha, ini, fin)) return { error: 'Ese horario ya está ocupado', code: 409 };
  } else {
    if (tel && B.filter(t => t.tel === tel && t.estado === 'pendiente' && activo(t, D)).length >= 2)
      return { error: 'Ya tenés turnos sin confirmar. Confirmalos por WhatsApp o esperá a que se liberen.', code: 429 };
    const op = libres(D, B, fecha, dur, sel).find(x => x.hora === hora);
    if (!op) return { error: 'Ese horario se acaba de ocupar. Elegí otro.', code: 409 };
    barbero = op.barbero;
  }
  const t = {
    id: crypto.randomBytes(5).toString('hex'), servicio: s.nombre, precio: num(s.precio, 0), duracion: dur,
    barbero, fecha, hora, ini, fin, nombre, tel,
    sena: Math.round(num(s.precio, 0) * num(D.turnos.senaPct, 30) / 100),
    estado: manual ? 'confirmado' : 'pendiente', origen: manual ? 'manual' : 'web', creado: Date.now()
  };
  B.push(t); writeB(B);
  return { turno: t };
}
const pub = (t, D) => ({ id: t.id, servicio: t.servicio, barbero: t.barbero, fecha: t.fecha, fechaTxt: fechaTxt(t.fecha),
  hora: t.hora, horaFin: hm(t.fin), sena: t.sena, precio: t.precio, holdHoras: num(D.turnos.holdHoras, 6) });

/* ---------- avisos por WhatsApp (API oficial de Meta, opcional) ---------- */
const WA = {
  token: process.env.WA_TOKEN, id: process.env.WA_PHONE_ID, owner: process.env.WA_OWNER,
  version: process.env.WA_VERSION || 'v21.0', lang: process.env.WA_LANG || 'es_AR',
  tplNuevo: process.env.WA_TPL_NUEVO || 'nuevo_turno', tplOk: process.env.WA_TPL_CONFIRMADO || 'turno_confirmado'
};
async function sendWA(to, tpl, params) {
  to = String(to || '').replace(/\D/g, '');
  if (!WA.token || !WA.id || !to) return;                 // sin configurar: no hace nada
  try {
    const r = await fetch(`https://graph.facebook.com/${WA.version}/${WA.id}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + WA.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: {
        name: tpl, language: { code: WA.lang },
        components: [{ type: 'body', parameters: params.map(t => ({ type: 'text', text: String(t) })) }] } })
    });
    if (!r.ok) console.error('WhatsApp', r.status, await r.text());
  } catch (e) { console.error('WhatsApp', e.message); }
}

/* ---------- API pública de reservas ---------- */
const rl = new Map();   // ip -> reservas recientes
app.get('/api/disponibilidad', (req, res) => {
  const D = read(), s = D.servicios.find(x => x.nombre === req.query.servicio);
  if (!s) return res.status(400).json({ error: 'Servicio inválido' });
  res.set('Cache-Control', 'no-store');
  const todos = libres(D, readB(), String(req.query.fecha), num(s.duracion, 30), String(req.query.barbero || ''), true);
  res.json({ slots: todos.filter(x => x.libre).map(x => x.hora), todos: todos.map(x => ({ hora: x.hora, libre: x.libre })) });
});
app.post('/api/reservar', (req, res) => {
  const now = Date.now(), arr = (rl.get(req.ip) || []).filter(t => now - t < 3600e3);
  if (arr.length >= 6) return res.status(429).json({ error: 'Demasiados intentos. Escribinos por WhatsApp.' });
  const D = read(), r = crear(D, req.body || {}, false);
  if (r.error) return res.status(r.code || 400).json({ error: r.error });
  arr.push(now); rl.set(req.ip, arr);
  res.json({ ok: true, turno: pub(r.turno, D) });
  const t = r.turno;   // aviso al dueño
  sendWA(WA.owner || D.negocio.whatsapp, WA.tplNuevo, [t.nombre, t.servicio, when(t), t.barbero || 'sin asignar', '+' + t.tel]);
});

/* ---------- agenda (solo con sesión) ---------- */
app.get('/api/admin/turnos', guard, (req, res) => {
  const D = read();
  res.json({ hoy: isoDay(nowAR()), turnos: readB().map(t => ({ ...t, estado: estadoEf(t, D), horaFin: hm(t.fin) })) });
});
app.post('/api/admin/turnos', guard, (req, res) => {
  const r = crear(read(), req.body || {}, true);
  if (r.error) return res.status(r.code || 400).json({ error: r.error });
  res.json({ ok: true });
});
app.patch('/api/admin/turnos/:id', guard, (req, res) => {
  const D = read(), B = readB(), t = B.find(x => x.id === req.params.id), e = req.body?.estado;
  if (!t) return res.status(404).json({ error: 'No existe ese turno' });
  if (!['pendiente', 'confirmado', 'cancelado'].includes(e)) return res.status(400).json({ error: 'Estado inválido' });
  if (e !== 'cancelado' && ocupado(B, D, t.barbero, t.fecha, t.ini, t.fin, t.id))
    return res.status(409).json({ error: 'Ese horario ya lo ocupa otro turno' });
  const antes = estadoEf(t, D);
  t.estado = e; if (e === 'pendiente') t.creado = Date.now();
  writeB(B);
  res.json({ ok: true });
  if (e === 'confirmado' && antes !== 'confirmado' && t.tel) sendWA(t.tel, WA.tplOk, [t.nombre, t.servicio, when(t), t.barbero || 'ZENFE']);
});

// Subida de fotos (el panel las reduce y las manda como JPG)
app.post('/api/admin/upload', guard, express.raw({ type: 'image/jpeg', limit: '8mb' }), (req, res) => {
  const b = req.body;
  if (!Buffer.isBuffer(b) || b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8 || b[2] !== 0xFF)
    return res.status(400).json({ error: 'Tiene que ser una imagen JPG' });
  try {
    const name = crypto.randomBytes(8).toString('hex') + '.jpg';
    fs.writeFileSync(path.join(UPLOADS, name), b);
    res.json({ url: '/uploads/' + name });
  } catch (e) { res.status(500).json({ error: 'No se pudo guardar la foto' }); }
});

app.use(express.static(PUBLIC, { extensions: ['html'] }));
app.use((err, req, res, next) => res.status(err.status || 500).json({ error: 'Solicitud inválida' }));

app.listen(PORT, () => console.log(`ZENFE en http://localhost:${PORT}  ·  panel en /admin`));