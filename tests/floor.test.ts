import {expect,it} from 'vitest'
import {doorAt,doorMiddle,stations,uses,route,move,project,unproject,tile,spot,walkable,passable,hazardTiles,inHazard,lanes,stationAt,key,footprints,walls,OX,OY,WORLD,type Point} from '../game/floor'
import {exercises} from '../shared/scoring'

it('gives every exercise a reachable machine',()=>{
  for(const e of exercises)expect(stations.some(s=>s.kind===e.station)).toBe(true)
  expect(new Set(stations.map(s=>s.name)).size).toBe(stations.length)
  for(const a of [spot('start'),...stations])for(const b of stations){
    const path=route(a,b), point={x:a.x,y:a.y}
    expect(path.every(walkable)).toBe(true)
    if(!(a.x===b.x&&a.y===b.y))expect(path.length,`${a.x},${a.y} → ${b.name}`).toBeGreaterThan(0)
    move(point,path,100)
    const t=tile(project(b));expect([point.x+0,point.y+0]).toEqual([t.x+0,t.y+0])
  }
})
it('reaches every station and the mirror from the door',()=>{
  expect(uses).toEqual([])
  for(const u of [...stations,{name:'mirror',...spot('mirror')}])expect(route(spot('start'),u).length,u.name).toBeGreaterThan(0)
})
it('keeps the world projection contract',()=>{
  expect([OX,OY,WORLD.width,WORLD.height]).toEqual([760,170,1760,1060])
  const p={x:12.25,y:7.5},q=unproject(project(p))
  expect(q.x).toBeCloseTo(p.x);expect(q.y).toBeCloseTo(p.y)
  // The whole floor fits in the world.
  for(const c of [{x:-.5,y:-.5},{x:10.5,y:-.5},{x:29.5,y:5.5},{x:29.5,y:17.5},{x:-.5,y:17.5}]){
    const s=project(c);expect(s.x).toBeGreaterThan(0);expect(s.x).toBeLessThan(WORLD.width);expect(s.y).toBeGreaterThan(0);expect(s.y).toBeLessThan(WORLD.height)
  }
})
it('blocks footprints, keeps goal-only anchors, and leaves the back room open to the hall',()=>{
  for(const f of footprints)for(let x=f.x;x<f.x+f.w;x++)for(let y=f.y;y<f.y+f.h;y++){
    const a=[...stations,...uses].find(s=>s.x===x&&s.y===y)
    expect(walkable({x,y}),`${f.name} ${x},${y}`).toBe(!!a)
    if(a)expect(passable({x,y})).toBe(a.through)
  }
  // The glass partition was removed (owner, 19 Dec): straight across, no detour through the old opening (x 2..5).
  expect(walls).toEqual([])
  expect(route({x:4,y:5},{x:4,y:6})).toEqual([{x:4,y:6}])
  // A through spot (dumbbells) is open floor; a goal-only anchor (rack) is never walked over.
  expect(stations.find(s=>s.name==='dumbbells-1')!.through).toBe(true)
  for(const a of [spot('start'),...stations])for(const b of stations){
    for(const p of route(a,b).slice(0,-1))expect(passable(p),`${b.name} via ${p.x},${p.y}`).toBe(true)
  }
})
it('routes around an active lane but can still cross it',()=>{
  const zone=hazardTiles('platform-2')
  expect(zone.size).toBe(6)
  const from={x:4,y:9},to={x:4,y:13}
  const plain=route(from,to), safe=route(from,to,zone)
  expect(plain.some(p=>zone.has(key(p)))).toBe(true)
  expect(safe.some(p=>zone.has(key(p)))).toBe(false)
  // A goal inside the active segment stays reachable.
  expect(route({x:6,y:11},{x:3,y:11},zone).at(-1)).toEqual({x:3,y:11})
  for(const l of lanes)expect(inHazard({x:4,y:l.y},l.name)).toBe(true)
  expect(inHazard({x:4,y:8},'platform-2')).toBe(false)
})
it('hit-tests stations by their footprint',()=>{
  const at=(p:Point)=>stationAt(project(p))?.name
  expect(at({x:7,y:6})).toBe('rack-1')
  expect(at({x:13,y:6})).toBe('dumbbells-1')
  expect(at({x:0,y:14})).toBe('platform-3')
  expect(at({x:24,y:11})).toBeUndefined() // the removed protein bar left open floor
  // Furniture height: a tap above a machine still finds it.
  const s=project({x:21,y:12});expect(stationAt({x:s.x,y:s.y-30})?.name).toBe('press-1')
  // Every machine is a player station now, the turned pulldown included.
  expect(at({x:15,y:10})).toBe('pulldown')
  const cross=project(spot('cable-cross'))
  for(const [dx,dy] of [[0,-134],[0,-64],[-99,-135],[99,-45]]){
    expect(stationAt({x:cross.x+dx,y:cross.y+dy})?.name).toBe('cable-cross')
  }
})

it('lets a tap on the door wall, and nowhere else far from it, reach the door',()=>{
  expect(doorAt(doorMiddle)).toBe(true)
  expect(doorAt({x:doorMiddle.x,y:doorMiddle.y-120})).toBe(false)
  expect(doorAt({x:doorMiddle.x-400,y:doorMiddle.y})).toBe(false)
  // Nobody has to stand in the doorway: the door is reached from the spawn tile.
  expect(walkable(spot('start'))).toBe(true)
})
