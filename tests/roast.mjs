// Early-exit roast (L8) on the production build. Usage: BASE_URL=http://localhost:4198/ node tests/roast.mjs
// Same harness style as flows.mjs: fixed crypto seed, fake clock, Phaser scene handle. CAPS=dir saves screenshots.
// Playwright's fake clock, and a handle on the running Phaser scene captured through the
// Phaser global during init. The game ships no debug hooks.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

// Independent copy of the shared rules for comparing visible results with replay().
const bundled=await build({entryPoints:[new URL('../shared/scoring.ts',import.meta.url).pathname],bundle:true,format:'esm',write:false,logLevel:'silent'})
const scoring=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'))
const {replay,maxKg,exercises}=scoring
const b=(await import('../shared/balance.json',{with:{type:'json'}})).default
const chars=(await import('data:text/javascript;base64,'+Buffer.from((await build({entryPoints:[new URL('../shared/types.ts',import.meta.url).pathname],bundle:true,format:'esm',write:false,logLevel:'silent'})).outputFiles[0].text).toString('base64'))).characters
const character=id=>chars.find(c=>c.id===id)
const fiNumber=n=>n.toLocaleString('fi-FI',{maximumFractionDigits:2})
const plain=s=>s.replace(/[\u2212]/g,'-').replace(/[\s\u00a0\u202f]/g,'')

const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
const BASE=process.env.BASE_URL||'http://localhost:4175/'
// The map and the world projection (floor.ts: OX 760, OY 170) for finding things on screen.
const map=(await import('../game/gym-240.json',{with:{type:'json'}})).default
const spot=name=>{const o=map.layers[0].objects.find(o=>o.point&&o.name===name&&o.type!=='prop')??map.layers[0].objects.find(o=>o.point&&o.name===name);return {x:o.x/32,y:o.y/32}}
const world=p=>({x:760+(p.x-p.y)*37.46261,y:170+(p.x+p.y)*17.52461})
const zone=lane=>{const o=map.layers[0].objects.find(o=>o.type==='hazard'&&o.properties.some(p=>p.value===lane));return {x:o.x/32,y:o.y/32,w:o.width/32,h:o.height/32}}
const inside=(z,p)=>p.x>=z.x&&p.x<z.x+z.w&&p.y>=z.y&&p.y<z.y+z.h

