// Every exercise at each of its stations, in the real game (production build), with the player lifting.
// Also seats NPCs on every NPC spot the room has a stance for. One crop per case, stitched into sheets.
// Usage: BASE_URL=http://localhost:4200/ OUT=/tmp/stances node tests/live-stances.mjs
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const base=process.env.BASE_URL||'http://localhost:4175/'
const out=process.env.OUT||'/tmp/salipeli-live-stances'
await mkdir(out,{recursive:true})
const equipment=JSON.parse(await readFile(new URL('../shared/equipment.json',import.meta.url)))
const map=JSON.parse(await readFile(new URL('../game/gym-240.json',import.meta.url)))
const objects=map.layers[0].objects
const prop=(o,n)=>o.properties?.find(p=>p.name===n)?.value
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},hasTouch:true})
  await page.addInitScript(()=>{
    let P
    Object.defineProperty(window,'Phaser',{configurable:true,get(){return P},set(v){
      P=v
      const init=v.Scenes.Systems.prototype.init
      v.Scenes.Systems.prototype.init=function(game){if(this.settings.key==='Gym')window.__gym=this.scene;return init.call(this,game)}
    }})
  })
  page.on('pageerror',e=>errors.push(e))
  await page.goto(base)
  await page.locator('.fighter.make').tap()
  await page.locator('input').fill('Asento')
  await page.locator('button[type=submit]').tap()
  await page.locator('.labels button:not(.off)').first().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const g=(fn,arg)=>page.evaluate(`(${fn})(window.__gym,${JSON.stringify(arg)})`)
  // Park the crowd in the far corner of the back room.
  await g(c=>{
    const w=c.crowd;w.due=1e12;w.nextTalk=1e12;w.scan=1e12;if(w.chats)w.chats.length=0
    w.people.forEach((v,i)=>Object.assign(v,{path:[],mate:v,state:'rest',until:1e12,station:'',pose:'idle',attention:1e12,pos:{x:2+(i%5),y:1+Math.floor(i/5)}}))
  })
  const canvas=await page.locator('#world canvas').boundingBox()
  const shot=async(tile)=>{
    // Centre the camera on the station, then crop around it.
    const s=await g((c,t)=>{const p={x:760+(t.x-t.y)*37.46261,y:170+(t.x+t.y)*17.52461};c.cam.panTo({x:p.x,y:p.y-40});return null},tile)
    await page.waitForTimeout(1500)
    const l=await g((c,t)=>c.cam.toScreen({x:760+(t.x-t.y)*37.46261,y:170+(t.x+t.y)*17.52461}),tile)
    const k=canvas.width/960, x=canvas.x+l.x*k, y=canvas.y+l.y*k
    const X=Math.min(Math.max(x-170,0),1920-340),Y=Math.min(Math.max(y-230,0),1080-290)
    return page.screenshot({clip:{x:X,y:Y,width:340,height:290}})
  }
  const cases=[]
  for(const o of objects.filter(o=>o.type==='station')){
    const kind=prop(o,'kind'),tile={x:o.x/32,y:o.y/32}
    for(const e of equipment.filter(e=>e.station===kind)){
      await g((c,a)=>{
        c.active=undefined;c.path=[];c.pos={...a.tile};c.place=a.name;c.target=''
        Object.defineProperty(c.panel,'exercise',{configurable:true,value:a.e})
        document.querySelector('#ui')?.classList.add('performing')
        c.active={lift:{kind:'lift',at:c.elapsed,kg:20,reps:9999,exercise:a.id,success:true,viewers:0},audience:[],rep:0}
      },{tile,name:o.name,id:e.id,e})
      cases.push({label:`${o.name} ${e.id}`,png:await shot(tile)})
    }
  }
  await g(c=>{c.active=undefined;c.place='';c.pos={x:22,y:12}})
  // NPC seats and decks: the phone pose wherever the room has a seat, else the NPC's own pose there.
  for(const o of objects.filter(o=>o.type==='use')){
    const tile={x:o.x/32,y:o.y/32}
    await g((c,a)=>{
      const v=c.crowd.people[0]
      Object.assign(v,{path:[],state:'train',until:1e12,station:a.name,pos:{...a.tile},pose:a.pose})
    },{tile,name:o.name,pose:'phone'})
    const ok=await g((c,a)=>{const v=c.crowd.people[0];v.pose=c.crowd.poseAt({id:'pena'},a);return v.pose},o.name).catch(()=>'phone')
    cases.push({label:`${o.name} (npc ${ok})`,png:await shot(tile)})
  }
  for(let n=0;n*12<cases.length;n++){
    const part=cases.slice(n*12,n*12+12)
    const sheet=await page.evaluate(async part=>{
      const w=340,h=290,cols=4,c=document.createElement('canvas');c.width=w*cols;c.height=h*Math.ceil(part.length/cols)
      const x=c.getContext('2d')
      for(const [i,p] of part.entries()){
        const im=new Image();im.src='data:image/png;base64,'+p.png;await im.decode()
        x.drawImage(im,(i%cols)*w,Math.floor(i/cols)*h)
        x.fillStyle='#153b34';x.fillRect((i%cols)*w,Math.floor(i/cols)*h,w,22);x.fillStyle='#fff';x.font='bold 15px sans-serif';x.fillText(p.label,(i%cols)*w+6,Math.floor(i/cols)*h+16)
      }
      return c.toDataURL('image/png')
    },part.map(p=>({label:p.label,png:p.png.toString('base64')})))
    await writeFile(`${out}/live-${n}.png`,Buffer.from(sheet.split(',')[1],'base64'))
  }
  console.log(`${cases.length} cases → ${out}/live-*.png`)
}finally{await browser.close()}
if(errors.length){console.error(errors);process.exitCode=1}
