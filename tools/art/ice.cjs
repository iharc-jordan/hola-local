const {C,pt,rng,choice,times,path:p,line:l,oval:e,dot,box,at,fade,clip,dots,spark,rays,leaf,frond,cloud}=require('./print.cjs')
const {sparksOfSalt}=require('./kitchen.cjs')
const {paper,cream,straw,mango,gold,tangerine,flame,tomato,brick,wine,brown,pink,guava,midnight,deep,teal,ink,jade,lime,mint,aqua,pool,foam}=C

function berry(x,y,a,s,whole=false) {
  let f=p('M0 -34 C31 -61 60 -23 25 28 Q5 61 -10 43 C-60 -16 -36 -51 0 -34Z',whole?brick:'#BE163F')
  f+=p('M-31 -21 Q-20 -41 0 -31 Q25 -47 36 -19 C42 3 10 37 4 42 Q-10 42 -24 15 Q-40 -6 -31 -21Z',whole?tomato:guava)
  if(!whole){
    f+=p('M-21 -13 Q-16 -29 1 -22 Q24 -29 24 -12 C23 6 8 22 3 32 Q-20 7 -21 -13Z',pink)
    f+=p('M-8 -8 Q-6 -15 6 -11 Q17 -9 2 18Z',cream)
    f+=l('M-7 -4 L-22 -11 M-2 7 L-17 4 M8 -3 L25 -7 M8 8 L19 7',cream,2.5)
  } else f+=p('M-29 -18 Q-27 -34 -8 -30 Q-24 -6 -10 22 Q-31 11 -29 -18Z',guava)
  f+=times(11,i=>{
    let u=i*Math.PI/11
    return at(Math.cos(u)*34,Math.sin(u)*51-17,rng(-12,15),e(0,0,1.8,3.9,straw))
  })
  if(whole) f+=p('M-4 -31 L-11 -53 -1 -54 4 -31 Q19 -51 34 -49 L21 -35 48 -27 Q30 -22 14 -27 Q15 -19 8 -13 L-3 -29 -24 -15 Q-25 -28 -15 -30 L-38 -40 Q-18 -43 -4 -31Z',deep)
  return at(x,y,a,f,s)
}

function kiwi(x,y,a,s) {
  let f=dot(0,0,47,teal)+dot(0,0,44,lime)+dot(0,1,15,cream)
  f+=times(15,i=>at(0,0,i*24,p('M-2 14 L0 39 2 14Z',cream)+at(5,22,-11,e(0,0,1.8,3.9,ink)),rng(.89,1.09)))
  return at(x,y,a,f,s)
}

