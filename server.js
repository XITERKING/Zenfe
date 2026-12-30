// Uso: ADMIN_PASSWORD=unaClaveLarga node server.js   (Node 18 o superior)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ENV = path.join(__dirname, '.env');
if (fs.existsSync(ENV)) for (const linea of fs.readFileSync(ENV, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = linea.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
  if (m) process.env[m[1]] ||= m[2].replace(/^(["'])(.*)\1$/, '$2');
}
const CLAVE = process.env.ADMIN_PASSWORD || '';
if (CLAVE.length < 8) { console.error('Escribí ADMIN_PASSWORD (8 caracteres o más) en el archivo .env'); process.exit(1); }
const PUB = path.join(__dirname, 'public');
// En el hosting, DATA_DIR apunta al disco persistente. En tu PC no hace falta
const DIR = process.env.DATA_DIR || __dirname;
const DB = path.join(DIR, 'data.json'), FOTOS = process.env.DATA_DIR ? path.join(DIR, 'fotos') : path.join(PUB, 'fotos');
// La primera vez, las fotos que vienen con el código se copian al disco
if (process.env.DATA_DIR && !fs.existsSync(FOTOS) && fs.existsSync(path.join(PUB, 'fotos'))) fs.cpSync(path.join(PUB, 'fotos'), FOTOS, { recursive: true });
const inicial = { config: {
  whatsapp: '5491100000000', direccion: 'Calle 837 N° 1944, San Francisco Solano, Buenos Aires',
  alias: 'COMPLETAR.ALIAS', sena: 50,
  barberos: ['Thiago', 'Barbero 2', 'Barbero 3'],
  servicios: [['Corte clásico','Tijera o máquina',12000,60],['Fade / degradé','Con terminación a navaja',14000,40],['Barba','Perfilado y toalla caliente',8000,30],['Corte + barba','El combo completo',18000,60],['Corte infantil','Hasta 12 años',10000,40]],
  horarios: [null,null,['10:00','20:00'],['10:00','20:00'],['10:00','20:00'],['10:00','20:00'],['09:00','19:00']],
  resenas: []
}, turnos: [] };
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : inicial;
// Un solo barbero: se unifican los turnos anteriores
db.config.barberos = db.config.barberos.slice(0, 1);
delete db.config.agenda;
// Lo que esté en .env reemplaza lo guardado en data.json
const { WHATSAPP, ALIAS, DIRECCION, SENA, BARBERO } = process.env;
if (WHATSAPP) db.config.whatsapp = WHATSAPP.replace(/\D/g, '');
if (ALIAS) db.config.alias = ALIAS;
if (DIRECCION) db.config.direccion = DIRECCION;
if (SENA && Number(SENA) >= 0 && Number(SENA) <= 100) db.config.sena = Number(SENA);
if (BARBERO) db.config.barberos = [BARBERO];
db.turnos.forEach(t => t.barbero = db.config.barberos[0]);
const guardar = () => { fs.writeFileSync(DB + '.tmp', JSON.stringify(db, null, 2)); fs.renameSync(DB + '.tmp', DB); };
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
const SAL = crypto.randomBytes(16);
const hash = s => crypto.scryptSync(String(s || ''), SAL, 32);
const HASH = hash(CLAVE);
const intentos = {}, pedidos = {};
const contar = (m, ip) => { const a = Date.now(); m[ip] = (m[ip] || []).filter(t => a - t < 36e5); return m[ip]; };

function crear(b, admin) {
  const c = db.config, s = c.servicios.find(x => x[0] === b.servicio);
  const nombre = String(b.nombre || '').replace(/[\r\n]+/g, ' ').trim().slice(0,60), tel = String(b.tel || '').trim().slice(0,30);
  if (!s || !c.barberos.includes(b.barbero) || !/^\d{4}-\d\d-\d\d$/.test(b.fecha) || !/^([01]\d|2[0-3]):00$/.test(b.hora) || !nombre) return 'Datos incompletos.';
  if (!admin) {
    const ahora = ahoraAR();
    if (bloqueado(b.fecha, min(b.hora), s[3])) return 'Ese horario no está disponible.';
    const dia = new Date(b.fecha + 'T12:00').getDay(), h = c.horarios[dia], a = c.agenda?.[b.barbero];
    if (a && (!a.dias.includes(dia) || !a.servicios.includes(s[0]) || min(b.hora) < min(a.desde) || min(b.hora) + s[3] > min(a.hasta))) return 'Ese barbero no atiende en ese horario.';
    if (tel.replace(/\D/g,'').length < 8 || `${b.fecha} ${b.hora}` <= ahora || !h || min(b.hora) < min(h[0]) || min(b.hora) + s[3] > min(h[1])) return 'Ese horario no está disponible.';
  }
  if (db.turnos.some(t => t.estado !== 'cancelado' && t.fecha === b.fecha && t.barbero === b.barbero && min(b.hora) < min(t.hora) + t.dur && min(t.hora) < min(b.hora) + s[3])) return 'Ese horario ya está ocupado.';
  db.turnos.push({ id: crypto.randomUUID(), nombre, tel, servicio: s[0], precio: s[2], dur: s[3], barbero: b.barbero, fecha: b.fecha, hora: b.hora, estado: admin ? 'confirmado' : 'pendiente', sena: pideSena(b.fecha) ? Math.round(s[2] * db.config.sena / 100) : 0, creado: new Date().toISOString() });
  anotar('nuevo', db.turnos.at(-1), { web: !admin });
  guardar();
}

http.createServer((req, res) => {
  const url = req.url.split('?')[0], // Detrás del proxy de Render todos llegan con la misma IP: se usa la del visitante
  ip = (process.env.RENDER && (req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim())) || req.socket.remoteAddress;
  const json = (codigo, x) => { res.writeHead(codigo, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
  let cuerpo = '';
  req.on('data', d => { cuerpo += d; if (cuerpo.length > (url === '/api/admin/foto' ? 4e6 : 20000)) req.destroy(); });
  req.on('end', () => {
    try {
      const b = cuerpo ? JSON.parse(cuerpo) : {};
      if (url === '/api/config') return json(200, { ...db.config, bloqueos: undefined, dev: { whatsapp: (process.env.DEV_WHATSAPP || '').replace(/\D/g, ''), mensaje: process.env.DEV_MENSAJE || '' }, ocupados: db.turnos.filter(t => t.estado !== 'cancelado').map(t => [t.fecha, t.hora, t.barbero, t.dur]).concat(bloqueosWeb()) });
      if (url === '/api/turnos' && req.method === 'POST') {
        if (contar(pedidos, ip).length >= 10) return json(429, { error: 'Demasiados pedidos. Probá más tarde.' });
        const error = crear(b);
        if (error) return json(409, { error });
        pedidos[ip].push(Date.now());
        return json(200, {});
      }
      if (url.startsWith('/api/admin/')) {
        if (contar(intentos, ip).length >= 10) return json(429, { error: 'Demasiados intentos. Esperá una hora.' });
        if (!crypto.timingSafeEqual(hash(req.headers['x-clave']), HASH)) { intentos[ip].push(Date.now()); return json(401, { error: 'Clave incorrecta.' }); }
        if (url === '/api/admin/datos') return json(200, db);
        if (req.method !== 'POST') return json(405, {});
        if (url === '/api/admin/foto') {
          if (!/^(portada|local|ubicacion|galeria|servicios|barbero[1-9]\d?|servicio[1-9]\d?|[1-9]|1[0-2])\.jpg$|^logo\.png$/.test(b.nombre)) return json(400, { error: 'Nombre de foto inválido.' });
          const destino = path.join(FOTOS, b.nombre);
          if (b.borrar) { fs.rmSync(destino, { force: true }); return json(200, {}); }
          const foto = Buffer.from(String(b.datos || ''), 'base64');
          if (b.nombre.endsWith('.png') ? foto.readUInt32BE(0) !== 0x89504E47 : foto[0] !== 0xFF || foto[1] !== 0xD8) return json(400, { error: 'La imagen no es válida.' });
          fs.mkdirSync(path.dirname(destino), { recursive: true });
          fs.writeFileSync(destino, foto);
          return json(200, {});
        }
        if (url === '/api/admin/turno') { const error = crear(b, true); return json(error ? 409 : 200, { error }); }
        if (url === '/api/admin/mover') {
          const t = db.turnos.find(x => x.id === b.id);
          if (!t || !db.config.barberos.includes(b.barbero) || !/^\d{4}-\d\d-\d\d$/.test(b.fecha) || !/^([01]\d|2[0-3]):00$/.test(b.hora)) return json(400, { error: 'Datos incompletos.' });
          if (db.turnos.some(o => o !== t && o.estado !== 'cancelado' && o.fecha === b.fecha && o.barbero === b.barbero && min(b.hora) < min(o.hora) + o.dur && min(o.hora) < min(b.hora) + t.dur)) return json(409, { error: 'Ese horario ya está ocupado.' });
          Object.assign(t, { barbero: b.barbero, fecha: b.fecha, hora: b.hora }); anotar('movido', t); guardar(); return json(200, {});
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
      const esFoto = url.startsWith('/fotos/'), base = esFoto ? FOTOS : PUB;
      const archivo = path.join(base, url === '/' ? 'index.html' : url === '/admin' ? 'admin.html' : decodeURIComponent(esFoto ? url.slice(7) : url));
      if (!archivo.startsWith(base + path.sep)) return json(404, {});
      fs.readFile(archivo, (e, datos) => {
        if (e) return json(404, {});
        const tipo = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png' }[path.extname(archivo)];
        res.writeHead(200, { 'Content-Type': tipo || 'application/octet-stream' }); res.end(datos);
      });
    } catch (e) { json(400, { error: 'Pedido inválido.' }); }
  });
}).listen(process.env.PORT || 3001, () => console.log('Web: http://localhost:' + (process.env.PORT || 3001) + '  Panel: /admin'));