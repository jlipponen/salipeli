import { describe, it, expect } from 'vitest'
import { poseRig, knee, idlePoses, isIdlePose, shoulderAt, standRise, drinkAngle } from '../game/art/sprites/pose'
import { exercises } from '../shared/scoring'
import { stance } from '../game/room'

// Check the midpoint at the loop boundary too: a snapped elbow there is visible every rep.
describe('athlete motion',()=>{
  for(const pose of ['walk','flex','idle',...exercises.map(e=>e.id)]){
    it(`keeps the ${pose} elbows and grips in phase`,()=>{
      for(const [id,bulk] of [['make',2],['tiina',1],['jonna',0]] as const){
        const key=(f:number)=>poseRig(id,pose,f,2,bulk)
        for(let f=0;f<4;f++){
          const a=key(f),mid=key(f+.5),b=key((f+1)%4)
          expect(mid.bar).toBe(a.bar)
          const start=a.arms.flat(2),end=b.arms.flat(2)
          mid.arms.flat(2).forEach((x,i)=>expect(x).toBeCloseTo((start[i]+end[i])/2,9))
        }
      }
    })
  }
})

// Seated machines: contact points come from the rig, so pin them to the baked hardware.
describe('machine contact',()=>{
  const px=([x,y]:[number,number])=>[x*2.1,y*2.85]
  const length=(a:[number,number],b:[number,number])=>Math.hypot(px(a)[0]-px(b)[0],px(a)[1]-px(b)[1])
  it('keeps the bar parallel to its rack and presses from chest to lockout without moving the body',()=>{
    for(const station of ['bench-1','bench-2','bench-incline']){
      const s=stance('bench',station)!
      const at=(f:number)=>poseRig('jonna',s.move??'bench',f,0,0)
      const rest=at(0)
      const clearance=(f:number)=>{
        const r=at(f),[a,b]=r.arms.map(chain=>px(chain[1]))
        expect([r.hip,r.chest,r.face,r.legs]).toEqual([rest.hip,rest.chest,rest.face,rest.legs])
        expect((b[1]-a[1])/(b[0]-a[0])*(s.left?-1:1)).toBeCloseTo(.468,2)
        expect(Math.abs((a[0]+b[0])/2-px(r.chest)[0])).toBeLessThan(4)
        return px(r.chest)[1]-(a[1]+b[1])/2
      }
      expect(clearance(0)).toBeLessThan(14)
      expect(clearance(2)).toBeGreaterThan(26)
      for(let f=0;f<4;f+=.5)expect(clearance(f)).toBeLessThanOrEqual(30)
    }
  })
  it('plants the rider on the rotated saddle and keeps both pedals opposite through half frames',()=>{
    const s=stance('cycle','bike-1')!
    const rider=(f:number)=>poseRig('tiina','cycle',f,0,1)
    const start=rider(0)
    const worldX=(x:number)=>s.dx+(s.left?-1:1)*2.1*x
    expect(worldX(start.hip[0])).toBeCloseTo(-7,0)
    for(let f=0;f<4;f+=.5){
      const r=rider(f)
      expect(r.arms).toEqual(start.arms)
      expect(r.hip).toEqual(start.hip)
      for(const [,h] of r.arms)expect(worldX(h[0])).toBeLessThan(-18)
      const [a,b]=r.legs.map(c=>c[1])
      const [opposite]=rider((f+2)%4).legs
      for(const i of [0,1])expect(b[i]-opposite[1][i]).toBeCloseTo(start.legs[1][1][i]-rider(2).legs[0][1][i])
      expect(length(a,opposite[1])).toBeGreaterThan(10)
    }
  })
  it('holds the bars through dips and hanging reps and straps feet to the rower',()=>{
    for(const pose of ['dip','pullup','legraise','erg']){
      const fixed=(f:number)=>poseRig('make',pose,f,0,2)[pose==='erg'?'legs':'arms'].map(chain=>chain[1])
      for(let f=.5;f<4;f+=.5)fixed(f).forEach((p,i)=>expect(length(p,fixed(0)[i])).toBeLessThan(.01))
    }
  })
  it('folds a seated knee upwards with equal thigh and shin',()=>{
    const hip:[number,number]=[-3,28],foot:[number,number]=[4,24],k=knee(hip,foot)
    expect(length(hip,k)).toBeCloseTo(19.5,1);expect(length(k,foot)).toBeCloseTo(19.5,1)
    expect(k[1]).toBeLessThan(Math.min(hip[1],foot[1]))
  })
  it('keeps leg-press feet on the fixed footplate through the rep',()=>{
    for(let f=0;f<4;f+=.5){
      const [near]=poseRig('tiina','press',f,0,1).legs
      const [x,y]=px(near[1])
      // Baked sled face in rig pixels, given the measured press stance in game/stage.ts.
      expect(x).toBeGreaterThan(5);expect(x).toBeLessThan(28);expect(y).toBeGreaterThan(40);expect(y).toBeLessThan(72)
    }
  })
  it('anchors cable ends on the baked pulleys, not in mid-air',()=>{
    for(const pose of ['row','twist','crunch'])for(const [station,x,y] of [['cable-high',-4,-108],['cable-low',43,-32]] as const){
      const s=stance(pose,station)!
      expect(s.dx+s.cable![0]*(s.left?-1:1)).toBe(x)
      expect(s.dy+s.cable![1]).toBe(y)
    }
    // The crossover fly pulls from both towers: one handle each side, well above the hands.
    const s=stance('fly','cable-cross')!,[lx,ly,rx,ry]=s.cable!
    expect(s.cable).toHaveLength(4)
    expect(lx).toBeLessThan(-80);expect(rx).toBeGreaterThan(80)
    expect(Math.max(ly,ry)).toBeLessThan(-40)
  })
})

