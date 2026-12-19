import map from './gym-240.json'

export type Point={x:number;y:number}
export type Box={x:number;y:number;w:number;h:number}

// ── World contract (shared with the room art) ──
// Tile (x,y) is a tile index; project() gives the centre of its floor diamond in
// 960×540-logical world units. The world is 1760×1060 logical (backing art at 5/3).
// Map rectangles and polylines use Tiled corner coordinates: rectangle {x,y,w,h}
// covers tiles x..x+w-1, y..y+h-1 and its floor outline runs from x-0.5 to x+w-0.5.
export const TW=37.46261, TH=17.52461, OX=760, OY=170
export const WORLD={width:1760,height:1060}
export const project=({x,y}:Point)=>({x:OX+(x-y)*TW,y:OY+(x+y)*TH})
export const unproject=({x,y}:Point)=>{const a=(x-OX)/TW,b=(y-OY)/TH;return {x:(a+b)/2,y:(b-a)/2}}
export const tile=(p:Point)=>{const t=unproject(p);return {x:Math.round(t.x),y:Math.round(t.y)}}
// ── Depth contract ──
// Everything on the floor sorts by the screen y of its ground point: depthFor(tile) = project(tile).y.
// World depths therefore stay inside [BACKGROUND_DEPTH, WORLD.height + a few tiles); anything that must sit
// above the whole world (bubbles, score pops, hazard overlay, arrows) uses OVERLAY_DEPTH and up.
export const depthFor=(x:number,y:number)=>OY+(x+y)*TH
export const BACKGROUND_DEPTH=-1000
export const OVERLAY_DEPTH=2000

type Value=string|number|boolean
interface Raw{name:string;type:string;x:number;y:number;width?:number;height?:number;point?:boolean;polygon?:Point[];polyline?:Point[];properties?:{name:string;value:Value}[]}
type Obj={name:string;type:string;x:number;y:number;w:number;h:number;point:boolean;props:Record<string,Value>;line?:Point[]}
const S=map.tileheight, W=map.width, H=map.height
export const objects:Obj[]=(map.layers[0].objects as unknown as Raw[]).map(o=>({
  name:o.name,type:o.type,x:o.x/S,y:o.y/S,w:(o.width??0)/S,h:(o.height??0)/S,point:!!o.point,
  props:Object.fromEntries((o.properties??[]).map(p=>[p.name,p.value])),
  line:(o.polygon??o.polyline)?.map(p=>({x:(o.x+p.x)/S,y:(o.y+p.y)/S})),
}))
const rect=(o:Obj):Box=>({x:o.x,y:o.y,w:o.w,h:o.h})
export const inBox=(b:Box,p:Point)=>p.x>=b.x-.5&&p.x<b.x+b.w-.5&&p.y>=b.y-.5&&p.y<b.y+b.h-.5

/** Solid furniture: equipment and scenery rectangles. */
export const footprints=objects.filter(o=>!o.point&&!o.line&&(o.type==='equipment'||o.type==='scenery'))
  .map(o=>({name:o.name,kind:String(o.props.kind??''),label:String(o.props.label??o.name),...rect(o)}))
