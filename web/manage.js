import {trialMenu} from './trial.js';
import {channelsDesk} from './channels.js';
import {salesDesk} from './sales.js';
import {blankProfile, profileEditor, profilePreview} from './profile-editor.js';
import {ownerDesk} from './owner-desk.js';
import qrcode from './vendor/qrcode.js';

// Only the first load may contain a private handoff fragment. Remove it before
// the first request, and never pass it through a query, analytics or storage.
const anchor=new URLSearchParams(location.hash.slice(1));
const urlLang=new URLSearchParams(location.search).get('lang');
let lang=['es','en'].includes(urlLang)?urlLang:/^en/i.test(navigator.language)?'en':'es';
let viewKey=anchor.get('view');
let claim=anchor.get('claim'),activation=anchor.get('activate'),alias=anchor.get('login')||'';
for(const key of ['claim','activate','login','view'])anchor.delete(key);
const base=()=>'/manage.html?lang='+lang;
const clean=()=>history.replaceState(null,'',base());
clean();

const t=(es,en)=>lang==='en'?en:es;
const site='https://hola-local-playa.vercel.app';
const publicLink=(id,locale=lang)=>site+'/?stand='+encodeURIComponent(id)+'&lang='+locale;
const publicActions=['activate','accept','login','reset','preview'];
const main=document.querySelector('main');
const top=document.querySelector('#top');
const foot=document.querySelector('#foot');
const notice=document.querySelector('#note');
const errors=document.querySelector('#error');
const network=document.querySelector('#network');
let actor=null,current,disposers=[],busy=false,dirty=false;
const consent={terms:'in-person-v1',approve:true};
const fmt=x=>new Intl.DateTimeFormat(lang==='es'?'es-MX':'en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Cancun'}).format(new Date(x));
const group=s=>s.match(/.{1,5}/g).join('-');
const ungroup=s=>s.trim().replace(/[\s-]/g,'').toLowerCase();
const approvalCode=s=>/^[0-9a-f]{40}$/.test(ungroup(s));
let sessions;
try{sessions=new BroadcastChannel('hola-local.desk');sessions.onmessage=()=>{
  // Do not apply changes from an old screen to a newly selected account.
  if(!busy)location.replace(base());
}}catch{}
function notify(removal){
  if(actor?.practice)return;
  try{
    const c=new BroadcastChannel('hola-local.public');
    c.postMessage(removal?{removed:removal}:{refresh:true});
    c.close();
  }catch{}
}
function describe(code) {
  return ({
    offline:t('Conéctate a internet y vuelve a intentarlo.','Connect to the internet and try again.'),
    credentials:t('Revisa tu usuario y contraseña o tu código de recuperación.','Check your username and password or recovery code.'),
    session:t('Tu sesión terminó. Vuelve a entrar.','Your session ended. Sign in again.'),
    expired:t('Este enlace ya no sirve. Pide un QR nuevo a quien te ayudó.','This link is no longer valid. Ask your organizer for a new QR.'),
    ticket:t('Revisa los seis números con quien te ayudó. Después de cinco errores necesitas un QR nuevo.','Check the six digits with your organizer. Five mistakes require a new QR.'),
    password:t('Usa una contraseña diferente de al menos 12 caracteres. Prueba con cuatro palabras cortas.','Choose a different password with at least 12 characters. Try four short words.'),
    mismatch:t('Las contraseñas no coinciden.','The passwords don’t match.'),
    pending:t('Ya hay una entrega pendiente. Vuelve al inicio para retomarla.','This handoff is already pending. Return to the dashboard to resume it.'),
    exists:t('Ya existe una ficha con este identificador. Busca el negocio en tu panel.','This listing already exists. Look for the business on your dashboard.'),
    changed:t('Otra persona o dispositivo hizo un cambio. Vuelve a cargar y revisa la última versión.','Another device changed the listing. Refresh to review the latest version.'),
    forbidden:t('Esta cuenta no tiene acceso a esa acción.','This account cannot do that.'),
    consent:t('Confirma la autorización antes de continuar.','Confirm permission before continuing.'),
    invalid_profile:t('Revisa los datos, el teléfono y el enlace del mapa antes de continuar.','Check the listing, phone and map link before you continue.'),
    invalid:t('Revisa los datos e inténtalo otra vez.','Check the details and try again.'),
    limit:t('Demasiados intentos. Espera unos minutos antes de volver a intentarlo.','Too many attempts. Wait a few minutes before trying again.'),
    close_shift:t('Este turno está lleno. Ciérralo y abre otro para continuar.','Close this full shift and open a new one to keep recording.'),
    too_large:t('El menú es demasiado largo. Acorta las descripciones.','This menu is too long. Shorten the descriptions.'),
    code:t('Copia los 40 caracteres del código privado. Se aceptan guiones.','Copy all 40 characters of the private code. Dashes are OK.'),
    unsafe:t('Usa el teléfono de la persona dueña del negocio para recibir el acceso.','Use the owner’s own phone to claim this listing.')
  })[code]||t('No se pudo confirmar. Verifica tu conexión y actualiza antes de repetir la operación.','Confirmation didn’t arrive. Check your connection and refresh before trying again.');
}
const problem=(code,status=0)=>Object.assign(new Error(describe(code)),{code,status});
async function api(action,data={}) {
  if(!navigator.onLine)throw problem('offline');
  let res,value;
  try{
    res=await fetch('/api/desk',{method:'POST',headers:{'content-type':'application/json','x-hola-client':'desk-v2'},
      cache:'no-store',redirect:'error',credentials:'same-origin',referrerPolicy:'no-referrer',
      body:JSON.stringify({...data,action}),signal:AbortSignal.timeout(30000)});
    value=await res.json();
  }catch{throw problem(navigator.onLine?'unavailable':'offline')}
  if(!res.ok){
    if(value.error==='session'&&action!=='me'&&!publicActions.includes(action)){
      actor=null;dirty=false;login();
    }
    throw problem(value.error,res.status);
  }
  return value;
}

function el(tag,attributes,...children){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(attributes||{})){
    if(value==null||value===false)continue;
    if(key.startsWith('on'))node.addEventListener(key.slice(2),value);
    else node.setAttribute(key,value===true?'':value);
  }
  node.append(...children.flat(Infinity).filter(x=>x!=null&&x!==false));
  return node;
}
const box=(cls,...children)=>el('div',{class:cls},children);
const row=(...children)=>box('row',children);
const stack=(...children)=>box('stack',children);
const panel=(...children)=>box('panel stack',children);
const narrow=(...children)=>box('narrow stack',children);
const split=(...children)=>box('split',children);
const p=(...children)=>el('p',{class:'body'},children);
const hint=(...children)=>el('p',{class:'hint'},children);
const title=txt=>el('h1',{class:'display'},txt);
const sub=txt=>el('h2',{class:'subtitle'},txt);
const tag=txt=>el('p',{class:'kicker'},txt);
const strong=txt=>el('strong',{},txt);
const btn=(key,label,fn,cls='quiet')=>el('button',{type:'button','data-desk':key,
  class:'btn '+cls, onclick:event=>run(()=>fn(event),event.currentTarget)},label);
