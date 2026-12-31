// Versión para Cloudflare Workers (datos y fotos en D1)
import { createHash, timingSafeEqual } from 'node:crypto';

const inicial = () => ({ config: {"whatsapp": "5491151042005", "direccion": "Calle 837 N° 1944, San Francisco Solano, Buenos Aires", "alias": "zenfe.studio", "sena": 50, "barberos": ["Thiago"], "servicios": [["Corte clásico", "Tijera o máquina", 12000, 60]], "horarios": [null, ["10:00", "20:00"], ["10:00", "20:00"], ["10:00", "20:00"], ["10:00", "20:00"], ["10:00", "20:00"], ["09:00", "19:00"]], "resenas": [], "senaDias": {"semana": [], "rangos": []}, "instagram": "zenfe.studio", "bloqueos": []}, turnos: [] });
const json = (status, x) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const hash = s => createHash('sha256').update(String(s || '')).digest();
let listo;
const preparar = env => listo ||= env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS estado (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, datos TEXT NOT NULL)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS fotos (nombre TEXT PRIMARY KEY, datos BLOB)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS limites (tipo TEXT, ip TEXT, cuando INTEGER)'),
  env.DB.prepare('INSERT OR IGNORE INTO estado VALUES (1, 0, ?)').bind(JSON.stringify(inicial()))
]).catch(e => { listo = undefined; throw e; });

const usados = async (env, tipo, ip) => (await env.DB.prepare('SELECT COUNT(*) n FROM limites WHERE tipo = ? AND ip = ? AND cuando > ?').bind(tipo, ip, Date.now() - 36e5).first()).n;
const sumar = (env, tipo, ip) => env.DB.batch([
  env.DB.prepare('DELETE FROM limites WHERE cuando < ?').bind(Date.now() - 36e5),
  env.DB.prepare('INSERT INTO limites VALUES (?, ?, ?)').bind(tipo, ip, Date.now())
]);

async function foto(env, b) {
  if (!/^(portada|local|ubicacion|galeria|servicios|barbero[1-9]\d?|servicio[1-9]\d?|[1-9]|1[0-2])\.jpg$|^logo\.png$/.test(b.nombre)) return json(400, { error: 'Nombre de foto inválido.' });
  let datos = null;
  if (!b.borrar) {
    datos = Buffer.from(String(b.datos || ''), 'base64');
    if (datos.length < 4 || (b.nombre.endsWith('.png') ? datos.readUInt32BE(0) !== 0x89504E47 : datos[0] !== 0xFF || datos[1] !== 0xD8)) return json(400, { error: 'La imagen no es válida.' });
    if (datos.length > 1.9e6) return json(400, { error: 'La imagen es muy pesada (máximo 1,9 MB).' });
  }
  await env.DB.prepare('INSERT OR REPLACE INTO fotos VALUES (?, ?)').bind(b.nombre, datos).run();
  return json(200, {});
}

