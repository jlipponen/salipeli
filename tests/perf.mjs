// Mobile performance readiness probe (package E, updated for the 240 m2 map + camera, package L5a). Headless desktop Chrome with phone emulation:
// useful for regressions and hot spots, NOT a physical-device sign-off (see docs/device-checklist.md).
//
//   BASE_URL=http://localhost:4199 node tests/perf.mjs            # all sections
//   BASE_URL=... node tests/perf.mjs fps load memory profile       # pick sections
//   PROFILE_URL=http://localhost:4179  # optional unminified build for readable CPU profile names
//   OUT=/tmp/salipeli-perf             # JSON results and .cpuprofile output (default /tmp/salipeli-perf)
//
// Instrumentation is injected by the test only (rAF counter, long tasks, canvas/getContext counter,
// blur-filter counter and a hook on Phaser.Game#boot); the production bundle is untouched.
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// The map and the game's own world projection (game/floor.ts: OX 760, OY 170, tile 37.46 x 17.52 logical).
// Stations are addressed by their unique map name; positions come from the same JSON the game loads.
const MAP=JSON.parse(readFileSync(new URL('../game/gym-240.json',import.meta.url),'utf8')).layers[0].objects
const stationInfo=n=>{const o=MAP.find(o=>o.type==='station'&&o.name===n);return o&&{name:n,kind:o.properties.find(p=>p.name==='kind').value,x:o.x/32,y:o.y/32}}
const stationsOf=kind=>MAP.filter(o=>o.type==='station'&&o.properties.find(p=>p.name==='kind').value===kind).map(o=>o.name)
const AREAS=MAP.filter(o=>o.type==='area').map(o=>o.name)
const world=p=>({x:760+(p.x-p.y)*37.46261,y:170+(p.x+p.y)*17.52461})

const BASE=process.env.BASE_URL||'http://localhost:4199/'
const PROFILE=process.env.PROFILE_URL||BASE
const OUT=process.env.OUT||'/tmp/salipeli-perf'
const sections=process.argv.slice(2).length?process.argv.slice(2):['fps','load','memory','churn','profile']
const RATES=(process.env.CPU_RATES||'1,4,6').split(',').map(Number)
const phone={viewport:{width:844,height:390},deviceScaleFactor:3,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'}
// Throughput in bytes/s, latency in ms (DevTools-style presets; documented in docs/perf.md).
const NETWORKS={
  'Fast 3G':{latency:562.5,downloadThroughput:1.44e6/8*.9,uploadThroughput:675e3/8*.9},
  'Slow 4G':{latency:150,downloadThroughput:1.6e6/8*.9,uploadThroughput:750e3/8*.9},
  '4G':{latency:85,downloadThroughput:9e6/8*.9,uploadThroughput:1.5e6/8*.9},
}

function instrument(experiment){
  const P=window.__perf={frames:[],long:[],contexts:{},blur:0,created:0,refs:[]}
  const loop=t=>{P.frames.push(t);if(P.frames.length>30000)P.frames.splice(0,10000);requestAnimationFrame(loop)}
  requestAnimationFrame(loop)
  try{new PerformanceObserver(l=>{for(const e of l.getEntries())P.long.push(e.duration)}).observe({type:'longtask',buffered:true})}catch{}
  const ce=Document.prototype.createElement
  Document.prototype.createElement=function(tag,...rest){
    const el=ce.call(this,tag,...rest)
    if(String(tag).toLowerCase()==='canvas'){P.created++;P.refs.push(new WeakRef(el))}
    return el
  }
  const seen=new WeakSet(), gc=HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext=function(...a){
    if(!seen.has(this)){seen.add(this);const k=this.width+'x'+this.height;P.contexts[k]=(P.contexts[k]||0)+1}
    return gc.apply(this,a)
  }
  const d=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,'filter')
  if(d?.set)Object.defineProperty(CanvasRenderingContext2D.prototype,'filter',{...d,set(v){if(String(v).includes('blur'))P.blur++;d.set.call(this,v)}})
  // Capture the Phaser.Game instance when the bundle publishes window.Phaser (test-only hook).
  Object.defineProperty(window,'Phaser',{configurable:true,get(){return undefined},set(v){
    Object.defineProperty(window,'Phaser',{configurable:true,writable:true,value:v})
    const boot=v.Game.prototype.boot
    v.Game.prototype.boot=function(...a){window.__perfGame=this;return boot.apply(this,a)}
  }})
  P.state=()=>{
    const g=window.__perfGame, gym=g?.scene.getScene?.('Gym')
    return {textures:g?Object.keys(g.textures.list).length:0,scenes:g?g.scene.scenes.length:0,
      children:gym?.children?.list.length??0,domNodes:document.getElementsByTagName('*').length,
      domCanvases:document.querySelectorAll('canvas').length,created:P.created,liveCanvases:P.refs.filter(r=>r.deref()).length,
      canvasPool:window.Phaser?.Display?.Canvas?.CanvasPool?.total?.()??null,blur:P.blur,contexts:{...P.contexts}}
  }
}

