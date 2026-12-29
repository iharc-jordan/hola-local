// Run with @napi-rs/canvas and sharp available to Node. Generates the share preview only.
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const sharp = require('sharp');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');
const display = path.join(root,'ios/HolaLocal/BarrioDisplay-Regular.ttf');
GlobalFonts.registerFromPath(display,'Barrio');

async function makePreview() {
  const canvas=createCanvas(2400,1260);
  const c=canvas.getContext('2d');
  c.scale(2,2);
  c.fillStyle='#FBF7EE'; c.fillRect(0,0,1200,630);
  const stand = await loadImage(path.join(root,'web/art/stand.png'));
  c.save();
  c.beginPath(); c.moveTo(646,0); c.bezierCurveTo(486,150,762,480,561,630);
  c.lineTo(1200,630); c.lineTo(1200,0); c.closePath(); c.clip();
  c.drawImage(stand,409,0,945,630);
  c.restore();
  const mark = await loadImage(path.join(root,'web/art/mark.png'));
  c.drawImage(mark,56,52,135,135);
  function print(x,y,size,tone,words) {
    c.font=size+'px Barrio';
    c.fillStyle=tone;
    c.fillText(words,x,y);
  }
  print(213,131,29,'#006355','Selvanova · Piloto');
  print(65,288,92,'#122e2b','Hola Local');
  c.strokeStyle='#fa5927'; c.lineCap='round'; c.lineWidth=9;
  c.beginPath(); c.moveTo(69,315); c.quadraticCurveTo(223,305,426,316); c.stroke();
  print(65,411,43,'#006355','Playa del Carmen');
  print(65,519,30,'#122e2b','Haz la cuenta en pesos');
  print(65,560,30,'#122e2b','Show your order in Spanish');
  await sharp(canvas.toBuffer('image/png')).resize(1200,630).removeAlpha()
    .jpeg({quality:91,chromaSubsampling:'4:4:4'}).toFile(path.join(root,'web/share.jpg'));
}
makePreview().catch(e => { console.error(e); process.exitCode=1; });
