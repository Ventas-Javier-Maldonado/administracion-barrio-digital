"use strict";
const SUPABASE_URL="https://ujcdbtxsdqzteterqgzx.supabase.co";
const SUPABASE_KEY="sb_publishable_EaTIwSrBCov2hLpj-7uCGA_qD-6tu82";
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
  auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true,flowType:"implicit"}
});
const $=id=>document.getElementById(id);
$("togglePassword").addEventListener("click",()=>{
  const password=$("password");
  const showing=password.type==="text";
  password.type=showing?"password":"text";
  $("togglePassword").textContent=showing?"Ver":"Ocultar";
  $("togglePassword").setAttribute("aria-label",showing?"Mostrar contraseña":"Ocultar contraseña");
  $("togglePassword").setAttribute("aria-pressed",String(!showing));
  password.focus();
});
const state={user:null,factorId:null,challengeId:null,subscriptions:[],businesses:[]};
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=value=>value?new Date(value).toLocaleDateString("es-MX"):"Sin fecha";
const money=value=>new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(Number(value||0));
async function rpc(name,args={}){const {data,error}=await sb.rpc(name,args);if(error)throw error;return data;}
async function invoke(action,payload={}) {
  const {data,error}=await sb.functions.invoke("bd-admin-suscripciones",{body:{action,...payload}});
  if(error)throw error;
  if(!data?.ok)throw new Error(data?.error||"No se pudo completar la operación.");
  return data;
}
function message(id,text,error=true){$(id).textContent=text;$(id).style.color=error?"#ad3942":"#16764f";}
async function verifyMaster() {
  const {data:userData,error:userError}=await sb.auth.getUser();
  if(userError)throw userError;
  state.user=userData.user;
  if(!state.user)throw new Error("Inicia sesión con la cuenta maestra.");
  const {data:isMaster,error:masterError}=await rpc("bd_admin_es_cuenta_maestra");
  if(masterError)throw masterError;
  if(isMaster!==true){
    const detectedEmail=state.user.email||"correo no disponible";
    throw new Error("La sesión activa corresponde a: "+detectedEmail+". La cuenta maestra autorizada es ventas.rodrigomaldonado@gmail.com. Cierra esa sesión e inicia con la cuenta maestra.");
  }
  const {data:secure,error:secureError}=await rpc("bd_es_admin_maestro_seguro");
  if(secureError)throw secureError;
  if(secure===true){showManager();return;}
  const {data:factors,error:factorsError}=await sb.auth.mfa.listFactors();
  if(factorsError)throw factorsError;
  const factor=(factors?.totp||[]).find(item=>item.status==="verified");
  if(!factor)throw new Error("La cuenta maestra no tiene un autenticador TOTP verificado.");
  state.factorId=factor.id;
  const {data:challenge,error:challengeError}=await sb.auth.mfa.challenge({factorId:factor.id});
  if(challengeError)throw challengeError;
  state.challengeId=challenge.id;
  $("loginForm").hidden=true;
  $("mfaForm").hidden=false;
  $("access").hidden=false;
  $("manager").hidden=true;
  $("totp").focus();
}
function showManager(){
  $("access").hidden=true;
  $("manager").hidden=false;
  loadAll().catch(error=>message("pageMessage",error.message));
}
async function loadAll(){
  const result=await invoke("listar");
  state.subscriptions=result.suscripciones||[];
  render();
}
async function loadBusinesses(){
  const result=await invoke("negocios_disponibles");
  state.businesses=result.negocios||[];
}
function render(){
  const rows=state.subscriptions;
  $("totalCount").textContent=rows.length;
  $("activeCount").textContent=rows.filter(s=>s.estado==="activa").length;
  $("pendingCount").textContent=rows.filter(s=>s.estado==="pendiente").length;
  $("unassignedCount").textContent=rows.filter(s=>!s.negocio_id).length;
  const term=$("search").value.trim().toLowerCase();
  const filter=$("statusFilter").value;
  const filtered=rows.filter(s=>
    (!filter||s.estado===filter)&&
    [s.codigo,s.nombre_contacto,s.correo_contacto].some(v=>String(v||"").toLowerCase().includes(term))
  );
  $("subscriptionsBody").innerHTML=filtered.map(s=>{
    const statusClass={activa:"active",pendiente:"pending",suspendida:"suspended",cancelada:"cancelled",vencida:"expired"}[s.estado]||"";
    const business=s.negocio_id
      ? "Asignado · "+(s.negocio_nombre || s.negocio_id.slice(0,8))
      : "Sin espacio";
    return '<tr>'+
      '<td><strong>'+esc(s.codigo)+'</strong><small>'+esc(s.nombre_contacto)+'</small></td>'+
      '<td>'+esc(s.correo_contacto)+'</td>'+
      '<td><span class="pill '+statusClass+'">'+esc(s.estado)+'</span></td>'+
      '<td>'+date(s.fecha_inicio)+'<small>Hasta: '+date(s.fecha_fin)+'</small></td>'+
      '<td>'+money(s.cuota_instalacion)+'<small>'+money(s.cuota_mensual)+' / mes</small></td>'+
      '<td>'+esc(business)+'</td>'+
      '<td><div class="row-actions">'+
      (!s.negocio_id?'<button class="action" data-action="assign" data-id="'+esc(s.id)+'">Asignar</button>':'')+
      (["activa","suspendida","pendiente"].includes(s.estado) ? '<button class="action" data-action="toggle" data-id="'+esc(s.id)+'" data-state="'+esc(s.estado)+'">'+(s.estado==="activa"?"Suspender":"Activar")+'</button>' : '')+
      '<button class="action" data-action="renew" data-id="'+esc(s.id)+'">Renovar</button>'+
      (s.negocio_id && s.estado!=="cancelada" ? '<button class="action danger" data-action="cancel-business" data-id="'+esc(s.id)+'" data-business="'+esc(s.negocio_id)+'">Retirar negocio y cancelar</button>' : '')+
      '<button class="action" data-action="history" data-id="'+esc(s.id)+'">Historial</button>'+
      '</div></td></tr>';
  }).join("")||'<tr><td colspan="7">No hay suscripciones que coincidan.</td></tr>';
}
async function assign(id){
  await loadBusinesses();
  if(!state.businesses.length)throw new Error("No hay negocios activos sin suscripción para asignar.");
  $("assignSubscriptionId").value=id;
  $("businessSelect").innerHTML=state.businesses.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nombre_comercial)+' · '+esc(b.correo||"")+'</option>').join("");
  $("assignDialog").showModal();
}
$("loginForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button[type="submit"]');
  button.disabled=true;
  message("loginMessage","Validando cuenta…",false);
  try{
    const {error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
    if(error)throw error;
    await verifyMaster();
  }catch(error){message("loginMessage",error.message||String(error));}
  finally{button.disabled=false;}
});
$("mfaForm").addEventListener("submit",async event=>{
  event.preventDefault();
  try{
    const {error}=await sb.auth.mfa.verify({factorId:state.factorId,challengeId:state.challengeId,code:$("totp").value.trim()});
    if(error)throw error;
    await verifyMaster();
  }catch(error){message("mfaMessage",error.message||String(error));}
});
$("createForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button[type="submit"]');
  button.disabled=true;
  message("createMessage","Creando suscripción…",false);
  try{
    await invoke("crear",{
      nombre_contacto:$("contactName").value.trim(),
      correo_contacto:$("contactEmail").value.trim(),
      telefono_contacto:$("contactPhone").value.trim(),
      notas:$("notes").value.trim()
    });
    event.currentTarget.reset();
    message("createMessage","Suscripción creada y activada.",false);
    await loadAll();
  }catch(error){message("createMessage",error.message||String(error));}
  finally{button.disabled=false;}
});
$("subscriptionsBody").addEventListener("click",async event=>{
  const button=event.target.closest("[data-action]");
  if(!button)return;
  const id=button.dataset.id;
  try{
    if(button.dataset.action==="assign")return await assign(id);
    if(button.dataset.action==="toggle"){
      const next=button.dataset.state==="activa"?"suspendida":"activa";
      await invoke("cambiar_estado",{suscripcion_id:id,estado:next});
      await loadAll();
      return;
    }
    if(button.dataset.action==="renew"){
      const months=Number(prompt("¿Cuántos meses deseas renovar?","1"));
      if(!Number.isInteger(months)||months<1||months>24)return;
      await invoke("renovar",{suscripcion_id:id,meses:months});
      await loadAll();
      return;
    }
    if(button.dataset.action==="cancel-business"){
      const businessId=button.dataset.business;
      const reason=prompt("Motivo de cancelación administrativa (quedará en la auditoría):","Alta equivocada; negocio registrado en otro proyecto Supabase.");
      if(!reason || reason.trim().length<10) return;
      if(!confirm("Se desactivará el negocio vinculado, se cancelará esta suscripción y se liberará el espacio. Se conservarán la cuenta Auth y el historial de auditoría. ¿Confirmas?")) return;
      button.disabled=true;
      await invoke("cancelar_negocio_y_suscripcion",{
        negocio_id:businessId,
        suscripcion_id:id,
        motivo:reason.trim()
      });
      await loadAll();
      message("pageMessage","Negocio y suscripción cancelados. Se conservó el historial administrativo.",false);
      return;
    }
    if(button.dataset.action==="history"){
      const result=await invoke("historial",{suscripcion_id:id});
      $("historyContent").innerHTML=(result.eventos||[]).map(item=>
        '<article class="history-item"><strong>'+esc(item.accion)+'</strong><p>'+esc(JSON.stringify(item.datos||{}))+'</p><small>'+esc(new Date(item.creado_en).toLocaleString("es-MX"))+'</small></article>'
      ).join("")||'<p class="muted">Sin eventos registrados.</p>';
      $("historyDialog").showModal();
    }
  }catch(error){message("pageMessage",error.message||String(error));}
});
$("assignForm").addEventListener("submit",async event=>{
  event.preventDefault();
  try{
    await invoke("asignar_negocio",{
      suscripcion_id:$("assignSubscriptionId").value,
      negocio_id:$("businessSelect").value
    });
    $("assignDialog").close();
    await loadAll();
    message("pageMessage","Negocio asignado a la suscripción.",false);
  }catch(error){message("assignMessage",error.message||String(error));}
});
$("refresh").addEventListener("click",()=>loadAll().catch(error=>message("pageMessage",error.message)));
$("search").addEventListener("input",render);
$("statusFilter").addEventListener("change",render);
$("logout").addEventListener("click",async()=>{await sb.auth.signOut();location.reload();});
$("closeAssign").addEventListener("click",()=>$("assignDialog").close());
$("cancelAssign").addEventListener("click",()=>$("assignDialog").close());
$("closeHistory").addEventListener("click",()=>$("historyDialog").close());
(async function init(){
  try{
    const {data,error}=await sb.auth.getSession();
    if(error)throw error;
    if(data.session)await verifyMaster();
  }catch(error){message("loginMessage",error.message||String(error));}
})();