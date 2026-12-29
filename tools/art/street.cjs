const {C,rng,choice,pt,times,path:p,line:l,oval:e,dot,box,at,fade,clip,dots,spark,rays,leaf,frond}=require('./print.cjs')
const {paper,cream,straw,mango,gold,tangerine,flame,tomato,brick,wine,pink,blue,cobalt,midnight,deep,teal,ink,jade,lime,mint,aqua,pool,foam}=C

// A projecting canvas awning. Each panel has a separately colored drop and a scalloped hem.
function canopy(x,y,w,h,count,color,dim,pale=paper,shade=straw) {
  const hw=w/2,step=w/count
  let f=p('M'+pt(-hw,0)+' H'+hw+' v21 h-'+w+'Z',ink)
  for(let i=0;i<count;i++){
    const x0=-hw+i*step,x1=x0+step,c=i%2?pale:color,sh=i%2?shade:dim
    f+=p('M'+pt(x0-.2,0)+' L'+pt(x0*.89-.2,-h)+' L'+pt(x1*.89+.2,-h)+' L'+pt(x1+.2,0)+'Z',c)
    f+=p('M'+pt(x0-.2,-1)+' H'+(x1+.2)+' v10 q'+pt(-step*.04,23)+' '+pt(-step*.51,23)+' Q'+pt(x0,33)+' '+pt(x0-.2,10)+'Z',sh)
    f+=p('M'+pt(x0+.5,1)+' H'+x1+' Q'+pt(x1-1,20)+' '+pt((x0+x1)/2,24)+' Q'+pt(x0+2,22)+' '+pt(x0+.5,1)+'Z',c)
  }
  f+=box(-hw*.89,-h-4,w*.89,7,dim,2)
  return at(x,y,0,f)
}

function planter(x,y,s,c=flame,light=tangerine,dark=brick) {
  let f=e(15,0,74,10,'#003D3D')
  const foliage=[[-21,-65,-58,99,37,teal],[-14,-61,-30,149,38,jade],[8,-65,55,126,39,C.leaf],[0,-70,25,155,45,deep],[16,-64,81,86,33,jade],[-13,-67,-76,68,29,deep],[4,-74,2,128,40,teal]]
  for(const [u,v,a,h,w,color] of foliage) f+=leaf(u,v,a,h,w,color,color===jade?teal:lime)
  f+=leaf(14,-65,47,86,27,lime,teal)+leaf(-6,-67,-29,78,33,C.leaf,lime)
  f+=p('M-51 -79 H53 L39 -5 Q3 6 -39 -5Z',dark)
  f+=p('M-47 -75 H25 L13 -3 Q-21 -1 -39 -6Z',c)
  f+=p('M-39 -60 L-28 -60 -23 -12 -33 -13Z',light)
  f+=box(-56,-82,113,18,c,5)+box(-54,-81,68,11,light,4)
  f+=l('M-46 -62 H48',dark,3)
  f+=l('M-41 -41 L-29 -52 -16 -40 -2 -51 10 -39 21 -51 33 -38 46 -49',straw,4)
  return at(x,y,0,f,s)
}

function palm(x,y,a,s) {
  let f=p('M-22 0 Q-38 -164 35 -359 L54 -356 Q-1 -174 25 0Z',ink)
  f+=p('M-15 -1 Q-29 -165 41 -355 L46 -355 Q-14 -170 4 0Z','#8B422B')
  f+=times(12,i=>{
    const t=i/12
    return at(-14+56*t*t,-16-341*t,12*t,p('M-4 -2 L19 -9 27 -5 3 3Z','#DD722D'),1-.65*t)
  })
  for(const [u,b,k,c] of [[-1,3,.92,deep],[-1,32,.85,teal],[-1,66,.71,deep],[1,-18,.78,teal],[1,7,.91,deep],[1,49,.71,C.leaf],[1,-55,.59,C.leaf],[-1,-45,.81,C.leaf]]) {
    f+=at(42,-349,0,frond(0,0,b,k,c),u,1)
  }
  f+=dot(20,-341,13,deep)+dot(55,-339,15,deep)+dot(41,-331,12,ink)
  return at(x,y,a,f,s)
}

function shutter(x,y,w,h,wall,trim,outer,slats=true) {
  let f=box(-5,-7,w+10,h+10,wall,1)+box(0,0,w,h,outer,2)
  const sw=(w-9)*.5
  for(let i=0;i<2;i++){
    f+=box(3+i*(sw+3),4,sw,h-8,trim)
    if(slats) f+=times(Math.floor(h/11)-1,j=>box(5+i*(sw+3),9+11*j,sw-4,4,outer))
  }
  f+=box(-9,h-3,w+18,10,wall)
  return at(x,y,0,f)
}
function parapet(x,y,w,h,c,dark,light) {
  return box(x,y,w,h,c)+box(x,y+12,w,9,dark)+box(x-4,y,w+8,12,light,2)+box(x,y+h-37,w,37,dark)
}
function seabird(x,y,s,c) {
  return at(x,y,-6,p('M-31 -6 Q-17 -18 1 -2 Q14 -21 35 -11 Q9 -11 2 9 Q-14 -8 -31 -6Z',c),s)
}

module.exports={canopy,planter,palm,shutter,parapet,seabird}
