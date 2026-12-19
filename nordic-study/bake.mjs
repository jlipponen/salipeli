// With the project Vite server running (default http://localhost:5177, override with BASE):
//   node nordic-study/bake.mjs            → 240 m² room: game/art/room240/ (background chunks, atlas, room240.json)
import { chromium } from 'playwright-core'
import { writeFile, mkdir, readdir, rm } from 'node:fs/promises'

const base=process.env.BASE||'http://localhost:5177'
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'}),args:['--enable-unsafe-swiftshader']})
try{
  await room240()
}finally{await browser.close()}

async function room240(){
  const quality=Number(process.env.Q_BG||.92), atlasQuality=Number(process.env.Q_ATLAS||.92)
  const page=await browser.newPage()
  page.on('pageerror',err=>console.error(err))
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())})
  page.setDefaultTimeout(600000)
  await page.goto(base+'/nordic-study/room.html',{timeout:120000})
  await page.waitForFunction(()=>window.done,null,{timeout:600000})
  const result=await page.evaluate(async({quality,atlasQuality})=>{
    const b=window.bake,[W,H]=b.WORLD,s=b.SCALE
    // Background in 2×2 chunks (≈1467×884 backing px each): smaller decodes, off-screen chunks cost nothing to draw.
    const cols=2,rows=2,background=[]
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      const x=c*W/cols,y=r*H/rows,rect=[x,y,W/cols,H/rows]
      const url=b.background(rect,quality)
      background.push({file:`bg-${r}${c}.webp`,x,y,w:W/cols,h:H/rows,url})
    }
    // Equipment pieces, shelf-packed into ≤2048² atlas pages with 2 px gutters.
    const pieces=b.allPieces().map(p=>({...p,name:`${p.item}:${p.role}:${p.cell.join(',')}:${p.key}`}))
    pieces.sort((a,b)=>b.canvas.height-a.canvas.height||b.canvas.width-a.canvas.width)
    const MAX=2048,G=2,pages=[]
    let page=null
    for(const p of pieces){
      const w=p.canvas.width,h=p.canvas.height
      if(!page||(page.x+w+G>MAX&&page.y+page.row+h+2*G>MAX)){page={x:G,y:G,row:0,items:[],h:0};pages.push(page)}
      if(page.x+w+G>MAX){page.x=G;page.y+=page.row+G;page.row=0}
      p.page=pages.length-1;p.ax=page.x;p.ay=page.y
      page.x+=w+G;page.row=Math.max(page.row,h);page.h=Math.max(page.h,page.y+h+G);page.items.push(p)
    }
    const atlases=pages.map((pg,i)=>{
      const c=document.createElement('canvas');c.width=MAX;c.height=Math.ceil(pg.h/4)*4
      const ctx=c.getContext('2d')
      const frames={}
      for(const p of pg.items){ctx.drawImage(p.canvas,p.ax,p.ay);frames[p.name]={frame:{x:p.ax,y:p.ay,w:p.canvas.width,h:p.canvas.height},rotated:false,trimmed:false,spriteSourceSize:{x:0,y:0,w:p.canvas.width,h:p.canvas.height},sourceSize:{w:p.canvas.width,h:p.canvas.height}}}
      return {file:`atlas-${i}.webp`,w:c.width,h:c.height,frames,url:c.toDataURL('image/webp',atlasQuality)}
    })
    const meta={OX:b.OX,OY:b.OY,KX:b.KX,KY:b.KY,world:b.WORLD,scale:s}
    const list=pieces.map(p=>({frame:p.name,page:p.page,x:+p.x.toFixed(2),y:+p.y.toFixed(2),w:+(p.canvas.width/s).toFixed(2),h:+(p.canvas.height/s).toFixed(2),key:p.key,item:p.item,kind:p.kind,role:p.role,station:p.station,cell:p.cell}))
    list.sort((a,b)=>a.key-b.key||a.y-b.y)
    return {background,atlases,meta,pieces:list,items:b.items()}
  },{quality,atlasQuality})
  const dir=new URL('../game/art/room240/',import.meta.url)
  await mkdir(dir,{recursive:true})
  for(const f of await readdir(dir))if(f.endsWith('.webp'))await rm(new URL(f,dir))
  let total=0
  const save=async(file,url)=>{
    if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP encoding unavailable')
    const bytes=Buffer.from(url.split(',')[1],'base64');total+=bytes.length
    await writeFile(new URL(file,dir),bytes);console.log(`${file}: ${(bytes.length/1024).toFixed(1)} KiB`)
  }
  for(const c of result.background)await save(c.file,c.url)
  for(const a of result.atlases)await save(a.file,a.url)
  const json={
    meta:result.meta,
    background:result.background.map(({url,...c})=>c),
    pages:result.atlases.map(({url,frames,...a})=>({...a,atlas:{frames,meta:{image:a.file,size:{w:a.w,h:a.h},scale:'1'}}})),
    pieces:result.pieces,
    items:result.items,
  }
  const text=JSON.stringify(json)
  await writeFile(new URL('room240.json',dir),text)
  console.log(`room240.json: ${(text.length/1024).toFixed(1)} KiB, ${result.pieces.length} pieces on ${result.atlases.length} page(s)`)
  console.log(`total room art: ${(total/1024).toFixed(1)} KiB (+json)`)
}

