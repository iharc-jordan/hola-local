const {C,rng,choice,times,path:p,line:l,oval:e,dot,box,at,fade,clip,dots,spark,rays,leaf,frond}=require('./print.cjs')
const {plate,cilantro,limeSlice,sparksOfSalt,cloth}=require('./kitchen.cjs')
const {paper,cream,straw,mango,gold,tangerine,flame,tomato,brick,wine,brown,pink,guava,blue,cobalt,deep,teal,ink,jade,lime,mint}=C

function pineapple(x,y,a,s) {
  return at(x,y,a,p('M-18 10 L-1 -20 7 -16 23 12 Q4 22 -16 18Z',gold)
    +p('M-19 10 L-1 -20 17 5 Q5 13 -19 10Z','#FFE649')
    +p('M-12 4 L-1 -17 -7 4Z',cream)
    +l('M-10 14 L-5 15 M6 13 l5 -2',tangerine,2.1),s)
}

function radish(x,y,a,s) {
  let f=e(3,5,34,30,brick)+e(0,0,34,31,guava)
  f+=e(-1,0,28,26,paper)+p('M-27 -1 Q-17 -39 17 -19 Q-14 -32 -27 5Z',pink)
  f+=p('M25 0 Q23 18 12 21 Q21 13 25 0Z',pink)
  f+=l('M-4 -13 L-10 -19 M11 5 L18 13 M-6 7 L-15 16', '#FBD8CB',2)
  return at(x,y,a,f,s)
}

function pork(x,y,a,s){
  const col=choice([tomato,'#CE3826','#E83F19',brick])
  const fat=choice([flame,'#F67C39',tangerine])
  let f=p('M-23 -6 Q-17 -19 -9 -17 L4 -14 Q15 -16 22 -8 L25 8 Q23 14 13 16 L-7 18 -19 7Z',brown)
  f+=p('M-24 -6 Q-19 -19 -9 -17 L4 -14 Q15 -16 22 -8 L18 7 Q12 14 -7 12 L-19 7Z',col)
  f+=p('M-23 -6 Q-15 -21 -6 -15 L3 -13 15 -14 22 -8 14 -7 2 -9 -9 -8Z',fat)
  f+=p('M-18 3 L-8 1 -3 7 -11 5Z M8 3 L15 -1 13 4Z',choice([brown,brick]))
  return at(x,y,a,f,s)
}

