const {C,pt,rng,choice,times,path:p,line:l,oval:e,dot,box,at,fade,clip,dots,spark,rays,leaf}=require('./print.cjs')
const {plate,cilantro,limeSlice,sparksOfSalt,cloth}=require('./kitchen.cjs')
const {paper,cream,straw,mango,gold,tangerine,flame,tomato,brick,blue,cobalt,lilac,midnight,deep,teal,ink,jade,lime,mint}=C

// A whole ear of maíz. Its broad leaves frame the tips of the kernels.
function ear(x,y,angle,scale,azul=false) {
  let f=p('M-37 98 Q-59 -55 -36 -125 Q-29 -147 -5 -154 Q26 -159 38 -126 Q56 -61 39 83Z',azul?midnight:'#B9581F')
  f+=p('M-7 -151 Q-24 -158 -7 -174 Q15 -183 -5 -195 Q18 -191 12 -173 Q3 -166 3 -152Z',azul?deep:'#C86821')
  for(let j=0;j<13;j++) {
    const u=j/12, w=(.7+Math.sin(Math.min(1,u*3)*1.57)*.3)*.95
    for(let i=-2;i<3;i++) {
      const tx=i*w*17,ty=-139+17*j+Math.pow(i,2)*.91
      const col=azul?(i===-2?cobalt:choice([blue,'#7774C4','#746599',cobalt,'#826CAB']))
        :(i===2?tangerine:choice([straw,mango,mango,'#FFE372',gold]))
      f+=at(tx,ty+rng(-1.2,1.2),rng(-8,8),p('M-7 -6 Q-4 -10 6 -8 Q9 -5 7 7 Q-3 10 -7 5Z',col)
        +p('M-6 -3 Q-5 -9 3 -6 L-3 -4 -5 0Z',azul?lilac:cream),w,1)
    }
  }
  f+=p('M-2 111 Q-11 -30 52 -86 Q87 -117 70 -170 Q119 -99 82 -29 Q67 3 68 52 L42 114Z',teal)
  f+=p('M11 112 Q18 -23 60 -73 Q85 -102 78 -141 Q97 -99 71 -54 Q47 -18 44 95Z',jade)
  f+=p('M-27 113 Q-81 80 -89 2 Q-91 -41 -111 -53 Q-56 -50 -35 -7 Q0 55 40 73 L32 114Z',C.leaf)
  f+=p('M-89 -35 Q-46 7 -38 36 Q-12 77 10 78 Q-40 80 -89 -35Z',lime)
  f+=p('M-29 120 C40 36 81 -15 110 -6 Q88 -3 74 34 C54 89 28 109 6 120Z',deep)
  f+=l('M-22 116 Q42 48 89 11',jade,3)
  return at(x,y,angle,f,scale)
}

// The petals fold away from a slender green calyx.
function blossom(x,y,a,s) {
  let f=p('M0 52 Q0 18 -15 3 Q-23 -6 -21 -35 Q-21 -56 -49 -80 Q-40 -78 -33 -89 Q-32 -110 -18 -125 Q-1 -86 4 -86 Q7 -115 22 -128 Q28 -106 45 -90 Q53 -80 54 -64 L32 -37 17 -8 Q3 1 5 52Z',tomato)
  f+=p('M-17 8 Q-20 -50 -54 -74 Q-41 -82 -36 -94 Q-18 -87 -3 -45 Q-8 -98 -23 -125 Q5 -109 14 -85 Q20 -52 8 -16 L5 8Z',tangerine)
  f+=p('M-22 5 Q-21 -31 -37 -38 Q-47 -45 -59 -72 Q-31 -72 -11 -53 Q9 -32 1 14Z',flame)
  f+=p('M-1 8 Q-8 -29 9 -52 Q24 -78 21 -127 Q43 -92 32 -73 Q43 -88 53 -88 Q54 -70 69 -65 Q22 -38 13 -2Z',mango)
  f+=p('M5 -13 Q13 -56 42 -69 Q28 -56 8 -8Z M17 -15 Q37 -56 59 -65 Q33 -38 17 -15Z M10 -61 Q25 -83 22 -103 Q34 -85 10 -61Z',flame)
  f+=p('M-8 -12 Q-21 -46 -49 -63 Q-28 -60 -8 -33Z M-10 -57 Q-11 -68 -26 -88 Q-17 -68 -10 -57Z',mango)
  f+=p('M-18 -104 Q6 -73 0 -30 Q-4 -65 -18 -104Z',brick)
  f+=p('M-18 -28 Q-16 -19 -2 -8 L2 -28 Q5 -14 10 -10 L29 -34 Q14 -6 9 9 Q-1 19 -4 49 L-12 45 0 13 Q-21 -8 -18 -28Z',teal)
  f+=l('M-7 32 L3 9 4 -5',jade,3)
  return at(x,y,a,f,s)
}