const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
const results={base:BASE,experiment:process.env.EXPERIMENT||'',date:new Date().toISOString(),chrome:browser.version(),emulation:phone,sections:{}}
await mkdir(OUT,{recursive:true})
const errors=[]

async function open(url=BASE){
  const context=await browser.newContext(phone)
  await context.addInitScript(instrument,process.env.EXPERIMENT||'')
  const page=await context.newPage()
  page.on('pageerror',e=>{console.error('pageerror',e.message);errors.push(e.message)})
  page.setDefaultTimeout(20000)
  const cdp=await context.newCDPSession(page)
  return {context,page,cdp,url}
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const click=(page,sel)=>page.evaluate(s=>{const b=document.querySelector(s);if(!b)throw Error('missing '+s);b.click()},sel)
// The deck has no % presets: step the kg control to about `share` of Wmax (max load is 1.25 × Wmax).
const weigh=(page,share)=>page.evaluate(share=>{
  const p=__perfGame.scene.getScene('Gym').panel, target=Math.max(2.5,Math.ceil(p.max/1.25*share/2.5)*2.5)
  for(let i=0;i<200&&p.kg!==target;i++){const b=document.querySelector(`[data-do=kg][data-value="${p.kg<target?1:-1}"]`);if(!b||b.disabled)break;b.click()}
},share)
// Wait without leaving ElementHandles behind (they would show up as retained DOM nodes).
async function until(page,sel,timeout=20000){const h=await page.waitForFunction(s=>!!document.querySelector(s),sel,{timeout,polling:100});await h.dispose()}

// dom=true avoids Playwright element handles so retained-node counts reflect only the app.
async function start(page,id,nick='Mittari',dom=false){
  await until(page,'.roster')
  if(dom)await page.evaluate(([id,nick])=>{document.querySelector(`.fighter.${id}`).click();document.querySelector('#login input').value=nick;document.querySelector('button[type=submit]').click()},[id,nick])
  else{
    await page.locator(`.fighter.${id}`).tap()
    await page.locator('#login input').fill(nick)
    await page.locator('button[type=submit]').tap()
  }
  await until(page,'.labels [data-value="bench-1"]')
  await sleep(400)
}
const gymState=page=>page.evaluate(()=>{const g=__perfGame.scene.getScene('Gym');return {path:g.path.length,panel:g.panel.open,pos:{x:g.pos.x,y:g.pos.y},cam:{cx:g.cam.cx,cy:g.cam.cy,z:g.cam.z,free:g.cam.free},
  people:g.crowd.people.map(v=>({x:v.pos.x,y:v.pos.y,state:v.state}))}})
// Tap a station by its unique name (the label button works whether or not the label is currently shown;
// the game pans the camera to follow the walk). Resolves true once its deck is open.
async function walkTo(page,name,timeout=25000){
  await click(page,`[data-do=station][data-value="${name}"]`)
  const t=Date.now()
  while(Date.now()-t<timeout){
    const s=await gymState(page)
    if(s.panel===name)return true
    if(!s.path&&!s.panel&&Date.now()-t>700)return false // refused: busy machine or frozen
    await sleep(120)
  }
  return false
}
// Walk to the first free station of the list and wait for its exercise panel.
async function station(page,names=['rack-1','bench-1','dumbbells-1','press-1','cable-low','extension-1','rack-2','bench-2']){
  for(const n of names)if(await walkTo(page,n))return n
  throw Error('No free station')
}
// The two stations farthest apart on the floor: a walk between them crosses the whole hall.
const FAR=(()=>{const all=MAP.filter(o=>o.type==='station'&&o.properties.find(p=>p.name==='kind').value!=='platform').map(o=>stationInfo(o.name));let best
  for(const a of all)for(const b of all){const d=Math.hypot(a.x-b.x,a.y-b.y);if(!best||d>best.d)best={a:a.name,b:b.name,d}}
  return best})()
// Mid-hall stations for short hops.
const HOPS=['bench-1','cable-low','dumbbells-1','press-1','extension-1','rack-1']
async function crossHall(page,legs=3){for(let i=0;i<legs;i++)await walkTo(page,i%2?FAR.a:FAR.b)}
async function chips(page,rounds=1,dwell=1700){for(let r=0;r<rounds;r++)for(const a of AREAS){await click(page,`[data-do=area][data-value="${a}"]`);await sleep(dwell)}}
async function liftAndWait(page){
  await click(page,'[data-do=lift]')
  await until(page,'#roar:enabled',30000)
}
async function finish(page){
  await click(page,'[data-do=pause]')
  await click(page,'.pauseActions [data-do=finish]')
  await until(page,'.recap')
}
function stats(frames,long,ms){
  const d=[];for(let i=1;i<frames.length;i++)d.push(frames[i]-frames[i-1])
  const s=[...d].sort((a,b)=>a-b), q=p=>s[Math.min(s.length-1,Math.floor(p*s.length))]??NaN
  const span=frames.length>1?frames.at(-1)-frames[0]:ms
  return {frames:d.length,avgFps:+(d.length*1000/span).toFixed(1),medianFps:+(1000/q(.5)).toFixed(1),
    p95ms:+q(.95).toFixed(1),maxMs:+(s.at(-1)??0).toFixed(1),over33:d.filter(x=>x>34).length,
    pctUnder30:+(100*d.filter(x=>x>34).length/Math.max(1,d.length)).toFixed(1),
    longTasks:long.length,longTaskMs:Math.round(long.reduce((a,b)=>a+b,0))}
}
const metrics=async cdp=>cdp?Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value])):{}
async function sample(page,ms,during,cdp){
  const m0=await metrics(cdp)
  const before=await page.evaluate(()=>{__perf.frames.length=0;__perf.long.length=0;return __perf.state()})
  const t=Date.now()
  if(during)await during()
  const rest=ms-(Date.now()-t); if(rest>0)await sleep(rest)
  const {frames,long,after}=await page.evaluate(()=>({frames:__perf.frames.slice(),long:__perf.long.slice(),after:__perf.state()}))
  const sec=(Date.now()-t)/1000, m1=await metrics(cdp)
  // Main-thread milliseconds per wall-clock second (throttled time), by category.
  const per=k=>m1[k]===undefined?undefined:+((m1[k]-m0[k])*1000/sec).toFixed(1)
  const mainThread={task:per('TaskDuration'),script:per('ScriptDuration'),style:per('RecalcStyleDuration'),layout:per('LayoutDuration')}
  const ctxs=o=>Object.values(o).reduce((a,b)=>a+b,0), newCtx=ctxs(after.contexts)-ctxs(before.contexts)
  return {...stats(frames,long,ms),seconds:+sec.toFixed(1),newContextsPerSec:+(newCtx/sec).toFixed(1),
    shadowBlurPerSec:+((after.blur-before.blur)/sec).toFixed(1),canvasCreatedPerSec:+((after.created-before.created)/sec).toFixed(1),
    textures:after.textures,mainThreadMsPerSec:mainThread}
}

