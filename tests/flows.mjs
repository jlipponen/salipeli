// Gameplay regression flows on the real production build with controlled time and randomness.
// Usage: BASE_URL=http://localhost:4175 node tests/flows.mjs [flow names…]
// Control lives only in this file: a fixed crypto seed (the workout seeds mulberry32 from it),
// Playwright's fake clock, and a handle on the running Phaser scene captured through the
// Phaser global during init. The game ships no debug hooks.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

// Independent copy of the shared rules for comparing visible results with replay().
const bundled=await build({entryPoints:[new URL('../shared/scoring.ts',import.meta.url).pathname],bundle:true,format:'esm',write:false,logLevel:'silent'})
const scoring=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'))
const {replay,maxKg,exercises,reach,risk}=scoring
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

// The old deck presets: n % of Wmax in plate steps (down below 90 %, up from 90 %), capped at the load limit.
const presetKg=(c,e,n)=>{
  const max=Math.floor(b.maxLoad*maxKg(c,e)/b.kgStep)*b.kgStep, s=maxKg(c,e)*n/100/b.kgStep
  return Math.min(max,Math.max(1,n>=90?Math.ceil(s):Math.floor(s))*b.kgStep)
}

async function open(viewport={width:960,height:540}){
  const page=await browser.newPage({viewport,hasTouch:true})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  await page.clock.install({time:0})
  await page.addInitScript(()=>{
    crypto.getRandomValues=a=>{a.fill(12345);return a}
    // Net camera press listeners on canvases, to catch leaks across replays.
    window.__clicks=0
    const add=HTMLCanvasElement.prototype.addEventListener,remove=HTMLCanvasElement.prototype.removeEventListener
    HTMLCanvasElement.prototype.addEventListener=function(t,f,o){if(t==='pointerdown')window.__clicks++;return add.call(this,t,f,o)}
    HTMLCanvasElement.prototype.removeEventListener=function(t,f,o){if(t==='pointerdown')window.__clicks--;return remove.call(this,t,f,o)}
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
      const speak=g.art.speak.bind(g.art)
      g.art.speak=(id,pos,msg,...r)=>{window.__said.push({id,msg,at:g.elapsed});return speak(id,pos,msg,...r)}
      g.art.pop=(pos,d,...r)=>{window.__pops.push({d,at:g.elapsed});return pop(pos,d,...r)}
      g.art.person=(id,pos,pose,f,l,st,now,fatigue,...r)=>{if(id===g.c.id)window.__fatigue.push(fatigue);return person(id,pos,pose,f,l,st,now,fatigue,...r)}
      g.complete=(r,log,d)=>{window.__done.push({r,log:[...log],d});return complete(r,log,d)}
    })
  }
  // Freeze every visitor away from the action (back room); optionally keep some at given tiles as viewers.
  t.quiet=(viewers=[])=>t.g((g,viewers)=>{
    g.crowd.due=1e12;g.crowd.nextTalk=1e12;g.crowd.scan=1e12;g.crowd.chats.length=0
    const far=[{x:3,y:1},{x:5,y:2},{x:6,y:4},{x:4,y:3},{x:7,y:2},{x:2,y:2},{x:6,y:1},{x:5,y:4},{x:3,y:4},{x:7,y:3},{x:9,y:1}]
    g.crowd.people.forEach((v,i)=>{
      const spot=viewers[i]
      // The regulars stand in the back room and are never picked for a lift (mate = busy talking), like the old cast of five.
      Object.assign(v,{path:[],mate:i>=5?v:undefined,state:'rest',until:1e12,station:'',pose:'idle',attention:spot?0:1e12,pos:{...(spot??far[i])}})
    })
  },viewers)
  t.outcome=ok=>t.g((g,ok)=>{g.rnd=()=>ok?0.99999:0},ok)
  // Start an NPC platform lift now, on the given lane (the lane is otherwise random); no other lifts follow.
  t.lane=async(lane,kind='snatch')=>{
    await t.g(g=>{g.crowd.due=g.elapsed})
    await t.until(g=>g.crowd.lifting,3000)
    await t.g((g,a)=>{const c=g.crowd;c.lane=a.lane;c.kind=a.kind;c.send(c.lifting,g.elapsed,a.lane);c.due=1e12},{lane,kind})
  }
  // Logical 960×540 position of a tile, and the client position of a logical point.
  t.logical=p=>t.g((g,w)=>g.cam.toScreen(w),world(p))
  t.client=async l=>{const r=await page.locator('#ui').boundingBox();return {x:r.x+l.x*r.width/960,y:r.y+l.y*r.height/540}}
  t.screen=async p=>t.client(await t.logical(p))
  // Pan the camera to a tile the way an area chip does, and let it settle.
  t.look=async p=>{await t.g((g,w)=>g.cam.panTo(w),world(p));await t.adv(1500)}
  const comfy=l=>l.x>70&&l.x<890&&l.y>140&&l.y<430
  t.floor=async p=>{
    if(!comfy(await t.logical(p)))await t.look(p)
    // Compute and dispatch in one frame while the camera follows the player.
    await t.g((g,w)=>{
      const l=g.cam.toScreen(w),r=document.querySelector('#ui').getBoundingClientRect()
      g.tap({clientX:r.x+l.x*r.width/960,clientY:r.y+l.y*r.height/540})
    },world(p))
  }
  // Finish from the pause menu; after 0–1 sets the roast card (L8) asks first, so confirm "Lopeta silti".
  t.finish=async()=>{
    await t.tap('[data-do=finish]')
    const quit=page.locator('[data-do=quit]')
    if(await quit.waitFor({state:'visible',timeout:400}).then(()=>true,()=>false))await t.tap('[data-do=quit]')
  }
  // Tap a station: its label when shown, else pan there; a hidden label falls back to the machine itself.
  t.walkTo=async name=>{
    const sel=`.labels [data-value="${name}"]`
    if(!await page.locator(sel).isVisible()){await t.look(spot(name));await t.adv(100)}
    // Tap the visible name tag (what a player taps); the wider hit box can sit under a neighbour's tag.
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
    // The deck has no % presets any more: a preset is a target weight reached with the kg stepper.
    if(preset&&kg===undefined){
      const {c,e}=await t.g(g=>({c:g.c,e:g.panel.exercise.id}))
      kg=presetKg(c,exercises.find(x=>x.id===e),preset)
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

// Visible breakdown must equal replay(character, log, duration) from shared/scoring.ts.
async function checkBreakdown(t,id){
  const {rows}=await t.result()
  const done=(await t.events()).done
  assert.equal(done.length,1,'complete() exactly once')
  const {r,log,d}=done[0]
  const expected=replay(character(id),log,d)
  assert.deepEqual({...r,boost:0,expires:0},{...expected,boost:0,expires:0},'result state equals replay')
  const values=rows.map(row=>plain(row.split('\n').pop()))
  assert.equal(values[0],plain(fiNumber(expected.points)),'sets')
  assert.equal(values[1],plain('× '+fiNumber(expected.multiplier)),'multiplier')
  assert.equal(values[2],plain(fiNumber(expected.show)),'show')
  assert.equal(values[3],plain(fiNumber(-Math.abs(expected.fines)||0)),'fines')
  if(expected.lost)assert.equal(values[4],plain(fiNumber(-Math.round(expected.lost))),'exhaustion')
  assert.equal(values.at(-1),plain(fiNumber(expected.score)),'total')
  // Every scoring event pops exactly once, and the pops add up to the total.
  const {pops}=await t.events()
  assert.equal(pops.length,log.filter(a=>['lift','cross','plate'].includes(a.kind)).length+(expected.lost&&log.at(-1).kind!=='lift'?1:0),'one pop per scoring event')
  assert.equal(pops.reduce((sum,p)=>sum+p.d,0),expected.score,'pops sum to the total')
  return {expected,log}
}

const lane2=zone('platform-2')
const flows={
  async mobileFloor(){
    const t=await open({width:844,height:390})
    // A nickname is required: an empty one asks for it instead of starting.
    await t.page.locator('.fighter.tuula').tap();await t.page.locator('button[type=submit]').tap()
    assert.equal(await t.page.locator('#notice').innerText(),'Valitse nimimerkki ennen treeniä.')
    assert.equal(await t.page.locator('#login input:focus').count(),1)
    assert.equal(await t.page.locator('.playing').count(),0)
    await t.start('tuula')
    const canvas=await t.page.locator('#world canvas').boundingBox()
    assert(Math.abs(canvas.width-844)<1&&Math.abs(canvas.height-390)<1)
    const goal={x:25,y:9},p=await t.screen(goal)
    await t.page.touchscreen.tap(p.x,p.y)
    await t.until(g=>!g.path.length)
    assert.deepEqual((await t.S()).pos,goal)
    assert.equal((await t.S()).panel,'')
    await t.tap('.areas [data-value=lifting]');await t.adv(2000)
    for(const [worldPoint,selector] of [[{x:410,y:240},'.posters img'],[{x:210,y:335},'#scores']]){
      const pos=await t.client(await t.g((g,w)=>g.cam.toScreen(w),worldPoint))
      await t.page.touchscreen.tap(pos.x,pos.y)
      await t.page.locator(selector).first().waitFor()
      assert(await t.g(g=>g.paused))
      await t.tap('#modal [data-do=close]')
      await t.tap('.pauseActions [data-do=close]')
    }
    await t.close()
  },
  async busyAndRoutes(){
    const t=await open();await t.start('jonna')
    // The phone visitor starts on the bench by the door: denied, with a reserved label and the busy line.
    // Look at the benches first.
    await t.look(spot('bench-5'));await t.adv(100)
    assert.equal(await t.page.locator('.labels [data-value=bench-5]').getAttribute('class'),'reserved')
    await t.tap('.labels [data-value=bench-5] span')
    let s=await t.S()
    assert.equal(s.path,0);assert.equal(s.target,'')
    let ev=await t.events()
    // Other visitors may chat while the camera pans to the benches; only the busy line matters here.
    assert.deepEqual(ev.said.filter(e=>e.msg==='Hetki vielä!').map(e=>[e.id,e.msg]),[['phone','Hetki vielä!']])
    await t.quiet()
    // Change route mid-walk.
    await t.walkTo('press-1');await t.adv(300)
    assert.equal((await t.S()).target,'press-1')
    await t.walkTo('dumbbells-2');await t.adv(200)
    assert.equal((await t.S()).target,'dumbbells-2')
    await t.until(g=>g.panel.open)
    s=await t.S();assert.equal(s.place,'dumbbells-2');assert.deepEqual(s.pos,spot('dumbbells-2'))
    // A single floor tap dismisses the deck and starts the next walk.
    await t.floor({x:17,y:9});s=await t.S();assert.equal(s.panel,'');assert(s.path>0)
    await t.walkTo('bench-incline');await t.adv(400)
    s=await t.S();assert(s.path>0)
    // Tap the same target again: stop on the spot, no deck, a single stop line.
    await t.walkTo('bench-incline')
    s=await t.S();assert.equal(s.path,0);assert.equal(s.target,'')
    const stopAt=s.pos;await t.adv(1500)
    s=await t.S();assert.deepEqual(s.pos,stopAt);assert.equal(s.panel,'')
    ev=await t.events();assert.equal(ev.said.filter(e=>e.msg==='Seis!').length,1)
    // A floor target works too, and the same tile stops.
    await t.floor({x:24,y:13});await t.adv(100);assert((await t.S()).path>0)
    await t.floor({x:24,y:13});assert.equal((await t.S()).path,0)
    assert.equal((await t.S()).log.length,0)
    await t.close()
  },

  // Every move is selectable for everyone; mobility only shows in the odds.
  async lockedMoves(){
    const t=await open()
    const at={rack:'rack-1',bench:'bench-5',platform:'platform-2',press:'press-1',dumbbells:'dumbbells-2',cable:'cable-low',crossover:'cable-cross',extension:'extension-1'}
    const rank=['open','stiff','unbendable']
    for(const c of chars){
      if(c!==chars[0]){await t.tap('[data-do=pause]');await t.finish();await t.tap('[data-do=again]')}
      await t.start(c.id);await t.quiet()
      for(const [station,name] of Object.entries(at)){
        await t.station(name)
        const moves=exercises.filter(e=>e.station===station)
        for(const e of moves){
          const btn=t.page.locator(`[data-do=exercise][data-value=${e.id}]`), r=reach(c,e), text=await btn.innerText()
          assert.equal(r,c.L>=e.mobility?'open':e.stiff==='fail'?'unbendable':'stiff')
          assert.equal(await btn.isDisabled(),false,`${c.id} ${e.id} selectable`)
          assert(!/jäykkä|Liikkuvuus ei riitä/.test(text),`${c.id} ${e.id} no stiffness text`)
        }
        const best=moves.reduce((x,e)=>rank.indexOf(reach(c,e))<rank.indexOf(reach(c,x))?e:x)
        const pressed=await t.page.locator('[data-do=exercise][aria-pressed=true]').getAttribute('data-value')
        assert.equal(pressed,best.id,`${c.id} default at ${station}`)
        assert.equal(await t.page.locator('[data-do=lift]').isDisabled(),false,`${c.id} lift at ${station}`)
        // The displayed risk must match the shared calculation.
        for(const e of moves){
          await t.set({move:e.id})
          const {kg,reps,state}=await t.g(g=>({kg:g.panel.kg,reps:g.panel.reps,state:g.state}))
          assert.equal(await t.page.locator('#risk').innerText(),`Riski ${fiNumber(risk(c,e,kg,reps,state.energy,state.boost)*100)} %`,`${c.id} ${e.id} risk`)
        }
        await t.tap('[data-do=dismiss]')
      }
      assert.equal((await t.S()).log.length,0)
    }
    await t.close()
  },

  // A failing set gives out mid-set: it scores and reacts then, and the athlete stays down until the set's time is up.
  async unbendable(){
    const t=await open();await t.start('make');await t.quiet();await t.outcome(false)
    for(const move of ['snatch','jerk']){
      await t.until(g=>!g.busy&&g.elapsed>=g.frozen,10000)
      await t.station('platform-2')
      await t.set({move,preset:90,reps:8})
      await t.tap('[data-do=lift]')
      await t.until((g,move)=>g.log.some(a=>a.kind==='lift'&&a.exercise===move&&!a.success&&a.at>=g.elapsed-8*500),10000,move)
      const s=await t.g(g=>({elapsed:g.elapsed,lift:g.log.filter(a=>a.kind==='lift').at(-1),busy:g.busy,failed:g.active?.failed}))
      assert(s.elapsed<s.lift.at+8*b.repMs,`${move} failed before the end of the set`)
      assert(s.busy&&s.failed,'still busy and down')
      const said=(await t.events()).said.filter(e=>e.id==='make').at(-1)
      assert.notEqual(said.msg,'En mä taivu tähän!')
      await t.until(g=>!g.active,10000)
      assert((await t.g(g=>g.elapsed))>=s.lift.at+8*b.repMs,'controls return when the set time is up')
    }
    await t.tap('[data-do=pause]');await t.finish()
    const {log}=await checkBreakdown(t,'make')
    assert.equal(log.filter(a=>a.kind==='lift').length,2)
    await t.close()
  },

  async movesAndPresets(){
    const t=await open();await t.start('jonna');await t.quiet()
    const c=character('jonna'),[curl,raise]=['curl','raise'].map(id=>exercises.find(e=>e.id===id))
    const preset=(e,n)=>presetKg(c,e,n), start=100*b.startLoad
    const kg=()=>t.g(g=>g.panel.kg), reps=async()=>Number(await t.page.locator('#reps').innerText())
    await t.station('dumbbells-2')
    // No % presets on the compact deck; the first visit starts at startLoad of capacity.
    assert.equal(await t.page.locator('[data-do=preset]').count(),0)
    assert.equal(await kg(),preset(curl,start));assert.equal(await reps(),8)
    await t.set({preset:90,reps:11});assert.equal(await kg(),preset(curl,90))
    // Jumps of 5 and 10 kg; weight is only bounded by an empty bar (and a far sanity limit).
    const before=await kg()
    await t.tap('.step.kg [data-value="4"]');assert.equal(await kg(),before+4*b.kgStep)
    await t.tap('.step.kg [data-value="-2"]');assert.equal(await kg(),before+2*b.kgStep)
    await t.set({kg:0})
    for(const v of ['-1','-2','-4'])assert(await t.page.locator(`.step.kg [data-value="${v}"]`).isDisabled())
    assert(!await t.page.locator('.step.kg [data-value="4"]').isDisabled())
    await t.set({preset:90})
    await t.set({reps:15});assert(await t.page.locator('[data-do=reps][data-value="1"]').isDisabled())
    await t.set({reps:1});assert(await t.page.locator('[data-do=reps][data-value="-1"]').isDisabled())
    await t.set({reps:11})
    await t.set({move:'raise'})
    assert.equal(await kg(),preset(raise,start));assert.equal(await reps(),8)
    await t.set({kg:preset(raise,start)+b.kgStep,reps:5})
    await t.set({move:'curl'})
    assert.equal(await kg(),preset(curl,90));assert.equal(await reps(),11)
    // Memory survives closing the deck, walking away, and the other rack of the same kind.
    await t.tap('[data-do=dismiss]');await t.station('extension-1');await t.tap('[data-do=dismiss]')
    // The flat bench beside the rack is a station too now and its label covers the rack's tap point: send the walk directly.
    await t.g(g=>g.command('station','dumbbells-1'));await t.until(g=>g.panel.open==='dumbbells-1',20000)
    assert.equal(await kg(),preset(curl,90));assert.equal(await reps(),11)
    await t.set({move:'raise'});assert.equal(await kg(),preset(raise,start)+b.kgStep);assert.equal(await reps(),5)
    await t.outcome(true);await t.lift({move:'curl'})
    const lift=(await t.S()).log.at(-1)
    assert.deepEqual([lift.exercise,lift.kg,lift.reps],['curl',preset(curl,90),11])
    await t.close()
  },

  async crossing(){
    const t=await open();await t.start('jonna');await t.quiet()
    // A failed set first, so the final total is negative.
    await t.outcome(false);await t.station('extension-1');await t.lift({preset:50,reps:2})
    await t.until(g=>!g.plate)
    await t.floor({x:4,y:11})
    await t.until(g=>!g.path.length)
    await t.lane('platform-2')
    await t.until(g=>g.crowd.phase(g.elapsed)==='warning',40000)
    const before=(await t.S()).state.score
    // Warning: no fine for standing in the zone.
    await t.until(g=>g.crowd.phase(g.elapsed)==='active',3000)
    let s=await t.S()
    let crosses=s.log.filter(a=>a.kind==='cross')
    assert.equal(crosses.length,1,'one fine at the start of the active lift')
    const start=await t.g(g=>g.crowd.start)
    assert(crosses[0].at>=start&&crosses[0].at<start+60,'fined on the first active frame')
    assert.equal(s.state.score,before-100)
    assert.equal(s.frozen,crosses[0].at+b.freezeMs)
    const first=crosses[0].at, pos=s.pos
    await t.adv(200);await t.shot('crossing-fine')
    // Frozen: taps on floor and labels are ignored, roar disabled.
    assert(await t.page.locator('#roar').isDisabled())
    await t.floor({x:5,y:10});await t.page.locator('.labels button:not(.off) span').first().tap()
    await t.adv(1500);s=await t.S()
    assert.equal(s.path,0);assert.deepEqual(s.pos,pos)
    await t.until((g,first)=>g.elapsed>=first+2000,1000,first)
    assert(!await t.page.locator('#roar').isDisabled())
    // Still in the zone: next fine only after the 3 s cooldown.
    await t.until((g,first)=>g.log.filter(a=>a.kind==='cross').length===2,2000,first)
    s=await t.S();crosses=s.log.filter(a=>a.kind==='cross')
    assert(crosses[1].at-first>=b.cooldownMs&&crosses[1].at-first<b.cooldownMs+60,'cooldown 3 s')
    await t.until(g=>!g.frozen,2500)
    await t.floor({x:5,y:7})
    await t.until(g=>g.crowd.phase(g.elapsed)==='idle',8000)
    s=await t.S();assert.equal(s.log.filter(a=>a.kind==='cross').length,2)
    // Next lift: enter during the warning and leave before it starts. No fine.
    await t.until(g=>!g.path.length)
    await t.floor({x:4,y:11});await t.until(g=>!g.path.length)
    await t.lane('platform-2')
    await t.until(g=>g.crowd.phase(g.elapsed)==='warning',60000)
    await t.floor({x:5,y:10})
    await t.until(g=>g.crowd.phase(g.elapsed)==='idle',10000)
    s=await t.S();assert.equal(s.log.filter(a=>a.kind==='cross').length,2,'no fine for the warning')
    const ev=await t.events()
    assert.equal(ev.pops.filter(p=>p.d===-100).length,2)
    assert.equal(ev.said.filter(e=>e.msg==='ÄLÄ KULJE EDESTÄ!').length,2)
    assert.equal(ev.said.filter(e=>e.msg==='Lava varattu!').length,0,'no warning bubble, ever')
    // A deadlift has no danger zone: standing in front of it through the whole lift is free.
    await t.until(g=>!g.path.length)
    await t.floor({x:4,y:11});await t.until(g=>!g.path.length)
    await t.lane('platform-2','deadlift')
    await t.until(g=>g.crowd.phase(g.elapsed)==='active',60000)
    assert.equal(await t.g(g=>g.crowd.lifting.pose),'deadlift')
    await t.floor({x:5,y:10})
    await t.until(g=>g.crowd.phase(g.elapsed)==='idle',12000)
    s=await t.S();assert.equal(s.log.filter(a=>a.kind==='cross').length,2,'no fine for a deadlift')
    assert.equal((await t.events()).said.filter(e=>e.msg==='ÄLÄ KULJE EDESTÄ!').length,2)
    await t.until(g=>!g.path.length)
    await t.tap('[data-do=pause]');await t.finish()
    const {expected}=await checkBreakdown(t,'jonna')
    await t.shot('negative-result')
    assert(expected.score<0,'negative total');assert.equal(expected.fines%100,0)
    assert.match(await t.page.locator('.ranking').innerText(),/Sija/)
    await t.close()
  },

  async audience(){
    const t=await open();await t.start('tuula')
    const near=[{x:5,y:8},{x:4,y:8},{x:5,y:9},{x:4,y:9},{x:4,y:10}]
    await t.quiet(near.slice(0,4))
    await t.outcome(true);await t.station('rack-1')
    await t.set({preset:90,reps:3})
    assert.match(await t.page.locator('#watchers').innerText(),/Katsojat 3 \+150/)
    await t.lift({})
    await t.adv(150);await t.shot('audience-cheer')
    let s=await t.S(),lift=s.log.at(-1)
    assert.equal(lift.viewers,3,'capped at three');assert.equal(s.state.show,150)
    let ev=await t.events()
    assert.equal(ev.said.filter(e=>['VAU!','Mikä peto!','Huhhuh!'].includes(e.msg)).length,3)
    // Attention delay: the three who watched do not count for 16 s; the fourth was not counted.
    await t.station('rack-1')
    assert.match(await t.page.locator('#watchers').innerText(),/Katsojat 1 \+50/)
    await t.lift({preset:90,reps:3})
    s=await t.S();assert.equal(s.log.at(-1).viewers,1);assert.equal(s.state.show,200)
    // Below 90 %: viewers watch but nothing is at stake.
    await t.adv(16500);await t.station('rack-1')
    await t.lift({preset:75,reps:3})
    s=await t.S();assert.equal(s.log.at(-1).viewers,0);assert.equal(s.state.show,200)
    // Failure in front of the crowd: embarrassment.
    await t.station('rack-1');await t.outcome(false)
    await t.lift({preset:100,reps:2})
    s=await t.S();assert.equal(s.log.at(-1).viewers,3);assert.equal(s.state.show,200-75)
    ev=await t.events()
    assert.equal(ev.said.filter(e=>['Hähää!','Oho...','Ai että!'].includes(e.msg)).length,3)
    await t.until(g=>!g.plate)
    await t.tap('[data-do=pause]');await t.finish()
    await checkBreakdown(t,'tuula')
    await t.close()
  },

  async plate(){
    const t=await open();await t.start('jonna');await t.quiet()
    await t.station('extension-1');await t.outcome(false)
    // Miss: nobody near the rolling plate.
    await t.lift({preset:50,reps:2})
    let s=await t.S();assert(s.plate,'failed set drops a plate');assert(await t.page.locator('#roar').isDisabled())
    await t.until(g=>!g.plate,2000)
    s=await t.S();assert.deepEqual(s.log.map(a=>a.kind),['lift'])
    assert(!await t.page.locator('#roar').isDisabled())
    // Hit: a visitor stands where the disc will be at t=0.4, whichever way it rolls.
    await t.g(g=>{
      const drop=g.drop.bind(g)
      g.drop=()=>{
        drop()
        const {origin:o,direction:dir}=g.plate,tt=.4
        const dx=o.x+tt*215*dir,dy=o.y+tt*44-12-Math.abs(Math.cos(tt*9))*16*(1-tt)+14
        const d=(dx-760)/37.46261,sum=(dy-170)/17.52461
        g.crowd.people[1].pos={x:(sum+d)/2,y:(sum-d)/2}
      }
    })
    await t.station('extension-1');await t.lift({preset:50,reps:2})
    await t.until(g=>!g.plate,2000)
    s=await t.S();assert.deepEqual(s.log.map(a=>a.kind),['lift','lift','plate'])
    let ev=await t.events()
    assert.equal(ev.said.filter(e=>e.msg==='HEI!').length,1);assert.equal(ev.pops.filter(p=>p.d===-25).length,1)
    // Success with the same visitor in place: no plate, no fine.
    await t.station('extension-1');await t.outcome(true);await t.lift({preset:50,reps:2})
    s=await t.S();assert(!s.plate);await t.adv(1500)
    s=await t.S();assert.deepEqual(s.log.map(a=>a.kind),['lift','lift','plate','lift'])
    await t.tap('[data-do=pause]');await t.finish()
    const {expected}=await checkBreakdown(t,'jonna');assert.equal(expected.fines,25)
    await t.close()
  },

  async roar(){
    const t=await open();await t.start('tuula');await t.quiet()
    const boost=()=>t.g(g=>g.state.boost)
    // Energy also drains steadily with active time.
    const drained=s=>b.maxEnergy-b.drainPerSecond*s.elapsed/1000
    await t.tap('#roar');let s=await t.S()
    assert.equal(s.state.boost,1);assert(Math.abs(s.state.energy-(drained(s)-b.roarCost))<.05)
    assert.match(await t.page.locator('#roar').getAttribute('class'),/boost/)
    await t.adv(10000);await t.tap('#roar')
    s=await t.S();assert.equal(s.state.boost,.5);assert(Math.abs(s.state.energy-(drained(s)-2*b.roarCost))<.05)
    assert.equal(await t.page.locator('#combo').innerText(),'Ääni käheänä!')
    await t.adv(61000);assert.equal(await boost(),0)
    assert.doesNotMatch(await t.page.locator('#roar').getAttribute('class')??'',/boost/)
    // More than 180 s after the previous roar: full benefit again.
    const last=s.log.at(-1).at
    await t.until((g,last)=>g.elapsed>last+180000,130000,last)
    await t.tap('#roar');assert.equal(await boost(),1)
    // Three roars per workout: the button counts down and then stays off.
    assert.equal(await t.page.locator('#roar .left').innerText(),'0/3')
    await t.until(g=>!g.busy,3000);assert(await t.page.locator('#roar').isDisabled(),'no roars left')
    // The next set uses and clears the boost; roar is locked while lifting.
    await t.station('press-1');await t.outcome(true)
    await t.tap('[data-do=lift]');assert(await t.page.locator('#roar').isDisabled())
    await t.until(g=>!g.active)
    assert.equal(await boost(),0)
    const ev=await t.events()
    assert.deepEqual(ev.said.filter(e=>/^(RÄ|NYT)/.test(e.msg)).map(e=>e.msg),['RÄH!','RÄÄÄÄH!!','NYT RÄHÄHTÄÄ!!!'])
    await t.tap('[data-do=pause]');await t.finish()
    await checkBreakdown(t,'tuula')
    await t.close()
  },

  async exhaustion(){
    const t=await open();await t.start('make');await t.quiet()
    await t.outcome(true)
    const dims=[]
    for(let i=0;i<40;i++){
      const s=await t.S();if(s.collapsed)break
      await t.station('bench-5');await t.lift({preset:100,reps:15,kg:Math.floor(b.maxLoad*maxKg(character('make'),exercises[1])/b.kgStep)*b.kgStep})
      dims.push(await t.page.locator('.vignette').evaluate(el=>el.classList.contains('dim')))
    }
    let s=await t.S()
    assert(s.collapsed,'collapsed');assert.equal(s.state.energy,0)
    const fat=await t.page.evaluate(()=>window.__fatigue)
    assert.deepEqual([...new Set(fat)],[0,1,2,3],'all fatigue states in order')
    // Dims once below 15 % of max energy and stays dim until the collapse.
    const first=dims.indexOf(true)
    assert(first>0&&dims.slice(first).every(Boolean),'dim only when nearly spent')
    // Collapsed: nothing works, nothing scores.
    assert(await t.page.locator('#roar').isDisabled())
    await t.page.locator('.labels button:not(.off) span').first().tap({timeout:1000}).catch(()=>{})
    assert.equal((await t.S()).path,0)
    await t.until(g=>g.finished,2500)
    const r=await t.result();await t.shot('exhausted-result');assert.equal(r.heading.toLowerCase(),'voima loppui ja treeni päättyi!')
    await t.adv(10000)
    const ev=await t.events();assert.equal(ev.done.length,1)
    const log=ev.done[0].log;assert.equal(log.at(-1).kind,'lift')
    assert.equal(replay(character('make'),log.slice(0,-1),log.at(-1).at).energy>0,true)
    await t.page.locator('.ranking b').first().waitFor()
    const board=JSON.parse(await t.page.evaluate(()=>localStorage.getItem('salipeli.bests.3')))
    assert.equal(board.length,1)
    await checkBreakdown(t,'make')
    await t.close()
  },

  async exhaustInZone(){
    // Collapse in the (hidden) danger zone during the warm-up: the active lift must not fine a spent player.
    const t=await open();await t.start('make');await t.quiet();await t.outcome(true)
    const kg=Math.floor(b.maxLoad*maxKg(character('make'),exercises[1])/b.kgStep)*b.kgStep
    // Heavy sets, then one trimmed set, so that two roars exhaust the player.
    const perRep=exercises[1].c*(b.energyBase+kg/maxKg(character('make'),exercises[1]))
    while((await t.S()).state.energy>10+15*perRep){await t.station('bench-1');await t.lift({kg,reps:15})}
    const left=(await t.S()).state.energy
    if(left>10){await t.station('bench-1');await t.lift({kg,reps:Math.max(1,Math.ceil((left-10)/perRep))})}
    const e=(await t.S()).state.energy
    assert(e>5&&e<=10,`energy ${e} before the roars`)
    await t.floor({x:4,y:11});await t.until(g=>!g.path.length)
    await t.tap('#roar')
    await t.lane('platform-2')
    await t.until(g=>g.crowd.phase(g.elapsed)==='warning',30000)
    assert(inside(lane2,(await t.S()).pos),'standing in front of the lane')
    await t.tap('#roar')
    let s=await t.S();assert(s.collapsed);assert.equal(s.state.energy,0)
    await t.adv(2500)
    const ev=await t.events();assert.equal(ev.done.length,1)
    assert(!ev.done[0].log.some(a=>a.kind==='cross'))
    await checkBreakdown(t,'make')
    await t.close()
  },

  async pauseMidSet(){
    const t=await open();await t.start('tuula');await t.quiet();await t.outcome(true)
    await t.station('press-1');await t.set({preset:50,reps:8});await t.tap('[data-do=lift]')
    await t.until(g=>g.elapsed-g.active.lift.at>=1200)
    const cue=await t.page.locator('#cue').innerText()
    assert.match(cue,/3 \/ 8/)
    await t.tap('[data-do=pause]')
    const s0=await t.S()
    assert(await t.page.locator('[data-do=finish]').isDisabled(),'cannot finish mid-set')
    await t.adv(10000)
    let s=await t.S();assert.equal(s.elapsed,s0.elapsed);assert(s.active)
    assert.equal(await t.page.locator('#cue').innerText(),cue)
    await t.tap('.pauseActions [data-do=close]')
    await t.until(g=>!g.active,5000)
    s=await t.S()
    const lift=s.log.at(-1)
    assert(s.elapsed-lift.at>=8*b.repMs&&s.elapsed-lift.at<8*b.repMs+60,'set lasted 4 s of active time')
    // Walking stops while paused too.
    await t.walkTo('cable-high');await t.adv(300)
    await t.page.keyboard.press('Escape')
    const p=(await t.S()).pos;await t.adv(3000)
    assert.deepEqual((await t.S()).pos,p)
    await t.page.keyboard.press('Escape');await t.until(g=>g.panel.open)
    await t.close()
  },

  async replays(){
    const t=await open()
    const ids=['tuula','jonna','make','kalle']
    for(const [i,id] of ids.entries()){
      await t.start(id,'Kierros')
      await t.quiet()
      assert.equal(await t.page.evaluate(()=>window.__clicks),1,'one canvas pointer listener')
      assert.equal(await t.page.evaluate(()=>[...document.querySelector('#ui').classList].join()),'')
      assert.equal(await t.g(g=>g.game.scene.scenes.length),1,'one gym scene')
      assert(!await t.page.locator('#roar').isDisabled(),'roar enabled after replay')
      // The camera starts at the door again.
      const s=await t.S(), me=await t.logical(spot('start'))
      assert(me.x>0&&me.x<960&&me.y>0&&me.y<540&&!s.cam.free,'spawn in view')
      // A visible label reacts after replay.
      const name=id==='make'?'press-1':'bench-incline'
      await t.station(name)
      assert.match(await t.page.locator('#ui').getAttribute('class'),/choosing/)
      if(i===1){
        await t.outcome(true);await t.lift({preset:50,reps:2})
        await t.station(name)
      }
      // Finish with the deck open.
      await t.tap('[data-do=pause]');await t.finish()
      await t.result()
      const ranking=await t.page.locator('.ranking').innerText()
      if(i===1)await t.page.locator('.ranking b').first().waitFor()
      else assert.equal(ranking,'Et ole vielä tehnyt sarjaa.')
      await t.adv(3000)
      assert.equal((await t.events()).done.length,1)
      await t.tap('[data-do=again]')
    }
    const board=JSON.parse(await t.page.evaluate(()=>localStorage.getItem('salipeli.bests.3')))
    assert.equal(board.length,1,'one ranked entry, no double record')
    await t.close()
  },

  async coverage(){
    const t=await open();await t.start('jonna');await t.quiet();await t.outcome(true)
    const marks=()=>t.page.locator('.coverage span b').allInnerTexts()
    await t.station('platform-2');await t.lift({move:'snatch',preset:50,reps:2})
    assert.deepEqual(await marks(),['½','○','½','○'])
    for(const [station,move,reps] of [['rack-3','squat',15],['bench-1','bench',8],['cable-low','row',8],['cable-high','crunch',8]]){
      await t.station(station);await t.lift({move,preset:75,reps})
    }
    assert.deepEqual(await marks(),['✓','✓','✓','✓'])
    const s=await t.S();assert(s.state.unbalanced);assert.equal(s.state.multiplier,1.85)
    assert.equal(await t.page.locator('.coverage strong').innerText(),'×1,85')
    await t.tap('[data-do=pause]');await t.finish()
    await checkBreakdown(t,'jonna')
    assert.match((await t.result()).rows[1],/Yksipuolisuus/)
    await t.close()
  },

  async resultActions(){
    // Package D requests in main.ts: NFC nicknames, share before the card is ready, single completion.
    const t=await open()
    await t.page.evaluate(()=>{navigator.canShare=()=>true;navigator.share=async({files})=>{window.__shared=(window.__shared??0)+files.length}})
    await t.start('kalle','Ka\u0308lle')
    assert.equal(await t.page.evaluate(()=>localStorage.getItem('salipeli.nick')),'Källe')
    await t.quiet();await t.outcome(true);await t.station('press-1');await t.lift({preset:50,reps:1})
    await t.tap('[data-do=pause]');await t.finish()
    await t.result();await t.tap('[data-do=share]')
    for(let i=0;i<100&&!await t.page.evaluate(()=>window.__shared);i++)await t.adv(50)
    assert.equal(await t.page.evaluate(()=>window.__shared),1)
    await t.g(g=>g.finish());await t.adv(500)
    assert.equal((await t.events()).done.length,1,'a late finish() does not complete twice')
    await t.page.locator('.ranking b').first().waitFor()
    await t.close()
  },

  async protectedSpot(){
    // After a set the player still stands at the machine. Visitors must not claim it.
    const t=await open();await t.start('jonna');await t.outcome(true)
    await t.g(g=>{g.crowd.due=1e12})
    await t.station('extension-1');await t.lift({preset:50,reps:1})
    for(let i=0;i<120;i++){
      await t.adv(500)
      const claim=await t.g(g=>g.crowd.people.find(v=>v.station==='extension-1')?.id)
      assert.equal(claim,undefined,`a visitor claimed the player's machine after ${i/2} s`)
    }
    await t.tap('.labels [data-value=extension-1] span');await t.until(g=>g.panel.open,1000)
    await t.close()
  },

  async crowdLife(){
    // Eleven visitors, a chat pair and idle poses within seeded time, and a player fidget that stops on a tap.
    const t=await open();await t.start('jonna')
    const people=await t.g(g=>g.crowd.people.map(v=>v.id))
    assert(people.length>=10,`${people.length} visitors`)
    assert.equal(new Set(people).size,people.length)
    await t.g(g=>{
      g.crowd.due=1e12
      window.__chats=0;window.__poses=new Set();window.__lines=[]
      const say=g.crowd.say;g.crowd.say=(v,m)=>{window.__lines.push(v.id+':'+m);say(v,m)}
      g.__watch=g.events.on('update',()=>{
        const c=g.crowd
        if(c.chats.length)window.__chats=Math.max(window.__chats,c.chats.length)
        for(const v of c.people)if(['scroll','watch','drink','wipe','recover','chat','stretch-reach','stretch-quad','stretch-arm','stretch-side','pose-double','pose-lat'].includes(v.pose))window.__poses.add(v.pose)
      })
    })
    // The player stands still: a fidget starts after about four seconds.
    await t.adv(2500)
    assert.equal(await t.g(g=>g.fidget.pose),'','no fidget yet')
    await t.until(g=>g.fidget.pose,3500)
    const first=await t.g(g=>g.fidget.pose)
    assert(['stretch-reach','stretch-arm','watch','drink','scroll'].includes(first),first)
    // A tap on the floor ends it at once and the player walks.
    await t.floor({x:24,y:13})
    assert.equal(await t.g(g=>g.fidget.pose),'','tap stops the fidget')
    await t.until(g=>!g.path.length,15000)
    await t.until(g=>g.fidget.pose,8000)
    await t.page.mouse.click(5,5)
    assert.equal(await t.g(g=>g.fidget.pose),'','a click anywhere stops it')
    // Seeded time: somebody chats and several idle poses show up.
    await t.until(g=>window.__chats>0,120000)
    await t.until(g=>window.__poses.size>=4,60000)
    // Focus: somebody is on their third set at a station they still hold, and it shows as busy.
    await t.until(g=>g.crowd.people.some(v=>v.station&&v.sets>=2&&v.state!=='walk'&&v!==g.crowd.lifting),120000)
    const held=await t.g(g=>{const v=g.crowd.people.find(v=>v.station&&v.sets>=2&&v.state!=='walk'&&v!==g.crowd.lifting);return {station:v.station,busy:g.crowd.busy(v.station)===v}})
    assert(held.busy,`${held.station} stays reserved through the block`)
    const seen=await t.g(()=>({chats:window.__chats,poses:[...window.__poses],lines:window.__lines}))
    assert(seen.poses.includes('chat'),'chat pose seen')
    assert(seen.lines.length>=2)
    await t.close()
  },

  async dragPan(){
    const t=await open();await t.start('jonna');await t.quiet()
    const m=t.page.mouse
    // Mouse drag on the floor: the view follows the hand, nobody walks, nothing opens.
    let s0=await t.S()
    await m.move(300,200);await m.down();await m.move(400,260,{steps:4});await m.move(600,400,{steps:6});await m.up()
    await t.adv(300)
    let s=await t.S()
    assert(Math.abs((s0.cam.cx-s.cam.cx)-300/s.cam.z)<1.5&&Math.abs((s0.cam.cy-s.cam.cy)-200/s.cam.z)<1.5,`drag pans the view (${s0.cam.cx},${s0.cam.cy} → ${s.cam.cx},${s.cam.cy})`)
    assert.equal(s.path,0);assert.equal(s.target,'');assert.equal(s.panel,'');assert(s.cam.free)
    // The view stays where the player left it.
    await t.adv(2000);assert.deepEqual((await t.S()).cam,s.cam)
    // A drag that starts on a station label pans too and does not choose the station.
    const label=t.page.locator('.labels button:not(.off) span').first()
    const box=await label.boundingBox()
    await m.move(box.x+box.width/2,box.y+box.height/2);await m.down();await m.move(box.x+box.width/2-160,box.y-90,{steps:6});await m.up()
    await t.adv(300);s0=s;s=await t.S()
    assert(Math.hypot(s.cam.cx-s0.cam.cx,s.cam.cy-s0.cam.cy)>100,'label drag pans')
    assert.equal(s.path,0);assert.equal(s.target,'');assert.equal(s.panel,'')
    // A touch drag (real touch events, no pointer cancel by the browser) pans as well.
    const cdp=await t.page.context().newCDPSession(t.page)
    const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]})
    await touch('touchStart',300,200);for(let i=1;i<=6;i++)await touch('touchMove',300+i*30,200+i*20);await touch('touchEnd')
    await t.adv(300);s0=s;s=await t.S()
    assert(Math.abs((s0.cam.cx-s.cam.cx)-180/s.cam.z)<2&&Math.abs((s0.cam.cy-s.cam.cy)-120/s.cam.z)<2,`touch drag pans (${s0.cam.cx},${s0.cam.cy} → ${s.cam.cx},${s.cam.cy})`)
    assert.equal(s.path,0);assert.equal(s.panel,'')
    // A tap with a little finger jitter still walks, and the camera follows again.
    const p=await t.screen({x:27,y:12}),before=s.cam
    await t.look({x:27,y:12})
    const q=await t.screen({x:27,y:12})
    await m.move(q.x,q.y);await m.down();await m.move(q.x+5,q.y-4);await m.up()
    await t.adv(100)
    s=await t.S();assert(s.path>0,'jittery tap walks');assert(!s.cam.free,'walking re-attaches the camera')
    void p;void before
    await t.close()
  },

  async areaChips(){
    const t=await open();await t.start('kalle');await t.quiet()
    const chips=await t.page.locator('.areas button').allInnerTexts()
    assert.deepEqual(chips,['Takahuone','Nostolava','Vapaat painot','Laitteet','Penkit','Kardio'])
    const areas=Object.fromEntries(map.layers[0].objects.filter(o=>o.type==='area').map(o=>[o.name,world({x:(o.x+o.width/2)/32-.5,y:(o.y+o.height/2)/32-.5})]))
    areas.lifting.y-=120
    areas.backroom.y-=85
    for(const name of ['backroom','lifting','weights','machines','benches','cardio']){
      await t.tap(`.areas [data-value=${name}]`);await t.adv(1600)
      const s=await t.S(), v={w:960/s.cam.z,h:540/s.cam.z}
      // The view centres on the area unless a world edge stops it.
      const want={x:Math.min(Math.max(areas[name].x,v.w/2),1760-v.w/2-72),y:Math.min(Math.max(areas[name].y,v.h/2),1060-v.h/2)}
      assert(Math.hypot(s.cam.cx-want.x,s.cam.cy-want.y)<3,`${name}: camera at ${s.cam.cx},${s.cam.cy}, want ${want.x},${want.y}`)
      assert.equal(s.path,0);assert(s.cam.free)
      assert.equal(await t.page.locator(`.areas [data-value=${name}]`).getAttribute('aria-pressed'),'true',`${name} chip marked`)
      const shown=await t.page.locator('.labels button:not(.off)').count()
      const visible=map.layers[0].objects.filter(o=>o.type==='station').map(o=>world(spot(o.name)))
        .filter(p=>Math.abs(p.x-s.cam.cx)<=v.w/2&&Math.abs(p.y-s.cam.cy)<=v.h/2)
      assert.equal(shown,visible.length,`${name}: every visible station has a label`)
      await t.shot(`area-${name}`)
    }
    // The bench row shows bench labels; tapping one walks there from the far side and opens the deck.
    await t.tap('.areas [data-value=benches]');await t.adv(1600)
    assert(await t.page.locator('.labels [data-kind=bench]:not(.off)').count()>=3,'bench labels in view')
    await t.close()
  },

  async farStationRecentres(){
    const t=await open();await t.start('kalle');await t.quiet()
    await t.tap('.areas [data-value=lifting]');await t.adv(1600)
    // The player at the door is far off screen.
    let me=await t.logical(spot('start'))
    assert(me.x>960||me.y>540,'player off screen after panning')
    assert(await t.page.locator('.labels [data-value=rack-3]').isVisible(),'far station label shown')
    await t.tap('.labels [data-value=rack-3] span')
    let s=await t.S();assert.equal(s.target,'rack-3');assert(!s.cam.free)
    await t.adv(1200)
    s=await t.S();me=await t.g(g=>g.cam.toScreen({x:760+(g.pos.x-g.pos.y)*37.46261,y:170+(g.pos.x+g.pos.y)*17.52461-48}))
    assert(me.x>300&&me.x<660&&me.y>150&&me.y<400,`player re-centred while walking (${me.x},${me.y})`)
    await t.until(g=>g.panel.open,20000)
    me=await t.g(g=>g.cam.toScreen({x:760+(g.pos.x-g.pos.y)*37.46261,y:170+(g.pos.x+g.pos.y)*17.52461}))
    await t.adv(800)
    me=await t.g(g=>g.cam.toScreen({x:760+(g.pos.x-g.pos.y)*37.46261,y:170+(g.pos.x+g.pos.y)*17.52461}))
    // The deck covers the bottom; the player's feet stay above it.
    const deckTop=await t.page.locator('.panel').evaluate(el=>el.offsetTop)
    assert(me.y<deckTop,`player above the deck (${me.y} < ${deckTop})`)
    // A drag is ignored while the deck is open.
    const c=(await t.S()).cam
    await t.page.mouse.move(400,120);await t.page.mouse.down();await t.page.mouse.move(600,200,{steps:5});await t.page.mouse.up()
    await t.adv(100)
    assert.equal((await t.S()).cam.cx,c.cx);assert.equal((await t.S()).panel,'rack-3','the drag does not close the deck')
    await t.shot('far-station-deck')
    await t.close()
  },

  async hazardAvoidance(){
    // The danger zone is hidden: the player's route never avoids it, and only snatch/jerk fine.
    const t=await open();await t.start('jonna');await t.quiet()
    await t.floor({x:3,y:9});await t.until(g=>!g.path.length,20000)
    await t.floor({x:4,y:13})
    let s=await t.S();assert(s.tiles.some(p=>inside(lane2,p)),'idle route uses the strip')
    await t.floor({x:4,y:13});await t.floor({x:3,y:9});await t.until(g=>!g.path.length)
    // Snatch on lane 2: no cue at all, and the same straight route is planned during the warm-up.
    await t.lane('platform-2','snatch')
    await t.until(g=>g.crowd.phase(g.elapsed)==='warning',30000)
    assert.equal((await t.events()).said.filter(e=>e.msg==='Lava varattu!').length,0)
    await t.floor({x:4,y:13})
    s=await t.S();assert(s.path>0);assert(s.tiles.some(p=>inside(lane2,p)),`route goes straight through: ${JSON.stringify(s.tiles)}`)
    await t.until(g=>g.crowd.phase(g.elapsed)==='idle',15000)
    await t.until(g=>!g.path.length,8000)
    // A walk that is under way is never re-routed when the lift starts.
    await t.floor({x:3,y:6});await t.until(g=>!g.path.length)
    await t.lane('platform-2','snatch')
    await t.until(g=>g.crowd.lifting.path.length<=1,15000)
    await t.floor({x:4,y:13})
    await t.until(g=>g.crowd.phase(g.elapsed)==='warning',3000)
    s=await t.S()
    assert(s.tiles.some(p=>inside(lane2,p)),`not re-routed at the warm-up: ${JSON.stringify(s.tiles)}`)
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
