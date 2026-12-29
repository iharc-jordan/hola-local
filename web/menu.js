(function(){

'use strict';
const $=id=>document.getElementById(id);
const W=1080,H=1350,inset=65,available=W-2*inset;
const ink='#122e2b',green='#006355',paper='#fffaf0',mango='#ffcb56',orange='#fe5c32';
const metrics=document.createElement('canvas').getContext('2d');
const usableImages=new WeakMap();
const money=value=>'$'+String(value).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const priceOK=value=>/^[1-9]\d{0,5}$/.test(value);
const display=(size,bold=false)=>`${bold?800:600} ${size}px Fraunces, Georgia, serif`;
const sans=(size,bold=false)=>`${bold?700:500} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
const widths=new Map();
function measure(s,font){
  const key=font+'|'+s;
  if(!widths.has(key)){metrics.font=font;widths.set(key,metrics.measureText(s).width)}
  return widths.get(key);
}
const clean=s=>s.replace(/[\u0000-\u001f\u007f\u200b\u2028-\u202e\u2066-\u2069]/gu,'').trim().replace(/\s+/gu,' ');
const splitGlyphs=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;

// Measure actual glyphs so accented, long and unspaced names wrap inside the poster.
function wrap(text,font,width){
  if(!text)return [];
  let line='',lines=[];
  for(const word of text.split(' ')){
    const next=line?`${line} ${word}`:word;
    if(measure(next,font)<=width){line=next;continue}
    if(line)lines.push(line);
    line='';
    if(measure(word,font)<=width){line=word;continue}
    const parts=splitGlyphs?Array.from(splitGlyphs.segment(word),x=>x.segment):Array.from(word);
    for(const part of parts){
      if(line&&measure(line+part,font)>width){lines.push(line);line=''}
      line+=part;
    }
  }
  if(line)lines.push(line);
  return lines;
}
function plan(data,scale){
  const n=data.items.length;
  const unit=num=>Math.round(num*scale);
  const titleSize=unit(n<=4?90:78),titleFont=display(titleSize,true);
  const title=wrap(clean(data.name)||t('unnamed'),titleFont,available);
  const big=unit(n===1?70:n<=3?55:n<=6?46:39);
  const small=Math.max(24,unit(n===1?42:n<=3?35:n<=6?32:30));
  const bodyFont=sans(big,true),detailFont=sans(small);
  const rows=data.items.map(item=>{
    const price=priceOK(item.price)?money(item.price):'';
    const width=available-measure(price,bodyFont)-28;
    const names=wrap(clean(item.name)||t('unnamedItem'),bodyFont,width);
    const detail=wrap([clean(item.english),clean(item.portion)].filter(Boolean).join('  ·  '),detailFont,available);
    const nameStep=Math.ceil(1.2*big),detailStep=Math.ceil((n>=7?1.17:1.28)*small);
    const height=names.length*nameStep+detail.length*detailStep+(detail.length?3:0);
    return {names,detail,nameStep,detailStep,height,price,width};
  });
  const footerSize=Math.max(25,unit(n<=4?34:31)),footerFont=sans(footerSize,true);
  const extra=[clean(data.hours),clean(data.landmark),data.payments.map(key=>t(key)).join('   ·   ')].filter(Boolean);
  const footer=extra.flatMap(text=>wrap(text,footerFont,available));
  const footerStep=Math.ceil(1.35*footerSize);
  const footerHeight=footer.length?footer.length*footerStep+52:28;
  const titleStep=Math.ceil(1.16*titleSize);
  const minPadding=Math.max(7,unit(n<=3?26:n<=6?11:9));
  const remaining=H-footerHeight-title.length*titleStep-(n>=7?127:144)-rows.reduce((sum,r)=>sum+r.height,0);
  const top=Math.min(n===1?694:560,remaining-2*n*minPadding);
  const pad=Math.floor((remaining-top)/n/2);
  return {title,titleFont,titleStep,bodyFont,detailFont,footerFont,footer,footerStep,footerHeight,rows,top,pad};
}
function layout(data){
  for(let pages=1;pages<=data.items.length;pages++){
    const groups=Array.from({length:pages},(_,i)=>({
      ...data,items:data.items.slice(Math.floor(i*data.items.length/pages),Math.floor((i+1)*data.items.length/pages))
    }));
    for(const scale of [1,.94,.88,.82,.76,.70]){
      const result=groups.map(group=>plan(group,scale));
      if(result.every(page=>page.top>=165))return result;
    }
  }
  // Unusually wide fallback fonts still get one page per item.
  return data.items.map(item=>plan({...data,items:[item]},.55));
}
function readable(image){
  if(!image?.complete||!image.naturalWidth)return false;
  if(usableImages.has(image))return usableImages.get(image);
  // File URLs can taint a canvas. Keep download usable with a striped awning there.
  const check=document.createElement('canvas');
  check.width=check.height=1;
  try{
    const ctx=check.getContext('2d');
    ctx.drawImage(image,0,0,1,1);
    ctx.getImageData(0,0,1,1);
    usableImages.set(image,true);
  }catch{usableImages.set(image,false)}
  return usableImages.get(image);
}
function paint(canvas,page,index,total,image){
  const ctx=canvas.getContext('2d');
  const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
  const circle=(x,y,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()};
  function line(text,font,color,x,y,width,align='center'){
    ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.font=font;
    ctx.fillText(text,x,y,width);
  }
  const {top,footerHeight}=page;
  rect(0,0,W,H,paper);
  if(readable(image)){
    const ih=image.naturalHeight,iw=image.naturalWidth;
    const ratio=Math.max(W/iw,top/ih);
    const h=ih*ratio;
    ctx.save();ctx.beginPath();ctx.rect(0,0,W,top);ctx.clip();
    ctx.drawImage(image,(W-iw*ratio)/2,(top-h)*.53,iw*ratio,h);
    ctx.restore();
  }else{
    for(let x=0;x<W;x+=90)rect(x,0,90,top,x%180?mango:orange);
  }
  for(let x=0;x<=W;x+=60)circle(x,top,30,paper);
  let y=top+12;
  for(const name of page.title){
    line(name,page.titleFont,ink,W/2,y+page.titleStep/2,available);
    y+=page.titleStep;
  }
  y+=44;
  line('MENÚ  /  MENU',sans(29,true),green,inset,y,420,'left');
  line('MXN',sans(29,true),green,W-inset,y,140,'right');
  if(total>1)line(`${index+1} / ${total}`,sans(28,true),green,W/2,y,160);
  rect(inset,y+31,available,5,orange);
  y+=43;
  page.rows.forEach(({names,detail,nameStep,detailStep,width,price},i)=>{
    y+=page.pad;
    line(price,page.bodyFont,green,W-inset,y+nameStep/2,available-width-26,'right');
    for(const text of names){
      line(text,page.bodyFont,ink,inset,y+nameStep/2,width,'left');
      y+=nameStep;
    }
    if(detail.length)y+=3;
    for(const text of detail){
      line(text,page.detailFont,'#425d57',inset,y+detailStep/2,available,'left');
      y+=detailStep;
    }
    y+=page.pad;
    if(i+1<page.rows.length)for(let x=inset;x<W-inset;x+=15)circle(x,y,2.1,'#adc4b6');
  });
  y=H-footerHeight;
  rect(0,y,W,footerHeight,green);
  rect(0,y,W,8,mango);
  y+=29;
  for(const text of page.footer){
    line(text,page.footerFont,paper,W/2,y+page.footerStep/2,available);
    y+=page.footerStep;
  }
}


const words={
  free:['Herramienta gratis · Sin cuenta','Free tool · No account needed'],
  manage:['Gestionar mi negocio ↗','Manage my business ↗'],
  make:['Crea tu','Make your'],menu:['menú','menu'],
  lead:['Una imagen para WhatsApp, Instagram o tu mostrador. No se publica aquí.','An image for WhatsApp, Instagram or your counter. Nothing is posted here.'],
  jump:['Ver mi menú ↓','See my menu ↓'],edit:['Editar ↑','Edit ↑'],
  business:['Tu negocio','Your business'],name:['Nombre del negocio','Business name'],
  nameHint:['Como aparece en tu letrero','As it appears on your sign'],
  design:['Elige una portada','Choose a cover'],
  stand:['Puesto','Stand'],tacos:['Tacos','Tacos'],corn:['Maíz','Corn'],ice:['Paletas','Ice pops'],wash:['Lavado','Laundry'],
  products:['Productos o servicios','Products or services'],
  item:['Producto','Item'],english:['En inglés (opcional)','English (optional)'],price:['Precio MXN','Price in MXN'],
  portion:['Porción o unidad','Portion or unit'],
  itemHint:['Ej. Agua de jamaica','e.g. Agua de jamaica'],enHint:['Hibiscus tea','Hibiscus tea'],portionHint:['Ej. 500 ml','e.g. 500 ml'],
  add:['+ Agregar producto','+ Add an item'],remove:['Quitar producto','Remove item'],
  more:['Horario, lugar y pagos','Hours, location & payment'],optional:['Opcional','Optional'],
  hours:['Horario','Hours'],hoursHint:['Ej. Lun–Sáb · 8–15 h','e.g. Mon–Sat · 8am–3pm'],
  landmark:['Referencia pública','Public landmark'],landmarkHint:['Ej. Frente al parque','e.g. Across from the park'],
  payments:['Acepto','I accept'],cash:['Efectivo','Cash'],card:['Tarjeta','Card'],transfer:['Transferencia','Transfer'],
  save:['Guardar para editar','Save for editing'],open:['Abrir archivo','Open file'],clear:['Borrar','Clear'],
  privacy:['Crear un menú no te inscribe en el directorio. Nada se guarda automáticamente. Descarga el archivo antes de salir para editarlo después.','Creating a menu doesn’t list you in the directory. There’s no autosave. Download the file before you leave to edit it later.'],
  preview:['Vista previa','Preview'],png:['Descargar PNG','Download PNG'],print:['Imprimir','Print'],
  unnamed:['Tu negocio','Your business'],unnamedItem:['Tu producto','Your item'],
  prev:['Página anterior','Previous page'],next:['Página siguiente','Next page'],
  incomplete:['Escribe el nombre del negocio, los productos y sus precios en pesos enteros.','Enter your business name, items and prices in whole pesos.'],
  missing:['Escribe el nombre de tu negocio.','Enter your business name.'],
  priceError:['Usa pesos enteros del 1 al 999999.','Use whole pesos from 1 to 999999.'],
  itemError:['Falta el nombre.','Enter the item name.'],
  confirm:['¿Reemplazar este menú? Los cambios sin guardar se perderán.','Replace this menu? Unsaved changes will be lost.'],
  deleteOne:['¿Quitar este producto?','Remove this item?'],
  deleteAll:['¿Borrar este menú y empezar de nuevo?','Clear this menu and start over?'],
  invalid:['Abre un archivo JSON guardado aquí con «Guardar para editar».','Open a JSON file created here with “Save for editing”.'],
  restored:['Listo. Ya puedes editar tu menú.','Your menu is ready to edit.'],
  saved:['Busca el archivo .json en tus descargas. Ábrelo aquí para editar tu menú.','Look for the .json file in Downloads. Open it here to edit your menu.'],
  tip:['Si no se descarga, mantén presionada la imagen para guardarla.','If the download doesn’t start, press and hold the image to save it.'],
  multiple:['Descarga cada página por separado o imprime todas.','Download one page at a time or print them all.'],
  fail:['No se pudo guardar. Prueba en otro navegador.','Unable to save. Try another browser.']
};
let lang=new URLSearchParams(location.search).get('lang')==='en'?'en':'es';
const t=key=>words[key][lang==='es'?0:1];
const arts=['stand','tacos','corn','ice','wash'];
const methods=['cash','card','transfer'];
const blank=()=>({name:'',english:'',portion:'',price:''});
const initial=()=>({name:'',art:'stand',hours:'',landmark:'',payments:[],items:[blank()]});
let data=initial(),dirty=false,current=0,shownErrors=false,panels=[],scheduled=false;
const slug=s=>('local-'+s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-')).slice(0,46).replace(/-+$/,'');
const bilingual=(es='',en='')=>({es,en});
function draft(model){
  const {name,art,hours,landmark,payments,items}=model;
  // An unapproved worksheet can be opened in the private intake tool later.
  return {format:'hola-local-draft-1',profile:{
    id:slug(name),name,kind:art==='ice'?'treat':art==='wash'?'laundry':'food',art,
    tagline:bilingual(),landmark:bilingual(landmark),hours:bilingual(hours),
    payments,mapsUrl:'',whatsapp:'',
    items:items.map((item,i)=>({
      id:`item-${i+1}`,name:bilingual(item.name,item.english),detail:bilingual(item.portion),price:item.price,meal:false
    }))
  }};
}
function decode(raw){
  const fail=()=>{throw new Error('Invalid menu')};
  const text=(s,limit)=>{
    if(typeof s!=='string'||s.length>limit||/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(s))fail();
    return s;
  };
  const p=raw.profile;
  if(raw.format!=='hola-local-draft-1'||!arts.includes(p.art)||
     !Array.isArray(p.payments)||p.payments.length>3||p.payments.some(v=>!methods.includes(v))||
     new Set(p.payments).size!==p.payments.length||!Array.isArray(p.items)||!p.items.length||p.items.length>10)fail();
  const next={name:text(p.name,52),hours:text(p.hours.es,60),landmark:text(p.landmark.es,60),art:p.art,
    payments:[...p.payments],items:p.items.map(row=>({
      name:text(row.name.es,48),english:text(row.name.en,48),portion:text(row.detail.es,28),price:text(row.price,6)
    }))};
  // Only accept this tool’s own subset. Never carry contact fields or unknown keys into a new file.
  function matches(value,expected){
    if(expected===null||typeof expected!=='object')return value===expected;
    if(!value||typeof value!=='object'||Array.isArray(value)!==Array.isArray(expected))return false;
    return Object.keys(value).length===Object.keys(expected).length&&
      Object.keys(expected).every(k=>Object.hasOwn(value,k)&&matches(value[k],expected[k]));
  }
  if(!matches(raw,draft(next))||next.items.some(row=>row.price&&!priceOK(row.price)))fail();
  return next;
}


function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function report(key,error=false){
  $('report').textContent=key?t(key):'';
  $('report').classList.toggle('error',error);
}
function errorState(){
  if(!clean(data.name))return {msg:t('missing'),field:$('name')};
  for(const [i,item] of data.items.entries()){
    const key=!clean(item.name)?'name':!priceOK(item.price)?'price':'';
    if(key)return {msg:`${t('item')} ${i+1} · ${t(key==='price'?'priceError':'itemError')}`,field:$(`${key}-${i}`),panel:panels[i]};
  }
}
function validate(){
  const error=errorState();
  document.body.classList.toggle('ready',!error);
  const old=$('editor').querySelector('[aria-invalid=true]');
  if(old)old.removeAttribute('aria-invalid');
  if(error&&shownErrors)error.field.setAttribute('aria-invalid','true');
  $('notice').textContent=error?(shownErrors?error.msg:t('incomplete')):pageCount()>1?t('multiple'):'';
  $('notice').classList.toggle('error',!!error&&shownErrors);
  return error;
}
function ensureReady(){
  shownErrors=true;
  const error=validate();
  if(!error)return true;
  showError(error);
  return false;
}
function showError(error){
  if(error.panel)error.panel.open=true;
  error.field.focus();
  error.field.setCustomValidity(error.msg);
  error.field.reportValidity();
  error.field.setCustomValidity('');
}
const pageCount=()=>$('pages').querySelectorAll('canvas').length;
function setPage(i){
  const count=pageCount();
  current=Math.max(0,Math.min(i,count-1));
  $('pages').querySelector('img')?.remove();
  $('pages').querySelectorAll('canvas').forEach((canvas,n)=>{canvas.className=n===current?'':'other'});
  $('tip').hidden=true;
  $('pager').hidden=count<=1;
  $('page').textContent=`${current+1} / ${count}`;
  $('prev').disabled=current===0;
  $('next').disabled=current===count-1;
  $('png').textContent=t('png')+(count>1?` · ${current+1}/${count}`:'');
}
function render(){
  scheduled=false;
  const pages=layout(data);
  widths.clear();
  const image=$('art').querySelector(`[data-art="${data.art}"] img`);
  const canvases=Array.from($('pages').querySelectorAll('canvas'));
  while(canvases.length>pages.length)canvases.pop().remove();
  pages.forEach((page,i)=>{
    let canvas=canvases[i];
    if(!canvas){
      canvas=node('canvas');
      canvas.width=W;canvas.height=H;
      canvas.setAttribute('aria-hidden','true');
      $('pages').append(canvas);
    }
    paint(canvas,page,i,pages.length,image);
  });
  $('description').textContent=[data.name,...data.items.map(row=>[row.name,row.english,row.portion,row.price+' MXN'].join(' ')),
    data.hours,data.landmark,...data.payments.map(t)].filter(Boolean).join(' · ');
  setPage(current);
  validate();
}
function queue(){
  if(!scheduled){
    scheduled=true;
    requestAnimationFrame(()=>{if(scheduled)render()});
  }
}
function changed(){
  dirty=true;
  report('');
  queue();
}
function selectArt(){
  $('art').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.art===data.art)));
  $('payments').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(data.payments.includes(b.dataset.payment))));
}
const cleanInput=s=>s.replace(/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069\uD800-\uDFFF]/gu,'');
function buildProducts(openRows=[0]){
  panels=[];
  $('products').replaceChildren();
  data.items.forEach((item,i)=>{
    const details=node('details',undefined,'item');
    panels.push(details);
    details.open=openRows.includes(i);
    const summary=node('summary'),label=node('strong'),amount=node('b');
    summary.append(node('span',String(i+1)),label,amount);
    function update(){
      label.textContent=clean(item.name)||`${t('item')} ${i+1}`;
      amount.textContent=priceOK(item.price)?money(item.price):'';
    }
    update();
    details.append(summary);
    const grid=node('div',undefined,'product-fields');
    for(const [key,caption,limit,hint] of [['name','item',48,'itemHint'],['price','price',32],['english','english',48,'enHint'],['portion','portion',28,'portionHint']]){
      const field=node('label'),input=node('input');
      input.type='text';input.id=`${key}-${i}`;
      input.maxLength=limit;input.autocomplete='off';input.value=item[key];
      input.required=key==='price'||key==='name';
      if(key==='price'){
        input.inputMode='numeric';input.placeholder='35';
        input.pattern='[1-9][0-9]{0,5}';
        input.title=t('priceError');
      }else input.placeholder=t(hint);
      if(key==='english')input.lang='en';
      input.oninput=()=>{
        item[key]=cleanInput(input.value);
        update();
        changed();
      };
      field.append(node('span',t(caption)),input);
      grid.append(field);
    }
    details.append(grid);
    const tools=node('div',undefined,'bar');
    if(data.items.length>1){
      const remove=node('button',t('remove'),'text delete');
      remove.setAttribute('aria-label',`${t('remove')} ${i+1}`);
      remove.onclick=()=>{
        if(Object.values(item).some(Boolean)&&!window.confirm(t('deleteOne')))return;
        data.items.splice(i,1);
        const at=Math.min(i,data.items.length-1);
        buildProducts([at]);
        panels[at].querySelector('summary').focus();
        changed();
      };
      tools.append(remove);
    }
    details.append(tools);
    $('products').append(details);
  });
  $('count').textContent=`${data.items.length} / 10`;
  $('add').hidden=data.items.length>=10;
}
function translate(){
  document.documentElement.lang=lang;
  document.title=`${t('make')} ${t('menu')} · Hola Local`;
  $('home').href=`./?lang=${lang}`;
  $('manage').href=`/manage.html?lang=${lang}`;
  $('languages').setAttribute('aria-label',lang==='es'?'Idioma':'Language');
  document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===lang)));
  document.querySelectorAll('[data-t]').forEach(el=>{el.textContent=t(el.dataset.t)});
  for(const key of ['name','hours','landmark'])$(key).placeholder=t(`${key}Hint`);
  for(const key of ['prev','next'])$(key).setAttribute('aria-label',t(key));
  report('');
}
function reset(next){
  data=next;
  shownErrors=false;current=0;dirty=false;
  for(const key of ['name','hours','landmark'])$(key).value=data[key];
  $('extras').open=!!(data.hours||data.landmark||data.payments.length);
  report('');
  buildProducts();
  selectArt();
  render();
}
function download(url,name){
  const a=node('a');
  a.href=url;a.download=name;a.hidden=true;
  document.body.append(a);
  a.click();
  a.remove();
}
function exportImage(){
  render();
  if(!ensureReady())return;
  const canvas=$('pages').querySelectorAll('canvas')[current];
  try{
    const url=canvas.toDataURL('image/png');
    if(!url.startsWith('data:image/png'))throw new Error('PNG');
    const img=node('img');
    img.alt=data.name;
    img.src=url;
    canvas.classList.add('replaced');
    $('pages').append(img);
    $('tip').hidden=false;
    download(url,`menu-${slug(data.name)}${pageCount()>1?'-'+(current+1):''}.png`);
  }catch{
    $('notice').textContent=t('fail');
  }
}
function exportFile(){
  // Allow incomplete drafts, but never truncate an overlong or malformed price.
  const i=data.items.findIndex(row=>row.price&&!priceOK(row.price));
  if(i>=0){
    showError({field:$('price-'+i),panel:panels[i],msg:t('priceError')});
    return;
  }
  try{
    const json=JSON.stringify(draft(data),null,2).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]))+'\n';
    const url='data:application/json;charset=utf-8,'+encodeURIComponent(json);
    download(url,`menu-${slug(data.name)}.json`);
    dirty=false;
    report('saved');
  }catch{report('fail',true)}
}
async function importFile(){
  const file=$('file').files[0];
  if(!file)return;
  $('file').value='';
  try{
    if(file.size>65536)throw new Error('Size');
    const next=decode(JSON.parse(await file.text()));
    if(dirty&&!window.confirm(t('confirm')))return;
    reset(next);
    report('restored');
    $('name').focus();
  }catch{
    report('invalid',true);
    $('report').scrollIntoView({block:'nearest'});
  }
}
for(const key of ['name','hours','landmark']){
  $(key).oninput=()=>{data[key]=cleanInput($(key).value);changed()};
}
document.querySelectorAll('[data-lang]').forEach(button=>{
  button.onclick=()=>{
    if(lang===button.dataset.lang)return;
    lang=button.dataset.lang;
    const opened=panels.map((panel,i)=>panel.open?i:-1);
    translate();
    buildProducts(opened);
    render();
  };
});
$('art').querySelectorAll('button').forEach(button=>{
  const art=button.dataset.art;
  button.querySelector('img').addEventListener('load',()=>{if(art===data.art)queue()});
  button.onclick=()=>{data.art=art;selectArt();changed()};
});
$('payments').querySelectorAll('button').forEach(button=>{
  const key=button.dataset.payment;
  button.onclick=()=>{
    data.payments=data.payments.includes(key)?data.payments.filter(v=>v!==key):[...data.payments,key];
    selectArt();changed();
  };
});
$('add').onclick=()=>{
  const i=data.items.length;
  if(i>=10)return;
  data.items.push(blank());buildProducts([i]);changed();
  $(`name-${i}`).focus();
};
$('prev').onclick=()=>setPage(current-1);
$('next').onclick=()=>setPage(current+1);
$('jump').onclick=()=>$('preview').scrollIntoView({block:'start'});
$('edit').onclick=()=>$('editor').scrollIntoView({block:'start'});
$('png').onclick=exportImage;
$('print').onclick=()=>{render();if(ensureReady())window.print()};
$('save').onclick=exportFile;
$('open').onclick=()=>$('file').click();
$('file').onchange=importFile;
$('clear').onclick=()=>{if(window.confirm(t('deleteAll'))){reset(initial());$('name').focus()}};
window.addEventListener('beforeprint',render);
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true}});
translate();
reset(data);
document.fonts?.ready.then(queue);

})();
