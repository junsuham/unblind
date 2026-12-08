import { mkdir, readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import sharp from 'sharp'

// Format conversion and deployment sizing only; the supplied artwork is unchanged.
const sources = JSON.parse(await readFile(process.argv[2], 'utf8'))
const assets = {
  maps: ['ararat', 'sinai', 'red-sea', 'galilee'],
  sprites: ['sled', 'boost', 'rock', 'crate'],
  riders: ['david', 'esther', 'joseph', 'ruth', 'moses', 'deborah', 'john', 'mary'],
}

async function trimAlpha(path) {
  const {data,info} = await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  const {width,height,channels} = info
  let left = width, top = height, right = -1, bottom = -1, transparent = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const alpha = data[(y*width+x)*channels+3]
    if (alpha <= 16) { transparent++; continue }
    left = Math.min(left,x); right = Math.max(right,x); top = Math.min(top,y); bottom = Math.max(bottom,y)
  }
  if (transparent < width*height*.08 || right < left || bottom < top) throw new Error(`Expected transparent isolated art: ${path}`)
  left = Math.max(0,left-3); right = Math.min(width-1,right+3)
  top = Math.max(0,top-3); bottom = Math.min(height-1,bottom+3)
  return sharp(path).extract({left,top,width:right-left+1,height:bottom-top+1})
}

for (const [kind,ids] of Object.entries(assets)) {
  for (const id of ids) {
    const source = sources[`${kind}/${id}`]
    if (!source) continue
    const target = resolve('public/racing/v1',kind,`${id}.webp`)
    await mkdir(dirname(target),{recursive:true})
    const fallback = kind === 'maps' ? sharp(source).resize(1280,720,{fit:'cover',kernel:'nearest'}).webp({quality:83}) : null
    const output = fallback ?? (await trimAlpha(source)).resize({width:384,height:384,fit:'inside',withoutEnlargement:true,kernel:'nearest'}).webp({lossless:true,effort:6})
    const converted = await output.toFile(target)
    console.log(`${kind}/${id} ${converted.width}×${converted.height} · ${converted.size} bytes`)
  }
}