// ---------- FPS under CPU throttling ----------
if(sections.includes('fps')){
  const out=results.sections.fps={}
  for(const rate of RATES){
    const {context,page,cdp}=await open()
    await page.goto(BASE);await start(page,'make')
    await cdp.send('Emulation.setCPUThrottlingRate',{rate});await cdp.send('Performance.enable')
    const r=out[`${rate}x`]={}
    r.idle=await sample(page,5000,null,cdp)
    // Walking across the hall: a full-length path between the two stations farthest apart, camera following.
    r.cross=await sample(page,8000,()=>crossHall(page,3),cdp)
    // Short hops between neighbouring stations (labels re-laid out, camera nudging).
    r.hops=await sample(page,7000,async()=>{for(const n of HOPS)await walkTo(page,n,6000)},cdp)
    // Area chips: the camera glides over the whole world, every actor and the room culled differently.
    r.chips=await sample(page,AREAS.length*1700+500,()=>chips(page),cdp)
    // Crowded lifting area: stand at the free rack/bench/dumbbell spot with the most NPCs within viewer range.
    const s0=await gymState(page)
    const pick=await page.evaluate(([cands,s0])=>{const g=__perfGame.scene.getScene('Gym');let best
      for(const c of cands){if(g.crowd.busy(c.name))continue
        const n=g.crowd.people.filter(v=>Math.hypot(v.pos.x-c.x,v.pos.y-c.y)<5).length
        if(!best||n>best.n)best={name:c.name,n}}
      return best},[['rack-1','rack-2','rack-3','bench-1','bench-2','dumbbells-1','press-1','cable-low'].map(stationInfo),s0])
    const at=await station(page,[pick?.name,'rack-1','bench-1'].filter(Boolean))
    await click(page,'[data-do=roar]');await sleep(150)
    await weigh(page,1)
    for(let i=0;i<7;i++)await click(page,'[data-do=reps][data-value="1"]')
    const watchers=await page.locator('#watchers').innerText().catch(()=>'')
    r.lift=await sample(page,6500,()=>click(page,'[data-do=lift]'),cdp)
    r.lift.station=at;r.lift.npcsNear=pick?.n;r.lift.watchers=watchers.trim()
    await until(page,'#roar:enabled',40000)
    await finish(page)
    r.result=await sample(page,4000,null,cdp)
    console.log(`fps ${rate}x`,JSON.stringify(Object.fromEntries(Object.entries(r).map(([k,v])=>[k,[v.medianFps,v.p95ms,v.pctUnder30,v.newContextsPerSec,v.shadowBlurPerSec,v.mainThreadMsPerSec.task,v.mainThreadMsPerSec.style]]))))
    await context.close()
  }
}