// La lógica de tu server.js
function atender(db, env, req, url, b, guardar) {
// Un solo barbero: se unifican los turnos anteriores
db.config.barberos = db.config.barberos.slice(0, 1);
delete db.config.agenda;
// Lo que esté en .env reemplaza lo guardado en data.json
const { WHATSAPP, ALIAS, DIRECCION, SENA, BARBERO } = env;
if (WHATSAPP) db.config.whatsapp = WHATSAPP.replace(/\D/g, '');
if (ALIAS) db.config.alias = ALIAS;
if (DIRECCION) db.config.direccion = DIRECCION;
if (SENA && Number(SENA) >= 0 && Number(SENA) <= 100) db.config.sena = Number(SENA);
if (BARBERO) db.config.barberos = [BARBERO];
db.turnos.forEach(t => t.barbero = db.config.barberos[0]);
db.config.senaDias ||= { semana: [], rangos: [] };
db.config.bloqueos ||= [];
// Registro de lo que pasa, con la hora real. La primera vez se arma con la hora en que se cargó cada turno
db.actividad ||= db.turnos.filter(t => t.creado).map(t => ({ cuando: t.creado, tipo: 'nuevo', turno: t.id })).sort((a, b) => a.cuando.localeCompare(b.cuando));
const anotar = (tipo, t, extra) => { db.actividad.push({ cuando: new Date().toISOString(), tipo, turno: t.id, ...extra }); db.actividad = db.actividad.slice(-200); };
const esFecha = f => /^\d{4}-\d\d-\d\d$/.test(f);
const ahoraAR = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(0,16);
// Un bloqueo sin horas cierra el día entero
const franja = x => x.de ? [min(x.de), min(x.a)] : [0, 1440];
const bloqueado = (f, ini, dur) => db.config.bloqueos.some(x => f >= x.desde && f <= x.hasta && ini < franja(x)[1] && franja(x)[0] < ini + dur);
// La web recibe los bloqueos como horarios ocupados (sin el motivo)
const bloqueosWeb = () => {
  const lista = [], d = new Date(ahoraAR().slice(0,10) + 'T12:00Z');
  for (let i = 0; i < 60; i++, d.setUTCDate(d.getUTCDate() + 1)) {
    const f = d.toISOString().slice(0,10);
    for (const x of db.config.bloqueos) if (f >= x.desde && f <= x.hasta) lista.push([f, x.de || '00:00', db.config.barberos[0], franja(x)[1] - franja(x)[0]]);
  }
  return lista;
};
const pideSena = f => { const d = db.config.senaDias; return d.semana.includes(new Date(f + 'T12:00').getDay()) || d.rangos.some(([a, b]) => f >= a && f <= b); };
delete db.vip;
db.turnos.forEach(t => delete t.cortesia);
const claveCliente = t => String(t.tel || '').replace(/\D/g, '') || String(t.nombre || '').trim().toLowerCase();
const min = h => +h.slice(0,2) * 60 + +h.slice(3);
// Todos los turnos duran 40 minutos, desde que se abre hasta el cierre
const TURNO = 40;
const enGrilla = (hora, abre) => min(hora) >= min(abre) && (min(hora) - min(abre)) % TURNO === 0;

function crear(b, admin) {
  const c = db.config, s = c.servicios.find(x => x[0] === b.servicio);
  const nombre = String(b.nombre || '').replace(/[\r\n]+/g, ' ').trim().slice(0,60), tel = String(b.tel || '').trim().slice(0,30);
  // Servicios con "horario a coordinar": la web manda un pedido sin hora y el horario se pone desde el panel
  if (!admin && s?.[4]) {
    const f = String(b.fecha || ''), dia = new Date(f + 'T12:00').getDay();
    if (!nombre || tel.replace(/\D/g,'').length < 8 || !esFecha(f) || f < ahoraAR().slice(0,10) || !c.horarios[dia] || bloqueado(f, 0, 1440) && c.bloqueos.some(x => !x.de && f >= x.desde && f <= x.hasta) || !['Mañana','Tarde'].includes(b.pref)) return 'Datos incompletos.';
    db.pedidos ||= [];
    if (db.pedidos.filter(p => !p.hora).length >= 100) return 'No podemos tomar más pedidos. Escribinos por WhatsApp.';
    db.pedidos.push({ id: crypto.randomUUID(), nombre, tel, servicio: s[0], fecha: f, pref: b.pref, nota: String(b.nota || '').trim().slice(0,300), creado: new Date().toISOString() });
    guardar(); return;
  }
  if (!s || !c.barberos.includes(b.barbero) || !/^\d{4}-\d\d-\d\d$/.test(b.fecha) || !/^([01]\d|2[0-3]):(00|20|40)$/.test(b.hora) || !nombre) return 'Datos incompletos.';
  const dur = TURNO;
  if (!admin) {
    const ahora = ahoraAR();
    if (bloqueado(b.fecha, min(b.hora), dur)) return 'Ese horario no está disponible.';
    const dia = new Date(b.fecha + 'T12:00').getDay(), h = c.horarios[dia], a = c.agenda?.[b.barbero];
    if (a && (!a.dias.includes(dia) || !a.servicios.includes(s[0]) || min(b.hora) < min(a.desde) || min(b.hora) + dur > min(a.hasta))) return 'Ese barbero no atiende en ese horario.';
    if (tel.replace(/\D/g,'').length < 8 || `${b.fecha} ${b.hora}` <= ahora || !h || min(b.hora) < min(h[0]) || min(b.hora) + dur > min(h[1]) || !enGrilla(b.hora, h[0])) return 'Ese horario no está disponible.';
  }
  if (db.turnos.some(t => t.estado !== 'cancelado' && t.fecha === b.fecha && t.barbero === b.barbero && min(b.hora) < min(t.hora) + t.dur && min(t.hora) < min(b.hora) + dur)) return 'Ese horario ya está ocupado.';
  db.turnos.push({ id: crypto.randomUUID(), nombre, tel, servicio: s[0], precio: s[2], dur, barbero: b.barbero, fecha: b.fecha, hora: b.hora, estado: admin ? 'confirmado' : 'pendiente', sena: pideSena(b.fecha) ? Math.round(s[2] * db.config.sena / 100) : 0, creado: new Date().toISOString() });
  anotar('nuevo', db.turnos.at(-1), { web: !admin });
  guardar();
}

      if (url === '/api/config') return json(200, { ...db.config, bloqueos: undefined, dev: { whatsapp: (env.DEV_WHATSAPP || '').replace(/\D/g, ''), mensaje: env.DEV_MENSAJE || '' }, pedidos: undefined, ocupados: db.turnos.filter(t => t.estado !== 'cancelado').map(t => [t.fecha, t.hora, t.barbero, t.dur]).concat(bloqueosWeb()) });
      if (url === '/api/turnos' && req.method === 'POST') {
        const error = crear(b);
        return error ? json(409, { error }) : json(200, {});
      }
      if (url.startsWith('/api/admin/')) {
        if (url === '/api/admin/datos') return json(200, db);
        if (req.method !== 'POST') return json(405, {});
        if (url === '/api/admin/turno') { const error = crear(b, true); return json(error ? 409 : 200, { error }); }
        if (url === '/api/admin/pedido') {
          const p = (db.pedidos || []).find(x => x.id === b.id);
          if (!p) return json(404, { error: 'Pedido no encontrado.' });
          if (b.borrar) db.pedidos = db.pedidos.filter(x => x !== p);
          else {
            if (p.hora) return json(409, { error: 'Ese pedido ya tiene horario.' });
            const error = crear({ ...p, barbero: db.config.barberos[0], fecha: b.fecha, hora: b.hora }, true);
            if (error) return json(409, { error });
            Object.assign(p, { fecha: b.fecha, hora: b.hora, sena: db.turnos.at(-1).sena });
          }
          guardar(); return json(200, {});
        }
        if (url === '/api/admin/mover') {
          const t = db.turnos.find(x => x.id === b.id);
          if (!t || !db.config.barberos.includes(b.barbero) || !/^\d{4}-\d\d-\d\d$/.test(b.fecha) || !/^([01]\d|2[0-3]):(00|20|40)$/.test(b.hora)) return json(400, { error: 'Datos incompletos.' });
          const dur = TURNO;
          if (db.turnos.some(o => o !== t && o.estado !== 'cancelado' && o.fecha === b.fecha && o.barbero === b.barbero && min(b.hora) < min(o.hora) + o.dur && min(o.hora) < min(b.hora) + dur)) return json(409, { error: 'Ese horario ya está ocupado.' });
          Object.assign(t, { barbero: b.barbero, fecha: b.fecha, hora: b.hora, dur }); anotar('movido', t); guardar(); return json(200, {});
        }
        if (url === '/api/admin/estado') {
          const t = db.turnos.find(x => x.id === b.id);
          if (!t || !['confirmado','progreso','atendido','ausente','cancelado'].includes(b.estado)) return json(400, { error: 'Turno inválido.' });
          if (t.estado === 'cancelado' && db.turnos.some(o => o !== t && o.estado !== 'cancelado' && o.fecha === t.fecha && o.barbero === t.barbero && min(t.hora) < min(o.hora) + o.dur && min(o.hora) < min(t.hora) + t.dur)) return json(409, { error: 'Ese horario ya está ocupado.' });
          t.estado = b.estado;
          if (b.estado === 'cancelado') t.motivo = String(b.motivo || '').slice(0,200);
          anotar(b.estado, t);
          guardar(); return json(200, {});
        }
        if (url === '/api/admin/cliente') {
          const suyos = db.turnos.filter(t => claveCliente(t) === b.clave);
          if (!suyos.length) return json(404, { error: 'Cliente no encontrado.' });
          if (b.accion === 'borrar') { db.turnos = db.turnos.filter(t => !suyos.includes(t)); db.actividad = db.actividad.filter(a => !suyos.some(t => t.id === a.turno)); }
          else {
            const nombre = String(b.nombre || '').trim().slice(0,60), tel = String(b.tel || '').trim().slice(0,30);
            if (!nombre) return json(400, { error: 'Falta el nombre.' });
            suyos.forEach(t => Object.assign(t, { nombre, tel }));
          }
          guardar(); return json(200, {});
        }
        if (url === '/api/admin/instagram') {
          // Acepta "usuario", "@usuario" o el link completo del perfil
          const usuario = String(b.usuario || '').trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
          if (usuario && !/^[A-Za-z0-9._]{1,30}$/.test(usuario)) return json(400, { error: 'Usuario de Instagram inválido.' });
          db.config.instagram = usuario; guardar(); return json(200, {});
        }
        if (url === '/api/admin/sena') {
          const fecha = f => /^\d{4}-\d\d-\d\d$/.test(f);
          if (!Array.isArray(b.semana) || !b.semana.every(d => Number.isInteger(d) && d >= 0 && d < 7) || !Array.isArray(b.rangos) || !b.rangos.every(r => Array.isArray(r) && fecha(r[0]) && fecha(r[1]) && r[0] <= r[1])) return json(400, { error: 'Fechas inválidas.' });
          db.config.senaDias = { semana: b.semana, rangos: b.rangos }; guardar(); return json(200, {});
        }
        if (url === '/api/admin/horarios') {
          const hora = h => /^([01]\d|2[0-3]):00$/.test(h);
          if (!Array.isArray(b.horarios) || b.horarios.length !== 7 || !b.horarios.every(h => h === null || (Array.isArray(h) && hora(h[0]) && hora(h[1]) && h[0] < h[1]))) return json(400, { error: 'Revisá los horarios: el cierre tiene que ser después de la apertura.' });
          db.config.horarios = b.horarios; guardar(); return json(200, {});
        }
        if (url === '/api/admin/bloqueo') {
          if (b.borrar) db.config.bloqueos = db.config.bloqueos.filter(x => x.id !== b.borrar);
          else {
            const { desde, hasta, de = '', a = '' } = b, hora = h => /^([01]\d|2[0-3]):00$/.test(h);
            if (!esFecha(desde) || !esFecha(hasta) || desde > hasta || ((de || a) && !(hora(de) && hora(a) && de < a))) return json(400, { error: 'Revisá las fechas y las horas.' });
            db.config.bloqueos.push({ id: crypto.randomUUID(), desde, hasta, de, a, motivo: String(b.motivo || '').trim().slice(0,100) });
          }
          guardar(); return json(200, {});
        }
        if (url === '/api/admin/pago') {
          const t = db.turnos.find(x => x.id === b.id);
          if (!t || !t.sena) return json(400, { error: 'Este turno no tiene seña.' });
          t.senaPagada = !!b.pagada;
          if (t.senaPagada && t.estado === 'pendiente') t.estado = 'confirmado';
          anotar(t.senaPagada ? 'sena' : 'sinsena', t);
          guardar(); return json(200, {});
        }
        if (url === '/api/admin/config') {
          const ok = Array.isArray(b.barberos) && b.barberos.length && Array.isArray(b.servicios) && b.servicios.length && b.servicios.every(s => s[0] && s[2] >= 0 && s[3] > 0) && Array.isArray(b.horarios) && b.horarios.length === 7;
          if (!ok) return json(400, { error: 'Revisá barberos, servicios y horarios.' });
          db.config = b; guardar(); return json(200, {});
        }
      }
  return json(404, {});
}

