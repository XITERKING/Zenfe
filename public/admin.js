const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=o=>JSON.parse(JSON.stringify(o));
let D=clone(window.ZENFE_DEFAULT);
D.categorias??=[{id:'fade',n:'Fades'},{id:'barba',n:'Barba'},{id:'clasico',n:'Clásicos'}];
D.turnos.intervalo??=30;D.turnos.anticipacion??=60;D.turnos.holdHoras??=6;

/* Esquema: cada sección es un objeto (f) o una lista (item) */
const SC=[
{id:'agenda',t:'Agenda',agenda:1},
{id:'negocio',t:'Negocio',ayuda:'Datos generales, ubicación y contacto.',f:[
  ['nombre','Nombre de la barbería','text'],['zona','Zona (título de la pestaña y pie)','text'],
  ['whatsapp','WhatsApp con código de país, sin + ni espacios (ej: 5491123456789)','text'],
  ['alias','Alias o CBU para recibir la seña','text'],['direccion','Título de la ubicación','text'],['direccionDetalle','Dirección y cómo llegar','textarea'],
  ['mapa','Búsqueda del mapa (calle, altura, ciudad)','text'],['contacto','Texto de atención por WhatsApp','text'],
  ['pie','Frase del pie de página','textarea']]},
{id:'hero',t:'Portada',ayuda:'Lo primero que ve el cliente.',f:[
  ['linea1','Título · línea 1','text'],['destacado','Título · palabras en dorado','text'],['linea3','Título · línea 3','text'],
  ['bajada','Bajada','textarea'],['cta','Botón principal (va a WhatsApp)','text'],['cta2','Botón secundario (abre la reserva)','text']]},
{id:'stats',t:'Estadísticas',ayuda:'Hasta 4 números bajo la portada.',list:1,max:4,add:'Agregar estadística',
  item:[['n','Número','text'],['t','Descripción','text']],nuevo:{n:'',t:''},label:i=>`${i.n} ${i.t}`},
{id:'servicios',t:'Servicios',ayuda:'Si no cargás ninguno, la sección se oculta del sitio.',list:1,add:'Agregar servicio',
  item:[['nombre','Nombre','text'],['precio','Precio ($)','number'],['desc','Descripción','textarea'],['duracion','Duración (minutos)','number'],['destacado','Marcar como "Lo más pedido"','check']],
  nuevo:{nombre:'Nuevo servicio',desc:'',precio:0,duracion:30,destacado:false},label:i=>i.nombre},
{id:'horarios',t:'Horarios',ayuda:'Se usan en el badge "Abierto ahora", el pie y la reserva.',fixed:1,
  item:[['dia','Día','static'],['cerrado','Cerrado todo el día','check'],['abre','Abre','time'],['cierra','Cierra','time']],label:i=>i.dia},
{id:'categorias',t:'Categorías',ayuda:'Son los filtros de la galería (Todos, Fades, Barba...). Después elegís una categoría para cada trabajo.',list:1,add:'Agregar categoría',
  item:[['n','Nombre de la categoría','text']],nuevo:{id:'',n:'Nueva categoría'},label:i=>i.n},
{id:'galeria',t:'Galería',ayuda:'Sin foto se muestra un bloque de color. Subí una foto desde tu compu o pegá su URL.',list:1,add:'Agregar trabajo',
  item:[['t','Título','text'],['c','Categoría','select',()=>D.categorias.map(c=>[c.id,c.n])],['img','Foto (subir archivo)','file'],['img','O pegá la URL de una foto (opcional)','text']],
  nuevo:{t:'Nuevo trabajo',c:'fade',img:''},label:i=>i.t},
{id:'resenas',t:'Reseñas',ayuda:'Opiniones de clientes.',list:1,add:'Agregar reseña',
  item:[['q','Comentario','textarea'],['a','Autor (nombre · barrio)','text']],nuevo:{q:'',a:''},label:i=>i.a},
{id:'redes',t:'Redes',ayuda:'Aparecen en el pie. WhatsApp se agrega solo.',list:1,add:'Agregar red',
  item:[['n','Texto a mostrar','text'],['u','Enlace','text']],nuevo:{n:'',u:'https://'},label:i=>i.n},
{id:'turnos',t:'Turnos y seña',ayuda:'Configura la reserva online y el aviso de seña.',f:[
  ['barberos','Barberos (separados por coma; vacío = sin elegir barbero)','text'],
  ['intervalo','Cada cuántos minutos arranca un turno (ej: 30)','number'],
  ['anticipacion','Anticipación mínima para reservar (minutos)','number'],
  ['holdHoras','Horas que se guarda un turno hasta recibir la seña','number'],
  ['senaPct','Seña (%)','number'],['cancelHoras','Cancelación sin perder la seña (horas)','number'],
  ['avisoExtra','Aviso extra al final del texto de seña (opcional)','textarea']]},
{id:'tema',t:'Apariencia',ayuda:'Color de acento de todo el sitio.',f:[['acento','Color de acento','color']]}
];
let cur=SC[0].id;

