const {C,rng,choice,pt,times,path:p,line:l,oval:e,dot,box,at,fade,clip,dots,spark,rays,leaf,frond,cloud}=require('./print.cjs')
const {canopy,planter,parapet,shutter,seabird,palm}=require('./street.cjs')
const {paper,cream,straw,mango,gold,tangerine,flame,tomato,brick,wine,pink,blue,cobalt,midnight,deep,teal,ink,jade,lime,mint,aqua,pool,foam,sky,lilac}=C

function wheel(x,y,r) {
  let f=dot(0,0,62,midnight)+dot(-3,-3,61,ink)+dot(-3,-3,49,cream)+dot(-3,-3,43,deep)
  f+=times(14,i=>at(-3,-3,360*i/14,box(-1.6,-44,3.2,44,mint)))
  f+=dot(-3,-3,16,teal)+dot(-3,-3,12,mango)+dot(-3,-3,7,ink)
  f+=l('M-55 -30 Q-36 -65 -1 -60',teal,4)
  return at(x,y,0,f,r/62)
}
function tile(x,y,s) {
  let f=times(8,i=>at(0,0,45*i,p('M0 -8 Q-11 -9 -9 -22 Q-4 -31 0 -37 Q6 -28 9 -22 Q10 -10 0 -8Z',i%2?paper:straw)
    +p('M-2 -7 L0 -25 3 -8Z',teal)))
  f+=dot(0,0,10,flame)+dot(0,0,6,mango)
  return at(x,y,0,f,s)
}
function trompo(x,y,s) {
  let f=box(-5,-144,10,140,ink,2)+e(0,-6,51,7,cream)+e(0,-6,38,4,tangerine)
  f+=p('M-20 -18 Q-52 -75 -44 -93 Q-29 -116 21 -108 Q52 -103 48 -76 Q36 -48 22 -17Z',brick)
  f+=p('M-15 -22 Q-52 -76 -41 -94 Q-24 -115 10 -109 Q31 -75 11 -30Z',flame)
  f+=l('M-43 -88 Q7 -68 43 -94 M-42 -67 Q-8 -48 43 -74 M-36 -57 Q-5 -43 34 -55 M-29 -40 Q-7 -27 28 -44 M-22 -27 Q0 -19 24 -30',brick,8)
  f+=l('M-34 -92 Q-10 -84 8 -92 M-37 -74 Q-20 -63 -3 -68 M-23 -48 Q-17 -46 -4 -48 M-10 -34 L5 -34',gold,5)
  f+=p('M-20 -105 Q-17 -131 0 -133 Q18 -130 22 -105 Q9 -94 -20 -105Z',mango)
  f+=p('M0 -130 Q-17 -132 -23 -145 Q-8 -144 -4 -138 Q-10 -154 -4 -158 L5 -138 Q16 -152 22 -150 Q17 -136 0 -130Z',deep)
  f+=l('M-10 -121 L3 -111 11 -119 M-14 -110 L-3 -119 9 -109',gold,2.7)
  return at(x,y,0,f,s)
}
function bottle(x,y,col,light) {
  return at(x,y,0,box(-13,-48,26,49,deep,8)+box(-13,-50,23,46,col,8)
    +p('M-10 -47 L-10 -55 -4 -56 -2 -70 2 -70 4 -56 10 -56 10 -47Z',cream)
    +l('M-7 -37 v19',light,3))
}
function olla(x,y,s) {
  let f=p('M-46 -42 Q-73 -16 -42 5 Q-3 16 39 6 Q72 -12 45 -43Z',ink)
  f+=p('M-39 -41 Q-60 -15 -39 4 Q-8 13 17 4 Q43 -11 37 -43Z',brick)
  f+=p('M-35 -41 Q-57 -14 -32 2 Q-12 6 -3 3 Q-21 -5 -5 -42Z',flame)
  f+=e(-50,-23,16,16,'none',brick,8)+e(47,-23,16,16,'none',ink,8)
  f+=box(-55,-49,110,12,brick,5)+e(-2,-46,49,6,ink)
  f+=l('M-13 -32 L-3 -22 5 -33 15 -23 22 -32',straw,3)
  f+=l('M-9 -47 L11 -91',brown,7)
  return at(x,y,0,f,s)
}
const brown='#6C3825'
function lights(x,y,w,count) {
  let f=l('M0 0 Q'+pt(w/2,56)+' '+pt(w,0),ink,3)
  for(let i=1;i<count;i++){
    const u=i/count, yy=u*(1-u)*112
    f+=at(w*u,yy,0,box(-4,-1,8,12,ink,2)+dot(0,15,8,mango)+dot(-1,14,6,cream))
  }
  return at(x,y,0,f)
}
function cart() {
  let f=e(448,544,290,18,deep)
  f+=box(270,431,374,70,ink,12)
  f+=box(193,346,52,16,ink,6)+l('M198 353 H182 Q171 353 171 341 L167 324 H123',deep,11)
  f+=box(122,316,37,16,ink,6)
  f+=box(207,337,483,144,deep,9)+box(213,341,445,133,teal,6)
  f+=box(229,362,409,93,jade,5)+box(232,366,402,85,teal,2)
  f+=times(4,i=>tile(298+i*94,409,1.02))
  f+=times(5,i=>at(251+i*94,409,0,p('M-11 0 L0 -19 11 0 0 19Z',mango)+dot(0,0,4,teal)))
  f+=box(666,359,14,96,ink,4)+box(197,330,507,19,midnight,4)+box(196,322,510,17,straw,4)+box(195,322,509,9,paper,5)
  for(const x of [233,654]) f+=box(x,168,19,154,ink,3)+box(x,174,7,145,teal)
  f+=lights(243,171,419,8)
  f+=trompo(319,320,.78)
  f+=box(384,310,101,11,teal,4)+box(380,305,106,8,paper,5)
  f+=times(5,i=>box(391+(i%3)*2,299-i*5,77,7,i%2?gold:straw,4))
  f+=e(431,279,39,5,mango)+l('M413 279 L417 279 M436 278 L441 279 M446 281 L449 281',tangerine,2)
  f+=box(511,316,86,6,ink,3)+olla(552,306,.8)
  f+=p('M532 261 Q522 251 532 239 Q540 232 530 219 Q548 230 538 246 Q532 252 532 261Z M549 251 Q546 241 552 235 Q557 229 554 219 Q564 226 558 239 Q551 245 549 251Z',paper)
  f+=bottle(601,321,flame,straw)+bottle(631,321,teal,lime)
  f+=canopy(450,145,564,69,11,flame,brick,cream,mango)
  f+=wheel(278,482,65)+wheel(617,482,65)
  return f
}