function citrus(x,y,a,s) {
  let f=dot(0,0,56,'#ED6D23')+dot(0,0,51,cream)
  f+=times(9,i=>at(0,0,i*40,p('M0 7 L-14 42 Q0 48 14 42Z',i%3===1?mango:tangerine)+l('M-3 27 L-7 37',straw,2)))
  return at(x,y,a,f,s)
}
function coconutChip(x,y,a,s) {
  return at(x,y,a,p('M-20 -9 Q-7 -14 18 -7 L22 8 Q8 2 -18 8Z',brown)+p('M-20 -12 Q-9 -15 16 -10 L21 3 Q5 -2 -18 4Z',straw)
    +p('M-20 -11 Q-6 -18 16 -10 L7 -7 -18 -5Z',cream),s)
}
function coconut(x,y,a,s){
  let f=p('M-85 0 Q-84 95 8 90 Q86 84 88 -2Z',brown)
  f+=p('M-78 3 Q-70 76 0 86 Q32 70 45 18Z','#8C3F29')
  f+=l('M-72 25 Q-62 58 -36 67 M-49 29 Q-42 59 -28 66 M-10 77 L-19 48 M1 79 L6 50', '#B75D32',3)
  f+=e(0,1,88,53,brown)+e(-1,1,79,47,paper)+e(1,3,58,31,straw)+e(1,10,51,24,cream)
  f+=p('M-53 1 Q-24 -43 41 -12 Q-7 -27 -53 1Z','#DA9860')
  return at(x,y,a,f,s)
}
function stick(){
  return box(-17,92,36,167,brown,16)+box(-17,98,32,157,'#EEA149',15)
    +box(-16,113,25,140,straw,12)
    +p('M-17 145 L15 145 15 196 -17 177Z','#B9652D')
    +l('M-5 203 L-5 239 M1 216 L1 226','#D58B42',2.25)
}
function palette(x,y,angle,s,fill,mid,low,shadow,cutouts) {
  let f=stick()
  const shape='M-81 134 L-81 -108 Q-79 -160 -34 -166 Q-5 -171 30 -167 Q79 -162 82 -115 L83 126 Q84 158 62 158 L-62 158 Q-82 157 -81 134Z'
  f+=at(11,7,0,p(shape,shadow))+p(shape,fill)
  f+=clip(p(shape,paper),
    p('M-98 -40 Q-59 -61 -26 -27 Q28 19 94 -31 L89 169 -94 170Z',mid)
    +p('M-84 72 Q-24 31 32 73 Q90 100 92 48 L87 166 -96 180Z',low)
    +cutouts
    +fade(.36,p('M-93 37 L83 -110 90 -69 -90 79Z M-79 93 L88 -51 89 -38 -86 113Z',paper))
    +fade(.31,dots(-84,91,175,72,shadow,7,1.34))
    +sparksOfSalt(-80,-158,159,310,paper,52))
  f+=fade(.62,p('M23 -167 Q80 -151 73 -102 L73 113 Q75 149 56 150 L-74 151 Q-68 158 -46 158 H64 Q84 158 83 136 L82 -107 Q81 -165 23 -167Z',mid))
  f+=l('M-65 -64 V-103 Q-66 -146 -30 -150 M-65 -42 V-34',fill===paper?cream:paper,8)
  let drip=p('M-70 128 Q-49 116 -43 128 Q-31 117 -30 128 L-30 155 Q-22 181 -38 185 Q-52 185 -47 163 Q-45 144 -69 151Z',low)
  drip+=l('M-42 167 L-42 173',fill,3)
  if(fill===pink){
    drip+=p('M-46 214 Q-36 188 -27 210 Q-22 224 -36 225 Q-46 224 -46 214Z',shadow)
    drip+=p('M-48 207 Q-40 195 -39 191 Q-25 209 -31 216 Q-39 226 -47 217Z',low)
  }
  f+=at(0,fill===paper?-1:2,0,drip,fill===mango?-1:1,1)
  return at(x,y,angle,f,s)
}
module.exports=()=>{
  let f=box(0,0,900,600,pool)
  f+=p('M0 238 L0 0 236 0 460 307Z M338 0 L566 0 460 310Z M671 0 L900 0 900 83 460 310Z M900 195 L900 371 460 310Z', '#70E3CD')
  f+=dot(440,245,204,mango)+clip(dot(440,245,204,paper),dots(225,243,430,145,gold,7,1.65))
  f+=frond(-55,21,8,1.26,teal)+frond(-66,-25,62,1.37,aqua)+at(900,2,0,frond(-42,28,2,1.28,teal)+frond(-83,-27,63,1.42,aqua),-1,1)
  f+=p('M0 403 Q144 355 335 407 Q563 466 900 362 V600 H0Z',aqua)
  f+=p('M0 519 Q289 434 534 482 Q704 510 900 466 V600 H0Z','#0B9188')
  f+=fade(.84,l('M-20 492 Q113 456 200 459 M651 432 Q761 427 947 383 M698 450 L771 440',mint,5))
  f+=e(201,547,127,17,teal)+e(708,547,127,18,teal)
  f+=palette(227,255,-15,.9,pink,guava,'#E32A58',wine,
    berry(-8,-82,-39,.99)+kiwi(50,-8,12,.91)+berry(-33,38,37,.9)+berry(20,112,-15,.72))
  f+=palette(667,247,16,.939,mango,gold,tangerine,tomato,
    citrus(31,-78,12,.96)+citrus(-62,29,-11,.91)+citrus(49,85,12,.73)
    +sparksOfSalt(-80,-112,161,235,tomato,46))
  f+=palette(438,246,-3,1.055,paper,cream,'#FFDFAC','#BE8749',
    coconutChip(2,-106,-32,.97)+coconutChip(54,-58,14,.57)+coconutChip(-34,-16,-5,.81)
    +coconutChip(15,4,26,.99)+coconutChip(38,79,-23,.86)+coconutChip(-27,96,25,.63)
    +sparksOfSalt(-73,-156,147,244,'#C68551',33))
  f+=leaf(134,484,-43,129,51,deep,lime)+leaf(131,503,-14,131,51,jade,teal)
  f+=leaf(147,506,-82,132,41,teal,mint)+coconut(170,479,15,.98)
  f+=berry(238,526,38,.89,true)+coconutChip(298,561,-23,.81)
  f+=leaf(734,518,56,167,68,teal,lime)+leaf(719,513,30,146,62,jade,lime)
  f+=leaf(744,530,83,146,49,deep,lime)
  f+=citrus(695,492,15,1.125)+berry(753,507,51,.93,true)+kiwi(636,535,-15,.83)
  f+=spark(110,359,21,cream,19)+spark(87,335,11,paper)+spark(56,361,14,mango)
  f+=spark(768,331,19,paper)+spark(796,313,10,cream)+spark(804,408,13,mango,-20)
  f+=spark(282,51,13,paper,-10)+spark(330,40,8,mango)+spark(596,56,14,paper,12)
  f+=rays(325,128,-24,cream,1.17)+rays(576,126,35,cream,1.2)
  return f
}
