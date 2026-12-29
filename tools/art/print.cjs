// Shared tools for the five Hola Local illustrations. All geometry is drawn on a 900×600 artboard.
const C = {
  paper:'#FBF7EE', cream:'#FFF1CF', straw:'#FFDEA1', mango:'#FFCB56', gold:'#F6A625',
  tangerine:'#FF812D', flame:'#FE5C32', tomato:'#E44129', brick:'#AA2725', wine:'#712031',
  pink:'#FF7883', guava:'#EF3964', brown:'#562626',
  blue:'#394CCC', cobalt:'#243892', midnight:'#142653', lilac:'#849CFA', sky:'#B4DBF4',
  ink:'#122E2B', deep:'#044A43', teal:'#006355', leaf:'#058459', jade:'#19AB75', lime:'#ACD547',
  mint:'#A4E5C1', pool:'#4CD5CB', aqua:'#18ABA5', foam:'#DDF3E1'
}

let state, counter
function seed(n) { state=n; counter=0 }
function rng(a=0,b=1) { state=(Math.imul(1664525,state)+1013904223)>>>0; return a+(b-a)*state/4294967296 }
const choice=items=>items[Math.floor(rng(0,items.length))]
const rnd=n=>+n.toFixed(2)
const pt=(x,y)=>rnd(x)+' '+rnd(y)
const times=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
function paint(fill,stroke,width=2) { return ' fill="'+fill+'"'+(stroke?' stroke="'+stroke+'" stroke-width="'+width+'"':'') }
function path(d,fill,stroke,width) { return '<path d="'+d+'"'+paint(fill,stroke,width)+'/>' }
const line=(d,c,w)=>path(d,'none',c,w)
function oval(x,y,rx,ry,c,s,w) { return '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"'+paint(c,s,w)+'/>' }
const dot=(x,y,r,c,s,w)=>oval(x,y,r,r,c,s,w)
function box(x,y,w,h,c,r=0,s,sw) { return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'"'+paint(c,s,sw)+'/>' }
const group=(content,attr)=>'<g '+attr+'>'+content+'</g>'
function at(x,y,a,content,s=1,t=s) {
  return group(content,'transform="translate('+pt(x,y)+') rotate('+rnd(a)+') scale('+pt(s,t)+')"')
}
const fade=(opacity,content)=>group(content,'opacity="'+opacity+'"')
function clip(shape,contents) {
  const id='cut'+(++counter)
  return '<defs><clipPath id="'+id+'">'+shape+'</clipPath></defs>'+group(contents,'clip-path="url(#'+id+')"')
}
function art(contents) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000" viewBox="0 0 900 600" stroke-linecap="round" stroke-linejoin="round">'+contents+'</svg>'
}

// Circular halftone dots, clipped to the darker parts of the screen print.
function dots(x,y,w,h,col,step=7,r=1.35) {
  const rows=Math.ceil(h/step), cols=Math.ceil(w/step)
  return times(rows,i=>times(cols,j=>dot(x+step*j+(i%2?step/2:0),y+step*i,r,col)))
}
// The ragged ends of the ink strokes and triangular rays recur across the set.
function spark(x,y,size,color,angle=0) {
  return at(x,y,angle,path('M0-18 Q2 -3 14 0 Q2 2 0 18 Q-1 3 -14 0 Q-2-3 0-18Z',color),size/18)
}
function rays(x,y,angle,color,s=1) {
  return at(x,y,angle,path('M-10 -4 Q-28 -22 -23 -26 Q-19 -30 -6 -8 Z M-1 -11 Q-5 -41 1 -41 Q7 -41 3 -11 Z M9 -6 Q22 -30 26 -26 Q31 -21 12 -3 Z',color),s)
}
function leaf(x,y,a,len,w,color,vein) {
  let f=path('M0 0 C-16 -21 -16 -56 5 -80 Q28 -31 0 0Z',color)
  if(vein) f+=path('M-1 0 Q-4 -36 5 -64 Q0 -44 2 -2Z',vein)
  return at(x,y,a,f,w/25,len/80)
}
function frond(x,y,a,scale,color,light=color) {
  // The palm's centerline runs from (0,0) through (99,-83) to (254,0).
  let f=path('M-4 7 Q91 -91 255 4 Q109 -75 -2 12Z',color)
  for(let i=0;i<15;i++) {
    const u=i/15, k=1-u, px=198*k*u+254*u*u, py=-158*k*u+4
    let dx=12+37*u, dy=(1-u*.8)*(74+12*Math.sin(2.5*u))
    f+=path('M'+pt(px-3,py)+' q'+pt(dx-15,dy*.35)+' '+pt(dx-10,dy)+' Q'+pt(px+dx+5,py+dy*.32)+' '+pt(px+12,py+u*4-2)+'Z',color)
    if(i>1) f+=path('M'+pt(px,py)+' q'+pt(dx*.7,-dy*.6)+' '+pt(dx*1.6,-dy*.52)+' Q'+pt(px+dx*.64,py-dy*.2)+' '+pt(px+9,py+6)+'Z',light)
  }
  return at(x,y,a,f,scale)
}
function sun(x,y,r,c) {
  return dot(x,y,r,c)+times(21,i=>at(x,y,i*(360/21),path('M-3 -'+(r+12)+' l3 -'+(i%2?20:12)+' 3 '+(i%2?20:12)+' Z',c)))
}
function cloud(x,y,s,c) {
  return at(x,y,0,path('M0 0 Q9 -8 31 -8 Q46 -34 76 -22 Q100 -70 146 -37 Q159 -30 164 -17 Q192 -22 198 -7 L240 0Z',c)
    +line('M38 11 H133 M161 10 H204',c,4),s)
}
module.exports={C,seed,rng,choice,rnd,pt,times,path,line,oval,dot,box,group,at,fade,clip,art,dots,spark,rays,leaf,frond,sun,cloud}
