import { spot, same, distance, stations, uses, lanes, route, move, hazardTiles, passable, kindOf, areas, inBox, key, type Point } from './floor'
import b from '../shared/balance.json'
import fi from './fi.json'
import { exercises } from '../shared/scoring'
import { seated, stance } from './room'

export type Role='lifter'|'fan'|'phone'|'mirror'|'pena'|'runner'|'calis'|'bro'|'pt'|'client'|'stretch'
type State='rest'|'walk'|'train'|'wait'|'cool'
export type Visitor={id:Role;pos:Point;path:Point[];state:State;until:number;station:string;pose:string;attention:number;left:boolean;mate?:Visitor
  /** Sets done in the current block, and the station the previous block used. */
  sets:number;last:string}
// Resting spots spread over the hall and the back room (open floor, never a standing spot or the strip).
export const spots=[{x:5,y:8},{x:4,y:14},{x:6,y:15},{x:10,y:9},{x:17,y:9},{x:22,y:9},{x:15,y:11},{x:19,y:12},{x:12,y:13},{x:11,y:15},{x:16,y:14},{x:22,y:15},{x:26,y:9},{x:27,y:15},{x:4,y:2},{x:6,y:3}]
for(const s of spots)if(!passable(s))throw Error(`Rest spot ${s.x},${s.y} is not open floor`)

// Everything a visitor may use: player stations (except the platform lanes) and NPC equipment.
const all=[...stations,...uses].filter(s=>s.kind!=='platform')
const of=(kinds:string[])=>all.filter(s=>kinds.includes(s.kind)).map(s=>s.name)
const everything=all.map(s=>s.name)

