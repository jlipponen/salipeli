// The 240 m² gym room (gym-240.json): baked background chunks + depth-sorted equipment pieces.
// Source: nordic-study/room240.js, baked by `node nordic-study/bake.mjs` into game/art/room240/.
//
// World contract (shared with floor.ts): a game point (x,y) is a tile centre; its screen position is
//   (OX + (x−y)·KX, OY + (x+y)·KY) in logical px of a WORLD[0]×WORLD[1] world.
//
// Depth rule: everything on the floor sorts by the screen y of its ground point, depthFor(x,y).
// - Actors: depthFor(feet) (+ Stance.depth on a machine).
// - Equipment is cut into one piece per footprint tile; a piece sorts at depthFor of the tile centre − 0.5,
//   so an actor in a neighbouring tile is correctly in front of / behind it, even for long items.
// - A tile that holds a station/use point is cut once more by the plane x+y = i+j through that point:
//   the back half sorts half a tile behind, the front half half a tile ahead of a body standing there
//   (e.g. the resting barbell in front of the lifter's shins, cage uprights in front of a squatter).
// - The glass partition sorts on its own line (y = 5.5) so the back room stays behind it.
import type Phaser from 'phaser'
import data from './art/room240/room240.json'
import map from './gym-240.json'
import { OX, OY, TW as KX, TH as KY, WORLD, BACKGROUND_DEPTH, project, depthFor } from './floor'

// floor.ts owns the world constants; the bake writes the ones it used into meta (checked in tests/room.test.ts).
export { OX, OY, KX, KY, WORLD, BACKGROUND_DEPTH, project, depthFor }
export type { Point } from './floor'
const SCALE=data.meta.scale
const urls=import.meta.glob('./art/room240/*.webp',{eager:true,query:'?url',import:'default'}) as Record<string,string>
const url=(file:string)=>urls['./art/room240/'+file]
const key=(kind:'bg'|'atlas',i:number)=>`room240:${kind}:${i}`

export function loadRoom(scene:Phaser.Scene){
  data.background.forEach((c,i)=>{if(!scene.textures.exists(key('bg',i)))scene.load.image(key('bg',i),url(c.file))})
  data.pages.forEach((p,i)=>{if(!scene.textures.exists(key('atlas',i)))scene.load.atlas(key('atlas',i),url(p.file),p.atlas)})
}
/** Warm the HTTP cache (e.g. while the roster is open). */
export function prefetchRoom(){for(const f of [...data.background,...data.pages])new Image().src=url(f.file)}

export type Piece=Phaser.GameObjects.Image&{room:typeof data.pieces[number]}
export type Room={
  pieces:Piece[]
  /** Hide the resting barbell / moving roller of a station while a body animates its own. */
  setInUse(station:string,on:boolean):void
  /** Hide pieces outside a world rect (logical px; e.g. the camera View plus a margin). Call when the camera moves. */
  cull(view:{x:number;y:number;w:number;h:number}):void
  /** See-through: other items' pieces that sort in front of a body (depth) and cover its rect (logical px) fade out.
   * `own` is the body's station: its own machine stays solid (bars in front of shins, cage uprights). */
  reveal(rect:Rect|undefined,depth:number,own?:string):void
  destroy():void
}
type Rect={x:number;y:number;w:number;h:number}
/** Equipment item of each station/use spot. */
const itemOf=new Map(data.items.flatMap(it=>it.stations.map(s=>[s.name,it.name] as const)))
const SEE_THROUGH=.35
export function buildRoom(scene:Phaser.Scene):Room{
  // Chunks overlap by one logical px so the canvas renderer never shows a hairline seam between them.
  const background=data.background.map((c,i)=>scene.add.image(c.x,c.y,key('bg',i)).setOrigin(0).setDisplaySize(c.w+1,c.h+1).setDepth(BACKGROUND_DEPTH))
  const pieces=data.pieces.map(p=>{
    const img=scene.add.image(p.x,p.y,key('atlas',p.page),p.frame).setOrigin(0).setScale(1/SCALE).setDepth(depthFor(p.key,0)-.5) as Piece
    img.room=p
    return img
  })
  const inUse=new Set<string>()
  let faded:Piece[]=[]
  return {
    pieces,
    setInUse(station,on){
      if(on===inUse.has(station))return
      if(on)inUse.add(station);else inUse.delete(station)
      for(const p of pieces)if(p.room.role==='bar'&&p.room.station===station)p.setVisible(!on)
    },
    cull(view){
      // A small margin covers camera shake and the one-frame lag between update and render.
      const m=24, v={x:view.x-m,y:view.y-m,right:view.x+view.w+m,bottom:view.y+view.h+m}
      for(const p of pieces){
        if(p.room.role==='bar'&&inUse.has(p.room.station!))continue
        p.setVisible(p.room.x<v.right&&p.room.x+p.room.w>v.x&&p.room.y<v.bottom&&p.room.y+p.room.h>v.y)
      }
      for(const [i,b] of background.entries()){const c=data.background[i];b.setVisible(c.x<v.right&&c.x+c.w>v.x&&c.y<v.bottom&&c.y+c.h>v.y)}
    },
    reveal(rect,depth,own){
      for(const p of faded)p.setAlpha(1)
      faded=[]
      if(!rect)return
      const mine=own&&itemOf.get(own)
      for(const p of pieces){
        const r=p.room
        if(r.item===mine||r.kind==='glass'||p.depth<=depth)continue
        if(r.x<rect.x+rect.w&&r.x+r.w>rect.x&&r.y<rect.y+rect.h&&r.y+r.h>rect.y){p.setAlpha(SEE_THROUGH);faded.push(p)}
      }
    },
    destroy(){for(const o of [...background,...pieces])o.destroy()}
  }
}