export type Footprint=typeof footprints[number]
export type Station={name:string;kind:string;x:number;y:number;front:string;through:boolean;box:Box}
const anchor=(o:Obj):Station=>{
  const p={x:o.x,y:o.y}
  // Hit area: the item's own rectangle; for a shared deck (platform lanes), the three rows around the lane.
  const own=footprints.find(f=>f.name===o.name)??footprints.find(f=>inBox(f,p))
  let box:Box=own?{x:own.x,y:own.y,w:own.w,h:own.h}:{x:p.x,y:p.y,w:1,h:1}
  if(own&&own.name!==o.name){const y=Math.max(own.y,p.y-1);box={x:own.x,y,w:own.w,h:Math.min(own.y+own.h,p.y+2)-y}}
  return {name:o.name,kind:String(o.props.kind),x:p.x,y:p.y,front:String(o.props.front??'s'),through:o.props.through===true,box}
}
/** Player (and NPC) exercise spots: unique name, shared station kind. */
export const stations=objects.filter(o=>o.type==='station').map(anchor)
/** NPC-only equipment spots. */
export const uses=objects.filter(o=>o.type==='use').map(anchor)
export const lanes=stations.filter(s=>s.kind==='platform')
export const hazards=objects.filter(o=>o.type==='hazard').map(o=>({name:o.name,lane:String(o.props.lane),...rect(o)}))
export const strip=rect(objects.find(o=>o.type==='paint')!)
export const mirror=rect(objects.find(o=>o.type==='mirror')!)
export const walls=objects.filter(o=>o.type==='wall').map(o=>o.line!)
export const door=objects.find(o=>o.type==='door')!.line!
/** The door has no art of its own: it is the stretch of east wall at its foot line, plus a name tag. */
const doorFoot=door.map(p=>project({x:p.x-.5,y:p.y-.5}))
export const doorMiddle={x:(doorFoot[0].x+doorFoot[1].x)/2,y:(doorFoot[0].y+doorFoot[1].y)/2}
export function doorAt(w:Point){
  const [a,b]=doorFoot, t=(w.x-a.x)/(b.x-a.x)
  if(t<0||t>1)return false
  const up=a.y+t*(b.y-a.y)-w.y
  return up>=-30&&up<=40
}
export const room=objects.find(o=>o.type==='room')!.line!
export const areas=objects.filter(o=>o.type==='area').map(o=>({name:o.name,...rect(o)}))
export function areaCentre(name:string){
  const a=areas.find(a=>a.name===name)!
  const p=project({x:a.x+a.w/2-.5,y:a.y+a.h/2-.5})
  // Frame the wall boards above the floor as well as the equipment.
  if(name==='lifting')p.y-=120
  if(name==='backroom')p.y-=85
  return p
}
const points=objects.filter(o=>o.point)
/** A named point: station, NPC spot, spawn or prop. Stations win over props of the same name. */
export function spot(name:string):Point{
  const s=stations.find(s=>s.name===name)??uses.find(s=>s.name===name)??points.find(o=>o.name===name)
  if(!s)throw Error('No spot '+name)
  return {x:s.x,y:s.y}
}
/** Like spot(), but a bare station kind resolves to its first station (tools written for the old map). */
export const object=(name:string)=>{const s=stations.find(s=>s.kind===name&&!stations.some(t=>t.name===name));return s?{x:s.x,y:s.y}:spot(name)}
export const kindOf=(name:string)=>(stations.find(s=>s.name===name)??uses.find(s=>s.name===name))?.kind??name
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
export const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y
export const key=(p:Point)=>p.x+p.y*W
export const inRoom=(p:Point)=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.y>=0&&p.x<W&&p.y<H

