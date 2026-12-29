const {C,rng,choice,pt,times,path:p,line:l,oval:e,dot,box,at,fade,clip,dots,spark,rays,leaf,frond,cloud}=require('./print.cjs')
const {canopy,planter,parapet,shutter}=require('./street.cjs')
const {paper,cream,straw,mango,gold,tangerine,flame,tomato,brick,wine,pink,blue,cobalt,midnight,deep,teal,ink,jade,lime,mint,aqua,pool,foam,sky,lilac}=C

function bubble(x,y,r,c=paper) {
  return at(x,y,0,fade(.23,dot(0,0,21,mint))+dot(0,0,21,'none',c,2)
    +l('M-16 -4 Q-14 -13 -6 -15',paper,4)+dot(-1,-17,1.7,paper)
    +p('M17 0 Q19 15 0 18 Q12 12 17 0Z',mint),r/21)
}

function washer(x,y,angle) {
  let f=box(-101,-108,209,219,midnight,12)+box(-103,-108,201,211,'#7FBACF',10)
  f+=box(-101,-108,191,204,paper,10)
  f+=box(-97,-102,185,35,foam,6)
  f+=box(-89,-96,55,19,teal,4)+box(-85,-94,46,6,deep,3)+box(-77,-85,23,3,mint,2)
  f+=dot(-4,-86,14,midnight)+dot(-5,-88,12,paper)+l('M-4 -91 L1 -97',blue,3)
  f+=box(21,-97,58,23,ink,5)+dot(33,-86,5,pool)+dot(48,-86,5,mango)+dot(65,-86,6,flame)
  f+=box(-98,-67,189,3,'#AAD0D6')
  f+=dot(0,18,78,'#87BECB')+dot(-2,15,78,midnight)+dot(-2,15,73,blue)
  f+=dot(-2,15,66,'#94DFE5')+dot(0,15,60,ink)+dot(0,14,54,cobalt)
  let swirl=p('M-79 20 Q-51 -28 -17 2 Q23 27 72 -9 L59 67 H-67Z',aqua)
  swirl+=p('M-56 -1 Q-22 25 -7 16 Q30 -12 64 -4 L58 39 Q30 79 -39 58Z',pool)
  swirl+=p('M34 -27 Q18 0 -12 -10 Q-9 -22 -23 -24 Q-47 -21 -38 2 C-28 31 12 36 28 12 Q45 -3 34 -27Z',angle>0?mango:flame)
  swirl+=p('M-79 -8 C-54 31 1 31 22 -2 Q53 -28 58 5 Q62 31 34 61 L-20 91Z',aqua)
  swirl+=p('M-48 20 Q-34 58 26 50 Q37 50 48 38 Q16 90 -45 57Z',pool)
  swirl+=p('M-63 8 Q-50 -3 -37 8 Q-33 -2 -22 5 Q-14 -9 -1 10 Q16 -4 24 11 Q44 12 49 24 Q26 13 0 26 C-31 35 -42 7 -66 17Z',foam)
  swirl+=dot(-12,37,6,paper)+dot(3,30,3,mint)+dot(18,2,6,foam)+dot(32,-7,4,foam)+dot(0,-8,4,foam)
  f+=clip(dot(0,14,54,paper),at(0,14,angle,swirl))
  f+=l('M-42 -5 Q-35 -21 -18 -27 M-43 5 L-44 8',paper,6)
  f+=p('M51 -12 Q49 9 16 36 Q55 16 51 -12Z',foam)
  f+=box(58,-4,16,40,paper,7)+box(58,1,5,30,sky,3)
  f+=box(-100,95,195,5,'#79AAC0')
  return at(x,y,0,f)
}

function basket(x,y,s) {
  let f=e(0,0,98,11,deep)
  f+=box(-66,-130,130,28,lilac,12)+box(-66,-107,132,28,paper,11)
  f+=l('M-53 -119 H43 M-36 -95 H51',sky,4)
  f+=p('M-80 -77 Q-93 -111 -54 -108 Q-21 -107 -5 -91 Q19 -133 78 -110 Q95 -103 88 -75Z',flame)
  f+=p('M-48 -108 Q-28 -100 -30 -86 Q-6 -94 -1 -82 Q32 -110 30 -81 L60 -88 77 -66 H-74Z',cream)
  f+=p('M-94 -80 L91 -80 75 -14 Q74 0 54 1 H-57 Q-77 -1 -78 -15Z',tangerine)
  f+=p('M-92 -78 L51 -78 37 -12 Q33 0 14 0 H-58 Q-77 -2 -78 -15Z',mango)
  f+=times(9,i=>at((i-4)*17,-44,(i-4)*2,box(-4,-21,9,49,i<7?tangerine:tomato,4)))
  f+=box(-99,-86,195,14,gold,5)+box(-99,-85,146,9,straw,4)
  f+=p('M-43 -4 Q-25 -30 -34 -77 Q-51 -110 -20 -116 L20 -118 Q0 -114 6 -81 Q20 -18 0 8Z',teal)
  f+=p('M-33 -12 Q-22 -38 -34 -84 Q-47 -112 -25 -116 L10 -118 Q-15 -111 -6 -79 Q6 -30 -9 0Z',pool)
  f+=l('M-30 -28 L-1 -21 M-31 -21 L-3 -14',paper,3.5)
  return at(x,y,0,f,s)
}