const link=(label,href,cls='soft',extra={})=>el('a',{href,class:'btn '+cls,...extra},label);
const art=(key='stand')=>el('img',{class:'stand-art',src:'./art/'+(['tacos','ice','corn','stand','wash'].includes(key)?key:'stand')+'.png',alt:''});
const submit=(key,label,danger=false)=>el('button',{class:'btn '+(danger?'danger':'primary'),type:'submit','data-desk':key},label);
const form=(fn,...children)=>el('form',{class:'stack',method:'post',onsubmit:e=>{
  e.preventDefault();run(()=>fn(new FormData(e.target)),e.submitter);
}},children);
function field(key,label,attrs={},note){
  const input=el('input',{id:'desk-'+key,name:key,required:true,spellcheck:'false',autocapitalize:'none',...attrs});
  return el('label',{class:'field',for:'desk-'+key},label,input,note?hint(note):null);
}
function check(key,label,required=true,checked=false){
  return el('label',{class:'choice'},el('input',{name:key,type:'checkbox',required,checked}),el('span',{},label));
}
const remember=()=>check('remember',t('Recordarme 30 días en este dispositivo personal','Remember me on this personal device for 30 days'),false);
const username=()=>field('login',t('Usuario','Username'),{autocomplete:'username',value:alias,maxlength:47});
const currentPassword=(name='current')=>field(name,t('Contraseña actual','Current password'),{type:'password',autocomplete:'current-password'});
function newPassword(){
  const first=field('password',t('Crea una contraseña','Choose a password'),{type:'password',minlength:12,maxlength:72,autocomplete:'new-password'},
    t('Al menos 12 caracteres. Puedes unir cuatro palabras.','At least 12 characters. Try four words together.'));
  const second=field('confirm',t('Repite la contraseña','Repeat the password'),{type:'password',minlength:12,maxlength:72,autocomplete:'new-password'});
  const show=check('show',t('Ver contraseñas','Show passwords'),false);
  show.addEventListener('change',e=>{
    for(const node of [first,second])node.querySelector('input').type=e.target.checked?'text':'password';
  });
  return [first,second,show];
}
function credentials(data){
  const password=data.get('password');
  if(password!==data.get('confirm'))throw problem('mismatch');
  if(password.trim().length<12||new TextEncoder().encode(password).length>72)throw problem('password');
  return {password,remember:data.has('remember')};
}
function codeField(key,label,value=''){
  return field(key,label,{autocomplete:'off',class:'mono',value,maxlength:100},
    t('40 caracteres, con o sin guiones.','40 characters, with or without dashes.'));
}
function announce(message=''){
  notice.hidden=!message;
  notice.textContent=message;
}
function warn(e){
  const message=e?.code?describe(e.code):describe('unavailable');
  if(e?.code==='session'&&actor){actor=null;dirty=false;login()}
  errors.hidden=false;
  errors.replaceChildren(message);
  if(['changed','pending','exists'].includes(e?.code))errors.append(btn('reload',t('Actualizar','Refresh'),()=>refresh(), 'line'));
  errors.focus();
  errors.scrollIntoView({block:'nearest'});
}
async function run(task,control){
  if(busy)return;
  busy=true;
  errors.hidden=true;
  announce();
  if(control){control.disabled=true;control.setAttribute('aria-busy','true')}
  try{await task()}
  catch(e){warn(e)}
  finally{
    busy=false;
    if(control){control.disabled=false;control.removeAttribute('aria-busy')}
  }
}
function checkNetwork(){
  network.hidden=navigator.onLine;
  network.textContent=t('Sin internet. Puedes seguir escribiendo. Vuelve a conectarte antes de guardar.','Offline. You can keep typing. Reconnect before saving.');
}
window.addEventListener('online',checkNetwork);
window.addEventListener('offline',checkNetwork);
window.addEventListener('beforeunload',e=>{if(dirty||main.lastElementChild?.hasUnsavedChanges?.()){e.preventDefault();e.returnValue=''}});
window.addEventListener('pageshow',event=>{if(event.persisted)location.replace(base())});
// A new QR can open in the same browser tab that already shows the sign-in
// page. A fragment-only navigation doesn't rerun the module on its own.
window.addEventListener('hashchange',()=>{
  const params=new URLSearchParams(location.hash.slice(1));
  if(['claim','view','activate','login'].some(key=>params.has(key)))location.reload();
});
const later=(f,ms)=>{const handle=setInterval(f,ms);disposers.push(()=>clearInterval(handle))};
function leaveSales(){
  return !main.lastElementChild?.hasUnsavedChanges?.()||confirm(t('¿Salir sin guardar los cambios pendientes?','Leave without saving unfinished changes?'));
}
function renderFooter(test=false){
  foot.replaceChildren(link(t('Ver negocios','Browse businesses'),'/?lang='+lang,'line'),
    link(t('Crear menú gratis','Make a free menu'),'/menu.html?lang='+lang,'line',{target:'_blank',rel:'noopener'}),
    el('details',{class:'disclose'},el('summary',{},t('Privacidad y ayuda','Privacy and help')),
      actor?.practice || test ? p(t('Esta prueba es privada. Usa datos ficticios. El QR de prueba muestra el menú sin contactos ni enlaces hasta por 20 minutos. Puedes desactivarlo antes.',
        'This test is private. Use sample data. The test QR shows the menu without contacts or links for up to 20 minutes. You can turn it off early.')) :
      p(t('Solo se publica la ficha autorizada, con precios, ubicación, horarios y los medios de contacto que elijas. Se oculta en 30 días si no la revisas. Para retirarla antes, abre Cuenta.','Only the approved listing goes public, including prices, location, hours and the contacts you choose. It hides after 30 days without review. To remove it sooner, open Account.')),
      p(t('Guardamos la cuenta, permisos, sesiones y ficha en Supabase. Una cookie mantiene tu sesión. Al salir se borra. No usamos publicidad ni rastreamos clientes.',
        'Supabase stores your account, permissions, sessions and listing. A cookie keeps you signed in until you sign out or it expires. No ads or customer tracking.')),
      p(t('Las ventas, gastos y cierres de turno se guardan en privado para esa cuenta. No incluyas datos de clientes. Protege tus archivos descargados. Ocultar la ficha conserva el historial.',
        'Your sales, expenses and shift totals are private to the owner account. Leave out customer details. Protect downloaded files. Hiding a listing keeps your history.')),
      p(t('En Cuenta puedes descargar tus datos o eliminar el acceso, la ficha y las ventas. En fichas públicas se conserva la constancia de aprobación sin el menú. Solo se puede pedir ayuda para recuperar la cuenta si activaste antes esa opción.',
        'Open Account to export records or delete your account, listing and sales. Public listings retain an approval record without the menu. The organizer can only help restore access if you enabled that option in advance.'))));
}

function page(render,contents,opts={}){
  for(const dispose of disposers)dispose();
  disposers=[];
  current=render;
  checkNetwork(); errors.hidden=true; announce();
  document.documentElement.lang=lang==='es'?'es-MX':'en';
  document.querySelector('.skip').textContent=t('Ir al contenido','Skip to content');
  const language=btn('language',t('English','Español'),()=>{
    if(!current||!leaveSales())return;
    lang=lang==='en'?'es':'en';
    clean();current();
  },'line');
  language.lang=lang==='es'?'en':'es';
  const brand=el('a',{href:'/?lang='+lang,class:'brand'},el('img',{src:'./art/mark.png',width:38,height:38,alt:''}),'Hola Local');
  top.replaceChildren(brand,row(language,actor&&!opts.lock?btn('account',t('Cuenta','Account'),()=>{if(leaveSales())return visitAccount()},'soft'):null));
  const banner=actor?.practice?box('practice',t('PRÁCTICA PRIVADA · Usa solo datos ficticios.','PRIVATE PRACTICE · Use sample details only.')):null;
  main.replaceChildren(...[banner,contents].filter(Boolean));
  document.title=t('Acceso privado','Private access')+' · Hola Local';
  renderFooter(opts.test);
  main.focus({preventScroll:true}); window.scrollTo(0,0);
}