// Evento para el calendario del teléfono, con aviso una hora antes
function calendario(params) {
  const f = params.get('f') || '', h = params.get('h') || '';
  const s = (params.get('s') || 'Turno').replace(/[\r\n\\;,]+/g, ' ').slice(0, 60);
  const inicio = Date.parse(f + 'T' + h + ':00-03:00');
  if (!inicio) return json(400, { error: 'Fecha inválida.' });
  const utc = ms => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zenfe//Turnos//ES', 'BEGIN:VEVENT',
    'UID:' + inicio + '-zenfe@xiterking.shop', 'DTSTAMP:' + utc(Date.now()), 'DTSTART:' + utc(inicio), 'DTEND:' + utc(inicio + 40 * 60000),
    'SUMMARY:Turno en Zenfe: ' + s,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Tu turno en Zenfe es en 1 hora', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'];
  return new Response(lineas.join('\r\n') + '\r\n', { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="turno-zenfe.ics"' } });
}

export default {
  async fetch(req, env) {
    const { pathname: url } = new URL(req.url);
    if (url === '/admin') return env.ASSETS.fetch(new Request(new URL('/admin', req.url), req));
    if (!url.startsWith('/api/') && !url.startsWith('/fotos/')) return env.ASSETS.fetch(req);
    if (url === '/api/calendario') return calendario(new URL(req.url).searchParams);
    if ((env.ADMIN_PASSWORD || '').length < 8) return json(500, { error: 'Falta configurar ADMIN_PASSWORD (8 caracteres o más).' });
    await preparar(env);
    if (url.startsWith('/fotos/')) {
      const f = await env.DB.prepare('SELECT datos FROM fotos WHERE nombre = ?').bind(url.slice(7)).first();
      if (!f) return env.ASSETS.fetch(req);
      if (!f.datos) return json(404, {});
      return new Response(new Uint8Array(f.datos), { headers: { 'Content-Type': url.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'no-cache' } });
    }
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    const admin = url.startsWith('/api/admin/'), turno = url === '/api/turnos' && req.method === 'POST';
    try {
      const cuerpo = await req.text();
      if (cuerpo.length > (url === '/api/admin/foto' ? 4e6 : 20000)) return json(413, { error: 'Pedido demasiado grande.' });
      if (admin) {
        if (await usados(env, 'clave', ip) >= 10) return json(429, { error: 'Demasiados intentos. Esperá una hora.' });
        if (!timingSafeEqual(hash(req.headers.get('x-clave')), hash(env.ADMIN_PASSWORD))) { await sumar(env, 'clave', ip); return json(401, { error: 'Clave incorrecta.' }); }
      }
      if (turno && await usados(env, 'turno', ip) >= 10) return json(429, { error: 'Demasiados pedidos. Probá más tarde.' });
      const b = cuerpo ? JSON.parse(cuerpo) : {};
      if (url === '/api/admin/foto' && req.method === 'POST') return await foto(env, b);
      // Si dos personas guardan a la vez, se vuelve a intentar con los datos nuevos
      for (let i = 0; i < 5; i++) {
        const fila = await env.DB.prepare('SELECT version, datos FROM estado WHERE id = 1').first();
        const db = JSON.parse(fila.datos);
        let cambio = false;
        const res = atender(db, env, req, url, b, () => { cambio = true; });
        if (!cambio) return res;
        const r = await env.DB.prepare('UPDATE estado SET version = version + 1, datos = ? WHERE id = 1 AND version = ?').bind(JSON.stringify(db), fila.version).run();
        if (r.meta.changes) { if (turno) await sumar(env, 'turno', ip); return res; }
      }
      return json(503, { error: 'Probá de nuevo.' });
    } catch (e) { console.error(e); return json(400, { error: 'Pedido inválido.' }); }
  }
};