// ── Walkability ──
function inside(poly:Point[],x:number,y:number){
  let hit=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j]
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)hit=!hit
  }
  return hit
}
const floorTiles=new Set<number>(), solid=new Set<number>(), goalOnly=new Set<number>()
for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(inside(room,x+.5,y+.5))floorTiles.add(key({x,y}))
for(const f of footprints)for(let x=f.x;x<f.x+f.w;x++)for(let y=f.y;y<f.y+f.h;y++)solid.add(key({x,y}))
// Anchors inside a machine are reachable as a goal only; `through` spots in front of shallow items stay open floor.
for(const a of [...stations,...uses]){solid.delete(key(a));if(!a.through)goalOnly.add(key(a))}
// Wall polylines (the glass wall) block single steps across them.
const blockedEdges=new Set<string>()
const edge=(a:Point,b:Point)=>key(a)<key(b)?key(a)+'|'+key(b):key(b)+'|'+key(a)
for(const line of walls)for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i]
  if(a.y===b.y)for(let x=Math.min(a.x,b.x);x<Math.max(a.x,b.x);x++)blockedEdges.add(edge({x,y:a.y-1},{x,y:a.y}))
  else if(a.x===b.x)for(let y=Math.min(a.y,b.y);y<Math.max(a.y,b.y);y++)blockedEdges.add(edge({x:a.x-1,y},{x:a.x,y}))
}
export const walkable=(p:Point)=>inRoom(p)&&floorTiles.has(key(p))&&!solid.has(key(p))
export const onFloor=(p:Point)=>inRoom(p)&&floorTiles.has(key(p))
export const passable=(p:Point)=>walkable(p)&&!goalOnly.has(key(p))
const step=(a:Point,b:Point)=>!blockedEdges.has(edge(a,b))
/** Tiles of the danger segment in front of a platform lane. */
export function hazardTiles(lane:string){
  const out=new Set<number>()
  for(const h of hazards)if(h.lane===lane)for(let x=h.x;x<h.x+h.w;x++)for(let y=h.y;y<h.y+h.h;y++)out.add(key({x,y}))
  return out
}
export const hazardOf=(lane:string)=>hazards.find(h=>h.lane===lane)
export const inHazard=(p:Point,lane:string)=>{const h=hazardOf(lane);return !!h&&inBox(h,p)}
/** Extra cost per avoided tile: a detour of a few tiles beats walking through an active lane. */
const AVOID=8
// Minimal binary heap on f-score.
class Heap{
  private items:{p:Point;f:number}[]=[]
  get size(){return this.items.length}
  push(p:Point,f:number){
    const a=this.items;a.push({p,f});let i=a.length-1
    while(i){const j=(i-1)>>1;if(a[j].f<=f)break;[a[i],a[j]]=[a[j],a[i]];i=j}
  }
  pop(){
    const a=this.items,top=a[0],last=a.pop()!
    if(a.length){
      a[0]=last;let i=0
      for(;;){
        const l=2*i+1,r=l+1;let m=i
        if(l<a.length&&a[l].f<a[m].f)m=l
        if(r<a.length&&a[r].f<a[m].f)m=r
        if(m===i)break;[a[i],a[m]]=[a[m],a[i]];i=m
      }
    }
    return top.p
  }
}
const octile=(a:Point,b:Point)=>{const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);return Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy)}
/** A* over the L-shaped floor. `avoid` tiles (an active danger segment) cost extra but stay usable. */
export function route(start:Point,goal:Point,avoid?:Set<number>):Point[]{
  const from={x:Math.round(start.x),y:Math.round(start.y)}
  if(!walkable(goal))return []
  const open=new Heap(), cost=new Map([[key(from),0]]), came=new Map<number,Point>(), done=new Set<number>()
  open.push(from,octile(from,goal))
  while(open.size){
    const p=open.pop()
    if(done.has(key(p)))continue
    done.add(key(p))
    if(same(p,goal)){
      const path=[p]
      while(came.has(key(path[0])))path.unshift(came.get(key(path[0]))!)
      if(same(path[0],start))path.shift()
      return path
    }
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const q={x:p.x+dx,y:p.y+dy}
      if((!dx&&!dy)||!walkable(q))continue
      if(!same(q,goal)&&goalOnly.has(key(q)))continue
      if(dx&&dy){
        const a={x:q.x,y:p.y},b={x:p.x,y:q.y}
        if(!walkable(a)||!walkable(b)||!step(p,a)||!step(a,q)||!step(p,b)||!step(b,q))continue
      }else if(!step(p,q))continue
      const next=cost.get(key(p))!+(dx&&dy?Math.SQRT2:1)+(avoid?.has(key(q))?AVOID:0)
      if(next>=(cost.get(key(q))??Infinity))continue
      cost.set(key(q),next);came.set(key(q),p);open.push(q,next+octile(q,goal))
    }
  }
  return []
}
export function move(p:Point,path:Point[],step:number){
  while(step>0&&path.length){
    const q=path[0],d=distance(p,q)
    if(d<=step){p.x=q.x;p.y=q.y;path.shift();step-=d}
    else {p.x+=(q.x-p.x)*step/d;p.y+=(q.y-p.y)*step/d;break}
  }
}
// Approximate furniture height (logical px) for tap hit areas: a tap on a tall machine's upper body counts.
const tall:Record<string,number>={rack:48,cable:48,crossover:48,press:32,extension:24,bench:20,dumbbells:28,bar:32,platform:8}
/** The player station whose furniture (or standing tile) is under a tap at world point w. */
export function stationAt(w:Point):Station|undefined{
  let best:Station|undefined, score=Infinity
  for(const s of stations){
    if(s.name==='cable-cross'){
      // Include the working space below the rail, which projects onto the dumbbells behind it.
      const centre=project(s), dx=w.x-centre.x
      const height=centre.y+dx*TH/TW-w.y
      if(Math.abs(dx)<=2.65*TW+19&&height>=0&&height<=146)return s
    }
    // Furniture stands up off the floor: test the floor point under the tap at a few heights.
    for(let h=0;h<=(tall[s.kind]??24);h+=8){
      const t=unproject({x:w.x,y:w.y+h})
      if(!inBox(s.box,t)&&!(Math.abs(t.x-s.x)<=.5&&Math.abs(t.y-s.y)<=.5))continue
      const d=h+distance(t,s)*4
      if(d<score){score=d;best=s}
      break
    }
  }
  return best
}