function taco(x,y,angle,s) {
  const shell='M-17 -152 C-53 -148 -86 -104 -94 -49 Q-108 22 -88 76 C-69 138 -39 166 -1 168 C49 169 97 103 101 28 C108 -52 76 -142 20 -151 Q0 -160 -17 -152Z'
  let f=at(4,11,0,p(shell,'#903427'),1.02,.98)+p(shell,gold)
  f+=p('M-23 -151 Q-63 -144 -87 -78 Q-105 -24 -96 26 Q-87 89 -63 111 Q-76 62 -53 0 Q-43 -90 28 -141 Q7 -163 -23 -151Z',straw)
  f+=clip(p(shell,'white'),sparksOfSalt(-103,-151,140,265,'#C88329',72))
  f+=p('M-3 -133 Q-66 -117 -77 -40 Q-86 14 -72 62 Q-47 135 -5 144 Q59 145 76 35 Q79 -69 18 -122Z',brown)
  // Stagger the sliced adobo pork. The irregular border reads clearly at small sizes.
  for(let row=0;row<9;row++){
    const fy=-114+row*28, fw=1.13-Math.pow(fy/150,2)*.72
    for(let j=0;j<4;j++) {
      const fx=(j-1.8)*33*fw
      f+=pork(fx+rng(-9,9),fy+rng(-10,10),rng(-85,87),rng(.73,1.19))
    }
  }
  for(let i=0;i<20;i++){
    const yy=rng(-122,124)
    f+=at((1-Math.pow(yy/160,2))*rng(-57,38),yy,rng(-60,67),p('M-9 -4 L7 -6 8 5 -6 7Z',choice([cream,straw,paper])),rng(.58,1.14))
  }
  for(let i=0;i<6;i++){
    const yy=-109+i*42+rng(-11,11)
    f+=cilantro(i%2?rng(-8,19):rng(-51,-23),yy,rng(-190,180),rng(.64,1.36),choice([teal,C.leaf,jade]))
    f+=at(rng(-34,27),yy,rng(-130,135),p('M-8 -3 L4 -6 8 1 1 6 -8 2Z',C.leaf),rng(.49,1.35))
  }
  f+=pineapple(rng(-28,8),rng(-97,-58),rng(-95,73),1.06)+pineapple(rng(-48,-11),rng(-14,24),rng(-62,60),1.14)+pineapple(rng(-28,16),rng(52,109),rng(-180,5),.86)
  f+=at(rng(-28,18),rng(-85,71),rng(-160,175),l('M-31 12 Q-27 -20 18 -11 M-24 13 Q-19 -9 7 -6',paper,4))
  f+=at(rng(-36,-9),rng(38,77),rng(-10,74),l('M-25 -8 Q-9 9 11 -6 M-25 -14 Q-14 -3 0 -9',pink,3))
  // Thin, turned-up front of a griddled tortilla.
  const edge='M-9 -153 C29 -166 65 -124 85 -83 Q111 -31 101 37 Q86 141 13 165 C5 167 -5 167 -18 160 Q10 138 18 104 C33 64 28 29 38 -13 Q42 -38 33 -64 Q16 -124 -9 -153Z'
  f+=at(-2,4,0,p(edge,'#993D21'))
  f+=p(edge,mango)
  f+=clip(p(edge,paper),p('M93 -108 Q64 -74 83 -4 C88 23 63 87 40 106 Q13 139 -18 159 L26 179 107 124 125 -79Z',gold)
    +fade(.53,dots(61,29,50,86,'#DA7425',6,1.4))
    +times(16,()=>at(rng(18,91),rng(-129,121),rng(-89,35),e(0,0,rng(3.1,9),rng(1.2,3.1),'#C47026')))
    +sparksOfSalt(21,-140,88,280,'#DB8225',35))
  f+=p('M-9 -153 C12 -144 31 -95 39 -56 Q48 -32 39 3 C33 52 32 130 -18 160 C8 126 19 98 22 46 Q22 -6 30 -32 Q32 -90 -9 -153Z',cream)
  return at(x,y,angle,f,s)
}

module.exports=()=>{
  let f=box(0,0,900,600,flame)
  f+=pathSunburst()
  f+=cloth(550,570,-19,brick,straw,tomato)
  f+=at(140,80,0,frond(-180,-100,6,1.46,tomato)+frond(-175,-128,62,1.5,tomato))
  f+=plate(448,293,-8,1,paper,cobalt,blue,'#F8E7C0','#E6B04F')
  let b=e(0,16,260,143,'#F2CA76')+fade(.6,clip(e(0,16,260,143,paper),dots(-270,-125,530,300,'#DA8228',8,1.6)))
  b+=taco(-165,4,-26,.88)+taco(-5,0,-16,1.025)+taco(158,1,-4,.955)
  b+=limeSlice(-202,-117,32,.94)+limeSlice(-261,-72,64,.78)
  b+=radish(203,115,-17,.91)+radish(243,87,6,1.06)+radish(256,45,-25,.88)
  b+=cilantro(217,73,-80,1.05,teal)+cilantro(235,134,127,.98,jade)
  b+=cilantro(-253,55,-51,.88)+cilantro(-87,153,74,.82)
  f+=at(448,293,-8,b)
  f+=rays(190,135,-44,cream,1.35)+rays(777,417,114,mango,1.37)
  f+=spark(804,109,17,mango,-12)+spark(821,84,7,paper)+spark(110,463,15,paper,18)
  f+=cilantro(720,511,57,1.11,deep)+radish(121,545,-8,.78)
  return f
}

function pathSunburst(){
  return fade(.8,p('M500 0 L777 0 552 187Z M878 0 L900 0 900 98 648 182Z M900 176 L900 311 690 271Z M0 363 L304 331 0 481Z M0 520 L324 377 88 600 0 600Z M160 600 L350 415 320 600Z',tomato))
}
