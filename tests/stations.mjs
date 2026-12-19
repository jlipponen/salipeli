// Contact sheets of every exercise performed at its real machine in the running game (240 m2 map).
// Usage: node tests/stations.mjs [character=jonna]   (BASE_URL defaults to the dev server)
// For each station kind the test walks to the nearest free station of that kind, addressed by its unique
// map name (data-value on the labels, data-kind = kind), plays every unlocked exercise of the kind and crops
// the player's spot using the game's own camera (cam.toScreen of the projected station tile).
// Output: captures/40-stations-<id>.png (all rows) and captures/stations/<id>-<kind>.png (detail per kind).
// The room art may still be the placeholder debug room: mechanics are what is checked here.
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const id=process.argv[2]||'jonna'
const map=JSON.parse(await readFile(new URL('../game/gym-240.json',import.meta.url))).layers[0].objects
const moves=JSON.parse(await readFile(new URL('../shared/equipment.json',import.meta.url)))
const chars={make:2,jonna:8,tuula:5,tiina:4,kalle:6}
const order=['rack','bench','platform','press','dumbbells','cable','extension']
const prop=(o,n)=>o.properties?.find(p=>p.name===n)?.value
const players=map.filter(o=>o.type==='station')
const of=kind=>players.filter(o=>prop(o,'kind')===kind).map(o=>o.name)
// The game's world projection (game/floor.ts); the map point is in tile units.
const world=o=>{const x=o.x/32,y=o.y/32;return {x:760+(x-y)*37.46261,y:170+(x+y)*17.52461}}
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
const shots=[], errors=[]
try{
  const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:2,hasTouch:true})
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(9000)
  // Test-only hook: expose the Gym scene so the crop follows the real camera.
  await page.addInitScript(()=>{
    let P
    Object.defineProperty(window,'Phaser',{configurable:true,get(){return P},set(v){
      P=v
      const init=v.Scenes.Systems.prototype.init
      v.Scenes.Systems.prototype.init=function(game){if(this.settings.key==='Gym')window.__gym=this.scene;return init.call(this,game)}
    }})
  })
  await page.goto(process.env.BASE_URL||'http://localhost:5173/')
  await page.locator(`.fighter.${id}`).tap()
  await page.locator('input').fill('Kontakti')
  await page.locator('button[type=submit]').tap()
  await page.locator('.labels [data-value="rack-1"]').waitFor({state:'attached'})
  const tap=sel=>page.locator(sel).tap()
  // A label button works whether or not it is currently shown (hidden ones carry class off).
  const go=name=>page.evaluate(n=>document.querySelector(`.labels [data-value="${n}"]`).click(),name)
  /** Walk to the first free station of the kind; returns its name once the deck is open. */
  async function open(kind){
    for(let i=0;i<12;i++){
      await page.locator('#roar:enabled').waitFor()
      for(const name of of(kind)){
        await go(name)
        try{await page.locator('[data-do=lift]').waitFor({timeout:i?12000:20000});return name}
        catch{await page.waitForTimeout(800)} // busy machine ("Hetki viela") or a crossing freeze
      }
    }
    throw Error(`Could not reach a ${kind} station`)
  }
  // Crop around the player standing at the station, in CSS px of the 960x540 stage.
  async function clipFor(name){
    const o=players.find(o=>o.name===name),w=world(o)
    const c=await page.evaluate(w=>{const g=window.__gym.cam,p=g.toScreen({x:w.x,y:w.y}),b=document.querySelector('#world canvas').getBoundingClientRect()
      return {x:p.x*b.width/960+b.left,y:p.y*b.height/540+b.top,k:g.z*b.width/960}},w)
    const width=200*c.k,height=150*c.k
    return {x:Math.max(0,Math.min(960-width,c.x-width/2)),y:Math.max(0,Math.min(540-height,c.y-128*c.k)),width,height}
  }
  for(const kind of order){
    for(const move of moves.filter(m=>m.station===kind)){
      // Stiff moves (deadlift, squat) are open to everyone; locked and always-failing ones are skipped.
      if(chars[id]<move.mobility&&move.stiff!=='risk'){console.log(`${id} cannot ${move.id} (mobility ${move.mobility})`);continue}
      const name=await open(kind)
      await tap(`[data-do=exercise][data-value=${move.id}]`)
      // Light weight (no % presets on the deck): step down to about half of the 75 % default.
      for(let i=0;i<40;i++){
        const [kg,half]=await page.evaluate(()=>{const p=window.__gym.panel;return [p.kg,Math.max(2.5,Math.ceil(p.max/1.25*.5/2.5)*2.5)]})
        if(kg<=half)break
        await tap('[data-do=kg][data-value="-1"]')
      }
      while(Number(await page.locator('#reps').innerText())>3)await tap('[data-do=reps][data-value="-1"]')
      await page.waitForTimeout(700) // the camera settles on the player with the deck open
      const clip=await clipFor(name)
      await tap('[data-do=lift]')
      const start=Date.now(),frames=[]
      // Second repetition: an undisturbed full cycle after the camera settles.
      while(Date.now()-start<1450){
        const t=Date.now()-start
        const image=await page.screenshot({clip})
        if(t>=480)frames.push({t,image})
      }
      const pick=Array.from({length:6},(_,i)=>frames[Math.round(i*(frames.length-1)/5)])
      await page.waitForTimeout(Math.max(0,1700-(Date.now()-start)))
      const after=await page.screenshot({clip})
      await page.waitForTimeout(1400)
      const rest=await page.screenshot({clip})
      shots.push({station:kind,at:name,move:move.id,frames:[...pick.map(f=>f.image),after,rest],times:[...pick.map(f=>f.t),1700,3100]})
      console.log(`${move.id} at ${name}: ${frames.length} frames`)
    }
  }
  // Build the sheet in a blank page; no image libraries needed.
  const sheet=await browser.newPage()
  const png=await sheet.evaluate(async rows=>{
    const w=200,h=150,label=150,cv=document.createElement('canvas')
    cv.width=label+w*8;cv.height=rows.length*h+28
    const c=cv.getContext('2d');c.fillStyle='#f6f2e8';c.fillRect(0,0,cv.width,cv.height)
    c.fillStyle='#173b34';c.font='bold 15px sans-serif'
    ;['rep 2 →','','','','','','set done','idle'].forEach((t,i)=>c.fillText(t,label+i*w+6,19))
    for(const [r,row] of rows.entries()){
      c.fillText(row.move,8,28+r*h+24);c.font='12px sans-serif';c.fillText(row.station+' / '+row.at,8,28+r*h+42);c.font='bold 15px sans-serif'
      for(const [i,src] of row.frames.entries()){
        const img=new Image();img.src='data:image/png;base64,'+src;await img.decode()
        c.drawImage(img,label+i*w,28+r*h,w,h)
        c.font='11px sans-serif';c.fillText(row.times[i]+' ms',label+i*w+4,28+r*h+h-5);c.font='bold 15px sans-serif'
      }
      c.strokeStyle='#d8ccb4';c.beginPath();c.moveTo(0,28+r*h);c.lineTo(cv.width,28+r*h);c.stroke()
    }
    return cv.toDataURL().split(',')[1]
  },shots.map(s=>({...s,frames:s.frames.map(b=>b.toString('base64'))})))
  await mkdir('captures/stations',{recursive:true})
  await writeFile(`captures/40-stations-${id}.png`,Buffer.from(png,'base64'))
  // Full-resolution detail per station kind: three phases of the repetition, set done and rest.
  for(const kind of order){
    const rows=shots.filter(s=>s.station===kind)
    if(!rows.length)continue
    const detail=await sheet.evaluate(async rows=>{
      const w=400,h=300,cv=document.createElement('canvas');cv.width=w*5;cv.height=h*rows.length
      const c=cv.getContext('2d')
      for(const [r,row] of rows.entries())for(const [i,src] of row.entries()){
        const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();c.drawImage(img,i*w,r*h)
      }
      return cv.toDataURL().split(',')[1]
    },rows.map(s=>[0,2,4,6,7].map(i=>s.frames[i].toString('base64'))))
    await writeFile(`captures/stations/${id}-${kind}.png`,Buffer.from(detail,'base64'))
  }
  console.log(`${shots.length} exercises at ${[...new Set(shots.map(s=>s.at))].join(', ')} → captures/40-stations-${id}.png`)
  if(errors.length)throw errors[0]
}finally{await browser.close()}