/** What a role does: where it lives, what it likes to use and how it looks while resting. */
type Profile={
  /** Station kinds it prefers (NPC equipment included), plus explicit spot names. */
  kinds:string[];names?:string[]
  /** Fallback places for the 25 % of visits that are not preferred; default is anything. */
  alt?:string[]
  /** Home area: resting spots are picked here most of the time. */
  home?:string
  /** Idle poses while resting, after a set (cool-down) and while training at the mirror. */
  rest:string[];after:string[];show?:string[]
  /** Chance per decision to go and talk to somebody resting instead. */
  social?:number
  /** The escort and the escorted neither lift on the platform nor join chats. */
  pair?:boolean
  /** Sets per block at one station (default 4) and how much longer each set lasts (cardio, phone). */
  sets?:number;long?:number
  /** Multiplier for how long a visitor without equipment stands about. */
  linger?:number
}
/** Between sets the visitor stays at the station for this long. */
const REST_MS=[3500,3500]
export const profiles:Record<Role,Profile>={
  lifter:{kinds:['rack','bench','dumbbells','cable'],rest:['recover','watch','drink'],after:['recover','wipe'],social:.12},
  fan:{kinds:[],rest:['watch','drink','idle'],after:['drink'],social:.3,linger:3},
  phone:{kinds:['flatbench','bench'],alt:['flatbench','bench','press','cable','extension'],rest:['scroll'],after:['scroll'],sets:1,long:7},
  mirror:{kinds:[],names:['mirror'],rest:['wipe','drink','watch'],after:['drink'],show:['pose-double','pose-lat','flex'],social:.1},
  pena:{kinds:['dumbbells','pulldown','shoulderpress','cable','bench'],rest:['drink','stretch-arm','watch'],after:['recover','drink'],social:.12},
  runner:{kinds:['treadmill','elliptical','bike','rower'],home:'cardio',sets:1,long:9,rest:['drink','watch','stretch-quad'],after:['drink','recover','wipe'],social:.1},
  calis:{kinds:['dip','pullup','wallbars','abbench','abcrunch','calf','hipthrust'],home:'backroom',rest:['stretch-arm','stretch-side','wipe','watch'],after:['recover','wipe'],social:.1},
  bro:{kinds:['flatbench','bench','cable'],home:'benches',rest:['pose-double','pose-lat','drink','watch'],after:['recover','drink','wipe'],social:.25},
  pt:{kinds:[],rest:['watch'],after:['watch'],pair:true},
  client:{kinds:['press','extension','cable','pulldown','shoulderpress','bench'],home:'machines',rest:['recover','drink','wipe'],after:['recover','drink'],pair:true},
  stretch:{kinds:['wallbars','abbench'],home:'lifting',rest:['stretch-reach','stretch-quad','stretch-arm','stretch-side'],after:['stretch-side','drink'],social:.6},
}
const roles=Object.keys(profiles) as Role[]
const places=Object.fromEntries(roles.map(r=>[r,[...of(profiles[r].kinds),...profiles[r].names??[]]])) as Record<Role,string[]>
const alts=Object.fromEntries(roles.map(r=>[r,profiles[r].alt?of(profiles[r].alt!):everything])) as Record<Role,string[]>
// The phone scroller only sits where the room art has a seat (room.ts seated()).
places.phone=places.phone.filter(seated);alts.phone=alts.phone.filter(seated)
const homes=Object.fromEntries(roles.map(r=>{
  const a=areas.find(a=>a.name===profiles[r].home)
  const own=a?spots.filter(s=>inBox(a,s)):[]
  return [r,own.length?own:spots]
})) as Record<Role,Point[]>
// Poses on NPC equipment the room art has no stance for: cardio keeps walking cadence, calisthenics hangs or stands.
const lying=new Set(['bench','press','row','extension','phone'])
const onKind:Record<string,string>={treadmill:'walk',elliptical:'walk',flatbench:'bench',pullup:'stretch-reach',wallbars:'stretch-reach',dip:'pose-lat'}
const lines=fi.npc as Record<string,string|string[]|string[][]>
const chatter=fi.npc.chat as string[][]
const claimed=new Set<number>(all.map(s=>key(s)))
const danger=new Set<number>(lanes.flatMap(l=>[...hazardTiles(l.name)]))
const around:Point[]=[]
for(let r=1;r<=2;r++)for(let dx=-r;dx<=r;dx++)for(let dy=-r;dy<=r;dy++)if(Math.max(Math.abs(dx),Math.abs(dy))===r)around.push({x:dx,y:dy})
const screenX=(p:Point)=>p.x-p.y

