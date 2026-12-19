import './style.css'
import fi from './fi.json'
import { characters, type Character, type Action, type Result } from '../shared/types'
import { validNick } from '../shared/nick'
import { $, ui, modal, menu, choose, toast, board, overlay, help, background, result, shareCard, share, sound, number, roastCard, leaveCard, isFullscreen, screenBtn, canFullscreen, fullscreenHelp, standalone } from './view'
import { storage, begin, record } from './board'
import { fx, music, toggle, unlock } from './audio'
import { enter, type Workout } from './gym'
import { prefetchRoom } from './stage'
import { records } from './whiteboards'

let chosen:Character=characters.find(c=>c.id===storage.read('salipeli.id'))??characters[2]
let gym:Workout|undefined, nick='', token='', card:Promise<File|null>|null=null, starting=false
let lock:WakeLockSentinel|undefined
const portraitMode=matchMedia('(orientation:portrait)')
const safe=document.body.appendChild(Object.assign(document.createElement('div'),{id:'safe'}))
safe.style.cssText='position:fixed;inset:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
function resize(){
  const s=getComputedStyle(safe),px=(v:string)=>parseFloat(v)||0
  const top=px(s.paddingTop),bottom=px(s.paddingBottom)
  // Measure what is really visible: the fixed inset box and the visual viewport. innerWidth/innerHeight can be
  // stale on phones (meta viewport, toolbars, entering fullscreen) without a resize event.
  const box=safe.getBoundingClientRect(),vv=window.visualViewport
  const width=Math.min(box.width||innerWidth,innerWidth,vv?vv.width*vv.scale:Infinity)
  const editing=document.activeElement?.matches('#login input')
  const height=Math.min(box.height||innerHeight,innerHeight,!editing&&vv?vv.height*vv.scale:Infinity)
  const w=width-px(s.paddingLeft)-px(s.paddingRight),h=height-top-bottom
  const scale=Math.min(w/960,h/540)
  document.documentElement.style.setProperty('--scale',String(scale))
  document.documentElement.style.setProperty('--world-width',`${width/scale}px`)
  document.documentElement.style.setProperty('--world-height',`${height/scale}px`)
  document.documentElement.style.setProperty('--safe-shift',`${(top-bottom)/2}px`)
  const touch=Math.max(50,Math.ceil(44/scale))
  document.documentElement.style.setProperty('--touch',touch+'px')
  // Bigger touch targets crowd the set panel: the roar button then moves above it instead of beside the controls.
  document.documentElement.classList.toggle('tight',touch>50)
  if(portraitMode.matches&&gym)pause()
}
async function wake(){
  if(!navigator.wakeLock||lock&&!lock.released)return
  try{
    const handle=await navigator.wakeLock.request('screen')
    if(gym)lock=handle
    else void handle.release()
  }catch{/* No permission or battery saver. */}
}
function pause(){
  if(!gym)return
  gym.paused=true;music(false)
  overlay(fi.pause,`<div class="pauseActions"><button data-do="close" class="primary">${fi.resume}</button><button data-do="help">${fi.guide}</button><button data-do="finish" ${gym.busy?'disabled':''}>${fi.finish}</button></div>`,'pause')
}
function close(){
  if(gym&&modal.querySelector('.scroll')){pause();return}
  modal.replaceChildren()
  if(gym){gym.paused=false;music(true,gym.boosted);void wake()}
}
function roast(){
  if(!gym||gym.busy)return
  const lifts=gym.lifts
  if(lifts.length>1){gym.finish();return}
  const id=lifts[0]?.exercise??'', r=fi.roast
  const line=!lifts.length?r.none:id==='bench'?r.bench:id==='squat'?r.squat:id==='curl'?r.curl:['snatch','jerk','deadlift'].includes(id)?r.platform:r.generic
  fx('roast');roastCard(line)
}
/** The door: the roast for a visit too short to count, a plain confirmation otherwise. */
function leave(){
  if(!gym)return
  if(gym.lifts.length>1){fx('select');leaveCard()}
  else roast()
}
function complete(r:Result,sets:Action[],duration:number){
  if(!gym)return
  const run=gym;gym=undefined;run.stop();music(true);fx('finish');void lock?.release();lock=undefined
  modal.replaceChildren();toast('')
  const title=result(chosen,nick,r,sets.filter(a=>a.kind==='lift').length===1&&!r.exhausted), target=$('.ranking')
  card=shareCard(chosen.id,nick,title,r.score)
  if(!sets.some(a=>a.kind==='lift')){target.textContent=fi.noSets;return}
  void record({nick,charId:chosen.id,score:r.score,sets,token,version:2},duration).then(({best,rank,label,note})=>{
    target.innerHTML=`${label}　${fi.rank} <b>${rank}.</b>　${fi.record} <b>${number(best.score)}</b><br><small>${note}</small>`
  }).catch(()=>{target.textContent=fi.network})
}
async function start(){
  if(starting||gym)return
  const input=$<HTMLInputElement>('#login input')
  nick=input.value.normalize('NFC').trim()
  // A nickname is required; focusing the field brings up the keyboard so the player can type one.
  if(!nick){toast(fi.nickRequired,3500);input.focus();return}
  if(!validNick(nick)){toast(fi.invalid,3500);input.focus();return}
  starting=true;input.blur();fullscreen();storage.put('salipeli.nick',nick);storage.put('salipeli.id',chosen.id)
  toast('');fx('start');overlay(fi.loading,'','starting')
  try{
    token=await begin()
    gym=await enter(chosen,complete,action=>{
      if(!gym)return
      gym.paused=true;music(false)
      if(action==='records')records()
      else if(action==='door')leave()
      else void board(nick)
    })
    modal.replaceChildren();void wake()
    if(document.hidden||portraitMode.matches)pause();else music(true)
  }finally{starting=false}
}
window.addEventListener('resize',resize)
window.visualViewport?.addEventListener('resize',resize)
window.addEventListener('orientationchange',()=>setTimeout(resize,250))
document.addEventListener('fullscreenchange',()=>{syncScreenButtons();requestAnimationFrame(resize)})
new ResizeObserver(()=>resize()).observe(safe)
const touch=matchMedia('(pointer:coarse)')
/** Automatic fullscreen on start for phones and tablets only: on a desktop the button (or F11) does it. */
function fullscreen(force=false){
  const root=document.documentElement as HTMLElement&{webkitRequestFullscreen?:()=>void}
  if(!force&&!touch.matches||isFullscreen()||!document.fullscreenEnabled&&!root.webkitRequestFullscreen)return
  const done=()=>{(screen.orientation as ScreenOrientation&{lock?:(o:string)=>Promise<void>})?.lock?.('landscape').catch(()=>{})}
  if(root.requestFullscreen)root.requestFullscreen({navigationUI:'hide'}).then(done,()=>{})
  else root.webkitRequestFullscreen?.()
}
function toggleFullscreen(){
  const d=document as Document&{webkitExitFullscreen?:()=>void}
  if(!canFullscreen()){if(gym){gym.paused=true;music(false)}fullscreenHelp()}
  else if(!isFullscreen())fullscreen(true)
  else if(document.exitFullscreen)void document.exitFullscreen().catch(()=>{})
  else d.webkitExitFullscreen?.()
}
// Keep every fullscreen button's icon and label in step, whichever way fullscreen changed.
function syncScreenButtons(){for(const b of document.querySelectorAll<HTMLElement>('[data-do=fullscreen]'))b.outerHTML=screenBtn()}
document.addEventListener('webkitfullscreenchange',()=>{syncScreenButtons();requestAnimationFrame(resize)})
portraitMode.addEventListener('change',e=>{if(e.matches)pause()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
window.addEventListener('pagehide',pause)
// The soundtrack runs from the landing page on; browsers start it on the first tap or key.
music(true)
window.addEventListener('pointerdown',unlock,{passive:true})
window.addEventListener('keydown',e=>{
  unlock()
  if(e.key==='Escape'&&!starting){
    if(modal.childElementCount)close()
    else if(gym)pause()
  }
})
ui.addEventListener('submit',e=>{e.preventDefault();void start()})
document.addEventListener('click',e=>{
  const btn=(e.target as Element).closest('button')
  if(!btn||btn.disabled||starting||modal.childElementCount&&!modal.contains(btn))return
  const cmd=btn.dataset.do!
  if(cmd!=='sound')fx('select')
  switch(cmd){
    case 'select':chosen=characters.find(c=>c.id===btn.dataset.id)!;choose(chosen);break
    case 'board':void board(nick||storage.read('salipeli.nick'));break
    case 'sound':toggle();btn.outerHTML=sound();break
    case 'fullscreen':toggleFullscreen();break
    case 'help':help();break
    case 'close':close();break
    case 'pause':pause();break
    case 'finish':roast();break
    case 'quit':gym?.finish();break
    case 'again':card=null;menu(chosen);break
    case 'share':void share(card);break
    default:gym?.command(cmd,btn.dataset.value??'')
  }
})
resize();background();menu(chosen)
// iPhone Safari cannot hide its toolbars from a web page; a Home Screen launch runs the game full screen.
const iPhone=/iPhone|iPod/.test(navigator.userAgent)
const tips=Number(storage.read('salipeli.installTips'))||0
if(iPhone&&!standalone()&&tips<3){storage.put('salipeli.installTips',String(tips+1));setTimeout(()=>toast(fi.installTip,9000),1200)}
addEventListener('load',()=>setTimeout(prefetchRoom,500),{once:true})