module.exports=()=>{
  let f=box(0,0,900,600,blue)
  f+=p('M0 224 Q145 151 359 181 Q598 211 900 44 V422 H0Z','#6079E5')
  f+=dot(717,163,107,mango)
  f+=clip(dot(717,163,107,paper),p('M543 178 H855 V280 H543Z',gold)+dots(558,202,283,94,tangerine,8,1.7))
  f+=cloud(727,189,.88,pink)+cloud(554,251,.98,straw)+cloud(4,227,1.075,pink)
  f+=seabird(562,44,.64,midnight)+seabird(604,31,.43,midnight)+seabird(839,118,.55,midnight)
  f+=parapet(-24,269,249,217,'#F49489',tomato,straw)+shutter(2,318,63,108,cream,teal,deep)
  f+=parapet(209,259,228,223,'#7BD0C1',aqua,foam)
  f+=parapet(412,299,141,212,pink,tomato,cream)
  f+=parapet(585,239,210,239,mango,tangerine,straw)+shutter(712,268,56,94,cream,teal,deep)
  f+=parapet(788,255,166,223,flame,brick,pink)+shutter(828,291,70,118,cream,blue,midnight)
  f+=box(0,473,900,127,'#FFA06D')+box(0,464,900,16,tomato)
  f+=p('M0 492 H280 L708 536 639 578 H0Z','#CC402D')+p('M499 492 H900 V511 H587Z',tomato)
  f+=l('M0 570 H900 M83 600 L296 473 M626 482 L764 598 M747 477 L926 595',straw,3)
  f+=palm(93,482,-9,1.03)
  f+=leaf(140,489,-47,103,41,teal,lime)+leaf(111,489,-68,109,40,C.leaf,mint)+leaf(112,485,-16,126,44,C.leaf,lime)
  f+=leaf(105,489,-49,77,31,deep,jade)+leaf(123,489,46,90,32,teal,lime)
  f+=cart()
  f+=planter(799,515,.71,blue,lilac,midnight)
  f+=spark(780,55,16,cream,9)+spark(742,28,8,cream,-7)+spark(829,86,10,cream)
  f+=spark(411,239,12,paper,-14)+spark(378,231,7,cream)
  return f
}