async function enter(result){
  alias=result.login;claim=null;activation=null;dirty=false;
  sessions?.postMessage('changed');
  if(result.recovery){
    // A response containing a new recovery code is only shown on this device.
    actor=null;
    notifyAfterLogin(result);
    recovery(result);
  }else await refresh();
}
function notifyAfterLogin(result){
  if(!result.practice&&result.role==='owner')notify();
}
async function signOut(message=t('Cerraste sesión.','Signed out.')){
  await api('logout');
  actor=null; dirty=false;
  sessions?.postMessage('changed');
  login();announce(message);
}
async function copyText(text,btn){
  try{
    await navigator.clipboard.writeText(text);
    btn.textContent=t('Copiado','Copied');
  }catch{
    const field=el('textarea',{class:'manual',readonly:true,'aria-label':t('Copia este texto','Copy this text')},text);
    btn.after(field);field.focus();field.select();
  }
}
function copyLink(key,label,value){
  return btn(key,label,e=>copyText(value,e.currentTarget),'soft');
}
function share(key,label,value){
  if(!navigator.share)return copyLink(key,t('Copiar enlace','Copy link'),value);
  return btn(key,label,async e=>{
    try{await navigator.share({url:value})}
    catch(err){if(err.name!=='AbortError')await copyText(value,e.currentTarget)}
  },'soft');
}
function privateSave(info){
  const loginURL=site+base();
  const content=['Hola Local · '+t('Acceso privado','Private access'),loginURL,'',
    t('Usuario','Username')+'   '+info.login,
    t('Código de recuperación','Recovery code')+'   '+group(info.recovery),'',
    t('No compartas este código. Para cambiar la contraseña, abre el enlace y elige Recuperar acceso.',
      'Keep this code private. Open the link and choose Recover access to reset your password.')].join('\n');
  const blob=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  const a=el('a',{download:'Hola-Local-'+info.login+'.txt',href:blob});
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(blob),15000);
}
function recovery(info){
  const initial=info.role==='owner'&&info.id;
  page(()=>recovery(info),narrow(
    tag(initial?t('Acceso confirmado','Access confirmed'):t('Acceso privado','Private access')),
    title(t('Guarda tu acceso','Save your sign-in details')),
    p(t('Guárdalos en un lugar privado. Este código sirve para recuperar tu cuenta y solo se muestra una vez.',
      'Keep these somewhere private. This one-time display is your backup if you forget your password.')),
    panel(hint(t('Tu usuario','Your username')),el('strong',{class:'alias','data-desk':'alias'},info.login),
      hint(t('Código de recuperación','Recovery code')),
      el('code',{class:'code','data-desk':'backup-code'},group(info.recovery)),
      row(btn('download',t('Guardar archivo privado','Save private file'),()=>privateSave(info),'soft'),
        copyLink('copy-code',t('Copiar código','Copy code'),group(info.recovery))),
      hint(t('Para volver, guarda esta página en favoritos y entra con tu usuario y contraseña.','Bookmark this page. Come back with your username and password.')),
      el('span',{class:'url'},site+base())),
    form(async()=>{await refresh();},check('saved',t('Ya guardé mi usuario y código en privado.','I saved my username and code privately.')),
      submit('continue',initial?t('Abrir mi negocio','Open my business'):t('Ir a mi panel','Go to my dashboard')))
  ),{lock:true});
}
function login(){
  dirty=false;
  page(login,box('welcome',
    box('welcome-intro stack',
      tag('Playa del Carmen · '+t('Negocios','Businesses')),
      title(t('Tu negocio, al día','Run your business')),
      p(t('Actualiza precios, avisa si ya abriste y comparte tu menú desde cualquier teléfono o computadora.',
        'Change a price, let people know you’re open and share your menu from any phone or computer.')),
      art('stand'),hint(t('Prueba personal con datos ficticios. Las fichas de práctica permanecen privadas.',
        'This personal test uses fictional businesses. Practice listings stay private.'))),
    panel(sub(t('Entrar a mi negocio','Sign in')),
      form(async data=>{
        alias=data.get('login').trim().toLowerCase();
        await enter(await api('login',{login:alias,password:data.get('password'),remember:data.has('remember')}));
      },username(),field('password',t('Contraseña','Password'),{type:'password',autocomplete:'current-password'}),
        remember(),submit('login',t('Entrar','Sign in'))),
      btn('reset',t('Recuperar acceso','Recover access'),()=>{alias=document.querySelector('[name=login]').value;reset()},'line'),
      el('hr'),sub(t('¿Primera vez?','First time here?')),
      p(t('Escanea el QR privado con la cámara de tu teléfono. Si recibiste el código por separado, escríbelo aquí.',
        'Scan the private QR with your phone camera. If you received the setup code separately, enter it here.')),
      btn('manual',t('Tengo un código de negocio','Enter a business code'),()=>claimStart(null),'soft'),
      btn('activate',t('Activar acceso de organizador','Activate organizer access'),()=>activate(null),'line'))
  ));
}
function reset(){
  page(reset,narrow(tag(t('Acceso privado','Private access')),title(t('Recuperar acceso','Recover access')),
    panel(p(t('Usa el código que guardaste. Se cerrarán todas las demás sesiones.','Use your saved recovery code. All other devices will be signed out.')),
      form(async data=>{
        const recovery=data.get('recovery');
        if(!approvalCode(recovery))throw problem('code');
        await enter(await api('reset',{login:data.get('login'),recovery,...credentials(data)}));
      },username(),codeField('recovery',t('Código de recuperación','Recovery code')),newPassword(),remember(),
        submit('set-password',t('Cambiar contraseña','Reset password'))),
      hint(t('¿Perdiste el código? Si aún tienes acceso, abre Cuenta y reemplázalo. Si activaste la recuperación presencial, pide otro QR en persona a quien te registró.',
        'Lost your code? Replace it in Account if you’re still signed in. If you enabled in-person recovery, meet the original organizer for a recovery QR.')),
      btn('back',t('Volver a entrar','Back to sign in'),login,'line'))));
}
function activate(token){
  page(()=>activate(token),narrow(tag(t('Para quien registra negocios','For the organizer')),title(t('Activa tu panel','Activate your dashboard')),
    panel(p(t('Tu usuario será organizer. Crea una contraseña privada para preparar fichas y entregar el control a cada negocio.',
      'Your username will be organizer. Choose a private password to prepare listings and hand them over to owners.')),
      form(async data=>{
        const key=token||data.get('token');
        if(!approvalCode(key))throw problem('code');
        await enter(await api('activate',{token:key,...credentials(data)}));
      },token?null:codeField('token',t('Código privado de activación','Private activation code')),
      el('input',{type:'hidden',autocomplete:'username',value:'organizer'}),
      newPassword(),remember(),submit('activate-account',t('Activar mi panel','Activate my dashboard'))),
      hint(t('Si ya lo activaste en otro dispositivo, inicia sesión con la misma cuenta.','Already activated on another device? Sign in with the same account.')),
      btn('back',t('Volver a entrar','Back to sign in'),()=>{activation=null;login()},'line'))));
}
function claimStart(token){
  page(()=>claimStart(token),narrow(tag(t('1 de 2 · Tu negocio','1 of 2 · Your business')),
    title(t('Este acceso es para ti','This sign-in is yours')),
    panel(p(t('Usa tu propio teléfono. Pide a quien te ayudó los seis números de tu QR privado.',
      'Use your own phone. Ask the organizer for the six digits that go with your private QR.')),
      form(async data=>{
        const key=token||data.get('token');
        if(!approvalCode(key))throw problem('code');
        const pin=data.get('pin').trim(),details=await api('preview',{token:key,pin});
        claimReview(key,pin,details);
      },token?null:codeField('token',t('Código de negocio','Business code')),
      field('pin',t('Código de 6 números','6-digit code'),
        {inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,minlength:6,class:'pin',autocomplete:'one-time-code',placeholder:'000000'}),
      submit('preview',t('Ver mi ficha','Review my listing'))),
      hint(t('Este enlace dura 20 minutos. No lo compartas con clientes.','This link lasts 20 minutes. Keep it away from customers.')),
      btn('back',t('Ya tengo cuenta','I already have an account'),()=>{claim=null;login()},'line'))));
}
function reviewPane(profile,initial='es'){
  let selected=initial;
  const frame=box('preview-slot');
  const toggle=btn('preview-lang','',()=>{
    selected=selected==='en'?'es':'en';draw();
  },'line');
  const draw=()=>{
    toggle.textContent=selected==='en'?'Ver en español':'View in English';
    frame.replaceChildren(profilePreview(profile,selected));
  };
  draw();
  return stack(row(tag(t('Vista del cliente','Customer view')),toggle),frame);
}
function timer(until,expired){
  const display=el('span',{class:'timer','data-desk':'timer'});
  function tick(){
    if(!display.isConnected)return;
    const seconds=Math.max(0,Math.ceil((Date.parse(until)-Date.now())/1000));
    display.textContent=seconds?t('Quedan ','Time left ')+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):t('Venció el enlace','Link expired');
    if(!seconds&&!display.dataset.ended){display.dataset.ended='1';expired()}
  }
  queueMicrotask(tick); later(tick,1000);
  return display;
}
const consentCopy=()=>t('Represento a este negocio. Revisé precios, ubicación y datos de contacto. Autorizo publicar esta ficha durante 30 días.',
  'I represent this business. I checked prices, location and contact details. I approve publishing this listing for 30 days.');