// Idle fidgets for NPCs and the resting player (layout plan L3).
describe('idle poses',()=>{
  const cast=[['make',2],['jonna',0],['tuula',1],['tiina',1],['kalle',0],['lifter',2],['fan',0],['phone',0],['mirror',1],['pena',1]] as const
  const fresh=idlePoses.filter(p=>p!=='flex')
  const px=([x,y]:[number,number])=>[x*2.1,y*2.85]
  const gap=(a:[number,number],b:[number,number])=>Math.hypot(px(a)[0]-px(b)[0],px(a)[1]-px(b)[1])
  it('exports the idle set for the crowd, with the older flex',()=>{
    expect(fresh).toEqual(['scroll','stretch-reach','stretch-quad','stretch-arm','stretch-side','pose-double','pose-lat','drink','watch','recover','chat','wipe'])
    expect(idlePoses).toContain('flex')
    for(const p of fresh)expect(isIdlePose(p)).toBe(true)
    expect(isIdlePose('flex')).toBe(false);expect(isIdlePose('idle')).toBe(false)
  })
  for(const pose of fresh){
    it(`${pose}: finite, looping and within arm's reach for every actor`,()=>{
      for(const [id,bulk] of cast)for(const fatigue of [0,1,2,3]){
        for(let f=0;f<4;f+=.5){
          const r=poseRig(id,pose,f,fatigue,bulk)
          const pts=[r.hip,r.chest,r.face,...r.arms.flat(),...r.legs.flat()]
          for(const p of pts)for(const v of p)expect(Number.isFinite(v)).toBe(true)
          for(const i of [0,1]){
            const [elbow,hand]=r.arms[i],sh=shoulderAt(r,i,bulk)
            // Upper arm 15 px, forearm 14.5 px; overhead stretches allow up to 16 % longer.
            expect(gap(sh,hand)).toBeLessThan(29.5*1.16+.5)
            if(Number.isInteger(f)){
              expect(gap(sh,elbow)).toBeGreaterThan(14.4);expect(gap(sh,elbow)).toBeLessThan(15*1.16+.1)
              expect(gap(elbow,hand)).toBeGreaterThan(13.9);expect(gap(elbow,hand)).toBeLessThan(14.5*1.16+.1)
            }
            // Never above the head's top margin or below the floor.
            expect(px(hand)[1]).toBeGreaterThan(0);expect(r.legs[i][1][1]).toBeLessThanOrEqual(33)
          }
        }
        // The 3.5 frame sits halfway between key 3 and key 0, so the loop never snaps.
        const a=poseRig(id,pose,3,fatigue,bulk),b=poseRig(id,pose,0,fatigue,bulk),mid=poseRig(id,pose,3.5,fatigue,bulk)
        const avg=(u:number[],v:number[])=>u.map((x,i)=>(x+v[i])/2)
        for(const key of ['arms','legs'] as const){
          const m=mid[key].flat(2),e=avg(a[key].flat(2),b[key].flat(2))
          m.forEach((x,i)=>expect(x).toBeCloseTo(e[i],6))
        }
        avg(a.chest,b.chest).forEach((x,i)=>expect(mid.chest[i]).toBeCloseTo(x,6))
      }
    })
  }
  it('keeps props and contacts on the hands',()=>{
    for(const [id,bulk] of cast){
      const lift=standRise(id)/2.85
      for(let f=0;f<4;f++){
        // Both hands hold the one phone.
        const s=poseRig(id,'scroll',f,0,bulk)
        expect(gap(s.arms[0][1],s.arms[1][1])).toBeLessThan(6)
        // The quad stretch: the held foot stays in the near hand.
        const q=poseRig(id,'stretch-quad',f,0,bulk),hand=q.arms[0][1],foot=q.legs[0][1]
        expect(gap(hand,[foot[0],foot[1]+lift])).toBeLessThan(2)
        // Hands rest on the knees while catching breath.
        const r=poseRig(id,'recover',f,0,bulk)
        for(const i of [0,1])expect(gap(r.arms[i][1],[r.legs[i][0][0],r.legs[i][0][1]-lift])).toBeLessThan(3.5)
        // The pulled arm reaches across the chest; the other hand holds it.
        const a=poseRig(id,'stretch-arm',f,0,bulk)
        expect(a.arms[0][1][0]).toBeGreaterThan(a.chest[0])
        const [e,h]=a.arms[0],grab=a.arms[1][1]
        expect(gap(grab,[(e[0]*.6+h[0]*.4),(e[1]*.6+h[1]*.4)])).toBeLessThan(3)
        // Wiping happens at hip height in front of the body.
        const w=poseRig(id,'wipe',f,0,bulk)
        expect(Math.abs(w.arms[0][1][1]-w.hip[1])).toBeLessThan(2.5);expect(w.arms[0][1][0]).toBeGreaterThan(w.hip[0])
        // Overhead reach: hands meet above the face.
        const o=poseRig(id,'stretch-reach',f,0,bulk)
        expect(gap(o.arms[0][1],o.arms[1][1])).toBeLessThan(4);expect(o.arms[0][1][1]).toBeLessThan(o.face[1]-1)
      }
      // At the top of the sip, the bottle's cap (9 px from the palm along drinkAngle) is at the mouth.
      const d=poseRig(id,'drink',2,0,bulk),tip=drinkAngle(2),[hx,hy]=px(d.arms[1][1])
      const [mx,my]=px([d.face[0]+1.2,d.face[1]+12/2.85])
      expect(Math.hypot(hx+Math.sin(tip)*9-mx,hy-Math.cos(tip)*9-my)).toBeLessThan(2)
      // The watch wrist is raised in front of the chest on the glance key.
      const wt=poseRig(id,'watch',2,0,bulk)
      expect(wt.arms[0][1][0]).toBeGreaterThan(wt.chest[0]+3);expect(wt.arms[0][1][1]).toBeLessThan(wt.chest[1]+2)
    }
  })
})