// ---------- Cold load with network + 4x CPU throttling ----------
if(sections.includes('load')){
  const out=results.sections.load={}
  for(const [name,net] of Object.entries(NETWORKS)){
    const {context,page,cdp}=await open()
    await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
    await cdp.send('Network.emulateNetworkConditions',{offline:false,...net})
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
    const urls=new Map(), bytes={}
    cdp.on('Network.responseReceived',e=>urls.set(e.requestId,e.response.url))
    cdp.on('Network.loadingFinished',e=>{bytes[e.requestId]=e.encodedDataLength})
    const t0=Date.now()
    await page.goto(BASE,{waitUntil:'commit',timeout:120000})
    await page.waitForFunction(()=>document.querySelectorAll('.fighter canvas').length===5&&document.fonts.status==='loaded',null,{timeout:120000,polling:100})
    const roster=Date.now()-t0
    const nav=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];const fcp=performance.getEntriesByName('first-contentful-paint')[0];return {dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd),fcp:Math.round(fcp?.startTime??0)}})
    await sleep(500)
    const menuBytes=Object.values(bytes).reduce((a,b)=>a+b,0)
    // First workout fetches and decodes the room WebP; measure submit -> walkable floor.
    await page.locator('.fighter.tuula').tap();await page.locator('#login input').fill('Mittari')
    const t1=Date.now();await page.locator('button[type=submit]').tap()
    await page.locator('.labels [data-value="bench-1"]').waitFor({state:'attached',timeout:120000})
    await page.waitForFunction(()=>!document.querySelector('#modal .starting'),null,{timeout:120000})
    const floor=Date.now()-t1
    await sleep(300)
    const files=[...urls].map(([id,url])=>({url:url.replace(BASE.replace(/\/$/,''),''),bytes:bytes[id]??0}))
    const total=files.reduce((a,f)=>a+f.bytes,0)
    out[name]={network:net,cpu:'4x',rosterInteractiveMs:roster,...nav,menuBytes,firstWorkoutFloorMs:floor,totalBytes:total,files}
    console.log(`load ${name}: roster ${roster} ms, fcp ${nav.fcp}, menu ${menuBytes} B, first floor +${floor} ms, total ${total} B`)
    await context.close()
  }
  // Same payload as a compressing CDN would send (vite preview does not gzip).
  const {readdir,readFile}=await import('node:fs/promises')
  const dir=process.env.DIST||'/tmp/salipeli-e/assets'
  try{
    let raw=0,gz=0;const list=[]
    for(const f of await readdir(dir)){const b=await readFile(`${dir}/${f}`);const g=gzipSync(b,{level:9}).length;list.push({f,raw:b.length,gzip:g});raw+=b.length;gz+=Math.min(g,b.length)}
    results.sections.payload={dir,raw,gzipBest:gz,list}
    console.log(`payload ${dir}: raw ${raw} B, gzip ${gz} B (all assets incl. unused .woff fallbacks)`)
  }catch(e){console.warn('payload: cannot read',dir,e.message)}
}

