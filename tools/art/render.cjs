// Rebuild with Node.js and sharp, for example "node tools/art/render.cjs tacos".
// With no image names the command writes the entire set to web/art.
// Use --dir=path for alternate output and --svg to save editable vector proofs alongside the PNGs.
const sharp=require('sharp')
const {writeFileSync,mkdirSync}=require('node:fs')
const {join,resolve}=require('node:path')
const {art,seed,rng}=require('./print.cjs')
const entries={tacos:19,corn:103,ice:257,wash:377,stand:602}
const args=process.argv.slice(2)
const dir=resolve(args.find(a=>a.startsWith('--dir='))?.slice(6)||join(__dirname,'../../web/art'))
const names=args.filter(a=>!a.startsWith('--'))
mkdirSync(dir,{recursive:true})

async function render(name){
  if(!Object.hasOwn(entries,name)) throw Error('Unknown illustration '+name)
  seed(entries[name])
  const src=art(require('./'+name+'.cjs')())
  if(/undefined|NaN/.test(src)) throw Error('Invalid SVG geometry')
  if(args.includes('--svg')) writeFileSync(join(dir,name+'.svg'),src)
  const raw={width:1500,height:1000,channels:3}
  const pixels=await sharp(Buffer.from(src),{density:144}).resize(raw.width,raw.height).removeAlpha().raw().toBuffer()
  // Use clusters of tiny dry-ink flecks instead of a random dither across every solid.
  seed(8102+entries[name])
  for(let i=0;i<12100;i++){
    let x=Math.floor(rng(0,raw.width-4)), y=Math.floor(rng(0,raw.height-4))
    let target=rng()<.48?[9,26,28]:[255,249,216]
    let strength=rng(.095,.26),w=rng()<.92?1:2,h=rng()<.69?1:2
    for(let dy=0;dy<h;dy++)for(let dx=0;dx<w;dx++)for(let c=0;c<3;c++) {
      let j=((y+dy)*raw.width+x+dx)*3+c
      pixels[j]=Math.round(pixels[j]+strength*(target[c]-pixels[j]))
    }
  }
  const out=await sharp(pixels,{raw}).png({palette:true,colours:128,effort:8,compressionLevel:9,dither:0}).toBuffer()
  writeFileSync(join(dir,name+'.png'),out)
  console.log(name+'.png  '+Math.round(out.length/1024)+' KiB')
}
;(async()=>{for(const name of names.length?names:Object.keys(entries)) await render(name)})()
