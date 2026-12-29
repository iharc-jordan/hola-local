const {C,pt,rng,choice,times,path:p,line:l,oval:e,dot,at,fade,clip,dots,box}=require('./print.cjs')
const {paper,cream,foam,gold,straw,mango,teal,deep,leaf,jade,mint,lime,ink}=C

function plate(x,y,a,s,bg,trim,pattern,bowl,shade) {
  let f=e(4,21,353,230,ink)+e(1,12,356,231,trim)+e(0,0,356,231,bg)
  f+=e(0,0,343,219,'none',pattern,4)
  f+=e(0,1,302,187,bowl)
  f+=p('M-299 20 C-326 -95 -151 -195 9 -187 Q169 -184 257 -96 C116 -197 -173 -176 -264 -51 Q-289 -18 -299 20Z',shade)
  f+=e(0,0,307,192,'none',pattern,2)
  for(let i=0;i<60;i++) {
    const u=i*Math.PI/30, cx=325*Math.cos(u), cy=205*Math.sin(u)
    let ang=Math.atan2(205*Math.cos(u),-325*Math.sin(u))*180/Math.PI
    let motif=i%3===0? p('M-11 0 Q-3 -8 0 -10 Q5 -4 11 0 Q7 3 0 9 Q-3 4 -11 0Z',pattern)+dot(0,0,2.5,bg)
      :p('M-9 0 Q0 -10 8 0 Q0 10 -9 0Z',pattern)
    f+=at(cx,cy,ang,motif)
  }
  return at(x,y,a,f,s)
}

function cilantro(x,y,a,s,c=leaf) {
  // A three-lobed bunch of cilantro.
  let f=l('M0 7 Q-2 -2 1 -21 M0 3 L-10 -7 M0 2 L13 -9',c,2.7)
  const leaflet=p('M-1 0 C-14 -2 -14 -10 -9 -10 C-12 -14 -8 -20 -4 -16 Q0 -24 4 -16 C10 -18 12 -13 9 -9 C16 -6 9 -2 -1 0Z',c)
  f+=at(0,-11,5,leaflet)+at(-7,-5,-62,leaflet,.82)+at(8,-5,66,leaflet,.9)
  f+=l('M-1 -10 L0 -21 M-6 -5 L-14 -8 M9 -6 L15 -10',lime,1.6)
  return at(x,y,a,f,s)
}
function limeSlice(x,y,a,s) {
  let f=p('M-62 0 L62 0 C61 44 33 68 1 68 Q-52 66 -62 0Z',deep)
  f+=p('M-62 0 Q-60 54 -1 57 Q51 59 62 0 Z',leaf)
  f+=p('M-60 -1 Q-52 48 1 51 Q48 51 60 -1 Z',foam)
  for(let i=0;i<6;i++) {
    const dx=t=>Math.cos(t)*53,dy=t=>Math.sin(t)*45, a1=Math.PI*i/6+.032, a2=Math.PI*(i+1)/6-.032
    f+=p('M'+pt(dx(a1)*.16,dy(a1)*.15+1)+' L'+pt(dx(a1),dy(a1))+' A53 45 0 0 1 '+pt(dx(a2),dy(a2))+' L'+pt(dx(a2)*.15,dy(a2)*.15+1)+'Z',i%2?lime:'#BBDD65')
    const b=(a1+a2)*.5
    f+=l('M'+pt(dx(b)*.54,dy(b)*.54)+' L'+pt(dx(b)*.79,dy(b)*.79),cream,2.4)
  }
  f+=p('M-45 37 Q-24 61 6 60 Q-23 67 -45 37Z',jade)
  return at(x,y,a,f,s)
}
function sparksOfSalt(x,y,w,h,c,n=26) {
  return times(n,()=>at(rng(x,x+w),rng(y,y+h),rng(-80,80),e(0,0,rng(1,3.9),rng(.85,1.6),c)))
}

function cloth(x,y,a,c1,c2,c3) {
  let f=box(-1000,0,2000,320,c1)
  f+=box(-1000,15,2000,4,c2)+box(-1000,24,2000,2,c2)+box(-1000,35,2000,6,c3)
  f+=times(45,i=>at(i*46-985,67,0,p('M-21 0 L0 -18 21 0 0 17Z',c2)+p('M-12 0 L0 -10 12 0 0 10Z',c1)+dot(0,0,4,c3)))
  f+=box(-1000,93,2000,3,c2)+box(-1000,104,2000,5,c3)+box(-1000,116,2000,2,c2)
  f+=fade(.29,dots(-1000,128,2000,180,c2,10,2))
  return at(x,y,a,f)
}
module.exports={plate,cilantro,limeSlice,sparksOfSalt,cloth}
