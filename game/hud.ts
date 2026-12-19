import { type Character, type Exercise, type Result, groups } from '../shared/types'
import { exercises, maxKg, reach, risk } from '../shared/scoring'
import b from '../shared/balance.json'
import { $, ctl, icon, number, screenBtn, sound, ui } from './view'
import fi from './fi.json'
import { project, stations, areas, kindOf, doorMiddle } from './floor'
import type { Camera } from './camera'

const stationName=(kind:string)=>fi.stations[kind as keyof typeof fi.stations]??kind
export function headsUp(){
  document.body.className='playing'
  // The UI root survives a workout, including a finish from the open panel.
  ui.classList.remove('choosing','performing')
  ui.innerHTML=`<div class="vignette"></div><div class="scoreboard"></div><div class="coverage"></div>
    <nav>${sound()}${screenBtn()}${ctl('pause','menu',fi.pause)}</nav>
    <div class="areas">${areas.map(a=>`<button data-do="area" data-value="${a.name}"><span>${fi.areas[a.name as keyof typeof fi.areas]??a.name}</span></button>`).join('')}</div>
    <div class="labels">${stations.map(s=>`<button class="off" data-do="station" data-value="${s.name}" data-kind="${s.kind}"><span>${stationName(s.kind)}</span></button>`).join('')}<button class="off" data-do="station" data-value="door"><span>${fi.door.title}</span></button></div>
    <div id="cue">${fi.walk}</div><div id="combo"></div><div id="panel"></div>
    <button id="roar" data-do="roar">${icon('bolt')}${fi.roar}<span class="left"></span></button>`
}
// Lay out the entire map once. Passing athletes and camera movement never reorder tags.
const anchors=[...stations.map(s=>({...project(s),name:s.name})),{...doorMiddle,name:'door'}]
for(const [i,p] of anchors.entries()){
  p.y+=16
  while(anchors.slice(0,i).some(q=>Math.abs(q.x-p.x)<98&&Math.abs(q.y-p.y)<23))p.y+=23
}
export function placeLabels(cam:Camera,busy:(name:string)=>boolean){
  const tags=ui.querySelectorAll<HTMLButtonElement>('.labels button')
  const placed:{x:number;y:number}[]=[]
  for(const [i,anchor] of anchors.entries()){
    const tag=tags[i], name=anchor.name
    const p=cam.toScreen(anchor)
    const on=cam.inView(i<stations.length?project(stations[i]):anchor)
    if(tag.classList.contains('off')===on)tag.classList.toggle('off',!on)
    if(!on)continue
    const reserved=busy(name)
    if(tag.classList.contains('reserved')!==reserved)tag.classList.toggle('reserved',reserved)
    const x=Math.max(480-cam.width/2+65,Math.min(480+cam.width/2-65,p.x))
    const top=cam.height>750?270-cam.height/2+15:104
    const bottom=x>725||x<435?449:270+cam.height/2-15
    let y=Math.max(top,Math.min(bottom,p.y))
    const direction=y>270?-1:1
    while(placed.some(q=>Math.abs(q.x-x)<119&&Math.abs(q.y-y)<26))y+=direction*27
    placed.push({x,y})
    const pos=`${Math.round(x)}px,${Math.round(y)}px`
    if(tag.dataset.pos!==pos){tag.dataset.pos=pos;const [x,y]=pos.split(',');tag.style.left=x;tag.style.top=y}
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
  $('#roar .left').textContent=` ${b.maxRoars-r.roars}/${b.maxRoars}`
}
export const moveTitle=(e:Exercise)=>fi.moves[e.id as keyof typeof fi.moves]??e.id
/** Cardio machines set a resistance level, not kilograms (one level = one plate step). */
const cardio=new Set(['bike','elliptical','treadmill','rower'])
export const load=(e:Exercise,kg:number)=>cardio.has(e.station)?`${fi.level} ${number(kg/b.kgStep)}`:`${number(kg)} kg`
// Default to the available move with the smallest mobility penalty.
const preference=['open','stiff','unbendable']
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
    // Weight also jumps by two and four plate steps (5 and 10 kg) with smaller buttons.
    const jumps=(cmd:string,sign:number)=>cmd!=='kg'?'':(sign<0?[-4,-2]:[2,4]).map(n=>`<button class="jump" data-do="kg" data-value="${n}"></button>`).join('')
    const step=(cmd:string,label:string)=>`<div class="step ${cmd}">${jumps(cmd,-1)}<button data-do="${cmd}" data-value="-1" aria-label="${label} −">−</button><div><small>${label}</small><b id="${cmd}"></b></div><button data-do="${cmd}" data-value="1" aria-label="${label} +">+</button>${jumps(cmd,1)}</div>`
    // Mobility only shows in the odds: no labels or locks on the moves.
    const sub=(e:Exercise)=>e.groups.map(g=>fi.groups[g]).join(' + ')
    $('#panel').innerHTML=`<div class="panel">
      <div class="moves">${this.available.map(e=>`<button data-do="exercise" data-value="${e.id}"><div>${moveTitle(e)}<small>${sub(e)}</small></div></button>`).join('')}${close}</div>
      <div class="controls">${step('kg',fi.weight)}${step('reps',fi.reps)}<div class="odds"><div id="risk"></div><div id="watchers"></div></div><button data-do="lift" class="primary">${fi.lift}</button></div></div>`
  }
  private select(e:Exercise){
    this.exercise=e
    const prev=this.memory.get(e.id)
    this.kg=prev?.kg??this.start;this.reps=prev?.reps??8
  }
  /** First visit: a comfortable share of capacity, rounded down to the plate step (at least one step). */
  private get start(){
    return Math.max(1,Math.floor(maxKg(this.c,this.exercise)*b.startLoad/b.kgStep))*b.kgStep
  }
  change(cmd:string,v:string){
    // Any weight from an empty bar to the sanity limit: unreasonable loads simply fail.
    if(cmd==='kg')this.kg=Math.max(0,Math.min(b.weightLimitKg,this.kg+Number(v)*b.kgStep))
    if(cmd==='reps')this.reps=Math.max(1,Math.min(b.maxReps,this.reps+Number(v)))
    if(cmd==='exercise')this.select(this.available.find(e=>e.id===v)!)
    this.memory.set(this.exercise.id,{kg:this.kg,reps:this.reps})
  }
  refresh(r:Result,viewers:number){
    if(!this.open)return
    const e=this.exercise
    ui.style.setProperty('--panel-h',`${$<HTMLElement>('.panel').offsetHeight}px`)
    $('#kg').textContent=cardio.has(e.station)?number(this.kg/b.kgStep):load(e,this.kg);$('.step.kg small').textContent=cardio.has(e.station)?fi.level:fi.weight;$('#reps').textContent=String(this.reps)
    for(const el of ui.querySelectorAll<HTMLButtonElement>('[data-do=exercise]'))el.setAttribute('aria-pressed',String(el.dataset.value===e.id))
    for(const el of ui.querySelectorAll<HTMLButtonElement>('.controls button')){
      const n=Number(el.dataset.value),down=n<0
      if(el.classList.contains('jump'))el.textContent=`${down?'−':'+'}${number(Math.abs(n)*(cardio.has(e.station)?1:b.kgStep))}`
      el.disabled=el.dataset.do==='kg'&&(down?this.kg<=0:this.kg>=b.weightLimitKg)||el.dataset.do==='reps'&&(down?this.reps<=1:this.reps>=b.maxReps)
    }
    const p=risk(this.c,e,this.kg,this.reps,r.energy,r.boost)
    $('#risk').textContent=`${fi.risk} ${number(p*100)} %`
    $('#risk').className=p>.5?'high':''
    const live=this.kg>=b.showLoad*maxKg(this.c,e)&&viewers>0
    $('#watchers').innerHTML=`${icon('eye')} ${fi.fans} ${viewers} ${live?'+'+number(viewers*e.s*b.showPoints):''}`
    $('#watchers').className=live?'live':''
  }
}