async function open(viewport={width:960,height:540}){
  const page=await browser.newPage({viewport,hasTouch:true})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  await page.clock.install({time:0})
  await page.addInitScript(()=>{
    crypto.getRandomValues=a=>{a.fill(12345);return a}
    // Net click listeners on canvases, to catch leaks across replays.
    window.__clicks=0
    const add=HTMLCanvasElement.prototype.addEventListener,remove=HTMLCanvasElement.prototype.removeEventListener
    HTMLCanvasElement.prototype.addEventListener=function(t,f,o){if(t==='click')window.__clicks++;return add.call(this,t,f,o)}
    HTMLCanvasElement.prototype.removeEventListener=function(t,f,o){if(t==='click')window.__clicks--;return remove.call(this,t,f,o)}
    let P
    Object.defineProperty(window,'Phaser',{configurable:true,get(){return P},set(v){
      P=v
      const init=v.Scenes.Systems.prototype.init
      v.Scenes.Systems.prototype.init=function(game){
        if(this.settings.key==='Gym')window.__gym=this.scene
        return init.call(this,game)
      }
    }})
  })
  await page.goto(BASE)
  await page.clock.runFor(300)
  await page.locator('.fighter canvas').first().waitFor()
  const t={page,errors}
  t.adv=async ms=>{while(ms>0){const s=Math.min(ms,1000);await page.clock.runFor(s);ms-=s}}
  t.g=(fn,arg)=>page.evaluate(`(${fn})(window.__gym,${JSON.stringify(arg)})`)
  t.until=async(fn,max=30000,arg)=>{
    for(let waited=0;waited<=max;waited+=50){if(await t.g(fn,arg))return waited;await page.clock.runFor(50)}
    const c=await t.g(g=>({elapsed:g.elapsed,phase:g.crowd.phase(g.elapsed),lane:g.crowd.lane,lifter:g.crowd.lifting&&{id:g.crowd.lifting.id,state:g.crowd.lifting.state,until:g.crowd.lifting.until,path:g.crowd.lifting.path.length,pos:g.crowd.lifting.pos}}))
    throw Error(`Timed out: ${fn} ${JSON.stringify(c)}`)
  }
  t.S=()=>t.g(g=>({elapsed:g.elapsed,state:g.state,log:g.log,path:g.path.length,tiles:g.path.map(p=>({...p})),target:g.target,place:g.place,frozen:g.frozen,collapsed:g.collapsed,active:!!g.active,plate:!!g.plate,pos:{x:g.pos.x,y:g.pos.y},panel:g.panel.open,finished:g.finished,cam:{cx:g.cam.cx,cy:g.cam.cy,z:g.cam.z,free:g.cam.free}}))
  t.tap=sel=>page.locator(sel).tap()
  t.start=async(id,nick='Testi')=>{
    await page.locator(`.fighter.${id}`).tap()
    await page.locator('input').fill(nick)
    await page.locator('button[type=submit]').tap()
    for(let i=0;i<100&&!await page.locator('.labels button:not(.off)').count();i++)await page.clock.runFor(50)
    await page.locator('.labels button:not(.off)').first().waitFor()
    await t.g(g=>{
      window.__said=[];window.__pops=[];window.__done=[];window.__fatigue=[]
      const say=g.art.say.bind(g.art),pop=g.art.pop.bind(g.art),person=g.art.person.bind(g.art),complete=g.complete
      g.art.say=(id,pos,msg,...r)=>{window.__said.push({id,msg,at:g.elapsed});return say(id,pos,msg,...r)}
      g.art.pop=(pos,d,...r)=>{window.__pops.push({d,at:g.elapsed});return pop(pos,d,...r)}
      g.art.person=(id,pos,pose,f,l,st,now,fatigue,...r)=>{if(id===g.c.id)window.__fatigue.push(fatigue);return person(id,pos,pose,f,l,st,now,fatigue,...r)}
      g.complete=(r,log,d)=>{window.__done.push({r,log:[...log],d});return complete(r,log,d)}
    })
  }
  // Freeze every visitor away from the action (back room); optionally keep some at given tiles as viewers.
  t.quiet=(viewers=[])=>t.g((g,viewers)=>{
    g.crowd.due=1e12;g.crowd.nextTalk=1e12
    const far=[{x:3,y:1},{x:5,y:2},{x:6,y:4},{x:4,y:3},{x:7,y:2}]
    g.crowd.people.forEach((v,i)=>{
      const spot=viewers[i]
      Object.assign(v,{path:[],state:'rest',until:1e12,station:'',pose:'idle',attention:spot?0:1e12,pos:{...(spot??far[i])}})
    })
  },viewers)
  t.outcome=ok=>t.g((g,ok)=>{g.rnd=()=>ok?0.99999:0},ok)
  // Start an NPC platform lift now, on the given lane (the lane is otherwise random); no other lifts follow.
  t.lane=async lane=>{
    await t.g(g=>{g.crowd.due=g.elapsed})
    await t.until(g=>g.crowd.lifting,3000)
    await t.g((g,lane)=>{const c=g.crowd;c.lane=lane;c.send(c.lifting,g.elapsed,lane);c.due=1e12},lane)
  }
  // Logical 960×540 position of a tile, and the client position of a logical point.
  t.logical=p=>t.g((g,w)=>g.cam.toScreen(w),world(p))
  t.client=async l=>{const r=await page.locator('#world canvas').boundingBox();return {x:r.x+l.x*r.width/960,y:r.y+l.y*r.height/540}}
  t.screen=async p=>t.client(await t.logical(p))
  // Pan the camera to a tile the way an area chip does, and let it settle.
  t.look=async p=>{await t.g((g,w)=>g.cam.panTo(w),world(p));await t.adv(1500)}
  const comfy=l=>l.x>70&&l.x<890&&l.y>140&&l.y<430
  t.floor=async p=>{
    if(!comfy(await t.logical(p)))await t.look(p)
    const s=await t.screen(p)
    const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.tagName,s)
    assert.equal(hit,'CANVAS',`floor tile ${p.x},${p.y} is covered by ${hit}`)
    await page.mouse.click(s.x,s.y)
  }
  // Tap a station: its label when shown, else pan there; a hidden label falls back to the machine itself.
  t.walkTo=async name=>{
    const sel=`.labels [data-value="${name}"]`
    if(!await page.locator(sel).isVisible()){await t.look(spot(name));await t.adv(100)}
    if(await page.locator(sel).isVisible()){await t.tap(sel+' span');return}
    const s=await t.client(await t.g((g,w)=>g.cam.toScreen({x:w.x,y:w.y-14}),world(spot(name))))
    await page.mouse.click(s.x,s.y)
  }
  t.station=async name=>{
    await t.walkTo(name)
    await t.until(g=>g.panel.open,20000)
    assert.equal(await t.g(g=>g.panel.open),name)
  }
  t.set=async({move,preset,reps,kg})=>{
    if(move)await t.tap(`[data-do=exercise][data-value=${move}]`)
    // No % presets on the deck: a preset is a target weight reached with the kg stepper.
    if(preset&&kg===undefined){
      const {c,e}=await t.g(g=>({c:g.c,e:g.panel.exercise.id}))
      const m=maxKg(c,exercises.find(x=>x.id===e)), max=Math.floor(b.maxLoad*m/b.kgStep)*b.kgStep, st=m*preset/100/b.kgStep
      kg=Math.min(max,Math.max(1,preset>=90?Math.ceil(st):Math.floor(st))*b.kgStep)
    }
    if(kg!==undefined)for(let i=0;i<200;i++){
      const now=await t.g(g=>g.panel.kg);if(now===kg)break
      await t.tap(`[data-do=kg][data-value="${now<kg?1:-1}"]`)
    }
    if(reps)for(let i=0;i<20;i++){
      const now=Number(await page.locator('#reps').innerText());if(now===reps)break
      await t.tap(`[data-do=reps][data-value="${now<reps?1:-1}"]`)
    }
  }
  t.lift=async opts=>{
    await t.set(opts)
    await t.tap('[data-do=lift]')
    await t.until(g=>!g.active,20000)
  }
  t.events=()=>page.evaluate(()=>({said:window.__said,pops:window.__pops,done:window.__done}))
  t.result=async()=>{
    await page.locator('.recap').waitFor()
    const rows=await page.locator('.breakdown div').allInnerTexts()
    return {rows,heading:await page.locator('h1.finish').innerText()}
  }
  // Proof screenshots only when asked (SHOTS=1); never touches the signed-off captures.
  t.shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:`${process.env.CAPTURE_DIR||'captures'}/b-${name}.png`})}
  t.close=async()=>{if(errors.length)throw errors[0];await page.close()}
  return t
}
const fi=(await import('../game/fi.json',{with:{type:'json'}})).default
const caps=process.env.CAPS
const shot=async(t,name)=>{await new Promise(r=>setTimeout(r,400));if(caps)await t.page.screenshot({path:`${caps}/${name}.png`})}
const pauseFinish=async t=>{await t.tap('[data-do=pause]');await t.tap('[data-do=finish]')}
const flows={
  async oneSetResume(){
    const t=await open({width:844,height:390});await t.start('jonna');await t.quiet()
    await t.station('bench-1');await t.outcome(true);await t.lift({preset:50,reps:2})
    await pauseFinish(t)
    const card=t.page.locator('.window.roast')
    await card.waitFor()
    assert.equal(await card.locator('.bubble p').innerText(),`“${fi.roast.bench}”`)
    assert.equal(await t.page.evaluate(()=>document.activeElement?.textContent),fi.roast.back,'primary button focused')
    assert.equal(await t.page.locator('.recap').count(),0)
    await shot(t,'roast-844x390-bench')
    const before=await t.S()
    await t.adv(5000)
    const during=await t.S()
    assert.equal(during.elapsed,before.elapsed,'active-time clock paused while the card shows')
    assert.equal(await t.g(g=>g.paused),true)
    await t.tap('.window.roast .primary')
    assert.equal(await t.page.locator('.window').count(),0)
    assert.equal(await t.g(g=>g.paused),false,'resumed')
    await t.adv(300)
    const after=await t.S()
    assert(after.elapsed>during.elapsed,'clock runs again');assert.equal(after.finished,false)
    assert.equal(after.log.filter(a=>a.kind==='lift').length,1,'workout intact')
    // Escape on the card also resumes; a second finish shows the card again.
    await pauseFinish(t);await card.waitFor();await t.page.keyboard.press('Escape')
    assert.equal(await t.g(g=>g.paused),false)
    await t.close()
  },
  async oneSetQuit(){
    const t=await open({width:1280,height:720});await t.start('make');await t.quiet()
    await t.station('bench-1');await t.outcome(true);await t.lift({preset:50,reps:2})
    await pauseFinish(t)
    await t.page.locator('.window.roast').waitFor()
    await shot(t,'roast-1280x720-bench')
    await t.tap('.window.roast [data-do=quit]')
    await t.page.locator('.recap').waitFor()
    assert.equal(await t.page.locator('.award h2').textContent(),fi.roast.short)
    await shot(t,'result-1280x720-kavaisija')
    const {done}=await t.events()
    assert.equal(done.length,1)
    const {r,log,d}=done[0]
    assert.equal(log.filter(a=>a.kind==='lift').length,1)
    const expected=replay(character('make'),log,d)
    assert.deepEqual({...r,boost:0,expires:0},{...expected,boost:0,expires:0},'score equals replay')
    const total=plain(await t.page.locator('.total b').innerText())
    assert.equal(total,plain(fiNumber(expected.score)))
    await t.close()
  },
  async exerciseVariants(){
    for(const [station,line] of [['rack-1',fi.roast.squat],['dumbbells-1',fi.roast.curl],['platform-1',fi.roast.platform]]){
      const t=await open();await t.start('kalle');await t.quiet()
      await t.station(station);await t.outcome(true)
      if(station==='dumbbells-1')await t.set({move:'curl'})
      if(station==='platform-1')await t.set({move:'deadlift'})
      await t.lift({preset:50,reps:2})
      await pauseFinish(t)
      assert.equal(await t.page.locator('.bubble p').innerText(),`“${line}”`,station)
      await t.close()
    }
  },
  async twoSetsNoRoast(){
    const t=await open();await t.start('jonna');await t.quiet()
    await t.station('bench-1');await t.outcome(true);await t.lift({preset:50,reps:2})
    if(!await t.g(g=>g.panel.open))await t.station('bench-1')
    await t.lift({preset:50,reps:2})
    await pauseFinish(t)
    await t.page.locator('.recap').waitFor()
    assert.equal(await t.page.locator('.roast').count(),0)
    assert.notEqual(await t.page.locator('.award h2').textContent(),fi.roast.short)
    await t.close()
  },
  async zeroSetsMild(){
    const t=await open({width:844,height:390});await t.start('jonna');await t.quiet()
    await pauseFinish(t)
    await t.page.locator('.window.roast').waitFor()
    assert.equal(await t.page.locator('.bubble p').innerText(),`“${fi.roast.none}”`)
    await shot(t,'roast-844x390-none')
    await t.tap('.window.roast [data-do=quit]')
    await t.page.locator('.recap').waitFor()
    assert.notEqual(await t.page.locator('.award h2').textContent(),fi.roast.short,'zero sets get no Käväisijä title')
    await t.close()
  },
  async portraitInterrupt(){
    const t=await open({width:844,height:390});await t.start('jonna');await t.quiet()
    await pauseFinish(t);await t.page.locator('.window.roast').waitFor()
    await t.page.setViewportSize({width:390,height:844});await t.adv(100)
    assert.equal(await t.page.locator('.window.pause:not(.roast)').count(),1,'portrait falls back to the pause menu')
    await t.page.setViewportSize({width:844,height:390});await t.adv(100)
    await t.tap('.pauseActions [data-do=finish]')
    await t.page.locator('.window.roast').waitFor()
    await t.close()
  },
}
const chosen=process.argv.slice(2)
let failed=0
for(const [name,flow] of Object.entries(flows)){
  if(chosen.length&&!chosen.includes(name))continue
  const t0=Date.now()
  try{await flow();console.log(`ok   ${name} (${Date.now()-t0} ms)`)}
  catch(e){failed++;console.log(`FAIL ${name}`);console.error(e)}
}
await browser.close()
if(failed){console.log(`${failed} flow(s) failed`);process.exit(1)}