type Chat={a:Visitor;b:Visitor;lines:string[];i:number;at:number}
function visitor(id:Role,pos:Point,until:number):Visitor{
  return {id,pos:{...pos},state:'rest',path:[],until,station:'',pose:profiles[id].rest[0],attention:0,left:false,sets:0,last:''}
}
export class Crowd {
  people=[visitor('lifter',spots[3],3000),visitor('fan',spots[4],6900),visitor('phone',spot('bench-5'),5600),visitor('mirror',spot('mirror'),7700),visitor('pena',spots[5],9100),
    visitor('runner',spot('treadmill'),8000),visitor('calis',spots[15],4300),visitor('bro',spots[8],5200),visitor('pt',{x:18,y:12},Infinity),visitor('client',spots[7],6200),visitor('stretch',spots[14],2600)]
  /** The lane the current platform lifter uses. */
  lane=''
  private due=10500
  private nextTalk=3900
  private lifter?:Visitor
  /** What the platform lifter does: only snatch and clean & jerk make the front of the lane dangerous. */
  kind:'snatch'|'jerk'|'deadlift'='snatch'
  private start=0
  private chats:Chat[]=[]
  private scan=0
  constructor(private rnd:()=>number,private say:(v:Visitor,msg:string)=>void){
    const by=(id:Role)=>this.people.find(v=>v.id===id)!
    Object.assign(by('phone'),{station:'bench-5',pose:'phone',state:'train'})
    Object.assign(by('mirror'),{station:'mirror',pose:'flex',state:'train'})
    Object.assign(by('runner'),{station:'treadmill',pose:'walk',state:'train'})
    const pt=by('pt');pt.pose='watch';pt.left=true
  }
  private pick<T>(items:T[]){return items[Math.floor(this.rnd()*items.length)]}
  busy(name:string){return this.people.find(v=>v.station===name)}
  viewers(pos:Point,now:number){return this.people.filter(v=>v.attention<=now&&v!==this.lifter&&v.pose!=='phone'&&distance(v.pos,pos)<b.viewerDistance).slice(0,b.maxViewers)}
  get lifting(){return this.lifter}
  /** Visitors currently talking to each other. */
  get talking(){return this.chats}
  phase(now:number){return !this.lifter||this.lifter.state==='walk'?'idle':now<this.start?'warning':'active'}
  /** Tiles NPCs route around: the active lane's danger segment during a snatch or jerk (the player never sees or avoids it). */
  avoid(now:number){return this.phase(now)==='idle'||!this.dangerous?undefined:hazardTiles(this.lane)}
  /** Walking in front is only a problem during a snatch or a clean & jerk. */
  get dangerous(){return !!this.lifter&&this.kind!=='deadlift'}
  /** True while an NPC lifter is mid-lift and standing in front of the platform costs a fine. */
  exposed(now:number){return this.dangerous&&this.phase(now)==='active'}
  private send(v:Visitor,now:number,place?:string){
    v.last=v.station;v.sets=0
    v.path=route(v.pos,place?spot(place):this.pick(homes[v.id].length&&this.rnd()<.7?homes[v.id]:spots),this.avoid(now));v.station=place??'';v.state='walk';v.pose='walk'
    // The client never walks alone.
    if(v.id==='client')this.escort(this.people.find(w=>w.id==='pt')!,now)
  }
  private face(v:Visitor,at:Point){if(screenX(at)!==screenX(v.pos))v.left=screenX(at)<screenX(v.pos)}
  /** Open floor beside `at`: never a machine spot, a danger segment or somebody's place. */
  private beside(v:Visitor,at:Point){
    let best:Point|undefined,score=Infinity
    for(const o of around){
      const p={x:Math.round(at.x)+o.x,y:Math.round(at.y)+o.y}
      if(!passable(p)||claimed.has(key(p))||danger.has(key(p)))continue
      if(this.people.some(w=>w!==v&&(distance(w.pos,p)<.9||(w.path.length&&distance(w.path[w.path.length-1],p)<.9))))continue
      const d=distance(v.pos,p)+distance(at,p)*3
      if(d<score){score=d;best=p}
    }
    return best
  }
  private goNear(v:Visitor,now:number,at:Point){
    const p=this.beside(v,at)
    if(!p)return false
    v.path=route(v.pos,p,this.avoid(now));v.station='';v.state='walk';v.pose='walk'
    return true
  }
  /** The PT walks to wherever the client is heading and watches from beside. */
  private escort(pt:Visitor,now:number){
    const client=this.people.find(v=>v.id==='client')!
    if(!this.goNear(pt,now,client.path.at(-1)??client.pos)){pt.state='rest';pt.pose='watch';pt.until=Infinity}
  }
  private setMs(v:Visitor){return (4000+this.rnd()*4200)*(profiles[v.id].long??1)}
  private poseAt(v:Visitor,station:string){
    if(station==='mirror')return this.pick(profiles.mirror.show!)
    if(v.id==='phone')return seated(station)?'phone':'scroll'
    const kind=kindOf(station)
    const pose=onKind[kind]??exercises.find(e=>e.station===kind)?.id??'idle'
    // The room's placement wins; without one, sit on the machine's seat (room.ts seated()) or stand.
    if(stance(pose,station))return pose
    return seated(station)?'phone':lying.has(pose)?'idle':pose
  }
  private rest(v:Visitor,now:number){
    v.state='rest';v.station=''
    v.pose=this.pick(profiles[v.id].rest);v.until=v.id==='pt'?Infinity:now+(2500+this.rnd()*3700)*(profiles[v.id].linger??1)
    if(v.id==='pt'){
      const client=this.people.find(c=>c.id==='client')!
      this.face(v,client.pos)
    }
  }
  private decide(v:Visitor,now:number,protectedStation:string){
    const p=profiles[v.id]
    if(v.id==='pt'){this.escort(v,now);return}
    const mate=p.social&&this.rnd()<p.social?this.partner(v):undefined
    if(mate){
      // Keep the other one standing long enough for the visit.
      mate.until=Math.max(mate.until,now+9000)
      if(this.goNear(v,now,mate.pos))return
    }
    if(!p.pair&&this.wants(v,now)&&this.lift(v,now,protectedStation))return
    const own=places[v.id]
    if(own.length){
      // Commit to the next exercise; only fall back to wandering when everything is taken.
      for(let i=0;i<6;i++){
        const place=this.rnd()<.75?this.pick(own):this.pick(alts[v.id])
        if(this.busy(place)||place===protectedStation||place===v.last)continue
        this.send(v,now,place);return
      }
      this.send(v,now);return
    }
    // Spectators mostly stay where they are.
    const onMachine=lanes.some(l=>same(l,{x:Math.round(v.pos.x),y:Math.round(v.pos.y)}))||claimed.has(key({x:Math.round(v.pos.x),y:Math.round(v.pos.y)}))
    if(onMachine||this.rnd()<.35)this.send(v,now);else this.rest(v,now)
  }
  private wants(v:Visitor,now:number){return !this.lifter&&now>=this.due-(v.id==='lifter'?12000:0)}
  private lift(v:Visitor,now:number,protectedStation:string){
    const free=lanes.map(l=>l.name).filter(l=>l!==protectedStation)
    if(!free.length)return false
    const r=this.rnd()
    this.kind=r<.3?'deadlift':r<.65?'snatch':'jerk'
    this.lifter=v;this.lane=this.pick(free);this.send(v,now,this.lane)
    this.due=now+b.npcLiftMinMs+this.rnd()*(b.npcLiftMaxMs-b.npcLiftMinMs)
    return true
  }
  /** Somebody standing about who may be talked to. */
  private partner(v:Visitor){
    let best:Visitor|undefined,score=Infinity
    for(const w of this.people){
      if(w===v||w.state!=='rest'||w.mate||w.path.length||profiles[w.id].pair||w===this.lifter||w.until===Infinity)continue
      const d=distance(v.pos,w.pos)
      if(d<score){score=d;best=w}
    }
    return best
  }
  private chat(a:Visitor,b:Visitor,now:number){
    const dialog=this.pick(chatter), lines=[dialog[0],dialog[1],...(this.rnd()<.5?[this.pick(chatter)[0]]:[])]
    a.mate=b;b.mate=a
    a.pose=b.pose='chat'
    this.face(a,b.pos);this.face(b,a.pos)
    a.until=b.until=Infinity
    this.chats.push({a,b,lines,i:0,at:now+250})
  }
  private hush(c:Chat,now:number){
    for(const v of [c.a,c.b]){v.mate=undefined;v.pose='idle'}
    c.a.until=now;c.b.until=now+700
    this.chats.splice(this.chats.indexOf(c),1)
  }
  update(now:number,ms:number,protectedStation:string){
    if(this.wants({id:'fan'} as Visitor,now)){
      const available=this.people.filter(v=>((v.state==='rest'&&!v.station)||(v.state==='walk'&&!v.station))&&!v.mate&&!profiles[v.id].pair)
      const regulars=available.filter(v=>v.id==='lifter')
      if(available.length)this.lift(regulars.length&&this.rnd()<.6?this.pick(regulars):this.pick(available),now,protectedStation)
    }
    for(const v of this.people){
      if(v.state==='walk'){
        const x=v.pos.x-v.pos.y
        move(v.pos,v.path,ms*.0027)
        v.left=v.pos.x-v.pos.y<x
        if(v.path.length)continue
        v.left=v.pos.x>v.pos.y
        if(v===this.lifter){
          this.start=now+b.warningMs;v.state='wait';v.pose='idle';v.until=this.start
        }else if(v.station){
          v.state='train';v.sets=0;v.until=now+this.setMs(v)
          v.pose=this.poseAt(v,v.station)
        }else this.rest(v,now)
      }else if(now>=v.until){
        if(v.state==='wait'){
          v.pose=this.kind;v.state='train';v.until=now+b.liftMs
        }else if(v.state==='train'&&v!==this.lifter){
          if(++v.sets<(profiles[v.id].sets??4)){
            // Between sets: stay at the machine (still reserved) and rest.
            v.state='rest';v.pose=this.pick(profiles[v.id].rest);v.until=now+REST_MS[0]+this.rnd()*REST_MS[1]
          }else{
            // Last set of the block: wipe the machine or catch the breath, then pick the next exercise.
            v.state='cool';v.pose=this.pick(profiles[v.id].after);v.until=now+1300+this.rnd()*1400
          }
        }else if(v.state==='rest'&&v.station){
          v.state='train';v.until=now+this.setMs(v);v.pose=this.poseAt(v,v.station)
        }else if(v.state==='train'||v.state==='cool'){
          if(v===this.lifter){this.lifter=undefined;this.lane=''}
          v.last=v.station;v.station=''
          this.decide(v,now,protectedStation)
        }else this.decide(v,now,protectedStation)
      }
    }
    for(let i=this.chats.length-1;i>=0;i--){
      const c=this.chats[i]
      if(c.a.state!=='rest'||c.b.state!=='rest'||c.a===this.lifter||c.b===this.lifter){this.hush(c,now);continue}
      if(now<c.at)continue
      if(c.i>=c.lines.length){this.hush(c,now);continue}
      this.say(c.i%2?c.b:c.a,c.lines[c.i++]);c.at=now+2300
    }
    // Two visitors standing about close to each other fall into conversation.
    if(now>=this.scan){
      this.scan=now+400
      const n=this.people.length
      for(let i=0;i<n;i++){
        const a=this.people[i]
        if(a.state!=='rest'||a.mate||a.path.length||a.id==='pt'||a.id==='client'||a===this.lifter)continue
        for(let j=i+1;j<n;j++){
          const c=this.people[j]
          if(c.state!=='rest'||c.mate||c.path.length||c.id==='pt'||c.id==='client'||c===this.lifter)continue
          if(distance(a.pos,c.pos)<2.6&&this.rnd()<(a.station||c.station?.03:.6)){this.chat(a,c,now);break}
        }
      }
    }
    if(now>=this.nextTalk){
      const v=this.pick(this.people)
      if(v!==this.lifter&&!v.mate){const l=lines[v.id];this.say(v,Array.isArray(l)?this.pick(l as string[]):l as string)}
      this.nextTalk=now+5200+this.rnd()*5000
    }
  }
}

/** Player fidgets: after a few seconds standing about, play a small random idle; any input stops it. */
export const fidgets=['stretch-reach','stretch-arm','watch','drink','scroll']
export class Fidget {
  pose=''
  private since=0
  private until=0
  constructor(private rnd:()=>number,private after=4000){}
  /** Any input, or anything else the player is doing. */
  stop(now:number){this.pose='';this.since=now;this.until=0}
  update(now:number,standing:boolean){
    if(!standing){this.stop(now);return this.pose}
    if(now-this.since<this.after)return this.pose
    if(now>=this.until){
      // A short breath between fidgets keeps the loop from looking mechanical.
      if(this.pose){this.pose='';this.until=now+700+this.rnd()*900}
      else{this.pose=fidgets[Math.floor(this.rnd()*fidgets.length)];this.until=now+3000+this.rnd()*2000}
    }
    return this.pose
  }
}
