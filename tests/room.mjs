// Renders the baked 240 m² room in Phaser with real athletes: depth sorting, glass, stances.
// node tests/room.mjs [--no-items]   (needs the Vite dev server; DEV_URL defaults to http://localhost:5177)
// Writes /tmp/salipeli-l2-caps/room-full.png, room-<area>.png and stance-*.png.
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const out=process.env.OUT||'/tmp/salipeli-l2-caps'
const base=process.env.DEV_URL||'http://localhost:5177'
const map=JSON.parse(await readFile(new URL('../game/gym-240.json',import.meta.url)))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1200,height:800}})
  page.on('pageerror',e=>errors.push(e));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.setDefaultTimeout(120000)
  await page.goto(base+'/tests/room-demo.html')
  await page.waitForFunction(()=>window.ready)
  await page.evaluate(()=>document.fonts.ready)
  const save=async(name,url)=>writeFile(`${out}/${name}.png`,Buffer.from(url.split(',')[1],'base64'))
  // Area crops in logical world px (iso bounds of each map area, with headroom for tall items).
  const P=(x,y)=>[760+(x-y)*37.46261,170+(x+y)*17.52461]
  const crops={}
  for(const o of map.layers[0].objects.filter(o=>o.type==='area')){
    const [x,y,w,h]=[o.x,o.y,o.width,o.height].map(v=>v/32),pts=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([u,v])=>P(u-.5,v-.5))
    const x0=Math.max(0,Math.min(...pts.map(p=>p[0]))-30),x1=Math.min(1760,Math.max(...pts.map(p=>p[0]))+30)
    const y0=Math.max(0,Math.min(...pts.map(p=>p[1]))-170),y1=Math.min(1060,Math.max(...pts.map(p=>p[1]))+30)
    crops['room-'+o.name]=[x0,y0,x1-x0,y1-y0]
  }
  // Actors in front of / behind tall equipment, on machines, behind the glass and on the platform.
  const cast=[
    {id:'jonna',x:1,y:8,station:'platform-1'},
    {id:'make',x:1,y:11,pose:'deadlift',frame:2,station:'platform-2'},
    {id:'lifter',x:4,y:12,pose:'walk',frame:1,left:true},
    {id:'tuula',x:7,y:7,pose:'squat',frame:1.5,station:'rack-1'},
    {id:'fan',x:8,y:8},
    {id:'kalle',x:7,y:9,station:'rack-2'},
    {id:'tiina',x:17,y:16,pose:'bench',frame:1,station:'bench-3'},
    {id:'kalle',x:21,y:13,pose:'press',frame:1,station:'press-1'},
    {id:'phone',x:13,y:12,pose:'phone',frame:1,station:'extension-1'},
    {id:'mirror',x:19,y:7,pose:'flex',frame:2},
    {id:'pena',x:20,y:8,pose:'twist',frame:1,station:'cable-cross'},
    {id:'lifter',x:11,y:12,pose:'row',frame:1,station:'cable-low'},
    {id:'fan',x:3,y:3},
    {id:'pena',x:7,y:5,left:true},
    {id:'tuula',x:4,y:6},
    {id:'kalle',x:27,y:13},
    {id:'tiina',x:26,y:6},
    {id:'make',x:29,y:9,pose:'walk',left:true},
    {id:'mirror',x:24,y:13,left:true},
    {id:'phone',x:24,y:11,pose:'drink'},
    {id:'jonna',x:16,y:7,pose:'curl',frame:2,station:'dumbbells-1'},
    {id:'fan',x:17,y:11,left:true},
    {id:'lifter',x:13,y:16,pose:'bench',frame:2,station:'bench-2'},
    {id:'make',x:17,y:12,pose:'press',frame:2,station:'press-hack'},
    {id:'tuula',x:13,y:10,pose:'crunch',frame:1,station:'cable-high'},
  ]
  const inUse=['platform-2','rack-1','bench-3','bench-2','cable-low','press-1','press-hack']
  const shots=await page.evaluate(({cast,crops,inUse})=>window.shoot(cast,crops,inUse),{cast,crops,inUse})
  for(const [k,v] of Object.entries(shots))await save(k==='full'?'room-full':k,v)
  console.log('room-full + '+Object.keys(crops).length+' area crops')
  // Equipment close-ups without actors, one cell per item.
  if(!process.argv.includes('--no-items')){
    const rects=await page.evaluate(()=>window.itemRects())
    const shots=await page.evaluate(rects=>window.shoot([],rects,[]),rects)
    delete shots.full
    const sheet=await page.evaluate(async shots=>{
      const names=Object.keys(shots).sort(),cw=360,ch=300,cols=6,c=document.createElement('canvas')
      c.width=cw*cols;c.height=ch*Math.ceil(names.length/cols)
      const x=c.getContext('2d');x.fillStyle='#f6f1e6';x.fillRect(0,0,c.width,c.height)
      for(const [i,n] of names.entries()){
        const im=new Image();im.src=shots[n];await im.decode()
        const s=Math.min((cw-10)/im.width,(ch-30)/im.height,1.6),X=(i%cols)*cw,Y=Math.floor(i/cols)*ch
        x.drawImage(im,X+(cw-im.width*s)/2,Y+24+(ch-30-im.height*s)/2,im.width*s,im.height*s)
        x.fillStyle='#153b34';x.font='bold 16px sans-serif';x.fillText(n,X+8,Y+18)
      }
      return c.toDataURL('image/png')
    },shots)
    await save('items',sheet)
  }
  // Stance sheets: every station kind/model/side with its poses (4 key frames), and NPC seats.
  const moves={bench:['bench'],press:['press'],extension:['extension'],cable:['row','twist','crunch'],rack:['squat'],platform:['deadlift','snatch','jerk','idle']}
  const ids=['jonna','make','tiina']
  const spots=await page.evaluate(()=>window.spots)
  const rows=[],seen=new Set()
  for(const s of spots){
    const sig=`${s.kind}:${s.model}:${s.front}`
    if(seen.has(sig)||s.kind==='dumbbells'||s.kind==='bar')continue;seen.add(sig)
    const poses=s.type==='station'?[...moves[s.kind],...(['rack','platform'].includes(s.kind)?[]:['phone'])]:[...(s.kind==='flatbench'?['bench']:[]),'phone','idle']
    for(const pose of poses){
      const [cx,cy]=P(s.x,s.y),clip=[cx-90,cy-130,180,160]
      const frames=[]
      for(const f of pose==='idle'||pose==='phone'?[0,1]:[0,1,2,3]){
        const id=ids[rows.length%ids.length]
        const r=await page.evaluate(({a,clip,inUse})=>window.shoot([a],{clip},inUse),{a:{id,x:s.x,y:s.y,pose,frame:f,station:s.name},clip,inUse:pose==='idle'||pose==='phone'?[]:[s.name]})
        frames.push(r.clip)
      }
      rows.push({label:`${s.name}|${sig} ${pose}`,frames})
    }
  }
  for(let n=0;n*6<rows.length;n++){
    const sheet=await page.evaluate(async rows=>{
      const w=300,h=267,c=document.createElement('canvas');c.width=180+4*w;c.height=rows.length*h
      const x=c.getContext('2d');x.fillStyle='#f6f1e6';x.fillRect(0,0,c.width,c.height);x.fillStyle='#153b34'
      for(const [i,r] of rows.entries()){
        const [a,b]=r.label.split('|');x.font='bold 17px sans-serif';x.fillText(a,8,i*h+30);x.font='14px sans-serif';x.fillText(b,8,i*h+52)
        for(const [j,u] of r.frames.entries()){const im=new Image();im.src=u;await im.decode();x.drawImage(im,180+j*w,i*h,w,h)}
      }
      return c.toDataURL('image/png')
    },rows.slice(n*6,n*6+6))
    await save(`stance-${n}`,sheet)
  }
  console.log(`stance sheets: ${rows.length} rows`)
}finally{await browser.close()}
if(errors.length){console.error(errors);process.exitCode=1}
