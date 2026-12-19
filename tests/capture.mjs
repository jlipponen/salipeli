import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
try {
  const [vw,vh]=(process.env.VIEWPORT||'960x540').split('x').map(Number)
  const page=await browser.newPage({viewport:{width:vw,height:vh},hasTouch:true})
  // Handle on the running scene for the camera/world proofs (same capture as tests/flows.mjs).
  await page.addInitScript(()=>{
    let P
    Object.defineProperty(window,'Phaser',{configurable:true,get(){return P},set(v){
      P=v
      const init=v.Scenes.Systems.prototype.init
      v.Scenes.Systems.prototype.init=function(game){if(this.settings.key==='Gym')window.__gym=this.scene;return init.call(this,game)}
    }})
  })
  const errors=[]
  page.on('pageerror',e=>{console.error(e);errors.push(e)})
  page.setDefaultTimeout(9000)
  await page.goto(process.env.BASE_URL||'http://localhost:5173/')
  // CAPTURE_DIR lets regression runs keep the signed-off reference captures untouched.
  const dir=process.env.CAPTURE_DIR||'captures'
  await mkdir(dir,{recursive:true})
  const capture=async name=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`${dir}/${name}.png`})}
  await page.locator('.fighter canvas').first().waitFor()
  const mode=process.argv[2]
  if(mode==='world'){
    // Camera and world proofs: spawn, every area chip, a lit lane during an NPC lift, labels and the deck.
    const tag=`${vw}x${vh}`, g=fn=>page.evaluate(`(${fn})(window.__gym)`)
    await page.locator('.fighter.jonna').tap()
    await page.locator('input').fill('Kamera')
    await page.locator('button[type=submit]').tap()
    await page.locator('.labels button:not(.off)').first().waitFor()
    await page.waitForTimeout(600)
    await capture(`w-${tag}-spawn`)
    for(const a of ['backroom','lifting','weights','machines','benches','cardio']){
      await page.locator(`.areas [data-value=${a}]`).tap();await page.waitForTimeout(1300)
      await capture(`w-${tag}-area-${a}`)
    }
    // An NPC lift on lane 2 with the player walking up to the strip.
    await g(c=>{c.crowd.due=c.elapsed})
    await page.waitForFunction(()=>window.__gym.crowd.lifting)
    await g(c=>{const w=c.crowd;w.lane='platform-2';w.send(w.lifting,c.elapsed,'platform-2');w.due=1e12})
    await page.locator('.areas [data-value=lifting]').tap()
    await page.waitForFunction(()=>window.__gym.crowd.phase(window.__gym.elapsed)==='warning',null,{timeout:30000})
    await capture(`w-${tag}-lane-warning`)
    await page.waitForFunction(()=>window.__gym.crowd.phase(window.__gym.elapsed)==='active',null,{timeout:5000})
    await page.waitForTimeout(400)
    await capture(`w-${tag}-lane-active`)
    await page.locator('.labels [data-value=rack-3] span').tap()
    await page.locator('[data-do=lift]').waitFor({timeout:20000})
    await page.waitForTimeout(700)
    await capture(`w-${tag}-deck`)
    await page.locator('[data-do=dismiss]').tap()
    await page.locator('.areas [data-value=machines]').tap();await page.waitForTimeout(1300)
    await capture(`w-${tag}-labels-machines`)
    if(errors.length)throw errors[0]
    console.log(`World captures for ${tag} in ${dir}`)
  }else{
  await page.locator('.fighter.kalle').tap()
  await capture(mode||'21-kalle')
  await page.locator('.fighter.make').tap()
  if(!mode){
    await page.locator('.fighter.tuula').tap()
    await page.locator('input').fill('Spurtti')
    const doTap=cmd=>page.locator(`[data-do="${cmd}"]`).tap()
    await page.locator('button[type=submit]').tap()
    await page.locator('[data-value=shoulderpress]:not(.off)').waitFor()
    await page.waitForTimeout(380)
    await capture('22-training-floor')
    for(const label of await page.locator('.labels button:not(.off) span').all()){
      const clickable=await label.evaluate(el=>{
        const b=el.getBoundingClientRect()
        return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')===el.parentElement
      })
      if(!clickable)throw Error(`Unreachable station sign: ${await label.innerText()}`)
    }
    await page.locator('[data-value=shoulderpress] span').tap()
    await page.locator('[data-do=lift]').waitFor()
    await capture('23-set-options')
    await doTap('roar')
    await doTap('lift')
    await page.waitForTimeout(1200)
    await capture('24-squat')
    await page.waitForSelector('#roar:enabled')
    await doTap('pause')
    await doTap('finish')
    // One set only: the early-exit coach card (L8) asks first.
    if(await page.locator('[data-do=quit]').waitFor({timeout:1500}).then(()=>true,()=>false))await doTap('quit')
    await page.locator('.recap').waitFor()
    await capture('25-result')
    await doTap('board')
    await page.getByText('Spurtti',{exact:true}).last().waitFor()
    await doTap('close')
    await doTap('again')
    await page.setViewportSize({width:812,height:375})
    await page.locator('.fighter.kalle').tap()
    await capture('26-mobile-roster')
    await page.locator('button[type=submit]').tap()
    await page.locator('[data-value=bench-incline]:not(.off)').waitFor()
    await page.waitForTimeout(400)
    await capture('27-mobile-floor')
    await page.locator('[data-value=bench-incline] span').tap()
    await page.locator('[data-do=lift]').waitFor()
    await capture('28-mobile-controls')
    await page.setViewportSize({width:375,height:812})
    await page.locator('#rotate').waitFor()
    await page.locator('.pauseActions').waitFor({state:'attached'})
    await page.setViewportSize({width:812,height:375})
    await page.locator('.pauseActions').waitFor()
    await doTap('finish')
    if(await page.locator('[data-do=quit]').waitFor({timeout:1500}).then(()=>true,()=>false))await doTap('quit')
    await doTap('again')
    await page.setViewportSize({width:960,height:540})
    await page.locator('.fighter.make').tap()
    await page.locator('button[type=submit]').tap()
    await page.locator('.labels button:not(.off)').first().waitFor()
    await page.waitForTimeout(380)
    await capture('30-make')
    await doTap('roar')
    await page.waitForTimeout(375)
    await capture('31-make-roar')
    console.log('Three workouts, ranking, replay, landscape, portrait interruption and Make’s roar OK')
  }
  }
  if(errors.length)throw errors[0]
}finally{await browser.close()}