// ---------- 10 consecutive workouts: memory, DOM, canvases, listeners ----------
if(sections.includes('memory')){
  const {context,page,cdp}=await open()
  await cdp.send('Performance.enable')
  await page.goto(BASE);await until(page,'.roster')
  const roster=['make','jonna','tuula','tiina','kalle']
  const listeners=async()=>{
    const r={}
    for(const [k,expr] of Object.entries({window:'window',document:'document',canvas:"document.querySelector('#world canvas')",ui:"document.querySelector('#ui')"})){
      const {result}=await cdp.send('Runtime.evaluate',{expression:expr})
      r[k]=result.objectId?(await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId})).listeners.length:null
      if(result.objectId)await cdp.send('Runtime.releaseObject',{objectId:result.objectId})
    }
    return r
  }
  const snap=async label=>{
    await cdp.send('HeapProfiler.collectGarbage');await sleep(200);await cdp.send('HeapProfiler.collectGarbage')
    const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
    const s=await page.evaluate(()=>__perf.state())
    return {label,heapMB:+(m.JSHeapUsedSize/1048576).toFixed(2),nodes:m.Nodes,jsListeners:m.JSEventListeners,documents:m.Documents,
      textures:s.textures,scenes:s.scenes,domCanvases:s.domCanvases,liveCanvases:s.liveCanvases,canvasPool:s.canvasPool,canvasesCreated:s.created,contexts:Object.values(s.contexts).reduce((a,b)=>a+b,0),
      listeners:await listeners()}
  }
  const rows=[await snap('menu')]
  for(let i=0;i<Number(process.env.REPLAYS||10);i++){
    await start(page,roster[i%5],'Kierros'+i,true)
    await station(page)
    await weigh(page,.5)
    for(let k=0;k<7;k++)await click(page,'[data-do=reps][data-value="-1"]')
    await liftAndWait(page)
    await sleep(800)
    const inGame=await snap(`workout ${i+1} floor`)
    await finish(page);await sleep(800)
    await click(page,'[data-do=again]');await until(page,'.roster');await sleep(300)
    const back=await snap(`after replay ${i+1}`)
    rows.push(inGame,back)
    console.log(`memory ${i+1}: floor heap ${inGame.heapMB} MB tex ${inGame.textures} | menu heap ${back.heapMB} MB nodes ${back.nodes} listeners ${back.jsListeners} tex ${back.textures} scenes ${back.scenes} live canvases ${back.liveCanvases} pool ${back.canvasPool} win/doc/canvas/ui ${JSON.stringify(back.listeners)}`)
  }
  results.sections.memory=rows
  await context.close()
}