function quesadilla(x,y,a,s,crema=false) {
  // The flat, curved edge opens onto squash blossoms and long strands of quesillo.
  let f=p('M-244 -76 L234 -79 Q246 40 165 91 Q105 134 4 129 Q-87 137 -179 94 Q-235 57 -244 -76Z',midnight)
  f+=p('M-234 -5 Q-196 60 -139 79 Q-25 121 102 92 Q206 78 232 -9 L217 55 Q138 134 -14 118 Q-110 125 -198 75Z','#635E99')
  f+=p('M-239 -66 Q-206 20 -176 6 L-218 25Z M233 -61 L228 -7 Q219 22 193 27 L176 3Z',gold)
  f+=p('M-225 -15 Q-100 -104 224 -10 Q234 12 208 27 C199 33 192 84 143 70 Q104 91 86 107 Q66 118 9 102 Q-49 116 -103 92 Q-149 101 -176 71 Q-222 57 -225 -15Z',straw)
  f+=p('M-222 -4 Q-197 -85 216 -27 L215 16 Q196 8 178 33 Q156 66 128 59 L106 78 Q88 71 74 94 Q56 108 1 92 Q-33 99 -85 78 Q-139 90 -175 59 Q-214 39 -222 -4Z',cream)
  for(let i=0;i<11;i++){
    let bx=-191+38*i+rng(-7,7),by=77-53*Math.pow(bx/190,2)+rng(-7,9)
    f+=at(bx,by,rng(-40,39),p('M-27 -18 Q-10 -41 0 -28 L15 -35 Q21 -13 34 4 C14 -3 9 24 -30 8Z',choice([C.leaf,teal,deep]))+
      p('M-30 7 Q-10 -27 24 -22 Q-11 1 22 1 Q-7 19 -30 7Z',choice([gold,flame,tangerine]))+
      l('M-20 7 Q-13 1 -4 4',mango,3))
  }
  f+=blossom(-159,15,-131,.67)+blossom(121,26,121,.68)
  f+=l('M-178 39 Q-126 95 -72 61 M-82 58 Q-26 107 45 78 M103 45 Q156 69 195 28',paper,6)
  f+=p('M-196 21 Q-101 87 -42 53 L-52 65 Q-100 95 -163 49Z M4 48 Q39 92 79 61 Q84 58 103 49 Q78 91 39 88 Q9 80 4 48Z',straw)
  const d='M-242 -75 Q-240 -85 -225 -86 L-129 -84 Q-56 -90 -13 -86 C58 -89 105 -85 163 -86 Q224 -88 234 -84 Q252 -80 227 -40 Q206 -5 161 17 C96 60 -15 55 -53 46 Q-129 39 -182 7 Q-235 -20 -242 -75Z'
  f+=at(1,6,0,p(d,midnight))+p(d,'#4A5091')
  f+=clip(p(d,paper),p('M-260 -85 Q-176 23 -9 29 Q177 36 249 -81 L235 58 54 105 -231 77Z','#333C77')
    +fade(.55,dots(-210,20,415,60,midnight,7,1.6))
    +times(25,()=>at(rng(-204,207),rng(-81,36),rng(-28,26),p('M-13 1 Q-8 -5 -3 -3 Q5 -7 13 -2 Q21 4 3 4 L0 7 -8 4Z',choice([midnight,cobalt,'#302D51'])),rng(.47,1.17)))
    +sparksOfSalt(-244,-81,460,155,'#9085BC',125)
    +sparksOfSalt(-244,-81,460,155,midnight,72))
  f+=p('M-237 -82 Q-212 -93 -97 -83 Q-142 -84 -230 -77Z M25 -86 Q132 -87 194 -82 Q122 -86 25 -81Z','#887BB3')
  if(crema){
    f+=l('M-193 -45 Q-130 -78 -148 -51 L-165 -18 Q-165 -10 -149 -18 L-69 -62 Q-46 -73 -58 -53 L-90 3 Q-93 14 -77 4 L13 -61 Q30 -68 22 -50 L-6 17 Q-11 32 9 22 L98 -58 Q118 -72 103 -44 L80 3 Q77 16 93 5 Q154 -43 197 -56',paper,7)
    f+=cilantro(6,-8,-68,1.31,C.leaf)+cilantro(-33,-10,-121,.94,jade)
    f+=cilantro(23,-24,34,.81,C.leaf)+cilantro(32,-7,129,.72,teal)
    f+=l('M-27 -3 Q-13 18 22 -19 M-33 -12 Q-5 9 18 -31','#F99CA8',4)
  } else {
    f+=cilantro(-4,-17,52,1.27,jade)+cilantro(6,-12,137,1.12,teal)
    f+=cilantro(-14,-25,-80,1.13,C.leaf)
    f+=l('M-17 -40 Q-10 -7 28 -3 M-10 -39 Q-3 -17 18 -12','#FCADB2',3.9)
  }
  return at(x,y,a,f,s)
}

module.exports=()=>{
  let f=box(0,0,900,600,mango)
  f+=p('M0 41 Q110 71 264 6 L296 0 H0Z M900 195 Q761 348 650 600 H900Z',gold)
  f+=cloth(92,369,19,tomato,straw,brick)
  f+=ear(694,221,28,1.01,true)+ear(579,208,-39,1.05)
  f+=plate(410,326,5,.93,teal,deep,mint,'#078977',deep)
  f+=leaf(233,261,-56,179,72,deep,jade)+leaf(216,231,-11,182,60,C.leaf,lime)
  f+=blossom(194,220,-34,1.23)
  f+=quesadilla(372,225,2,.875)
  f+=quesadilla(428,371,-5,1.025,true)
  f+=leaf(625,461,31,129,62,lime,teal)+leaf(638,473,64,148,65,C.leaf,lime)
  f+=blossom(631,478,59,1.17)+blossom(599,495,109,.85)
  f+=limeSlice(205,412,40,.8)+cilantro(211,447,-55,1.17,jade)
  f+=spark(370,76,20,cream)+spark(402,91,9,flame)+spark(803,388,16,cream,-11)+spark(834,454,8,cream)
  f+=rays(85,235,-89,cream,1.31)+rays(756,339,79,teal,1.18)
  return f
}