let tm;
function save(){$('#st').textContent='Guardando…';clearTimeout(tm);tm=setTimeout(push,500)}
async function push(){
  try{
    const r=await fetch('/api/admin/data',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(D)});
    if(r.status===401)return showLogin();
    const j=await r.json().catch(()=>({}));
    $('#st').textContent=r.ok?'Publicado ✓ '+new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'}):'Error: '+(j.error||r.status);
  }catch(e){$('#st').textContent='Sin conexión: no se guardó'}
}
function opts(o,v){const l=typeof o==='function'?o():o;return l.some(x=>x[0]===v)?l:l.concat([[v,'(sin categoría)']])}
function fld([k,l,t,o],v,p){
  const a=`data-p="${p}"`;
  if(t==='check')return `<label class="ck"><input type="checkbox" ${a} ${v?'checked':''}> ${esc(l)}</label>`;
  let c;
  if(t==='textarea')c=`<textarea ${a} rows="3">${esc(v)}</textarea>`;
  else if(t==='select')c=`<select ${a}>${opts(o,v).map(([x,y])=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(y)}</option>`).join('')}</select>`;
  else if(t==='file')c=`<input type="file" accept="image/*" data-up="${p}">${v?`<img class="th" src="${esc(v)}" alt=""><button type="button" class="b" style="margin-top:8px" data-a="clr" data-p="${p}">Quitar foto</button>`:''}`;
  else if(t==='static')c=`<div class="stc">${esc(v)}</div>`;
  else c=`<input type="${t}" ${a} value="${esc(v)}">`;
  return t==='file'?`<div class="fl w"><span>${esc(l)}</span>${c}</div>`:`<label class="fl"><span>${esc(l)}</span>${c}</label>`;
}
function draw(){
  $('#menu').innerHTML=SC.map(s=>`<button class="${s.id===cur?'on':''}" data-s="${s.id}">${s.t}${s.list?` <em>${D[s.id].length}</em>`:''}</button>`).join('');
  const s=SC.find(x=>x.id===cur);if(s.agenda){drawAgenda();return}let h=`<h1>${s.t}</h1><p class="ay">${s.ayuda||''}</p>`;
  if(s.f)h+=`<div class="pn">${s.f.map(f=>fld(f,D[s.id][f[0]],`${s.id}.${f[0]}`)).join('')}</div>`;
  else{
    const a=D[s.id];
    if(!a.length)h+=`<div class="pn vac">Todavía no cargaste nada acá.</div>`;
    h+=a.map((it,i)=>`<div class="pn"><div class="ih"><b>${esc(s.label(it))||'Sin título'}</b>${s.fixed?'':`<span><button data-a="up" data-i="${i}">↑</button><button data-a="down" data-i="${i}">↓</button><button class="dg" data-a="del" data-i="${i}">Eliminar</button></span>`}</div><div class="gr">${s.item.map(f=>fld(f,it[f[0]],`${s.id}.${i}.${f[0]}`)).join('')}</div></div>`).join('');
    if(!s.fixed&&(!s.max||a.length<s.max))h+=`<button class="b pri" data-a="add">+ ${s.add}</button>`;
  }
  $('#main').innerHTML=h;
}
$('#menu').addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(b){cur=b.dataset.s;draw();scrollTo(0,0)}});
function setPath(p,v){const k=p.split('.');let o=D;for(const x of k.slice(0,-1))o=o[x];o[k[k.length-1]]=v}
const onEdit=e=>{const t=e.target,p=t.dataset.p;if(!p)return;
  setPath(p,t.type==='checkbox'?t.checked:t.type==='number'?Number(t.value):t.value);save()};
async function shrink(f){
  const bmp=await createImageBitmap(f),k=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('No pude procesar la imagen')),'image/jpeg',.85))}
$('#main').addEventListener('change',async e=>{
  const t=e.target,f=t.dataset.up&&t.files[0];if(!f)return;
  $('#st').textContent='Subiendo foto…';
  try{
    const r=await fetch('/api/admin/upload',{method:'POST',headers:{'Content-Type':'image/jpeg'},body:await shrink(f)});
    if(r.status===401)return showLogin();
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||r.status);
    setPath(t.dataset.up,j.url);save();draw();
  }catch(err){$('#st').textContent='Error al subir: '+err.message}});
$('#main').addEventListener('input',onEdit);$('#main').addEventListener('change',onEdit);
$('#main').addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b)return;
  if(b.dataset.a==='clr'){setPath(b.dataset.p,'');save();draw();return}
  const s=SC.find(x=>x.id===cur),a=D[s.id],i=+b.dataset.i,act=b.dataset.a;
  if(act==='add'){const n=clone(s.nuevo);
    if('id' in n)n.id='c'+Date.now().toString(36);
    if(s.id==='galeria')n.c=(D.categorias[0]||{}).id||'';
    a.push(n)}
  else if(act==='del'){if(!confirm('¿Eliminar este elemento?'))return;a.splice(i,1)}
  else if(act==='up'&&i>0)[a[i-1],a[i]]=[a[i],a[i-1]];
  else if(act==='down'&&i<a.length-1)[a[i+1],a[i]]=[a[i],a[i+1]];
  save();draw()});

/* acceso */
function showLogin(){$('#app').hidden=true;$('#login').hidden=false;$('#pw').focus()}
function start(){$('#login').hidden=true;$('#app').hidden=false;$('#st').textContent='Conectado';draw()}
$('#lf').onsubmit=async e=>{
  e.preventDefault();$('#le').textContent='';
  const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('#pw').value})});
  $('#pw').value='';
  if(r.ok)start();else{const j=await r.json().catch(()=>({}));$('#le').textContent=j.error||'Error al ingresar'}};
$('#out').onclick=async()=>{await fetch('/api/logout',{method:'POST'});showLogin()};
fetch('/api/me').then(r=>r.ok?start():showLogin()).catch(showLogin);

/* ---------- agenda ---------- */
const AGE={f:'prox'};
const fechaTxt=f=>new Date(f+'T12:00:00Z').toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const ETQ={pendiente:'Pendiente de seña',confirmado:'Confirmado',cancelado:'Cancelado',vencido:'Vencido'};
const msgCli=t=>t.estado==='confirmado'
  ?`Hola ${t.nombre}! Tu turno en ${D.negocio.nombre} está confirmado: ${t.servicio} el ${fechaTxt(t.fecha)} a las ${t.hora} hs. ¡Te esperamos!`
  :`Hola ${t.nombre}! Te escribo de ${D.negocio.nombre} por tu turno de ${t.servicio} el ${fechaTxt(t.fecha)} a las ${t.hora} hs. Para confirmarlo necesitamos la seña${D.negocio.alias?' (alias: '+D.negocio.alias+')':''}.`;
async function loadAgenda(){
  const box=$('#ag-list');if(!box)return;
  try{
    const r=await fetch('/api/admin/turnos');if(r.status===401)return showLogin();
    const j=await r.json(),prox=AGE.f==='prox';
    const a=j.turnos.filter(t=>prox?t.fecha>=j.hoy:t.fecha<j.hoy).sort((x,y)=>(x.fecha+x.hora).localeCompare(y.fecha+y.hora)*(prox?1:-1));
    if(!a.length){box.innerHTML='<div class="pn vac">No hay turnos acá.</div>';return}
    let last='',h='';
    for(const t of a){
      if(t.fecha!==last){last=t.fecha;h+=`<h2 class="dh">${esc(fechaTxt(t.fecha))}</h2>`}
      const on=t.estado==='pendiente'||t.estado==='confirmado';
      h+=`<div class="pn tn ${on?'':'dim'}"><div class="tt"><b>${esc(t.hora)} – ${esc(t.horaFin)}</b><span class="bd ${t.estado}">${ETQ[t.estado]}</span></div>
