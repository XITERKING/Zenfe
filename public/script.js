const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const D=window.ZENFE_DEFAULT;
const DEFCATS=[{id:'fade',n:'Fades'},{id:'barba',n:'Barba'},{id:'clasico',n:'Clásicos'}];
const fmt=n=>'$'+Number(n||0).toLocaleString('es-AR');
const wa=t=>`https://wa.me/${String(D.negocio.whatsapp).replace(/\D/g,'')}${t?'?text='+encodeURIComponent(t):''}`;
const list=s=>String(s||'').split(',').map(x=>x.trim()).filter(Boolean);
const mins=s=>{const[a,b]=String(s).split(':');return(+a||0)*60+(+b||0)};
const hoy=()=>new Date(new Date().toLocaleString('en-US',{timeZone:'America/Argentina/Buenos_Aires'}));
const hDia=d=>D.horarios[(d.getDay()+6)%7];
const nl=s=>esc(s).replace(/\n/g,'<br>');

/* ---------- pintar contenido ---------- */
function paint(){
  const N=D.negocio,H=D.hero,T=D.turnos,nm=String(N.nombre||'');
  document.title=`${nm} Barbería · ${N.zona}`;
  document.documentElement.style.setProperty('--ac',D.tema.acento);
  const logo=esc(nm.slice(0,-1))+'<i>'+esc(nm.slice(-1))+'</i>';
  $('#logo').innerHTML=logo;$('#f-logo').innerHTML=logo;
  $('#h-t').innerHTML=`${esc(H.linea1)} <em>${esc(H.destacado)}</em><br>${esc(H.linea3)}`;
  $('#h-p').textContent=H.bajada;
  $('#h-cta').textContent=H.cta;$('#h-cta').href=wa(`Hola ${nm}! Quiero reservar un turno`);
  $('#h-cta2').textContent=H.cta2;
  $('#stats').innerHTML=D.stats.map(s=>`<div><b>${esc(s.n)}</b><span>${esc(s.t)}</span></div>`).join('');
  const sv=D.servicios,has=sv.length>0;
  $('#servicios').hidden=!has;$('#nv-serv').hidden=!has;
  $('#svc').innerHTML=sv.map(s=>`<div class="card rev">${s.destacado?'<span class="tag">LO MÁS PEDIDO</span>':''}<h3>${esc(s.nombre)}</h3><p>${esc(s.desc)}</p><div class="meta"><span class="price">${fmt(s.precio)}</span><span class="dur">⏱ ${esc(s.duracion)} min</span></div></div>`).join('');
  const CATS=D.categorias||DEFCATS;
  $('#filters').style.display=CATS.length?'':'none';
  $('#filters').innerHTML='<button class="chip on" data-f="all">Todos</button>'+CATS.map(c=>`<button class="chip" data-f="${esc(c.id)}">${esc(c.n)}</button>`).join('');
  $('#gal').innerHTML=D.galeria.map((g,i)=>`<div class="it ${'abc'[i%3]}" data-c="${esc(g.c)}"${g.img?` style="background:url(&quot;${esc(g.img)}&quot;) center/cover"`:''}><span>${esc(g.t)}</span></div>`).join('');
  $('#rev').innerHTML=D.resenas.map(r=>`<div class="card rev"><div class="stars">★★★★★</div><p class="q">"${esc(r.q)}"</p><div class="who">${esc(r.a)}</div></div>`).join('');
  $('#mapa').src='https://www.google.com/maps?q='+encodeURIComponent(N.mapa)+'&output=embed';
  $('#d-t').textContent=N.direccion;$('#d-d').innerHTML=nl(N.direccionDetalle);$('#d-c').textContent=N.contacto;
  $('#d-wa').href=wa(`Hola ${nm}! Quiero un turno`);$('#wa').href=wa(`Hola ${nm}!`);
  $('#f-pie').textContent=N.pie;
  $('#f-hor').innerHTML=D.horarios.map(h=>`<li>${esc(h.dia)}<span>${h.cerrado?'Cerrado':esc(h.abre)+' – '+esc(h.cierra)+' hs'}</span></li>`).join('');
  $('#f-redes').innerHTML=D.redes.map(r=>`<a class="s" href="${esc(r.u)}" target="_blank" rel="noopener">${esc(r.n)}</a>`).join('')+`<a class="s" href="${wa()}" target="_blank" rel="noopener">WhatsApp</a>`;
  $('#f-sena').textContent=`Para confirmar el turno pedimos una seña del ${T.senaPct}%. Si cancelás con ${T.cancelHoras} hs de anticipación, te la devolvemos o la pasamos a otro día. Pasado ese plazo, se pierde. ${T.avisoExtra||''}`.trim();
  $('#f-copy').textContent=`© ${hoy().getFullYear()} ${nm} Barbería. Todos los derechos reservados.`;
  $('#f-zona').textContent=N.zona;
  estado();reveal();
}
function estado(){
  const d=hoy(),h=hDia(d),m=d.getHours()*60+d.getMinutes();
  const on=!h.cerrado&&m>=mins(h.abre)&&m<mins(h.cierra);
  $('#dot').classList.toggle('off',!on);
  $('#open-txt').textContent=on?`Abierto ahora · hoy hasta las ${h.cierra} hs`:(!h.cerrado&&m<mins(h.abre)?`Abrimos hoy a las ${h.abre} hs`:'Cerrado ahora · mirá los horarios abajo');
}