function pegs(x,y,a) {
  return at(x,y,a,box(-4,-6,8,19,'#C2672D',2)+box(-4,-6,5,16,straw,1))
}
function shirt(x,y,a,s,color,shade) {
  let f=p('M-25 0 Q-13 10 25 0 L48 3 87 34 64 65 45 58 Q47 104 64 125 Q20 118 3 126 Q-25 138 -54 124 Q-40 92 -44 53 L-69 65 -91 31 -48 1Z',color)
  f+=p('M-25 0 Q-13 10 25 0 Q21 24 0 24 Q-22 22 -25 0Z M-44 51 Q-26 78 -36 114 Q-1 130 30 115 Q12 126 0 128 Q-22 136 -54 124 Q-43 84 -44 51Z M39 38 Q54 100 64 125 Q51 118 41 100Z',shade)
  f+=l('M-85 29 L-63 62 M81 31 L59 63 M-30 4 Q-16 36 3 28 Q22 32 28 7',cream,4)
  f+=pegs(-43,0,-6)+pegs(43,0,5)
  return at(x,y,a,f,s)
}
function towel(x,y,a,s,base,trim) {
  return at(x,y,a,p('M-46 0 H46 Q34 72 52 101 Q24 97 2 103 Q-18 109 -45 103 Q-55 64 -46 0Z',base)
    +l('M-45 72 Q-23 78 0 72 Q20 69 42 70 M-44 83 Q-24 89 0 83 Q22 79 44 81',trim,6)
    +p('M-40 0 Q-26 33 -38 69 Q-39 36 -44 12 H44 L44 0Z',trim)
    +pegs(-37,0,-6)+pegs(34,-1,4),s)
}
function sock(x,y,a,col,shade) {
  return at(x,y,a,p('M-17 0 H14 Q17 28 9 55 Q24 72 -5 80 L-45 79 Q-58 74 -51 60 L-23 44Z',col)
    +p('M-51 60 L-39 54 Q-26 69 -35 80 L-49 79 Q-60 73 -51 60Z M-5 80 Q-5 59 8 52 Q23 72 -5 80Z',shade)
    +l('M-14 10 H10 M-15 18 H11',shade,4)+pegs(-4,-3,4))
}
function lineOfClothes() {
  let f=l('M-14 -6 Q444 113 936 -8',midnight,5)
  f+=towel(121,23,11,.89,cream,tomato)
  f+=shirt(274,45,6,.85,flame,tomato)
  f+=sock(422,55,13,teal,pool)+sock(484,54,-3,teal,pool)
  f+=shirt(640,44,-7,.85,mango,tangerine)
  f+=towel(808,21,-11,.91,paper,aqua)
  return f
}

module.exports=()=>{
  let f=box(0,0,900,600,'#8BA5F7')
  f+=cloud(-70,124,1.15,paper)+cloud(667,124,1.23,paper)
  f+=parapet(-40,256,260,240,'#FC9681',flame,cream)+shutter(32,310,81,116,cream,teal,deep)
  f+=parapet(705,214,240,282,mango,gold,cream)+shutter(784,282,84,129,cream,flame,brick)
  f+=clip(box(0,264,150,231,paper),fade(.17,frond(-37,241,29,1.29,brick)+frond(-69,216,55,1.37,brick)))
  f+=clip(box(752,234,148,244,paper),fade(.32,at(900,240,0,frond(-19,-10,29,1.02,tangerine),-1,1)))
  f+=box(0,496,900,104,straw)+p('M0 496 H900 V525 H492 L331 587 H70 L125 523 H0Z','#F6AF67')
  f+=l('M0 575 H900 M239 496 L118 600 M512 496 L553 600 M729 496 L855 600',paper,3)
  f+=parapet(153,150,593,343,'#8BDCCD',teal,foam)
  f+=box(151,219,596,54,'#56BBAF')+fade(.4,dots(152,271,595,34,teal,7,1.4))
  f+=box(191,196,517,283,foam)+box(204,205,490,274,ink)
  f+=box(222,238,454,240,deep)
  f+=p('M213 237 H677 V455 L601 451 Q527 298 213 284Z',teal)
  f+=p('M207 234 Q269 265 312 240 Q363 265 400 238 Q443 271 491 239 Q530 266 580 239 Q646 269 697 245 V261 Q659 301 600 271 Q553 301 506 271 Q448 303 414 272 Q366 301 313 273 Q264 305 207 278Z',ink)
  f+=washer(338,374,-18)+washer(559,374,26)
  f+=box(190,475,519,31,cobalt)+box(179,475,542,10,sky,2)
  f+=box(159,502,584,20,blue,2)+box(151,500,603,10,paper,2)
  f+=canopy(450,207,672,53,13,blue,cobalt,paper,sky)
  f+=lineOfClothes()
  f+=planter(738,534,.95,flame,pink,brick)
  f+=basket(176,540,.95)
  f+=bubble(119,321,35)+bubble(78,278,12)+bubble(151,274,19)+bubble(92,387,15)
  f+=bubble(742,262,21)+bubble(791,289,11)+bubble(714,311,12)
  f+=spark(220,325,17,paper,9)+spark(675,290,13,paper)+spark(651,433,9,paper,12)
  f+=spark(292,330,12,paper)+spark(510,424,13,paper,18)
  f+=rays(517,110,42,paper,.82)
  return f
}