<div>${esc(t.servicio)}${t.barbero?' · '+esc(t.barbero):''} · ${esc(t.nombre)}${t.tel?' · +'+esc(t.tel):''}</div>
<div class="sm">Seña: ${t.sena?'$'+Number(t.sena).toLocaleString('es-AR'):'—'}${t.origen==='manual'?' · cargado a mano':''}</div>
<div class="tb">${t.estado==='pendiente'?`<button class="b pri" data-t="confirmado" data-id="${t.id}">Confirmar (seña recibida)</button>`:''}${t.estado==='cancelado'||t.estado==='vencido'?`<button class="b" data-t="pendiente" data-id="${t.id}">Reactivar</button>`:''}${on?`<button class="b" data-t="cancelado" data-id="${t.id}">Cancelar</button>`:''}${t.tel?`<a class="b" target="_blank" rel="noopener" href="https://wa.me/${t.tel}?text=${encodeURIComponent(msgCli(t))}">Escribirle por WhatsApp</a>`:''}</div></div>`}
    box.innerHTML=h;
  }catch(e){box.innerHTML='<div class="pn vac">No pude cargar la agenda.</div>'}}
function drawAgenda(){
  const bs=(D.turnos.barberos||'').split(',').map(x=>x.trim()).filter(Boolean);
  $('#main').innerHTML=`<h1>Agenda</h1><p class="ay">Turnos que reservan los clientes desde el sitio. Se actualiza sola cada 30 segundos.</p>