function claimReview(token,pin,details){
  const recover=details.purpose==='recover';
  const redo=()=>claimReview(token,pin,details);
  const action=submit('accept',recover?t('Recuperar mi acceso','Recover access'):details.practice?t('Aceptar práctica','Accept practice'):t('Publicar mi negocio','Publish my business'));
  const right=panel(sub(t('Tu acceso privado','Your private account')),
    hint(t('Tu usuario será','Your username will be')),el('strong',{class:'alias'},details.login),
    p(t('Elige tu contraseña sin mostrársela a nadie. No necesitas correo ni instalar una app.',
      'Choose your own password in private. No email or app installation needed.')),
    form(async data=>{
      const out=await api('accept',{token,pin,version:details.version,...credentials(data),...consent,
        allowAssist:!recover&&data.has('allow-assist')});
      await enter(out);
    },el('input',{type:'hidden',value:details.login,autocomplete:'username'}),newPassword(),remember(),
      recover?hint(t('La recuperación presencial se desactivará al terminar. Puedes volver a activarla en Cuenta.',
        'In-person recovery turns off after this reset. You can enable it again in Account.')):
        el('details',{class:'disclose'},el('summary',{},t('Recuperación presencial · Opcional','In-person recovery · Optional')),
          p(assistWarning()),check('allow-assist',t('Autorizo al organizador de confianza a restablecer mi acceso una vez.',
            'Allow my trusted organizer to reset this account once.'),false)),
      check('approve',recover?t('Confirmo que este negocio es mío. Quiero cambiar mi contraseña y cerrar las demás sesiones.',
        'This is my business. Reset my password and sign out all other devices.'):details.practice?t('Revisé estos datos de prueba. Entiendo que no se publicarán.','I reviewed the test data and understand it stays private.'):consentCopy()),
      hint(recover?t('La ficha no cambia.','Your listing stays the same.'):t('Puedes ocultarla o quitarla en cualquier momento desde Cuenta.','You can hide or delete it at any time under Account.')),
      action),
    btn('signin-claim',t('¿Ya confirmaste? Inicia sesión','Already confirmed? Sign in'),()=>{
      alias=details.login;claim=null;login();
      announce(t('Usa la contraseña que elegiste. Si no recibiste tu código, reemplázalo en Cuenta.',
        'Use your chosen password. If your recovery code never arrived, replace it in Account.'));
    },'line'),
    btn('correct',t('Hay un error en mi ficha','My listing has a mistake'),()=>{
      announce(recover?t('La ficha no ha cambiado. Pide ayuda para corregirla.','The listing hasn’t changed. Ask the organizer for help.'):t('No se ha publicado nada. Pide que corrijan la ficha y escanea el nuevo QR.',
        'Nothing has been published. Ask the organizer to correct the listing and scan the new QR.'));
      window.scrollTo(0,0);
    },'line'));
  page(redo,stack(tag(t('2 de 2 · Revisión','2 of 2 · Review')),
    title(recover?t('Recupera tu negocio','Recover your business'):t('¿Todo se ve bien?','Does everything look right?')),
    details.practice?box('practice',t('Práctica privada. La ficha se mantendrá oculta.','Private practice. This listing will stay hidden.')):null,
    split(reviewPane(details.profile,lang),right)));
  right.prepend(timer(details.ends,()=>{
    action.disabled=true;
    announce(t('El QR venció. Si ya confirmaste, inicia sesión. Si no, pide otro QR a quien te ayuda.',
      'The QR expired. Sign in if you already confirmed. Otherwise ask your organizer for a new QR.'));
  }));
}

function qr(value,description){
  // All QR payloads are ASCII and encoded on this device. No image service
  // receives a handoff URL, customer link or private credential.
  const matrix=qrcode(0,'M');
  matrix.addData(value,'Byte');matrix.make();
  const size=matrix.getModuleCount(),scale=9,total=(size+8)*scale;
  const canvas=el('canvas',{width:total,height:total,class:'qr',role:'img','aria-label':description});
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,total,total);
  ctx.fillStyle='#102b28';
  for(let r=0;r<size;r++)for(let c=0;c<size;c++){
    if(matrix.isDark(r,c))ctx.fillRect((c+4)*scale,(r+4)*scale,scale,scale);
  }
  return canvas;
}

async function showTest(token){
  let data;
  const closed=()=>{
    page(closed,narrow(tag(t('Práctica privada','Private test')),title(t('Esta prueba terminó','This test ended')),
      p(t('Pide a la persona dueña otro QR de prueba. No se hizo ningún pedido.','Ask the owner for a new test QR. No order was sent.'))),{lock:true});
  };
  const retry=()=>showTest(token);
  try{data=await api('view',{token})}
  catch(e){
    if(e.code==='expired'){closed();return}
    page(retry,narrow(title(t('Comprueba tu conexión','Check your connection')),
      p(describe(e.code)),btn('reload-test',t('Volver a intentar','Try again'),retry,'primary')),{lock:true});return;
  }
  const root=trialMenu({stand:data.stand,lang,expiresAt:data.ends});
  let reading=false;
  function changeLanguage(){
    const next=lang==='es'?'en':'es';
    lang=next;clean();
    document.documentElement.lang=lang==='es'?'es-MX':'en';
    root.update(data.stand,lang);
    document.title=t('Acceso privado','Private access')+' · Hola Local';
    document.querySelector('.skip').textContent=t('Ir al contenido','Skip to content');
    top.querySelector('.brand').href='/?lang='+lang;
    renderFooter(true);
    language.textContent=t('English','Español');
    language.lang=lang==='es'?'en':'es';
    checkNetwork();
  }
  const language=btn('language',t('English','Español'),changeLanguage,'line');
  language.lang=lang==='es'?'en':'es';
  page(retry,root,{lock:true,test:true});
  top.querySelector('.row').replaceChildren(language);
  const alive=()=>root.isConnected && Date.parse(data.ends)>Date.now();
  async function update(){
    if(reading||document.hidden||!root.isConnected)return;
    if(!alive()){closed();return}
    reading=true;
    try{
      const refreshed=await api('view',{token});
      if(!root.isConnected)return;
      data=refreshed;
      if(!alive()){closed();return}
      root.update(data.stand,lang);
    }catch(e){
      if(!root.isConnected)return;
      if(e.code==='expired')closed();
      else{
        page(retry,narrow(title(t('Se perdió la conexión','Connection lost')),
          p(t('Vuelve a comprobar el menú para continuar.','Check the menu again before continuing.')),
          btn('reload-test',t('Actualizar','Refresh'),retry,'primary')),{lock:true});
      }
    }finally{reading=false}
  }
  const timerID=setTimeout(closed,Math.max(0,Date.parse(data.ends)-Date.now()));
  window.addEventListener('offline',update);
  document.addEventListener('visibilitychange',update);
  disposers.push(()=>{clearTimeout(timerID);window.removeEventListener('offline',update);
    document.removeEventListener('visibilitychange',update);root.dispose?.()});
  later(update,10000);
}

async function makeTest(){
  const current=await api('me');
  if(!current.practice||current.role!=='owner'||!current.stand){actor=current;home();return}
  actor=current;
  const result=await api('trial',{id:current.profile.id,version:current.version});
  testQR(result);
}
function testQR(result){
  const url=site+base()+'#view='+result.token;
  const canvas=qr(url,t('QR para probar el menú en otro teléfono','Try the menu on another phone'));
  const boxQR=box('panel centered stack test-code',sub(actor.profile.name),canvas,
    btn('try-menu',t('Probar menú aquí','Try the menu here'),()=>window.open(url,'_blank','noopener,noreferrer'),'soft'),
    stopTest(result.id));
  page(()=>testQR(result),narrow(tag(t('Solo práctica','Practice only')),
    title(t('Prueba como cliente','Try the customer view')),
    p(t('Escanea el QR con tu otro teléfono. Quien tenga este enlace temporal podrá ver el menú de prueba. No lo publiques.',
      'Scan with your other phone. Anyone with this temporary link can view the sample menu. Keep it private.')),
    boxQR,btn('dashboard',t('Volver al panel','Back to dashboard'),()=>refresh(),'line')));
  boxQR.prepend(timer(result.ends,()=>{
    if(boxQR.isConnected){home();announce(t('Terminó la prueba.','The test ended.'))}
  }));
}
function stopTest(id){
  return btn('end-trial',t('Terminar prueba ahora','End test now'),async()=>{
    await api('endTrial',{id});await refresh();
    announce(t('QR de prueba desactivado.','Test QR disabled.'));
  },'text-danger');
}
function explainTest(){
  page(explainTest,narrow(tag(t('Práctica privada','Private test')),
    title(t('Vista de cliente','Customer preview')),
    panel(p(t('Crea un QR temporal para probar el menú con otro dispositivo. Se desactiva después de 20 minutos o cuando lo retires.',
      'Create a test QR to try the menu on a second device. It stops working after 20 minutes or when you switch it off.')),
      p(t('Solo muestra precios, ubicación de prueba, horario y existencias. Sin números de teléfono, enlaces de entrega, ventas, gastos o pedidos reales.',
        'Only the test location, hours, prices and availability are shown. No phone numbers, delivery links, sales, expenses or real ordering.')),
      hint(t('Al generar otro QR, se desactiva el anterior.','Creating a new test QR replaces the old one.')),
      btn('start-trial',t('Crear QR de prueba','Create test QR'),makeTest,'primary'),
      hint(t('Puedes desactivar cualquier QR de prueba anterior, incluso si lo creaste en otro dispositivo.',
        'You can disable an earlier test QR here, even if you created it on another device.')),
      stopTest(actor.profile.id),
      btn('dashboard',t('Volver al panel','Back to dashboard'),home,'line'))));
}
async function viewPublicQR(id,locale='es',success=false){
  const latest=await api('me');
  const card=latest.role==='owner'?{...latest.profile,state:latest.state,expiresAt:latest.expiresAt}:
    latest.businesses?.find(row=>row.id===id);
  actor=latest;
  if(!card||card.id!==id||card.state!=='active'||latest.practice){
    home();announce(t('Esta ficha ya no está publicada.','This listing is no longer published.'));return;
  }
  customerQR(card,locale,success);
}