// ---------- Canvas / texture churn over one minute of play ----------
// The old body-frame LRU is gone with the new actor art; what is left to watch is whether walking across the
// hall and panning the camera keeps creating canvases/contexts or textures, and how often the shadow blur repaints.
if(sections.includes('churn')){
  const {context,page}=await open()
  await page.goto(BASE);await start(page,'make')
  const windows=[]
  for(let w=0;w<6;w++){
    const a=await page.evaluate(()=>__perf.state())
    const t=Date.now()
    if(w%2===0)await crossHall(page,3);else{await chips(page,1,1500);await walkTo(page,HOPS[w%HOPS.length],8000)}
    while(Date.now()-t<10000)await sleep(100)
    const b=await page.evaluate(()=>__perf.state())
    const ctxs=o=>Object.values(o).reduce((x,y)=>x+y,0)
    windows.push({window:`${w*10}-${w*10+10}s`,scenario:w%2===0?'walk across hall':'area chips + hop',newContexts:ctxs(b.contexts)-ctxs(a.contexts),newTextures:b.textures-a.textures,shadowRepaints:b.blur-a.blur,textures:b.textures,children:b.children})
  }
  results.sections.churn=windows
  console.log('churn (10 s windows): new contexts',windows.map(w=>w.newContexts).join(' '),'| new textures',windows.map(w=>w.newTextures).join(' '),'| shadow repaints',windows.map(w=>w.shadowRepaints).join(' '),'| display objects',windows.map(w=>w.children).join(' '))
  await context.close()
}

// ---------- CPU profile of crossing the hall, chip pans + crowded lift at 4x ----------
if(sections.includes('profile')){
  const {context,page,cdp}=await open(PROFILE)
  await page.goto(PROFILE);await start(page,'make')
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:200})
  await cdp.send('Profiler.start')
  await crossHall(page,3);await chips(page,1,1200)
  await station(page);await click(page,'[data-do=roar]');await weigh(page,1)
  for(let i=0;i<7;i++)await click(page,'[data-do=reps][data-value="1"]')
  await click(page,'[data-do=lift]');await sleep(6000)
  const {profile}=await cdp.send('Profiler.stop')
  await writeFile(`${OUT}/walk-lift-4x.cpuprofile`,JSON.stringify(profile))
  // Self and inclusive time per function (sample-weighted).
  const byId=new Map(profile.nodes.map(n=>[n.id,n])), parent=new Map()
  for(const n of profile.nodes)for(const c of n.children??[])parent.set(c,n.id)
  const selfT=new Map()
  profile.samples.forEach((id,i)=>selfT.set(id,(selfT.get(id)||0)+(profile.timeDeltas[i]||0)/1000))
  const name=n=>{const f=n.callFrame;const file=f.url.split('/').pop()||'';return `${f.functionName||'(anonymous)'} ${file}${file?':'+(f.lineNumber+1):''}`}
  const self=new Map(), incl=new Map(), byFile=new Map()
  let total=0
  for(const [id,ms] of selfT){
    total+=ms
    const n=byId.get(id), k=name(n);self.set(k,(self.get(k)||0)+ms)
    const file=n.callFrame.url?(n.callFrame.url.split('/').pop().replace(/-[\w-]{8}\.js$/,'.js')):n.callFrame.functionName
    byFile.set(file,(byFile.get(file)||0)+ms)
    const seen=new Set();let cur=id
    while(cur!==undefined){const k2=name(byId.get(cur));if(!seen.has(k2)){seen.add(k2);incl.set(k2,(incl.get(k2)||0)+ms)};cur=parent.get(cur)}
  }
  const top=(m,n)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>({fn:k,ms:Math.round(v),pct:+(100*v/total).toFixed(1)}))
  results.sections.profile={url:PROFILE,totalMs:Math.round(total),byFile:top(byFile,10),self:top(self,30),inclusive:top(incl,40)}
  console.log('profile self top 15:');for(const r of results.sections.profile.self.slice(0,15))console.log(`  ${r.pct}%\t${r.ms} ms\t${r.fn}`)
  await context.close()
}

results.errors=errors
await writeFile(`${OUT}/results.json`,JSON.stringify(results,null,1))
console.log(`Results in ${OUT}/results.json${errors.length?` — ${errors.length} page errors`:''}`)
await browser.close()
if(errors.length)process.exitCode=1