/* ---------- nav, reveal, galería ---------- */
const nav=$('#nav');addEventListener('scroll',()=>nav.classList.toggle('sc',scrollY>20));
$('#burger').onclick=()=>$('#links').classList.toggle('open');
$$('#links a').forEach(a=>a.onclick=()=>$('#links').classList.remove('open'));
const io=new IntersectionObserver(e=>e.forEach(x=>{if(x.isIntersecting){x.target.classList.add('vis');io.unobserve(x.target)}}),{threshold:.12});
function reveal(){$$('.rev:not(.vis)').forEach((el,i)=>{el.style.transitionDelay=(i%3)*90+'ms';io.observe(el)})}
$('#filters').onclick=e=>{
  const c=e.target.closest('.chip');if(!c)return;
  $$('.chip').forEach(x=>x.classList.remove('on'));c.classList.add('on');
  $$('.it').forEach(i=>{const ok=c.dataset.f==='all'||i.dataset.c===c.dataset.f;i.classList.toggle('hide',!ok);if(ok){i.classList.remove('show');void i.offsetWidth;i.classList.add('show')}})};

/* ---------- reserva (usa la agenda real del servidor) ---------- */
const st={step:0,sv:null,bb:null,day:null,fecha:null,slot:null,slots:null,name:'',tel:'',res:null,busy:false,err:''};
const $b=$('#body');let DAYMAP={};
const barberos=()=>list(D.turnos.barberos);
const pad=n=>String(n).padStart(2,'0');
const isoL=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
function days(){const out=[],n=hoy();DAYMAP={};
  for(let i=0;out.length<7&&i<21;i++){const d=new Date(n);d.setDate(n.getDate()+i);if(hDia(d).cerrado)continue;
    const l=d.toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short'});DAYMAP[l]=isoL(d);out.push(l)}return out}
function bar(){$$('.steps i').forEach((e,i)=>e.classList.toggle('on',i<=Math.min(st.step,3)))}
async function loadSlots(){
  const f=st.fecha;st.slots=null;st.slot=null;render();
  try{const s=D.servicios[st.sv];
    const r=await fetch(`/api/disponibilidad?fecha=${f}&servicio=${encodeURIComponent(s.nombre)}&barbero=${encodeURIComponent(st.bb||'')}`);
    const j=await r.json();if(f!==st.fecha)return;st.slots=r.ok?(j.todos||j.slots.map(h=>({hora:h,libre:true}))):[]}
  catch(e){if(f!==st.fecha)return;st.slots=[]}
  render()}
async function enviar(){
  const s=D.servicios[st.sv];st.busy=true;st.err='';render();
  try{
    const r=await fetch('/api/reservar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({servicio:s.nombre,barbero:st.bb,fecha:st.fecha,hora:st.slot,nombre:st.name,tel:st.tel})});
    const j=await r.json().catch(()=>({}));st.busy=false;
    if(r.ok){st.res=j.turno;st.step=3;render();return}
    st.err=j.error||'No pudimos reservar. Probá de nuevo.';
    if(r.status===409){st.step=1;loadSlots();return}
    render()
  }catch(e){st.busy=false;st.err='Sin conexión. Probá de nuevo.';render()}}
function render(){bar();let h='';const T=D.turnos,SV=D.servicios,BB=barberos().concat('Cualquiera');
if(st.step===0){
  if(!SV.length)h=`<p class="lead" style="margin:10px 0 22px">Todavía no cargamos los servicios online. Escribinos por WhatsApp y te damos turno.</p><a class="btn" href="${wa('Hola! Quiero un turno')}" target="_blank" rel="noopener">Pedir turno por WhatsApp</a>`;
  else h=`<span class="lb">1 · Servicio</span><div class="opts">${SV.map((s,i)=>`<button class="o ${st.sv===i?'on':''}" data-sv="${i}">${esc(s.nombre)}<small>${fmt(s.precio)} · ${esc(s.duracion)} min</small></button>`).join('')}</div>
${barberos().length?`<span class="lb">2 · Barbero</span><div class="opts">${BB.map(b=>`<button class="o ${st.bb===b?'on':''}" data-bb="${esc(b)}">${esc(b)}</button>`).join('')}</div>`:''}
<div class="err" id="err"></div><div class="nav2"><span></span><button class="btn" id="next">Siguiente</button></div>`}
else if(st.step===1){
  const sl=!st.day?'<p class="who" style="margin-top:10px">Elegí un día para ver los horarios libres.</p>':
    st.slots===null?'<p class="who" style="margin-top:10px">Buscando horarios libres…</p>':
    st.slots.length?`<span class="lb">4 · Horario</span><div class="opts">${st.slots.map(s=>s.libre?`<button class="o ${st.slot===s.hora?'on':''}" data-slot="${esc(s.hora)}">${esc(s.hora)}</button>`:`<button class="o taken" disabled title="Ocupado">${esc(s.hora)}</button>`).join('')}</div>${st.slots.some(s=>!s.libre)?'<p class="who" style="margin-top:10px"><span style="color:#e0685a">●</span> En rojo: horario ocupado.</p>':''}${st.slots.some(s=>s.libre)?'':'<p class="who" style="margin-top:6px">Ese día está completo. Probá con otro.</p>'}`:
    '<p class="who" style="margin-top:10px">No hay horarios ese día. Probá con otro.</p>';
  h=`<span class="lb">3 · Día</span><div class="opts">${days().map(d=>`<button class="o ${st.day===d?'on':''}" data-day="${esc(d)}">${esc(d)}</button>`).join('')}</div>${sl}
<div class="err" id="err"></div><div class="nav2"><button class="btn ghost" id="back">Volver</button><button class="btn" id="next">Siguiente</button></div>`}
else if(st.step===2){const s=SV[st.sv];h=`<span class="lb">5 · Tus datos</span>
<input class="f" id="nm" placeholder="Nombre y apellido" value="${esc(st.name)}" autocomplete="name">
<input class="f" id="tl" placeholder="WhatsApp (ej: 11 2345 6789)" inputmode="tel" value="${esc(st.tel)}" style="margin-top:10px" autocomplete="tel">
<span class="lb">Resumen</span><div class="sum"><div>Servicio<b>${esc(s.nombre)}</b></div>${barberos().length?`<div>Barbero<b>${esc(st.bb)}</b></div>`:''}<div>Cuándo<b>${esc(st.day)} · ${esc(st.slot)} hs</b></div><div>Duración<b>${esc(s.duracion)} min</b></div><div>Total<b>${fmt(s.precio)}</b></div><div>Seña (${T.senaPct}%)<b style="color:var(--ac)">${fmt(Math.round(s.precio*T.senaPct/100))}</b></div></div>
<div class="err" id="err"></div><div class="nav2"><button class="btn ghost" id="back">Volver</button><button class="btn" id="next" ${st.busy?'disabled':''}>${st.busy?'Reservando…':'Reservar turno'}</button></div>`}
else{const t=st.res,N=D.negocio;
  const msg=`Hola ${N.nombre}! Soy ${st.name}. Reservé ${t.servicio} el ${t.fechaTxt} a las ${t.hora} hs${t.barbero?' con '+t.barbero:''}. Te mando la seña de ${fmt(t.sena)}. (Turno ${t.id})`;
  h=`<div class="ok"><div class="tick">✓</div><h3>¡Horario reservado, ${esc(st.name.split(' ')[0])}!</h3>
<p class="lead" style="margin:10px auto 18px">Te lo guardamos por ${esc(t.holdHoras)} hs. Para confirmarlo, mandá la seña y avisanos por WhatsApp.</p>
<div class="sum" style="text-align:left"><div>Servicio<b>${esc(t.servicio)}</b></div>${t.barbero?`<div>Barbero<b>${esc(t.barbero)}</b></div>`:''}<div>Cuándo<b style="text-transform:capitalize">${esc(t.fechaTxt)} · ${esc(t.hora)} hs</b></div><div>Seña a enviar<b style="color:var(--ac)">${fmt(t.sena)}</b></div>${N.alias?`<div>Alias<b>${esc(N.alias)}</b></div>`:''}</div>
<a class="btn" href="${wa(msg)}" target="_blank" rel="noopener">Avisar por WhatsApp</a></div>`}
$b.innerHTML=h;
const er=$('#err');if(er)er.textContent=st.err;
$$('[data-sv]').forEach(e=>e.onclick=()=>{st.err='';st.sv=+e.dataset.sv;st.day=null;st.fecha=null;st.slot=null;st.slots=null;render()});
$$('[data-bb]').forEach(e=>e.onclick=()=>{st.err='';st.bb=e.dataset.bb;st.day=null;st.fecha=null;st.slot=null;st.slots=null;render()});
$$('[data-day]').forEach(e=>e.onclick=()=>{st.err='';st.day=e.dataset.day;st.fecha=DAYMAP[st.day];loadSlots()});
$$('[data-slot]').forEach(e=>e.onclick=()=>{st.err='';st.slot=e.dataset.slot;render()});
const nx=$('#next'),bk=$('#back'),er2=$('#err');
if(bk)bk.onclick=()=>{st.err='';st.step--;render()};
if(nx)nx.onclick=()=>{
  if(st.step===0&&(st.sv===null||!st.bb))return er2.textContent=barberos().length?'Elegí un servicio y un barbero.':'Elegí un servicio.';
  if(st.step===1&&(!st.day||!st.slot))return er2.textContent='Elegí día y horario.';
  if(st.step===2){st.name=$('#nm').value.trim();st.tel=$('#tl').value.trim();
    if(st.name.length<3)return er2.textContent='Poné tu nombre.';
    if(st.tel.replace(/\D/g,'').length<8)return er2.textContent='Poné un WhatsApp válido.';
    return enviar()}
  st.err='';st.step++;render()}}
function open_(){Object.assign(st,{step:0,sv:null,bb:barberos().length?null:'Cualquiera',day:null,fecha:null,slot:null,slots:null,res:null,busy:false,err:''});render();$('#ov').classList.add('open');document.body.style.overflow='hidden'}
function close_(){$('#ov').classList.remove('open');document.body.style.overflow=''}
$$('[data-open]').forEach(b=>b.onclick=open_);
$('#close').onclick=close_;$('#ov').onclick=e=>{if(e.target.id==='ov')close_()};
addEventListener('keydown',e=>{if(e.key==='Escape')close_()});

paint();setInterval(estado,60000);