function customerQR(stand,locale='es',success=false){
  if(actor.practice||stand.state&&stand.state!=='active'||stand.expiresAt&&Date.parse(stand.expiresAt)<=Date.now()){
    home();announce(t('El QR para clientes solo funciona con una ficha pública vigente.','A customer QR requires a current public listing.'));return;
  }
  const url=publicLink(stand.id,locale),canvas=qr(url,t('QR público del negocio','Public listing QR'));
  const toggle=()=>viewPublicQR(stand.id,locale==='es'?'en':'es',success);
  page(()=>customerQR(stand,locale,success),narrow(
    tag(success?t('Entrega confirmada','Handoff complete'):t('Para clientes','For customers')),
    title(success?t('Ya tiene el control','The owner has control'):t('Comparte tu ficha','Share your listing')),
    success?p(t('La persona dueña ya puede entrar desde su teléfono. Antes de irte, pídele que guarde su acceso y marque el negocio como abierto.',
      'The owner has access. Before you go, have them save their sign-in details and mark the business open.')):null,
    box('panel stack centered public-code',
      sub(stand.name),canvas,
      p(t('QR público para clientes','Public customer QR')+' · '+(locale==='es'?'Español':'English')),
      btn('qr-language',locale==='es'?'Switch to English':'Cambiar a español',toggle,'line'),
      row(share('public-share',t('Compartir enlace','Share link'),url),
        link(t('Guardar QR','Save QR'),canvas.toDataURL('image/png'),'soft',{download:'Hola-Local-'+stand.id+'-'+locale+'.png','data-desk':'public-download'})),
      link(t('Abrir como cliente','Open as a customer'),url,'primary',{target:'_blank',rel:'noopener','data-desk':'public-view'}),
      hint(t('El mismo QR muestra cambios de precio, horario y disponibilidad.','This same QR reflects price, hours and availability changes.'))),
    btn('dashboard',t('Ir a mi panel','Back to dashboard'),()=>refresh(),'line')));
  let checking=false;
  const recheck=async()=>{
    if(!canvas.isConnected||document.hidden||checking)return;
    checking=true;
    try{
      const latest=await api('me');
      if(!canvas.isConnected)return;
      const row=latest.role==='owner'?{...latest.profile,state:latest.state}:latest.businesses?.find(b=>b.id===stand.id);
      if(!row||row.id!==stand.id||row.state!=='active'||latest.practice){
        actor=latest;home();announce(t('Esta ficha ya no está publicada.','This listing is no longer public.'));
      }else if(row.name!==stand.name)await viewPublicQR(stand.id,locale,success);
    }catch(e){if(canvas.isConnected){home();warn(e)}}
    finally{checking=false}
  };
  later(recheck,15000);
  document.addEventListener('visibilitychange',recheck);
  window.addEventListener('offline',recheck);
  disposers.push(()=>{document.removeEventListener('visibilitychange',recheck);window.removeEventListener('offline',recheck)});
}
function approval(profile,{pending=null,owner=false}={}){
  const back=()=>edit(profile,{pending,owner});
  const repeat=()=>approval(profile,{pending,owner});
  const isDraft=actor.draft?.profile.id===profile.id;
  const privateOnly=owner&&actor.state!=='active';
  const controls=panel(sub(owner?t('Confirma tu ficha','Confirm your listing'):actor.practice?t('Ensaya la entrega','Practice the handoff'):t('Con la persona dueña','With the owner')),
    p(owner?(actor.practice?t('Estos datos se quedan dentro de la prueba privada.','These details remain in the private test.'):t('Al publicar, se mostrarán estos precios y datos de contacto.',
      'If you publish, these prices and contact details will be public.')):
      actor.practice?t('Usa nombres, ubicación y precios de ejemplo. Practica con un segundo dispositivo o una ventana privada.','Use a sample name, place and prices. Try the handoff on another device or a private browser window.'):
      t('Enséñale la vista del cliente. Revisen juntos los precios, la ubicación y si quiere publicar su WhatsApp o mapa.',
        'Show the owner the customer preview. Check prices and the location together. Ask whether to publish WhatsApp or a map.')),
    btn('edit',t('Corregir datos','Edit details'),back,'soft'),
    privateOnly?stack(btn('save-private',t('Guardar cambios sin publicar','Save changes privately'),async()=>{
      actor=await api('savePrivate',{profile,version:actor.version});
      dirty=false;home();announce(t('Guardado para tus ventas. Tu ficha sigue oculta.','Saved for your sales. Your listing is still hidden.'));
    },'soft'),hint(t('Cambia el menú y los precios para tus ventas sin hacer visible tu ficha.',
      'Update your menu and prices for sales while staying hidden.')),el('hr')):null,
    form(async()=>{
      if(owner){
        const next=await api('save',{profile,version:actor.version,...consent});
        dirty=false;actor=next;notify();home();
        announce(t('Ficha guardada. Revísala antes del ','Listing saved. Review it again by ')+fmt(next.expiresAt)+'.');
      }else{
        const hand=await api('issue',{profile,...consent,replace:pending?.version,draftVersion:isDraft?actor.draft.version:undefined});
        dirty=false;handoff(hand);
      }
    },
    check('approve',owner?(actor.practice?t('Revisé la ficha y quiero guardar los cambios de la prueba privada.','I reviewed the details and want to update my private test.'):consentCopy()):
      actor.practice?t('Revisé el ejemplo. Quiero probar la entrega privada del acceso.','I checked the example and want to try the private handoff.'):
      t('Estoy con la persona responsable del negocio. Revisamos la ficha y me autorizó a entregarle el acceso.',
      'I’m with the person responsible for this business. We checked the listing together and they approved the handoff.')),
    owner?hint(actor.practice?t('Esta prueba privada dura 30 días.','The private rehearsal lasts 30 days.'):t('Tu ficha será visible durante los próximos 30 días.','Your listing will be visible for the next 30 days.')):
      actor.practice?hint(t('Escanea el QR en otro dispositivo. La ficha quedará en modo de prueba.','Scan on another device. The listing will stay in practice mode.')):
      hint(t('Todavía no se publica. El negocio debe confirmar con su propio teléfono.',
        'Still private. The owner must confirm on their own phone.')),
    submit(owner?'save':'issue',owner?(actor.practice?t('Guardar y activar la prueba','Save and activate test'):t('Guardar y renovar 30 días','Save and renew for 30 days')):t('Crear QR privado','Create private QR'))),
    !owner&&!pending?stack(el('hr'),sub(t('¿Seguir en otro dispositivo?','Continue on another device?')),
      hint(t('Guarda un borrador privado por 48 horas. Entra con la misma cuenta en tu teléfono o laptop para retomarlo.',
        'Save one private draft for 48 hours. Use the same account on your phone or laptop to resume.')),
      btn('save-draft',actor.draft&&!isDraft?t('Reemplazar borrador guardado','Replace saved draft'):t('Guardar borrador','Save draft'),async()=>{
        if(actor.draft&&!isDraft&&!confirm(t('¿Reemplazar el borrador de ','Replace the saved draft for ')+actor.draft.profile.name+'?'))return;
        await api('draft',{profile,version:actor.draft?.version});dirty=false;await refresh();
        announce(t('Borrador guardado por 48 horas. Todavía es privado.','Draft saved for 48 hours. It’s still private.'));
      },'soft')):null,
    btn('exit',t('Salir sin guardar','Exit without saving'),()=>exitEdit(),'line'));
  page(repeat,stack(tag(owner?t('Revisar y renovar','Review and renew'):t('Revisión final','Final review')),
    title(profile.name),split(reviewPane(profile,owner?lang:'es'),controls)),{lock:true});
}
function exitEdit(){
  if(dirty&&!confirm(t('¿Descartar los cambios sin guardar?','Discard unsaved changes?')))return;
  dirty=false;home();
}
function edit(source,options={}){
  let working=source;
  const again=()=>edit(working,options);
  const editor=profileEditor({profile:source,lang,allowImport:!options.owner,
    onChange:next=>{working=next;dirty=true},
    onCancel:exitEdit,onReview:profile=>{dirty=true;approval(profile,options)}});
  page(again,editor,{lock:true});
}
function handoff(ticket){
  const recover=ticket.purpose==='recover';
  const url=site+'/manage.html?lang=es#claim='+ticket.token;
  const code=qr(url,t('QR privado para la persona dueña','Private QR for the owner'));
  const pin=el('strong',{class:'pin','data-desk':'pin',hidden:true},ticket.pin.slice(0,3)+' '+ticket.pin.slice(3));
  const reveal=btn('show-pin',t('Mostrar los 6 números','Show the 6 digits'),()=>{
    pin.hidden=!pin.hidden; code.hidden=!pin.hidden;
    reveal.textContent=pin.hidden?t('Mostrar los 6 números','Show the 6 digits'):t('Volver al QR','Back to QR');
  },'primary');
  let checking=false,finished=false;
  const feedback=hint(t('Esperando confirmación del negocio…','Waiting for the owner…'));
  const pane=stack();
  const done=async(auto=false)=>{
    if(checking||finished||!pane.isConnected||auto&&(document.hidden||busy))return;
    checking=true;
    try{
      const latest=await api('me');
      if(!pane.isConnected)return;
      actor=latest;
      const found=latest.businesses?.find(b=>b.id===ticket.id);
      const still=latest.pending?.find(b=>b.version===ticket.version);
      if(found&&!recover){
        finished=true;notify();
        if(latest.practice||found.state!=='active'){home();announce(t('Acceso confirmado. La ficha está oculta.','Access confirmed. This listing remains hidden.'))}
        else customerQR(found,'es',true);
      }else if(still?.expired){
        finished=true;resume(still,true);
      }else if(!still){
        finished=true;
        if(recover){
          home();announce(t('El enlace de recuperación ya terminó. Confirma el acceso en el teléfono del negocio.',
            'The recovery link has closed. Check access on the owner’s phone.'));
        }else{
          const other=latest.pending.find(p=>p.id===ticket.id);
          if(other){home();announce(t('Ya existe un QR más reciente.','There is a newer QR for this stand.'))}
          else{home();announce(t('La entrega se canceló o venció.','This handoff was cancelled or expired.'))}
        }
      }else feedback.textContent=t('El negocio aún no confirma. Última revisión ','Waiting for the owner. Last checked ')+new Date().toLocaleTimeString(lang==='es'?'es-MX':'en-US');
    }catch(e){
      if(e.code==='session')warn(e);
      else if(auto)feedback.textContent=describe('unavailable');
      else throw e;
    }finally{checking=false}
  };
  const stop=async()=>{
    if(!confirm(t('¿Cancelar el QR privado? Dejará de funcionar.','Cancel this private QR? It will stop working.')))return;
    await api('cancel',{version:ticket.version});finished=true;await refresh();
    announce(t('QR privado cancelado.','Private QR cancelled.'));
  };
  const manual=el('details',{class:'disclose'},el('summary',{},t('¿No puede escanear?','Can’t scan?')),
    hint(t('Comparte solo el enlace con la persona dueña. Dile los seis números en persona.',
      'Share only the link with the owner. Tell them the six digits in person.')),
    row(share('send-link',t('Compartir enlace privado','Share private link'),url),navigator.share?copyLink('copy-link',t('Copiar enlace','Copy link'),url):null),
    hint(t('O abre esta página en su teléfono y elige “Tengo un código de negocio”.','Or open this page on their phone and choose “Enter a business code”.')),
    el('code',{class:'code'},group(ticket.token)));
  const left=box('panel centered stack private-code',sub(ticket.profile.name),code,pin,reveal);
  pane.append(tag(t('Solo para quien administra','Owner only')),title(recover?t('Recuperar acceso','Restore account access'):t('Entrega el control','Hand over control')),
    split(left,stack(
      panel(sub(t('En su propio teléfono','On the owner’s phone')),
        el('ol',{class:'steps'},
          el('li',{},t('Que escanee el QR con su cámara.','Have them scan this QR with their camera.')),
          el('li',{},t('Muestra los seis números y díselos en persona.','Reveal the six digits and tell them in person.')),
          el('li',{},t('Que revise la ficha, cree su contraseña y guarde su código de recuperación.','Have them review the listing, set their own password and save their recovery code.'))),
        hint(t('QR privado. Si se vence, puedes retomar la ficha en tu panel hasta 48 horas después de crearla.','Keep this QR private. If it expires, resume setup from your dashboard for up to 48 hours after issue.')),
        manual),
      panel(feedback,btn('check-claim',t('Comprobar entrega','Check handoff'),()=>done(),'soft'),
        row(btn('dashboard',t('Volver al panel','Back to dashboard'),()=>refresh(),'line'),btn('cancel-qr',t('Cancelar QR','Cancel QR'),stop,'text-danger'))))));
  page(()=>handoff(ticket),pane,{lock:true});
  const clock=timer(ticket.ends,()=>{
    code.hidden=true;pin.hidden=true;reveal.disabled=true;manual.hidden=true;
    if(!finished)done(true);
  });
  left.prepend(clock);
  later(()=>done(true),6500);
}
function resume(ticket,expired=ticket.expired===true){
  const recover=ticket.purpose==='recover';
  const business=actor.businesses?.find(b=>b.id===ticket.id);
  const renew=()=>recover?business&&businessActions(business):approval(ticket.profile,{pending:ticket});
  page(()=>resume(ticket,expired),narrow(tag(t('Entrega privada','Private handoff')),title(ticket.profile.name),
    panel(sub(expired?t('Este QR ya no sirve','This QR is no longer valid'):t('La entrega está pendiente','Waiting for confirmation')),
      p(expired?t('Revisa la ficha con la persona dueña y genera otro código.','Review the listing with the owner and create a new code.'):
        t('El código anterior sirve hasta las ','The previous code works until ')+fmt(ticket.ends)+t('. Si haces otro, este se cancela.','. A new code cancels it.')),
      btn('reissue',t('Revisar y crear otro QR','Review and issue another QR'),renew,'primary'),
      ticket.version?btn('cancel-qr',t('Cancelar entrega','Cancel handoff'),async()=>{
        if(!confirm(t('¿Cancelar la entrega?','Cancel this handoff?')))return;
        await api('cancel',{version:ticket.version});await refresh();
      },'text-danger'):null,
      btn('dashboard',t('Volver al panel','Back to dashboard'),()=>refresh(),'line'))));
}
function businessActions(b){
  const assist=()=>page(assist,narrow(tag(t('Recuperación presencial','In-person recovery')),
    title(b.name),panel(p(t('Úsalo solo si la persona perdió su contraseña y su código de recuperación. Al confirmar el cambio, se cerrarán las demás sesiones del negocio.',
      'Only use this if the owner lost their password and recovery code. Confirming the change signs out all their other devices.')),
      form(async data=>{
        main.querySelector('[name=current]').value='';
        handoff(await api('assist',{id:b.id,version:b.version,current:data.get('current'),...consent}));
      },field('current',t('Tu contraseña de organizador','Your organizer password'),{type:'password',autocomplete:'current-password'}),
      check('verified',actor.practice?t('Estoy recuperando una cuenta de prueba que yo creé.','I’m recovering a practice account that I created.'):t('Estoy en el negocio, verifiqué la identidad de la persona responsable y me pidió recuperar su cuenta.',
        'I’m at the business, verified the person responsible and they asked me to restore access.')),
      submit('assist',t('Crear QR de recuperación','Create recovery QR'))),
      btn('back',t('Volver','Back'),()=>businessActions(b),'line'))));
  page(()=>businessActions(b),narrow(tag(stateText(b.state)),title(b.name),
    panel(b.state==='active'&&!actor.practice?row(btn('share',t('QR para clientes','Customer QR'),()=>viewPublicQR(b.id),'primary'),
      link(t('Ver ficha','View listing'),publicLink(b.id),'soft',{target:'_blank',rel:'noopener'})):null,
      p(t('La persona dueña administra precios, horarios y su ficha. Puedes ayudarla a recuperar el acceso en persona.',
        'The owner manages prices, hours and the listing. You can help them restore access in person.')),
      b.allowAssist?btn('recover-owner',t('Ayudar a recuperar acceso','Help restore access'),assist,'soft'):
        hint(t('La recuperación presencial está desactivada. Solo la persona dueña puede habilitarla en Cuenta.',
          'In-person recovery is off. Only the owner can enable it in Account.')),
      b.state!=='withdrawn'?btn('hide',actor.practice?t('Ocultar la prueba','Hide test listing'):t('Ocultar a petición del negocio','Hide at owner’s request'),async()=>{
        if(!confirm(actor.practice?t('¿Ocultar la prueba? La puedes reactivar desde la cuenta del negocio.','Hide the test listing? Restore it from the owner account.'):t('¿El negocio pidió retirar su ficha? Se ocultará hasta que la persona dueña vuelva a publicarla.',
          'Did the business ask to hide its listing? Only the owner can restore it.')))return;
        await api('hide',{id:b.id,version:b.version,confirm:true});notify(b.id);await refresh();
      },'text-danger'):null),
    btn('dashboard',t('Volver al panel','Back to dashboard'),home,'line')));
}
function stateText(state){
  if(state==='active')return actor?.practice?t('Práctica privada','Private practice'):t('Visible','Visible');
  return state==='withdrawn'?t('Oculta','Hidden'):t('Revisión pendiente','Review due');
}
function standRow({name,art:key},note,onClick,hook){
  return el('button',{class:'stand-row',type:'button','data-desk':hook,onclick:e=>run(onClick,e.currentTarget)},
    art(key),box('row-title',strong(name),hint(note)),el('span',{'aria-hidden':true},'›'));
}
function organizer(){
  const {businesses,pending,draft}=actor;
  const start=()=>edit(blankProfile());
  const recent=panel(row(sub(t('Negocios','Businesses')),btn('refresh',t('Actualizar','Refresh'),()=>refresh(),'line')));
  if(!businesses.length)recent.append(p(t('Aquí verás a quién ya le entregaste el acceso.','Completed handoffs will appear here.')));
  const list=box('list');
  function show(query=''){
    const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase();
    const match=businesses.filter(b=>plain(b.name).includes(plain(query.trim())));
    list.replaceChildren(...match.map(b=>standRow(b,stateText(b.state),()=>businessActions(b),'business')));
    if(!match.length&&query)list.append(hint(t('Sin resultados','No results')));
  }
  if(businesses.length>4)recent.append(field('search',t('Buscar negocio','Find a business'),{type:'search',required:false,oninput:e=>show(e.target.value)}));
  show();recent.append(list);
  const saved=draft?panel(sub(t('Borrador privado','Private draft')),
    standRow(draft.profile,t('Continuar · ','Continue · ')+fmt(draft.updated),()=>edit(draft.profile),'resume'),
    btn('clear-draft',t('Descartar borrador','Discard draft'),async()=>{
      if(!confirm(t('¿Descartar el borrador en todos tus dispositivos?','Discard this draft on all your devices?')))return;
      await api('draft',{clear:true,version:draft.version});await refresh();
    },'text-danger')):null;
  page(organizer,stack(tag(t('Organizador · Playa del Carmen','Organizer · Playa del Carmen')),
    title(t('Registra un negocio','Set up a business')),
    split(stack(box('new-card stack',art('tacos'),sub(t('De la primera visita al primer pedido','From first visit to first order')),
      p(t('Agrega el menú y dónde encontrarlo. Revisen juntos y entrega el control con un QR privado.',
        'Enter the menu and location. Review it together and hand over control with a private QR.')),
      btn('new',t('Registrar negocio','Set up a business'),start,'sun')),saved),
      stack(pending.length?panel(sub(t('Esperando al negocio','Waiting for the owner')),
        pending.map(ticket=>standRow(ticket.profile,(ticket.purpose==='recover'?t('Recuperación · ','Recovery · '):'')+
          (ticket.expired?t('QR vencido · Retomar','QR expired · Resume'):t('Hasta ','Until ')+fmt(ticket.ends)),()=>resume(ticket),'pending'))):null,recent,
      hint(t('Entra con tu misma cuenta en la computadora y el teléfono. Un borrador guardado dura 48 horas.',
        'Use the same account on your computer and phone. A saved draft lasts 48 hours.'))))));
}

