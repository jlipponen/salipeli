import Phaser from 'phaser'
import { boardAt, whiteboards } from './whiteboards'
import './gym.css'
import type { Character, Action, Result, Lift } from '../shared/types'
import { maxKg, mulberry32, replay, risk } from '../shared/scoring'
import b from '../shared/balance.json'
import fi from './fi.json'
import { $, ui } from './view'
import { music, fx } from './audio'
import { headsUp, Panel, score, moveTitle, placeLabels, markArea, load } from './hud'
import { Stage, loadRoom, OVERLAY } from './stage'
import { Crowd, Fidget, type Visitor } from './crowd'
import { Camera } from './camera'
import { distance, doorAt, move, route, same, tile, spot, project, unproject, stations, walkable, stationAt, inHazard, areas, areaCentre, inBox, type Point } from './floor'

type Finish=(r:Result,log:Action[],duration:number)=>void
let game:Phaser.Game|undefined
export async function enter(c:Character,complete:Finish,showBoard:(action:string)=>void){
  const scene=new Workout(c,complete,showBoard)
  if(!game){
    // The shared 960×540 DOM and canvas parent handles FIT, including ultrawide phones.
    game=new Phaser.Game({type:Phaser.CANVAS,width:1600,height:900,parent:'world',pixelArt:false,roundPixels:false,backgroundColor:'#ede9de',banner:false,scene:[scene],scale:{mode:Phaser.Scale.NONE},audio:{noAudio:true}})
  }else game.scene.add('Gym',scene,true)
  await scene.ready
  return scene
}
const frame=(t:number,cycle:number)=>Math.floor(t*8/cycle)%8/2
export class Workout extends Phaser.Scene {
  private elapsed=0
  private log:Action[]=[]
  private resolve!:()=>void
  ready=new Promise<void>(resolve=>this.resolve=resolve)
  private rnd=mulberry32(crypto.getRandomValues(new Uint32Array(1))[0])
  private state:Result
  private art!:Stage
  private panel:Panel
  private crowd=new Crowd(this.rnd,(v,msg)=>this.art.speak(v.id,v.pos,msg))
  private fidget=new Fidget(this.rnd)
  private pos:Point={...spot('start')}
  cam!:Camera
  private path:Point[]=[]
  private target=''
  private place=''
  private left=false
  /** `failAt`: when a failing set gives out (ms into the set); `failed` once it has. */
  private active?:{lift:Lift;audience:Visitor[];rep:number;failAt:number;failed:boolean}
  private lastEnd=-Infinity
  private collapsed=0
  private frozen=0
  private crossed=-Infinity
  private streak=0
  private comboUntil=0
  private poseUntil=0
  private pose='idle'
  private plate?:{start:number;origin:Point;direction:number;disc:Phaser.GameObjects.Container}
  private count=-1
  private isPaused=false
  private finished=false
  private culled={x:NaN,y:NaN,z:NaN}
  constructor(readonly c:Character,readonly complete:Finish,private showBoard:(action:string)=>void){
    super('Gym');this.state=replay(c,[],0);this.panel=new Panel(c)
  }
  get paused(){return this.isPaused}
  set paused(p:boolean){
    this.isPaused=p;this.time.paused=p
    if(p)this.tweens.pauseAll();else this.tweens.resumeAll()
  }
  /** Lifts logged so far, for the early-exit prompt. */
  get lifts(){return this.log.filter((a):a is Lift=>a.kind==='lift')}
  get boosted(){return !!this.state.boost}
  get busy(){return !!(this.active||this.collapsed||this.plate)}
  preload(){loadRoom(this)}
  create(){
    this.art=new Stage(this);headsUp();score(this.state)
    whiteboards(this)
    const canvas=this.game.canvas
    this.cam=new Camera(this,canvas,ui,this.tap)
    this.cam.jump(this.body())
    // Any input ends a fidget at once.
    const input=()=>this.fidget.stop(this.elapsed)
    document.addEventListener('pointerdown',input,true);document.addEventListener('keydown',input,true)
    this.events.once('destroy',()=>{document.removeEventListener('pointerdown',input,true);document.removeEventListener('keydown',input,true)})
    this.resolve()
  }
  stop(){this.finished=true;this.scene.remove()}
  finish(){if(!this.busy&&!this.finished)this.complete(this.state,this.log,this.elapsed)}
  private tap=(e:MouseEvent)=>{
    if(this.paused||this.busy||this.elapsed<this.frozen||this.finished)return
    if(this.panel.open){this.panel.close();this.place=''}
    const hit=this.cam.toWorld(this.cam.logical(e.clientX,e.clientY))
    const board=boardAt(hit)
    if(board){this.showBoard(board);return}
    const s=stationAt(hit)
    if(doorAt(hit)&&!s)this.go(spot('start'),'door')
    else if(s)this.go(s,s.name)
    else this.go(tile(hit),'')
  }
  /** Body centre of the player in world units: what the camera keeps in view. */
  private body(){const p=project(this.pos);return {x:p.x,y:p.y-48}}
  private go(goal:Point,name:string){
    this.panel.close();this.place='';$('#cue').textContent=''
    if(this.path.length&&same(goal,this.path[this.path.length-1])){
      this.path=[];this.target='';this.art.say(this.c.id,this.pos,fi.stop);return
    }
    if(!walkable(goal))return
    // A floor tap on a machine's own tile is a request for that machine.
    name||=stations.find(s=>same(s,goal))?.name??''
    const v=this.crowd.busy(name)
    if(name&&v){this.art.speak(v.id,v.pos,fi.busy);return}
    this.target=name;this.path=route(this.pos,goal)
    this.poseUntil=0
    if(this.path.length)this.cam.follow()
    if(!this.path.length&&same(this.pos,goal))this.arrive()
  }
  private arrive(){
    this.place=this.target;this.target=''
    // The door asks whether to leave: the workout ends only if the player confirms.
    if(this.place==='door'){this.place='';if(!this.busy)this.showBoard('door');return}
    if(this.place){
      this.panel.show(this.place)
      this.refresh()
    }
  }
  private refresh(){
    this.count=this.crowd.viewers(this.pos,this.elapsed).length
    this.panel.refresh(this.state,this.count)
    const lift=ui.querySelector<HTMLButtonElement>('[data-do=lift]')
    if(lift)lift.disabled=this.elapsed<this.lastEnd+b.minGapMs
  }
  command(cmd:string,v:string){
    if(this.paused)return
    if(cmd==='area'){this.cam.panTo(areaCentre(v));return}
    if(this.busy||this.elapsed<this.frozen)return
    if(cmd==='station'){if(v==='door')this.go(spot('start'),'door');else this.go(spot(v),v);return}
    if(cmd==='roar'){
      if(this.state.roars>=b.maxRoars)return
      this.apply({kind:'roar',at:this.elapsed});this.lockControls()
      if(this.collapsed)return
      const count=this.log.filter(a=>a.kind==='roar').length
      this.art.shake();fx('roar');this.gesture('roar',920)
      this.art.say(this.c.id,this.pos,fi.roars[Math.min(2,count-1)],'#ffdc5e',24+Math.min(count,5)*3)
      if(this.state.boost<1)this.combo(fi.hoarse)
      this.refresh();return
    }
    if(!this.panel.open)return
    if(cmd==='dismiss'){this.place='';this.panel.close();return}
    if(cmd==='lift'){
      if(this.elapsed<this.lastEnd+b.minGapMs)return
      const {kg,reps,exercise:e}=this.panel, viewers=this.crowd.viewers(this.pos,this.elapsed)
      const audience=kg>=maxKg(this.c,e)*b.showLoad?viewers:[]
      const success=this.rnd()>=risk(this.c,e,kg,reps,this.state.energy,this.state.boost)
      const lift:Lift={kind:'lift',at:this.elapsed,kg,reps,exercise:e.id,success,viewers:audience.length}
      this.lastEnd=lift.at+lift.reps*b.repMs
      // A failing set gives out at a random moment after the first half-rep, not at the end.
      const failAt=success?Infinity:b.repMs*(.5+this.rnd()*(reps-.5))
      this.active={lift,audience,rep:0,failAt,failed:false}
      this.panel.close();this.gesture(e.id,0);ui.classList.add('performing')
      this.comboUntil=0;$('#cue').textContent=moveTitle(e);this.lockControls();return
    }
    this.panel.change(cmd,v);this.refresh()
  }
  private lockControls(){
    $<HTMLButtonElement>('#roar').disabled=this.busy||this.elapsed<this.frozen||this.state.roars>=b.maxRoars
  }
  private gesture(pose:string,ms:number){this.pose=pose;this.poseUntil=this.elapsed+ms}
  private combo(msg:string){$('#combo').textContent=msg;this.comboUntil=this.elapsed+2200}
  private apply(action:Action){
    const old=this.state
    this.log.push(action);this.state=replay(this.c,this.log,this.elapsed)
    score(this.state);music(true,!!this.state.boost)
    if(action.kind==='lift'||this.state.score!==old.score)this.art.pop(this.pos,this.state.score-old.score,this.cam.toScreen(project(this.pos)).x>620)
    if(!this.state.energy)this.collapse()
  }
  private collapse(){
    this.collapsed=this.elapsed+1900;this.path=[];this.panel.close();this.art.shake();this.lockControls()
  }
  private shown=0
  /** The steady energy drain: re-read the state every frame (cheap), redraw the HUD twice a second. */
  private drain(now:number){
    if(this.active||this.collapsed)return
    this.state=replay(this.c,this.log,now)
    if(!this.state.energy){
      // Log the moment the tank ran dry, so the server applies the same exhaustion penalty (and the loss pops).
      this.apply({kind:'out',at:now});return
    }
    if(now-this.shown>=500){this.shown=now;score(this.state);if(this.panel.open)this.refresh()}
  }
  private tickLift(){
    const current=this.active!,{lift,audience}=current
    const into=this.elapsed-lift.at,rep=Math.floor(into/b.repMs)+1
    if(!current.failed&&into>=current.failAt){
      // The athlete gives out mid-set and stays down while the set's time runs out.
      current.failed=true;this.outcome(current)
      // An exhausting miss still lasts its logged time: the server only accepts finished sets.
      if(this.collapsed){this.collapsed=Math.max(this.collapsed,lift.at+lift.reps*b.repMs+400);this.active=undefined;return}
    }
    if(rep<=lift.reps){
      if(rep!==current.rep&&!current.failed){
        current.rep=rep;fx('rep')
        $('#cue').textContent=`${moveTitle(this.panel.exercise)}　${load(this.panel.exercise,lift.kg)}　${rep} / ${lift.reps}`
      }
      return
    }
    this.active=undefined
    if(!current.failed)this.outcome(current)
    $('#cue').textContent='';ui.classList.remove('performing')
    if(!lift.success&&!this.collapsed)this.drop()
    this.place='';this.lockControls()
  }
  /** Score the set and react: at the end of a good set, at the moment of failure for a bad one. */
  private outcome({lift,audience}:{lift:Lift;audience:Visitor[]}){
    this.apply(lift)
    $('#cue').textContent=''
    const ok=lift.success
    this.streak=ok?this.streak+1:0
    this.gesture(ok?'flex':'down',1100+Math.max(0,lift.at+lift.reps*b.repMs-this.elapsed));fx(ok?'good':'fail')
    const lines=ok?fi.success:fi.fail
    const line=lines[Math.floor(this.rnd()*lines.length)]
    this.art.say(this.c.id,this.pos,line,ok?'#87ffee':'#ff98a6',25)
    for(const [i,v] of audience.entries()){
      v.attention=this.elapsed+16000
      this.art.speak(v.id,v.pos,(ok?fi.cheer:fi.laugh)[i%3])
    }
    if(this.streak>1)this.combo(`${this.streak} ${fi.streak}`)
    if(Object.values(this.state.coverage).every(n=>n>=1))this.combo(fi.all)
  }
  private drop(){
    // Roll towards the middle of the screen.
    const p=project(this.pos),direction=this.cam.toScreen(p).x>480?-1:1
    const disc=this.add.container(p.x,p.y-28,[this.add.circle(0,0,13,0x141129),this.add.circle(0,0,10,0xff505c),this.add.circle(0,0,4,0x17142d),this.add.rectangle(0,-7,4,4,0xffdb6a)]).setDepth(OVERLAY.stars)
    this.plate={start:this.elapsed,origin:p,direction,disc}
  }
  private roll(){
    const {start,origin,direction,disc}=this.plate!,t=(this.elapsed-start)/970
    disc.x=origin.x+t*215*direction;disc.y=origin.y+t*44-12-Math.abs(Math.cos(t*9))*16*(1-t);disc.angle=direction*t*720
    const victim=this.crowd.people.find(v=>{
      const p=project(v.pos);return distance({x:p.x,y:p.y-14},disc)<29
    })
    if(victim||t>=1){
      disc.destroy();this.plate=undefined;this.lockControls()
      if(victim){this.art.speak(victim.id,victim.pos,fi.ouch);this.apply({kind:'plate',at:this.elapsed});fx('plate')}
    }
  }
  /** Hidden etiquette: no cue, only the lifter's reaction when somebody walks in front of a snatch or jerk. */
  private etiquette(){
    if(this.crowd.exposed(this.elapsed)&&inHazard(this.pos,this.crowd.lane)&&!this.busy&&this.elapsed-this.crossed>=b.cooldownMs){
      this.crossed=this.elapsed;this.frozen=this.elapsed+b.freezeMs
      this.apply({kind:'cross',at:this.elapsed});this.lockControls();this.art.shake();fx('fail')
      this.art.say('warning',spot(this.crowd.lane),fi.danger,'#ff8e7e',24,b.freezeMs,true)
    }
  }
  update(_time:number,delta:number){
    if(this.paused||this.finished)return
    const dt=Math.min(80,delta)
    this.elapsed+=dt
    const now=this.elapsed
    if(this.collapsed&&now>=this.collapsed){this.complete(this.state,this.log,now);return}
    const boosted=!!this.state.boost
    this.drain(now)
    if(boosted&&!this.state.boost&&!this.active){score(this.state);this.refresh();music(true)}
    if(this.active)this.tickLift()
    if(this.plate)this.roll()
    if(this.frozen&&now>=this.frozen){this.frozen=0;this.lockControls()}
    if(this.path.length&&!this.frozen){
      const x=this.pos.x-this.pos.y;move(this.pos,this.path,dt*.0044);this.left=this.pos.x-this.pos.y<x
      if(!this.path.length)this.arrive()
    }
    // Keep the machine the player walks to, uses or still stands at after a set.
    const here=this.path.length?'':stations.find(s=>same(s,this.pos))?.name??''
    this.crowd.update(now,dt,this.target||this.place||here)
    this.etiquette()
    this.cam.locked=!!this.panel.open
    this.cam.update(dt,this.body(),!!this.panel.open)
    const view=this.cam.view
    if(view.x!==this.culled.x||view.y!==this.culled.y||view.z!==this.culled.z){this.culled=view;this.art.room.cull(view)}
    const centre=unproject({x:view.x+view.w/2,y:view.y+view.h/2})
    markArea(areas.find(a=>inBox(a,centre))?.name??'')
    if(this.panel.open&&this.count!==this.crowd.viewers(this.pos,now).length)this.refresh()
    if(this.comboUntil<now&&$('#combo').textContent)$('#combo').textContent=''
    placeLabels(this.cam,name=>!!this.crowd.busy(name))
    this.art.clear();this.art.floor(this.path,'idle',now)
    this.art.frame(view)
    // Off-screen actors cost nothing: no body frame, no shadow, no sprite.
    const seen=(p:Point)=>this.cam.inView(project(p),90,150,50)
    for(const v of this.crowd.people){
      if(!seen(v.pos)){this.art.hide(v.id);continue}
      const watching=this.active?.audience.includes(v)&&v.state!=='walk'
      this.art.person(v.id,v.pos,watching?'idle':v.pose,frame(now,v.path.length||v.pose==='walk'?550:1150),watching?project(v.pos).x>project(this.pos).x:v.left,v.state==='train'?v.station:'',now)
    }
    const still=!this.path.length&&!this.panel.open&&!this.busy&&!this.frozen&&this.poseUntil<=now
    const fidget=this.fidget.update(now,still)
    if(!seen(this.pos)){this.art.hide(this.c.id,true);return}
    const energy=this.state.energy,share=energy/b.maxEnergy,fatigue=share>.6?0:share>=.35?1:share>=.15?2:3
    const pose=this.collapsed||this.active?.failed?'down':this.active?.lift.exercise??(this.frozen?'idle':this.path.length?'walk':this.poseUntil>now?this.pose:fidget||'idle')
    const f=this.active?frame(now-this.active.lift.at,b.repMs):frame(now,pose==='walk'?510:1100)
    this.art.person(this.c.id,this.pos,pose,f,this.left,this.place,now,fatigue,Math.max(0,(this.state.expires-now)/b.boostMs),true)
  }
}
