import { type Character, type Exercise, type Result, groups } from '../shared/types'
import { exercises, maxKg, reach, risk } from '../shared/scoring'
import b from '../shared/balance.json'
import { $, ctl, icon, number, sound, ui } from './view'
import fi from './fi.json'
import { project, stations, areas, distance, kindOf, type Point } from './floor'
import type { Camera } from './camera'

const stationName=(kind:string)=>fi.stations[kind as keyof typeof fi.stations]??kind
export function headsUp(){
  document.body.className='playing'
  // The UI root survives a workout, including a finish from the open panel.
  ui.classList.remove('choosing','performing')
  ui.innerHTML=`<div class="vignette"></div><div class="scoreboard"></div><div class="coverage"></div>
    <nav>${sound()}${ctl('pause','menu',fi.pause)}</nav>
    <div class="areas">${areas.map(a=>`<button data-do="area" data-value="${a.name}"><span>${fi.areas[a.name as keyof typeof fi.areas]??a.name}</span></button>`).join('')}</div>
    <div class="labels">${stations.map(s=>`<button class="off" data-do="station" data-value="${s.name}" data-kind="${s.kind}"><span>${stationName(s.kind)}</span></button>`).join('')}</div>
    <div id="cue">${fi.walk}</div><div id="combo"></div><div id="panel"></div>
    <button id="roar" data-do="roar">${icon('bolt')}${fi.roar}</button>`
}
const MAX_LABELS=8
const offsets=[[0,0],[38,0],[-38,0],[52,0],[-52,0],[0,34],[82,0],[-82,0],[0,-32],[58,34],[-58,34]]
/**
 * Station labels for the current camera view: only stations in view, at most eight,
 * nearest to the player (or to the view centre when the player is off screen), plus the
 * walk target. Each label keeps its machine hit area but dodges other labels and faces.
 * All writes are guarded by our own strings: style values read back re-serialised.
 */