function saveFile(data,name,type){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=el('a',{download:name,href:url});
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
}
function assistWarning(){
  return t('Solo si confías en quien te registró. Podrá restablecer tu cuenta y acceder a tu ficha y a tus registros privados de ventas y gastos. Si prefieres hacerlo tú, guarda tu código de recuperación.',
    'Only enable this if you trust your original organizer. They could reset your account and access your listing and private sales and expense records. You can always use your own recovery code instead.');
}
// The browser can remain open while the owner edits the menu or permissions
// from another phone. Avoid using a stale profile or a different account.
async function freshOwner(expected){
  const latest=await api('me');
  if(latest.role!=='owner'||latest.login!==expected.login||latest.practice!==expected.practice||
     !latest.profile?.id||latest.profile.id!==expected.profile?.id)throw problem('session',401);
  return latest;
}
async function visitAccount(){
  if(actor?.role==='owner')actor=await freshOwner(actor);
  account();
}
async function checkAssistance(){
  const before=actor;
  actor=await freshOwner(before);
  if(before.allowAssist!==actor.allowAssist||before.hasSponsor!==actor.hasSponsor){
    account();
    announce(t('El permiso cambió en otro dispositivo. Revisa su estado actual.',
      'The permission changed on another device. Check its current status.'));
    return;
  }
  assistance();
}
function assistance(){
  const allow=!actor.allowAssist;
  const name=allow?t('Activar recuperación presencial','Enable in-person recovery'):
    t('Desactivar recuperación presencial','Disable in-person recovery');
  page(assistance,narrow(tag(t('Seguridad','Security')),title(name),
    panel(p(allow?assistWarning():t('Los QR de recuperación pendientes dejarán de funcionar. Tu código personal seguirá vigente.',
      'Any outstanding recovery QR will stop working. Your personal recovery code will still work.')),
    allow?hint(t('El permiso se desactiva tras un uso. Puedes quitarlo antes desde Cuenta.',
      'Permission ends after one use. You can turn it off earlier in Account.')):null,
    form(async data=>{
      main.querySelector('[name=current]').value='';
      actor=await api('assistance',{allowAssist:allow,current:data.get('current')});
      account();announce(allow?t('Recuperación presencial activada.','In-person recovery enabled.'):
        t('Recuperación presencial desactivada.','In-person recovery disabled.'));
    },currentPassword(),allow?check('trust',t('Entiendo y autorizo este acceso.','I understand and authorize this access.')):null,
      submit('confirm-assistance',name)),btn('back',t('Cancelar','Cancel'),account,'line'))),{lock:true});
}
function security(mode){
  const removing=mode==='delete',change=mode==='change';
  const name=change?t('Cambiar contraseña','Change password'):removing?t('Eliminar mi cuenta','Delete my account'):t('Nuevo código de recuperación','New recovery code');
  const explanation=change?t('También se cerrarán las demás sesiones y se reemplazará tu código de recuperación.',
    'This signs out other devices and replaces your recovery code.'):removing?
    (actor.role==='owner'?(actor.practice?t('Se borrarán la cuenta de prueba, la ficha, las ventas y los gastos de forma permanente. Descarga una copia primero si la necesitas.',
      'This permanently deletes the practice owner account, listing, sales and expenses. Download a copy first if you need it.'):t('Se perderán de forma permanente tu cuenta, tu ficha y todos tus registros de ventas y gastos. Exporta tus datos primero. Queda un registro de autorización sin el contenido de tu ficha.',
      'Your account, listing, sales and expenses will be permanently removed. Export your data first. A record of authorization remains without your listing content.')):
      t('Perderás el acceso de organizador, tu borrador y los QR privados pendientes. Las cuentas de negocios seguirán activas. Necesitarás otro código de activación.',
        'Organizer access, your draft and pending handoffs will be deleted. Businesses keep their own accounts. You’ll need a new activation code.')):
    t('El código anterior dejará de funcionar. Guarda el nuevo código en un lugar privado.',
      'Your old code will stop working. Store the new one privately.');
  page(()=>security(mode),narrow(tag(actor.login),title(name),panel(p(explanation),
    form(async data=>{
      const out=await api(mode,{current:data.get('current'),...(removing?{confirm:true}:change?credentials(data):{})});
      if(removing){
        if(actor.role==='owner')notify(actor.profile.id);
        alias='';actor=null;sessions?.postMessage('changed');login();
        announce(t('Se eliminó tu cuenta.','Your account was deleted.'));
      }else await enter(out);
    },currentPassword(),change?[newPassword(),remember()]:null,
    removing?check('delete',t('Quiero eliminar mi cuenta y mis datos. Esta acción es permanente.',
      'Permanently delete my account and data.')):null,
    submit('confirm-'+mode,name,removing)),
    btn('back',t('Cancelar','Cancel'),account,'line'))),{lock:true});
}
function account(){
  const owner=actor.role==='owner';
  const slug=owner?actor.profile.id:null;
  const dashboard=btn('dashboard',t('Volver a mi panel','Back to dashboard'),()=>refresh(),'soft');
  page(account,stack(tag(t('Cuenta y acceso','Account and access')),title(actor.login),row(dashboard,btn('logout',t('Cerrar sesión','Sign out'),()=>signOut(),'primary')),
    split(panel(sub(t('Seguridad','Security')),
      btn('change',t('Cambiar contraseña','Change password'),()=>security('change'),'soft'),
      btn('backup',t('Reemplazar código de recuperación','Replace recovery code'),()=>security('backup'),'soft'),
      owner&&(actor.hasSponsor||actor.allowAssist)?btn('assistance',actor.allowAssist?
        t('Recuperación presencial · Activada','In-person recovery · On'):
        t('Recuperación presencial · Desactivada','In-person recovery · Off'),checkAssistance,'soft'):null,
      btn('signout-others',t('Cerrar las demás sesiones','Sign out other devices'),async()=>{
        await api('signoutOthers');announce(t('Se cerraron las demás sesiones.','Other devices signed out.'));
      },'soft'),
      hint(t('En otro dispositivo abre esta página y entra con tu usuario y contraseña.',
        'Open this page on another device and sign in with your username and password.')),
      copyLink('copy-login',t('Copiar enlace de entrada','Copy sign-in link'),site+base())),
      panel(sub(owner?actor.profile.name:t('Tu panel','Your dashboard')),
      owner?stack(
        btn('export',t('Descargar copia de mi ficha','Export listing data'),()=>{
          saveFile(JSON.stringify({profile:actor.profile,stand:actor.stand,channels:actor.channels,expiresAt:actor.expiresAt},null,2),'Hola-Local-'+slug+'.json','application/json');
        },'soft'),
        btn('all-sales',t('Exportar mis ventas y gastos','Export my sales and expenses'),exportBook,'soft'),
        actor.state==='active'?btn('withdraw',t('Ocultar mi negocio','Hide my listing'),async()=>{
          if(!confirm(t('¿Ocultar tu ficha de inmediato? Tu acceso y tus ventas se conservan. Podrás reactivarla después de revisarla.',
            'Hide your listing now? You keep access and sales records. Review the listing to restore it.')))return;
          actor=await api('withdraw',{version:actor.version,confirm:true});
          notify(slug);home();announce(t('Ficha oculta.','Your listing is hidden.'));
        },'text-danger'):null):null,
      el('hr'),btn('delete',t('Eliminar mi cuenta','Delete my account'),()=>security('delete'),'text-danger')))));
}
async function ownerChange(kind,payload){
  const next=await api(kind,{...payload,version:actor.version});
  actor=next;notify();return next.stand;
}
function channels(){
  const node=channelsDesk({lang,profile:actor.profile,channels:actor.channels,practice:actor.practice,
    publicUrl:actor.practice||actor.state!=='active'?null:publicLink(actor.profile.id),
    onEdit:()=>edit(actor.profile,{owner:true}),onBack:home,onSave:async values=>{
      actor=await api('channels',{channels:values,...consent,version:actor.version});
      notify();home();announce(t('Enlaces actualizados.','Order links updated.'));
    }});
  page(channels,node);
}
async function sales(){
  const owner=actor;
  actor=await freshOwner(owner);
  const book=(await api('book',{op:'read'})).book;
  function present(data){
    const node=salesDesk({lang,profile:actor.profile,book:data,
      loadProfile:async()=>{
        const latest=await freshOwner(owner);
        if(actor?.login!==owner.login)throw problem('session',401);
        actor=latest;
        return latest.profile;
      },
      loadWeek:async()=>(await api('book',{op:'week'})).week,
      onBack:()=>run(()=>refresh()),perform:async payload=>{
      const response=await api('book',payload);data=response.book;return data;
    }});
    page(()=>present(data),node);
  }
  present(book);
}
async function exportBook(){
  const rows=[];
  let cursor;
  do{
    const data=await api('book',{op:'export',cursor});
    rows.push(...data.shifts);cursor=data.cursor;
  }while(cursor);
  saveFile(JSON.stringify({stand:actor.profile.name,currency:'MXN',units:'centavos',shifts:rows},null,2),
    'Hola-Local-'+actor.profile.id+'-ventas.json','application/json');
}
function owner(){
  if(!actor.stand||actor.state!=='active'){
    page(owner,narrow(tag(stateText(actor.state)),title(actor.profile.name),
      panel(p(actor.state==='withdrawn'?t('Tu ficha está oculta. Puedes reactivarla después de revisar los datos.',
        'Your listing is hidden. Review the details to restore it.'):
        t('Terminó el periodo de 30 días. Confirma que tus datos siguen al día para aparecer de nuevo.',
          'Your 30 days are up. Review the details to make your listing visible again.')),
        btn('edit-private',t('Editar menú privado','Edit private menu'),()=>edit(actor.profile,{owner:true}),'soft'),
        btn('renew',actor.practice?t('Revisar y reactivar la prueba','Review and restore test'):t('Revisar y publicar','Review and publish'),()=>approval(actor.profile,{owner:true}),'primary'),
        btn('sales',t('Ventas y gastos','Sales & expenses'),sales,'soft'),
        btn('channels',t('Enlaces de pedidos','Order links'),channels,'soft'),
        btn('refresh',t('Actualizar','Refresh'),()=>refresh(),'line'))));
    return;
  }
  const view=()=>actor.practice?explainTest():window.open(publicLink(actor.profile.id),'_blank','noopener,noreferrer');
  const node=ownerDesk({stand:actor.stand,lang,expiresAt:actor.expiresAt,
    onStatus:d=>ownerChange('status',d),onPrice:d=>ownerChange('price',d),onHours:d=>ownerChange('hours',d),
    onEdit:()=>edit(actor.profile,{owner:true}),onRenew:()=>approval(actor.profile,{owner:true}),
    onView:view,practice:actor.practice,onShare:()=>actor.practice?explainTest():viewPublicQR(actor.profile.id),
    onRefresh:()=>refresh(),onAccount:visitAccount,onSales:sales,onChannels:channels});
  page(owner,node);
}
function home(){
  dirty=false;
  if(!actor)return login();
  if(actor.role==='organizer')return organizer();
  owner();
}
async function refresh(){
  try{
    actor=await api('me');alias=actor.login;
    home();
  }catch(e){
    if(e.code==='session'){actor=null;dirty=false;login()}
    throw e;
  }
}
async function start(){
  if(viewKey){const key=viewKey;viewKey=null;await showTest(key);return}
  try{
    actor=await api('me');alias=actor.login;
  }catch(e){
    if(e.code!=='session'){
      page(start,narrow(title(t('Revisa tu conexión','Check your connection')),p(describe(e.code)),btn('retry',t('Intentar de nuevo','Try again'),start,'primary')));
      return;
    }
  }
  if(actor&&(activation||claim)){
    page(start,narrow(title(t('Ya hay una sesión abierta','Already signed in')),
      panel(p(actor.login),p(t('Para entregar el acceso utiliza el teléfono de la persona dueña. No compartas tu sesión.',
        'Use the owner’s own phone for the handoff. Keep your sign-in private.')),
      btn('dashboard',t('Ir a mi panel','Go to my dashboard'),()=>{activation=claim=null;home()},'primary'),
      btn('switch',t('Cerrar sesión y abrir enlace','Sign out and open link'),async()=>{
        await api('logout');actor=null;sessions?.postMessage('changed');
        if(claim)claimStart(claim);else activate(activation);
      },'soft'))),{lock:true});
  }else if(claim)claimStart(claim);
  else if(activation)activate(activation);
  else home();
}
start();