// ---------- Stations and body placement ----------
type Obj=typeof map.layers[number]['objects'][number]
const prop=(o:Obj,name:string)=>(o as {properties?:{name:string,value:unknown}[]}).properties?.find(p=>p.name===name)?.value
const models=new Map(data.items.flatMap(it=>it.stations.map(s=>[s.name,it.model] as const)))
export const spots=map.layers[0].objects.filter(o=>o.type==='station'||o.type==='use').map(o=>{
  const kind=String(prop(o,'kind'))
  return {name:o.name,type:o.type,kind,model:models.get(o.name)??kind,front:String(prop(o,'front')) as Front,x:o.x/32,y:o.y/32}
})
export type Front='n'|'s'|'e'|'w'
export const isRoomStation=(name:string)=>spots.some(s=>s.name===name)

/** Body offset (logical px from the station anchor's screen point), facing and depth bias on the machine.
 * The foot ring stays on the anchor; only the body moves. depth is added to depthFor(anchor). */
export type Stance={dx:number;dy:number;left?:boolean;depth?:number;move?:string;cable?:number[]}
type Table=Partial<Record<string,Stance>>
// Measured on the 240 bake, keyed by kind and approach side.
// An exercise pose or 'phone' (sitting NPC) uses its own entry; '*' covers other standing poses (idle, flex, idles);
// down never gets a stance.
const tile=(x:number,y:number)=>({dx:(x-y)*KX,dy:(x+y)*KY})
const T=(x:number,y:number,rest:Omit<Stance,'dx'|'dy'>={},lift=0):Stance=>{const t=tile(x,y);return {...rest,dx:t.dx,dy:t.dy-lift}}
const over=KY*.75 // ahead of the anchor tile's front half, still behind the next tile
const seat=(h:number)=>Math.round(h*46.83) // px per unit of height above the floor
const elliptical={'*':T(0,0,{left:true,depth:over},seat(.25)),walk:T(0,0,{left:true,depth:over,move:'crosstrainer'},seat(.25))}
// Keys: kind:model:front, falling back to kind:front.
const stances:Record<string,Table>={
  'bench:flat:n':{bench:T(0,.6,{left:false,depth:KY*1.6,move:'benchNorth'},3),phone:T(0,.3,{left:true,depth:over},4)},
  'bench:incline:n':{bench:T(0,.6,{left:false,depth:KY*1.6,move:'incline'},3),phone:T(0,.3,{left:true,depth:over},4)},
  'bench:flat:e':{bench:T(-.4,0,{left:true,depth:over},-15),phone:T(-.4,0,{left:true,depth:over})},
  'press:legpress:s':{press:T(0,-.65,{left:false,depth:over},8),phone:T(0,-.2,{left:false,depth:over})},
  'extension:n':{extension:T(-.45,-.4,{left:true,depth:over}),phone:T(-.45,-.4,{left:true,depth:over})},
  'cable:low:s':{row:T(0,.05,{left:false,depth:over},12),twist:T(0,.1,{left:false}),crunch:T(0,.15,{left:false}),phone:T(0,.05,{left:false,depth:over},2)},
  // Crossover: standing between the two towers, facing the camera.
  'crossover:s':{fly:T(0,.35,{left:false,depth:over})},
  'rack:cage:s':{squat:T(0,-.2,{left:true})},
  'rack:cage:n':{squat:T(0,.6,{left:true,depth:KY*.6})},
  'rack:stand:s':{squat:T(.5,-.15,{left:true})},
  // The deck height itself is added by Stage (a body steps up onto the platform over the last tile).
  // Bars rest mid-platform: the lifter stands just behind the bar, 1.87 tiles in from the lane spot at the east edge.
  'platform:e':{snatch:T(-1.87,0,{left:false}),jerk:T(-1.87,0,{left:false}),deadlift:T(-1.87,0,{left:false}),'*':T(-1.87,0,{})},
  // Flipped to face the camera (owner, 19 Dec): the high pulley's user stands north of the stack, facing it.
  'cable:high:n':{row:T(0,-.4,{left:true,depth:over}),twist:T(0,-.4,{left:true,depth:over}),crunch:T(0,-.4,{left:true,depth:over})},
  'hack:s':{hack:T(0,.05,{left:true,depth:over},8)},
  // Machines that were NPC-only: every one is a player station now (owner, 19 Dec).
  'flatbench:w':{dbpress:T(0,.5,{left:true,depth:KY*1.2},-15),phone:T(0,.3,{left:true,depth:over},seat(.35))},
  'flatbench:e':{dbpress:T(0,.5,{left:true,depth:KY*1.2},-15),phone:T(0,.3,{left:false,depth:over},seat(.35))},
  'pulldown:n':{pulldown:T(0,.15,{left:true,depth:KY*.6},seat(.12)),phone:T(0,.15,{left:true,depth:KY*.6},seat(.3))},
  'shoulderpress:n':{machinepress:T(0,.16,{left:true,depth:KY*1.2},seat(.12)),phone:T(0,0,{left:true,depth:KY*.6},seat(.35))},
  'abcrunch:w':{machinecrunch:T(.5,.5,{left:true,depth:KY*2.1},seat(.14)),phone:T(.7,.5,{left:true,depth:KY*1.6},seat(.35))},
  'abbench:w':{situp:T(.85,.5,{left:false,depth:KY*2.1},seat(.19)),phone:T(1,.5,{left:true,depth:KY*1.9},seat(.45))},
  'calf:w':{'*':T(.75,.5,{left:true,depth:KY*2.1},seat(.17))},
  // Turned 90° (owner, 19 Dec): shoulders on the north–south bench, body towards the east.
  'hipthrust:e':{hipthrust:T(.55,.5,{left:false,depth:KY*1.3},seat(.1)),phone:T(.2,.5,{left:true,depth:KY*1.3},seat(.15))},
  'bike:w':{cycle:T(0,.35,{left:true,depth:KY*1.4},seat(.27)),phone:T(0,.35,{left:true,depth:KY*1.4},seat(.55))},
  'rower:s':{erg:T(0,0,{left:true,depth:over},-4),phone:T(.25,0,{left:true,depth:over},-5)},
  'treadmill:n':{'*':T(0,0,{left:true,depth:over},seat(.23))},
  'elliptical:n':elliptical,
  'elliptical:s':elliptical,
  'dip:e':{dip:T(-.5,.5,{left:true,depth:KY*1.1},seat(.53))},
  'pullup:s':{pullup:T(0,-.05,{left:true,depth:over},seat(1.32))},
  'wallbars:e':{legraise:T(-2.3,.5,{left:false,depth:-KY*.5},seat(1.1))},
}
const table=(station:string)=>{
  const s=spots.find(s=>s.name===station)
  return s&&(stances[`${s.kind}:${s.model}:${s.front}`]??stances[`${s.kind}:${s.front}`])
}
/** True when the station has a seat for the sitting phone pose (NPC scrollers should only pick these). */
export const seated=(station:string)=>!!table(station)?.phone
export function stance(pose:string,station:string):Stance|undefined{
  const t=table(station)
  // 'walk' at a station only happens on cardio decks (treadmill, elliptical), so it takes the '*' entry too.
  const v=t&&(t[pose]??(pose==='down'?undefined:t['*']))
  if(!v)return
  const result={...v,dx:Math.round(v.dx),dy:Math.round(v.dy)}
  // One cable exercise can use any of three different stacks. Project the pulley
  // into the sprite's local pixels (relative to its feet), undoing the flip.
  if(['row','twist','crunch'].includes(pose)){
    const model=models.get(station)
    const [x,y]=model==='high'?[-4,-108]:[43,-32]
    result.cable=[(x-result.dx)*(v.left?-1:1),y-result.dy]
  }
  // Crossover handles at about 1.75 m on both towers, 2.65 tiles either side of the anchor.
  if(pose==='fly'){
    const h=seat(1.75),[ax,ay]=[2.65*KX,2.65*KY]
    result.cable=[[-ax,-ay-h],[ax,ay-h]].flatMap(([x,y])=>[(x-result.dx)*(v.left?-1:1),y-result.dy])
  }
  return result
}