export function placeLabels(cam:Camera,player:Point,actors:Point[],busy:(name:string)=>boolean,target:string){
  const view=cam.view, me=project(player)
  const focus=cam.inView(me)?player:null
  const centre={x:view.x+view.w/2,y:view.y+view.h/2}
  const shown=stations.map(s=>({s,p:cam.toScreen(project(s))}))
    .filter(({p})=>p.x>40&&p.x<920&&p.y>120&&p.y<450)
    .sort((a,b)=>rank(a.s)-rank(b.s)).slice(0,MAX_LABELS)
  function rank(s:typeof stations[number]){
    if(s.name===target)return -1
    return focus?distance(s,focus):Math.hypot(project(s).x-centre.x,project(s).y-centre.y)/40
  }
  const visible=new Set(shown.map(l=>l.s.name))
  const faces=actors.map(a=>cam.toScreen(project(a)))
  const placed:Point[]=[]
  // Nearest first, so the most relevant label gets the undisturbed spot.
  const at=new Map<string,Point>()
  for(const {s,p} of shown){
    const [dx,dy]=offsets.find(([dx,dy])=>{
      const x=p.x+dx,y=p.y+dy+16
      return y<468&&!placed.some(a=>Math.abs(a.x-x)<124&&Math.abs(a.y-y)<32)&&
        !faces.some(a=>Math.abs(x-a.x)<71&&a.y-y>10&&a.y-y<135)
    })??offsets[0]
    placed.push({x:p.x+dx,y:p.y+dy+16})
    at.set(s.name,{x:dx,y:dy})
  }
  for(const tag of ui.querySelectorAll<HTMLButtonElement>('.labels button')){
    const name=tag.dataset.value!
    const on=visible.has(name)
    if(tag.classList.contains('off')===on)tag.classList.toggle('off',!on)
    if(!on)continue
    const reserved=busy(name)
    if(tag.classList.contains('reserved')!==reserved)tag.classList.toggle('reserved',reserved)
    const p=shown.find(l=>l.s.name===name)!.p
    const pos=`${Math.round(p.x)}px,${Math.round(p.y-20)}px`
    if(tag.dataset.pos!==pos){tag.dataset.pos=pos;const [x,y]=pos.split(',');tag.style.left=x;tag.style.top=y}
    const {x:dx,y:dy}=at.get(name)!
    const label=tag.firstElementChild as HTMLElement
    const t=`translate(${dx}px,${dy}px)`
    if(label.dataset.at!==t){label.dataset.at=t;label.style.transform=t}
  }
}
/** Highlight the chip of the area the camera is looking at. */
let marked:string|undefined
export function markArea(name:string){
  if(marked===name&&ui.querySelector('.areas [aria-pressed]'))return
  marked=name
  for(const chip of ui.querySelectorAll<HTMLButtonElement>('.areas button')){
    const on=String(chip.dataset.value===name)
    if(chip.getAttribute('aria-pressed')!==on)chip.setAttribute('aria-pressed',on)
  }
}
export function score(r:Result){
  $('.scoreboard').innerHTML=`${fi.score}<b>${number(r.score)}</b>`
  $('.coverage').innerHTML=groups.map(g=>`<span class="${r.coverage[g]>=1?'covered':''}"><b>${r.coverage[g]>=1?'✓':r.coverage[g]?'½':'○'}</b>${fi.groups[g]}</span>`).join('')+`<strong>×${number(r.multiplier)}</strong>`
  $('.vignette').classList.toggle('dim',r.energy<.15*b.maxEnergy)
  $('#roar').classList.toggle('boost',!!r.boost)
}
export const moveTitle=(e:Exercise)=>fi.moves[e.id as keyof typeof fi.moves]??e.id
/** Cardio machines set a resistance level, not kilograms (one level = one plate step). */
const cardio=new Set(['bike','elliptical','treadmill','rower'])
export const load=(e:Exercise,kg:number)=>cardio.has(e.station)?`${fi.level} ${number(kg/b.kgStep)}`:`${number(kg)} kg`
// Default move at a station: the first one that bends, then a stiff one, then a hopeless one.
const preference=['open','stiff','unbendable','locked']
export class Panel {
  exercise!:Exercise
  kg=0
  reps=8
  open=''
  private memory=new Map<string,{kg:number;reps:number}>()
  private available:Exercise[]=[]
  constructor(private c:Character){}
  close(){this.open='';$('#panel').replaceChildren();ui.classList.remove('choosing')}
  show(name:string){
    this.open=name;ui.classList.add('choosing')
    const close=ctl('dismiss','close',fi.close)
    this.available=exercises.filter(e=>e.station===kindOf(name))
    const order=(e:Exercise)=>preference.indexOf(reach(this.c,e))
    this.select(this.available.reduce((best,e)=>order(e)<order(best)?e:best))
    const step=(cmd:string,label:string)=>`<div class="step ${cmd}"><button data-do="${cmd}" data-value="-1" aria-label="${label} −">−</button><div><small>${label}</small><b id="${cmd}"></b></div><button data-do="${cmd}" data-value="1" aria-label="${label} +">+</button></div>`
    const sub=(e:Exercise)=>{
      const r=reach(this.c,e)
      if(r==='locked')return `${icon('lock')}${fi.locked} (${e.mobility})`
      const groups=e.groups.map(g=>fi.groups[g]).join(' + ')
      return r==='open'?groups:`${groups}<i>${fi.stiff}</i>`
    }
    $('#panel').innerHTML=`<div class="panel">
      <div class="moves">${this.available.map(e=>`<button data-do="exercise" data-value="${e.id}" ${reach(this.c,e)==='locked'?'disabled':''}><div>${moveTitle(e)}<small>${sub(e)}</small></div></button>`).join('')}${close}</div>
      <div class="controls">${step('kg',fi.weight)}${step('reps',fi.reps)}<div class="odds"><div id="risk"></div><div id="watchers"></div></div><button data-do="lift" class="primary">${fi.lift}</button></div></div>`
  }
  private select(e:Exercise){
    this.exercise=e
    const prev=this.memory.get(e.id)
    this.kg=prev?.kg??this.start;this.reps=prev?.reps??8
  }
  private get max(){return Math.floor(b.maxLoad*maxKg(this.c,this.exercise)/b.kgStep)*b.kgStep}
  /** First visit: 75 % of Wmax, rounded down to the plate step (at least one step). */
  private get start(){
    return Math.min(this.max,Math.max(1,Math.floor(maxKg(this.c,this.exercise)*b.safeLoad/b.kgStep))*b.kgStep)
  }
  change(cmd:string,v:string){
    if(cmd==='kg')this.kg=Math.max(b.kgStep,Math.min(this.max,this.kg+Number(v)*b.kgStep))
    if(cmd==='reps')this.reps=Math.max(1,Math.min(b.maxReps,this.reps+Number(v)))
    if(cmd==='exercise')this.select(this.available.find(e=>e.id===v)!)
    this.memory.set(this.exercise.id,{kg:this.kg,reps:this.reps})
  }
  refresh(r:Result,viewers:number){
    if(!this.open)return
    const e=this.exercise, locked=reach(this.c,e)==='locked'
    $('#kg').textContent=cardio.has(e.station)?number(this.kg/b.kgStep):load(e,this.kg);$('.step.kg small').textContent=cardio.has(e.station)?fi.level:fi.weight;$('#reps').textContent=String(this.reps)
    for(const el of ui.querySelectorAll<HTMLButtonElement>('[data-do=exercise]'))el.setAttribute('aria-pressed',String(el.dataset.value===e.id))
    for(const el of ui.querySelectorAll<HTMLButtonElement>('.controls button')){
      const down=el.dataset.value==='-1'
      el.disabled=locked||el.dataset.do==='kg'&&(down?this.kg<=b.kgStep:this.kg>=this.max)||el.dataset.do==='reps'&&(down?this.reps<=1:this.reps>=b.maxReps)
    }
    const p=risk(this.c,e,this.kg,this.reps,r.energy,r.boost)
    $('#risk').textContent=locked?fi.locked:`${fi.risk} ${Math.round(p*100)} %`
    $('#risk').className=p>.5?'high':''
    const live=this.kg>=b.showLoad*maxKg(this.c,e)&&viewers>0&&!locked
    $('#watchers').innerHTML=`${icon('eye')} ${fi.fans} ${viewers} ${live?'+'+number(viewers*e.s*b.showPoints):''}`
    $('#watchers').className=live?'live':''
  }
}
