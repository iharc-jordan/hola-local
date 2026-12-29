// Run from the repo root with sharp available to Node.
const sharp = require('sharp');
const fs = require('node:fs');
const folder = 'ios/HolaLocal/Assets.xcassets/AppIcon.appiconset';
fs.mkdirSync(folder,{recursive:true});
const svg = fs.readFileSync('tools/identity/sun.svg');
async function render(){
  await sharp(svg).resize(384,384).png().toFile('web/art/mark.png');
  const icon=await sharp(svg).flatten({background:'#103E37'}).removeAlpha().png().toBuffer();
  fs.writeFileSync(folder + '/AppIcon.png',icon);
  await sharp(icon).resize(512,512).png().toFile('web/art/icon.png');
}
render().catch(e=>{console.error(e);process.exit(1)});