<div class="fb"><button class="b ${AGE.f==='prox'?'pri':''}" data-t="f" data-v="prox">Próximos</button><button class="b ${AGE.f==='ant'?'pri':''}" data-t="f" data-v="ant">Anteriores</button></div>
<details class="pn"><summary>+ Cargar un turno a mano (clientes que llaman o vienen al local)</summary>
<form id="mf" class="gr" style="margin-top:16px">
<label class="fl"><span>Servicio</span><select name="servicio">${D.servicios.map(s=>`<option>${esc(s.nombre)}</option>`).join('')}</select></label>
${bs.length?`<label class="fl"><span>Barbero</span><select name="barbero">${bs.map(b=>`<option>${esc(b)}</option>`).join('')}</select></label>`:''}
<label class="fl"><span>Fecha</span><input type="date" name="fecha" required></label>
<label class="fl"><span>Hora</span><input type="time" name="hora" required></label>
<label class="fl"><span>Nombre</span><input type="text" name="nombre" required></label>
<label class="fl"><span>WhatsApp (opcional)</span><input type="text" name="tel"></label>
<div class="fl w"><button class="b pri" type="submit">Guardar turno</button> <span class="er" id="me"></span></div></form></details>
<div id="ag-list"></div>`;
  loadAgenda()}
$('#main').addEventListener('click',async e=>{
  const b=e.target.closest('[data-t]');if(!b)return;
  if(b.dataset.t==='f'){AGE.f=b.dataset.v;drawAgenda();return}
  const r=await fetch('/api/admin/turnos/'+b.dataset.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({estado:b.dataset.t})});
  if(r.status===401)return showLogin();
  if(!r.ok){const j=await r.json().catch(()=>({}));alert(j.error||'No se pudo cambiar el turno')}
  loadAgenda()});
$('#main').addEventListener('submit',async e=>{
  if(e.target.id!=='mf')return;e.preventDefault();
  const r=await fetch('/api/admin/turnos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});
  if(r.status===401)return showLogin();
  const j=await r.json().catch(()=>({}));
  if(r.ok){e.target.reset();$('#me').textContent='Guardado ✓';loadAgenda()}else $('#me').textContent=j.error||'Error'});
setInterval(()=>{if(cur==='agenda'&&!document.hidden)loadAgenda()},30000);