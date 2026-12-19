import type { Point } from './pixels'

// Each limb is a bent chain: elbow/wrist or knee/ankle. The hands are the
// attachment points for props, so grip width, hands and weights stay in sync.
export type Chain = [Point, Point]
export type Pair = [Chain, Chain]
export type Rig = {
  hip: Point; chest: Point; face: Point
  legs: Pair; arms: Pair; span: number
  bar?: 'front' | 'back'; cable?: Point; slope?: number
}

const plus = ([x,y]: Point, u: number, v: number): Point => [x+u,y+v]
/** Knee for a seated leg of two ~19.5 px segments, folding upwards (towards the chest).
 * Rig units are 2.1 px across and 2.85 px down, as in athlete.ts. */
export function knee(hip: Point, foot: Point, length = 19.5, side = 1): Point {
  const dx = (foot[0]-hip[0])*2.1, dy = (foot[1]-hip[1])*2.85, d = Math.hypot(dx,dy) || 1
  const h = Math.sqrt(Math.max(9,length*length-d*d/4))
  const [mx,my] = [dx/2+side*dy/d*h, dy/2-side*dx/d*h]
  return [hip[0]+mx/2.1,hip[1]+my/2.85]
}

/** Idle fidgets for NPCs and the resting player. Each is a looping 4-key cycle. */
export const idlePoses = ['scroll','stretch-reach','stretch-quad','stretch-arm','stretch-side',
  'pose-double','pose-lat','drink','watch','recover','chat','wipe','flex'] as const
export type IdlePose = typeof idlePoses[number]
const fresh = new Set<string>(idlePoses.filter(p=>p!=='flex'))
/** True for the idle poses drawn by `idleRig` (not the older flex). */
export const isIdlePose = (pose: string) => fresh.has(pose)
/** Standing sprites are lifted a few pixels in athlete.ts; contact points must allow for it. */
export const standRise = (id: string) => id==='jonna'||id==='kalle' ? 4 : 3
/** Shoulder pivot in rig units, matching `shoulder()` in athlete.ts. */
export function shoulderAt(rig: Rig, i: number, bulk: number): Point {
  if(rig.slope!==undefined){
    const dx=(i?1:-1)*Math.sign(-rig.slope)*(6+bulk)
    return plus(rig.chest,dx/UX,(dx*rig.slope-2)/UY)
  }
  const k = bulk===2 ? .89 : bulk===1 ? .74 : .99
  return [rig.chest[0]+(i ? 1 : -1)*rig.span*k, rig.chest[1]+(i ? -.88 : -.28)]
}
// Rig units are 2.1 px across and 2.85 px down. Limb lengths in logical pixels.
const UX = 2.1, UY = 2.85, UPPER = 15, FORE = 14.5, THIGH = 18.5, SHIN = 18
/** How athlete.ts draws a pose: new machine moves borrow an existing body set-up (props aside). */
export const drawAs = (pose: string) => ({run:'walk',erg:'row',dbpress:'bench',benchNorth:'bench',incline:'bench'} as Record<string,string>)[pose] ?? pose
/** Two-bone solve: the hand (or foot) is clamped to the reach, the joint bends to `side`
 * (+1 bends to the left of the shoulder→hand direction on screen, -1 to the right). */
export function joint(a: Point, b: Point, side: number, l1 = UPPER, l2 = FORE): Chain {
  let dx = (b[0]-a[0])*UX, dy = (b[1]-a[1])*UY, d = Math.hypot(dx,dy) || 1
  const most = (l1+l2)*.985, least = Math.abs(l1-l2)+2
  const s = d > most ? most/d : d < least ? least/d : 1
  dx *= s; dy *= s; d *= s
  const along = (l1*l1-l2*l2+d*d)/(2*d), h = Math.sqrt(Math.max(0,l1*l1-along*along))
  const ux = dx/d, uy = dy/d
  return [[a[0]+(ux*along-side*uy*h)/UX, a[1]+(uy*along+side*ux*h)/UY],[a[0]+dx/UX, a[1]+dy/UY]]
}

function idleRig(rig: Rig, id: string, pose: string, f: number, fatigue: number, bulk: number) {
  const beat = (a: number, b: number, c: number, d: number) => [a,b,c,d][f]
  const slump = Math.max(0,fatigue-1)*.5
  const tremor = fatigue === 3 ? beat(-.3,0,.3,0) : 0
  const lift = standRise(id)/UY
  const w = 4 + bulk + (id==='lifter'?1:['jonna','tiina','tuula','fan','kalle'].includes(id)?-1.25:0)
  const stand = (x: number, y: number, lean = .6) => {
    rig.chest = [x, y+slump]
    rig.face = [x+lean+tremor, y-8+slump*1.4]
  }
  const reach = (i: number, hand: Point, side: number, long = 1) => {
    rig.arms[i] = joint(shoulderAt(rig,i,bulk),hand,side,UPPER*long,FORE*long)
  }
  // Legs are drawn without the standing lift; the hip root sits ~1.4 units above the rig hip.
  const step = (i: number, foot: Point, side = -1) => {
    const root: Point = [rig.hip[0]+(i ? 1 : -1)*(1.9+bulk*.45), rig.hip[1]-(1+standRise(id))/UY]
    rig.legs[i] = joint(root,foot,side,THIGH,SHIN)
  }
  const relaxed = (i: number, dy = 0) => reach(i,[rig.chest[0]+(i ? 1 : -1)*(rig.span*.9+1.4), rig.chest[1]+10.2+dy], i ? -1 : 1)
  rig.hip = [0,21.6]
  rig.legs = [[[-w+.8,26.7],[-w-.5,33]],[[w,26],[w+1.3,31.6]]]
  stand(0,14.6)
  switch (pose) {
    case 'scroll': {
      stand(.3,14.8+beat(0,.12,0,.06),1.3)
      const bob = beat(0,.3,.05,-.15)
      const [cx,cy] = rig.chest
      reach(0,[cx+3.4,cy+3.9+bob],1)
      reach(1,[cx+5.4,cy+3.4+bob],1)
      break
    }
    case 'stretch-reach': {
      const r = beat(.25,.75,1,.6)
      rig.hip = [0,21.6-r*.35]
      stand(0,14.6-r*.7,-.15)
      const [cx,cy] = rig.chest
      // Overhead the straight arm reads short against the big heads; allow a longer reach.
      const top: Point = [cx+.6,cy-10.4-1.6*r]
      reach(0,[top[0]-.5,top[1]],-1,1.1)
      reach(1,[top[0]+.6,top[1]],1,1.1)
      // Broad shoulders can't reach as high: lower both to the shorter reach so the hands stay clasped.
      const y = Math.max(rig.arms[0][1][1],rig.arms[1][1][1])
      reach(0,[top[0]-.5,y+.15],-1,1.1)
      reach(1,[top[0]+.6,y],1,1.1)
      break
    }
    case 'stretch-quad': {
      const sway = beat(0,.22,0,-.22)
      rig.hip = [.4,21.8]
      stand(.4+sway*.4,14.8,.7)
      // The near foot is held behind the seat; the hand meets it, so they never part.
      const hand = joint(shoulderAt(rig,0,bulk),[rig.hip[0]-5.4-bulk*.5,22.3+lift],1)
      rig.arms[0] = hand
      const foot: Point = [hand[1][0]-.4,hand[1][1]-lift-.2]
      const root: Point = [rig.hip[0]-(1.9+bulk*.45),rig.hip[1]-(1+standRise(id))/UY]
      const knee: Point = [root[0]+.5,root[1]+6.4]
      rig.legs[0] = [knee,foot]
      step(1,[1.4+bulk*.3,33])
      reach(1,[rig.chest[0]+rig.span+10,rig.chest[1]-1.2-sway],1)
      break
    }
    case 'stretch-arm': {
      const p = beat(.3,.8,1,.7)
      stand(.2,14.7,.4)
      const [cx,cy] = rig.chest
      reach(0,[cx+rig.span*.9+3.2+p*.9,cy+1.9],-1)
      const [elbow,hand] = rig.arms[0]
      reach(1,[(elbow[0]*.6+hand[0]*.4)+.3,(elbow[1]*.6+hand[1]*.4)+.5],-1)
      break
    }
    case 'stretch-side': {
      const b = beat(.45,.8,1,.8)
      rig.hip = [1.2*b,21.6]
      stand(-4*b+.4,14.8+.5*b,-2.2*b+.3)
      const [cx,cy] = rig.chest
      reach(1,[cx-6.2-3*b,cy-10+1.6*b],-1,1.16)
      reach(0,[rig.hip[0]-rig.span*.9-1.6,23.6+1.2*b+lift],1)
      break
    }
    case 'pose-double': {
      // A posing routine, not a held flex: set the arms low, sweep up, hit, hold.
      const s = beat(0,.75,1,.85)
      rig.hip = [0,21.8+.2*s]
      rig.legs = [[[-w-1.4,27],[-w-2.4,33]],[[w+1.1,26.4],[w+2,31.7]]]
      stand(0,14.5-.35*s,-.2)
      for (const i of [0,1]) {
        const sh = shoulderAt(rig,i,bulk), out = i ? 1 : -1
        const up = (-38+64*s)*Math.PI/180, tilt = (28+12*s)*Math.PI/180
        const elbow: Point = [sh[0]+out*UPPER*Math.cos(up)/UX, sh[1]-UPPER*Math.sin(up)/UY]
        rig.arms[i] = [elbow,[elbow[0]-out*FORE*Math.sin(tilt)/UX, elbow[1]-FORE*Math.cos(tilt)/UY]]
      }
      break
    }
    case 'pose-lat': {
      const s = beat(.2,.7,1,.7)
      rig.legs = [[[-w-1,26.8],[-w-1.8,33]],[[w+.8,26.2],[w+1.6,31.6]]]
      stand(0,14.4-.4*s,-.2)
      const hold = bulk===2 ? 7.4 : bulk===1 ? 5.6 : id==='jonna' ? 4.2 : 4.8
      reach(0,[rig.hip[0]-hold,rig.hip[1]-2-.6*s],1)
      reach(1,[rig.hip[0]+hold,rig.hip[1]-2.2-.6*s],-1)
      break
    }
    case 'drink': {
      const r = beat(0,.8,1,.85), t = beat(0,.4,1,.5)
      stand(.2-.4*t,14.7+.1*t,.6-.5*t)
      const [cx,cy] = rig.chest
      // Mouth in hand space: the face is drawn 8 px lower than its rig point.
      const mouth: Point = [rig.face[0]+1.2,rig.face[1]+(8+4)/UY]
      const tip = drinkAngle(f)
      const atMouth: Point = [mouth[0]-Math.sin(tip)*9/UX,mouth[1]+Math.cos(tip)*9/UY]
      const low: Point = [cx+rig.span*.9+1.8,cy+8.6]
      reach(1,[low[0]+(atMouth[0]-low[0])*r,low[1]+(atMouth[1]-low[1])*r],1)
      relaxed(0)
      break
    }
    case 'watch': {
      const r = beat(.5,1,1,.9)
      stand(.2,14.7,.9)
      const [cx,cy] = rig.chest
      reach(0,[cx+5.6+r*.8,cy+.2+(1-r)*4.6],1)
      relaxed(1)
      break
    }
    case 'recover': {
      const b = beat(0,.5,1,.5)
      rig.hip = [-3.4,22.9]
      rig.chest = [3.7,18.6-.5*b+slump*.4]
      rig.face = [8.2+tremor,12.3-.45*b+slump*.6]
      step(0,[-w*.6+.6,33],-1)
      step(1,[w*.6+1.8,32.4],-1)
      for (const i of [0,1]) {
        const k = rig.legs[i][0]
        reach(i,[k[0]+.9,k[1]-.7-lift],1)
      }
      break
    }
    case 'chat': {
      const g = beat(0,1,.35,.8)
      stand(.3,14.6+beat(0,.18,0,.1),.8+beat(0,.25,0,.1))
      const [cx,cy] = rig.chest
      reach(1,[cx+rig.span*.9+5.6+.5*g,cy+4.6-1.6*g],1)
      relaxed(0)
      break
    }
    case 'wipe': {
      const x = beat(0,1.3,0,-1.3), y = beat(-.35,0,.35,0)
      rig.hip = [-.7,21.8]
      stand(1.6,15.4,1.5)
      const [cx,cy] = rig.chest
      reach(0,[cx+5.4+x,rig.hip[1]-1.2+y],1)
      reach(1,[cx+rig.span*.9+4.6,rig.hip[1]-1.3],1)
      break
    }
  }
}
/** Bottle angle for `drink` (radians, canvas rotation; 0 = cap up). */
export function drinkAngle(f: number) {
  const k = Math.floor(f) & 3, t = f-Math.floor(f)
  const at = (n: number) => [.12,-1.7,-2.25,-1.85][n & 3]
  return at(k)+(at(k+1)-at(k))*t
}

export function poseRig(id: string, pose: string, f: number, fatigue: number, bulk: number): Rig {
  // Interpolate contact points together, except for the crank: a linear
  // midpoint would shorten its radius and turn the pedal path into a diamond.
  if (!Number.isInteger(f) && pose!=='cycle') {
    const start = Math.floor(f), t = f-start
    const a = poseRig(id,pose,start,fatigue,bulk), b = poseRig(id,pose,(start+1)%4,fatigue,bulk)
    const mix = (u:Point,v:Point):Point => [u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t]
    const chain = (u:Chain,v:Chain):Chain => [mix(u[0],v[0]),mix(u[1],v[1])]
    const pair = (u:Pair,v:Pair):Pair => [chain(u[0],v[0]),chain(u[1],v[1])]
    return {...a,hip:mix(a.hip,b.hip),chest:mix(a.chest,b.chest),face:mix(a.face,b.face),
      legs:pair(a.legs,b.legs),arms:pair(a.arms,b.arms)}
  }
  const beat = (a: number, b: number, c: number, d: number) => [a,b,c,d][f]
  const wave = beat(0,1,2,1), stride = beat(1,0,-1,0)
  const slump = Math.max(0,fatigue - 1)
  const tremor = fatigue === 3 ? -Math.cos(f*Math.PI/2) : 0
  const span = 4 + bulk * 2
  const strideWidth = 4 + bulk
  const planted = (w: number, bend = 0): Pair => [
    [[-w - bend + 1,27 + bend],[-w,33]], [[w + bend,26 + bend],[w,32]],
  ]
  const bent = (elbow: number, y: number, grip: number, gy: number): Pair => [
    [[-elbow,y],[ -grip,gy]], [[elbow,y-1],[grip,gy-1]],
  ]
  const rig: Rig = {
    hip: [0,22], chest: [0,15], face: [0,7], legs: planted(strideWidth), span,
    arms: bent(span+2,20,span+1,24),
  }
  if (fresh.has(pose)) { idleRig(rig,id,pose,f,fatigue,bulk); return rig }
  const stand = (x: number, y: number, lean = 0) => {
    rig.chest = [x,y]
    rig.face = [x+lean+tremor, y-8+Math.min(slump,1)]
  }
  switch (pose) {
    case 'walk': {
      rig.hip = [0,21 + Math.abs(stride)]
      stand(1+slump,14 + Math.abs(stride) + slump,slump)
      rig.span -= 1
      rig.legs = [
        [[stride * 4 + 1, f === 3 ? 24 : 27],[stride * 7 - 1,f === 3 ? 29 : 33]],
        [[-stride * 4 + 3, f === 1 ? 23 : 26],[1 - stride * 7,f === 1 ? 28 : 32]],
      ]
      rig.arms = [
        [[-span - 4*stride,19],[-span + 3 - 8*stride,22 + 2*stride + slump]],
        [[span + 3*stride,18],[span + 2 + 6*stride,21 - 2*stride + slump]],
      ]
      break
    }
    case 'flex': {
      stand(.6,15.5-wave*.55,-.7)
      const arm = span + 8
      rig.arms = [
        [[-arm,17-wave*1.6],[-arm+3,11-wave*1.9]],
        [[arm+.5,15-wave],[arm-2,9-wave*1.3]],
      ]
      if(id==='jonna')rig.arms[1]=[[span+4.5,19-wave*.5],[span-.2,22]]
      rig.legs = [[[-strideWidth-1,26],[-strideWidth-2,33]],[[strideWidth,26],[strideWidth+1,31.5]]]
      break
    }
    case 'roar':
      stand(-1,17-wave,-1)
      rig.arms = bent(span+3,22-wave,span+5+wave,24-3*wave)
      if(id==='make')rig.arms=[[[-13,22-wave],[-12-wave,24-3.4*wave]],[[14,21-wave],[15+wave,23-3.4*wave]]]
      rig.legs = planted(strideWidth+2,1)
      break
    case 'phone':
      rig.hip = [-3,24]
      rig.chest = [-2,16]
      rig.face = [0,10+Math.floor(wave/2)]
      rig.legs = [[ [3,25],[4,33] ],[ [7,24],[9,32] ]]
      rig.arms = [[[0,22],[7,19-wave]],[[6,21],[10,19-wave]]]
      break
    case 'shake':
      stand(0,16,-1)
      rig.arms[1] = [[14,21-wave*3],[12,17-wave*3]]
      break
    case 'down':
      rig.hip = [-6,28]
      rig.chest = [3,27]
      rig.face = [10,28]
      rig.span = 2
      rig.legs = [[[-12,31],[-17,32-wave]],[[-11,27],[-15,beat(22,23,26,25)]]]
      rig.arms = [[[0,31],[-4+stride,31]],[[11,31],[18,31]]]
      break
    case 'squat': {
      const depth = beat(0,3,6,4)
      rig.hip = [-depth*.5,22+depth]
      stand(depth*.28,15+depth*1.2,depth*.2)
      rig.legs = planted(strideWidth+2,depth*.22)
      rig.arms = bent(span+4,18+depth*1.2,span+5,13+depth*1.2)
      rig.bar = 'back'
      break
    }
    case 'deadlift': {
      const dip = beat(7,3,0,4)
      rig.hip = [-dip*.5,22+dip*.62]
      stand(dip*.46,15+dip,dip*.44)
      rig.legs = planted(strideWidth+1,dip*.23)
      rig.arms = bent(span+1,18.5+dip,span+2,24+dip)
      rig.bar = 'front'
      break
    }
    case 'snatch': {
      const dip = beat(7,2,6,0)
      rig.hip = [-1,22+dip]
      stand(1,15+dip,f===0 ? 3 : 0)
      rig.legs = planted(strideWidth + 2,Math.floor(dip/3))
      rig.arms = bent(span+5,beat(26,15,14,6),span+7,beat(31,19,9,3))
      rig.bar = 'front'
      break
    }
    case 'jerk': {
      const dip = beat(0,3,4,0)
      rig.hip = [0,22+dip]
      stand(0,15+dip)
      rig.legs = f === 2 ? [[[-7,30],[-12,33]],[[9,27],[9,32]]] : planted(strideWidth)
      rig.arms = bent(span+3,beat(17,20,11,6),span+4,beat(13,16,7,3))
      rig.bar = 'front'
      break
    }
    case 'bench': case 'benchNorth': case 'incline': case 'dbpress': {
      // The far end of a north-facing pad recedes UP the screen. A simple
      // horizontal flip would leave the shoulders and feet off the pad.
      const north=pose==='benchNorth'||pose==='incline', incline=pose==='incline'
      rig.slope=north?.468:-.468
      rig.hip=[4.8,north?23:19.6]
      rig.chest=[-3.4,incline?22.1:north?25.9:16.4]
      rig.face=[-11,incline?19.8:north?25.4:11.3]
      rig.legs=north?[[[16,22],[16,33]],[[9,19],[9,30]]]:[[[9,22],[9,33]],[[16,20],[16,30]]]
      const t=beat(0,.55,1,.4), spread=pose==='dbpress'?17-6*t:13
      for(const i of [0,1]){
        const side=(i?1:-1)*(north?-1:1), dx=side*spread
        const hand=plus(rig.chest,(dx+3*(1-t))/UX,(dx*rig.slope-12-16*t)/UY)
        rig.arms[i]=joint(shoulderAt(rig,i,bulk),hand,side,16,15.5)
      }
      if(pose!=='dbpress')rig.bar='front'
      break
    }
    case 'press': {
      // Seated on the baked 45° sled: feet stay on its footplate, knees fold to the chest.
      rig.hip = [-3,28]
      stand(-10,23,-3)
      const t = beat(0,.45,1,.5)
      const foot = (dx: number, dy: number): Point => [4+7.6*t+dx,24-4.4*t+dy]
      rig.legs = [[knee(rig.hip,foot(0,0)),foot(0,0)],[knee(plus(rig.hip,1.4,-.6),foot(1.6,-.7)),foot(1.6,-.7)]]
      rig.arms = [[[-11,29],[-6,31]],[[0,27],[4,28]]]
      break
    }
    case 'extension': {
      rig.hip = [-4,23]
      stand(-5,15)
      const a=beat(0,.8,1.6,.65), reach=9*Math.sin(a), drop=6.7*Math.cos(a)
      rig.legs = [[[4,24],[4+reach,24+drop]],[[8,22],[8+reach,22+drop]]]
      rig.arms = [[[-11,20],[-9,25]],[[1,20],[4,24]]]
      break
    }
    case 'curl':
      stand(-Math.floor(wave/2),16-Math.floor(wave/2))
      rig.arms = bent(span+2,22,span+beat(3,7,4,6),beat(27,21,15,20))
      break
    case 'overhead':
      stand(0,17-wave)
      rig.arms = bent(span+beat(7,6,3,5),beat(18,14,9,13),span+beat(6,7,4,6),beat(13,8,4,7))
      break
    case 'raise':
      stand(0,16)
      rig.arms = bent(span+beat(2,4,7,6),beat(22,21,17,20),span+beat(4,9,13,11),beat(27,23,15,21))
      break
    case 'row': {
      rig.hip = [-4,29]
      stand(beat(0,-4,-9,-5),beat(22,21,22,21))
      rig.span = 2
      rig.legs = [[[4,25],[13,30]],[[9,24],[16,28]]]
      const reach = beat(13,7,-1,6)
      for(const i of [0,1])rig.arms[i]=joint(shoulderAt(rig,i,bulk),[reach+i*2,24-i],1)
      rig.cable = [20.3,29]
      break
    }
    case 'fly': {
      // Cable crossover: arms sweep from wide at shoulder height to the hands meeting in front of the chest.
      stand(0,16-wave/2)
      const close = wave/2
      for(const i of [0,1]){
        const s = i ? 1 : -1
        rig.arms[i] = joint(shoulderAt(rig,i,bulk),[s*(span+12-close*(span+10)),15+close*6],-s)
      }
      rig.cable = [26,0]
      break
    }
    case 'twist': {
      const reach = beat(13,1,-13,-1)
      stand(4*stride,16,2*stride)
      rig.span = 3
      rig.legs = planted(strideWidth+2)
      for(const i of [0,1])rig.arms[i]=joint(shoulderAt(rig,i,bulk),[reach-1+i*2,18-i],i?-1:1)
      rig.cable = [26,17]
      break
    }
    case 'crunch': {
      rig.hip = [-4,26]
      stand(beat(-4,0,5,1),beat(18,19,24,20))
      rig.face = [[-4,10],[4,12],[11,19],[5,13]][f] as Point
      rig.legs = [[[0,31],[-9,33]],[[3,30],[-7,30]]]
      const x = rig.face[0]
      rig.arms = [[[x-7,19+wave*4],[x-8,11+wave*4]],[[x+6,18+wave*4],[x+7,11+wave*4]]]
      rig.cable = [8.6,0]
      break
    }
    // ---- Machines added for the whole floor (owner, 19 Dec). Hands are solved with joint() so the arms keep length.
    case 'pulldown': case 'machinepress': case 'machinecrunch': {
      // Upright on a machine seat: knees forward, feet down.
      rig.hip = [-3,24]
      rig.legs = [[[4,25],[5,33]],[[8,24],[9.5,32]]]
      if (pose === 'machinecrunch') {
        const t = beat(0,.5,1,.5)
        rig.chest = [-2+5*t,16+3*t]; rig.face = [0+7*t,9+5*t+tremor*.3]
        const h: Point = [rig.chest[0]+3.5,rig.chest[1]-2.5]
        for (const i of [0,1]) rig.arms[i] = joint(shoulderAt(rig,i,bulk),[h[0]+i*1.2,h[1]-i*.4],-1)
        break
      }
      rig.chest = [-2,16]; rig.face = [0,8.6+tremor*.3]
      // Pulldown: bar from overhead to the chest; machine press: handles from the shoulders to overhead.
      const t = pose === 'pulldown' ? beat(0,.5,1,.5) : beat(1,.5,0,.5)
      for (const i of [0,1]) {
        const side=i?1:-1
        const hand:Point=[-1+side*6+2*t,7.8-side*1.9+8*t]
        rig.arms[i] = joint(shoulderAt(rig,i,bulk),hand,side,UPPER*1.08,FORE*1.08)
      }
      if (pose === 'pulldown') rig.cable = [2.4,-1.5]
      break
    }
    case 'hack': {
      // Slide down and forward along the rails, feet fixed on the low plate.
      const depth = beat(0,3,6,3.5)
      rig.hip = [-5+depth*.65,22+depth]
      stand(rig.hip[0]-4,16+depth,-1)
      rig.span=3
      for(const i of [0,1]){
        const foot:Point=[-1+i*8,33-i*2.4]
        rig.legs[i]=[knee(plus(rig.hip,i?2:-2,-1),foot,18),foot]
        rig.arms[i]=joint(shoulderAt(rig,i,bulk),plus(rig.chest,-1+i*6,-3-i),i?1:-1)
      }
      break
    }
    case 'cycle': {
      rig.hip = [-3,20]
      rig.chest = [3,14.4]; rig.face = [6,8+tremor*.3]
      rig.span=2.5
      const a = f*Math.PI/2
      for (const i of [0,1]) {
        const b = a+i*Math.PI, foot: Point = [3+i*4+2.6*Math.cos(b),29.5-i*1.8+2.4*Math.sin(b)]
        const root: Point = [rig.hip[0]+(i?1:-1)*2,rig.hip[1]]
        rig.legs[i] = [knee(root,foot,19.5),foot]
        rig.arms[i] = joint(shoulderAt(rig,i,bulk),[3+i*7.8,22.6-i*2.7],1)
      }
      break
    }
    case 'dip': {
      const d = beat(0,2.4,4.4,2.4)
      rig.hip = [-1,21+d]
      rig.chest = [.4,14+d]; rig.face = [1.6,6.2+d+tremor*.3]
      rig.legs = [[[-2.5,27+d],[-7,29.5+d]],[[-1,26.5+d],[-5.6,29+d]]]
      for (const i of [0,1]) rig.arms[i] = joint(shoulderAt(rig,i,bulk),[-5+i*11.4,24-i*4],i?1:-1,15.5,15.5)
      break
    }
    case 'pullup': case 'legraise': {
      // Hanging from a bar (pull-up) or the top rung (wall bars), hands overhead.
      const up = pose === 'pullup' ? beat(0,2.6,5,2.6) : 0
      rig.chest = [0,18-up]; rig.face = [.8,10.6-up+tremor*.3]
      rig.hip = [-.4,24.6-up]
      if (pose === 'pullup') rig.legs = [[[-1.6,29.4-up],[-4.6,33-up]],[[-.4,29-up],[-3.4,32.4-up]]]
      else {
        const r = beat(0,.55,1,.55)
        rig.legs = [[[-.4+5*r,29.4-3.6*r],[-.6+10.6*r,33.4-9.2*r]],[[.6+5*r,29-3.6*r],[.4+10.6*r,33-9.2*r]]]
      }
      for (const i of [0,1]) rig.arms[i] = joint(shoulderAt(rig,i,bulk),[-7+i*14,11.6-i*4.8],i?1:-1,UPPER*1.12,FORE*1.12)
      break
    }
    case 'hipthrust': {
      // Shoulders on the bench, feet planted, hips drive up; hands hold the bar on the hips.
      const r = beat(0,.55,1,.55)
      rig.chest = [-7,23]; rig.face = [-12.6,17.9-.6*r]
      rig.hip = [1,30.5-5.2*r]
      rig.span = 3
      rig.legs = [[[7.6,27.2-1.8*r],[9.4,33]],[[9,26.8-1.8*r],[11,32.4]]]
      for (const i of [0,1]) rig.arms[i] = joint(shoulderAt(rig,i,bulk),[rig.hip[0]-1+i*1.4,rig.hip[1]-2.4],-1)
      break
    }
    case 'situp': {
      // Decline bench: from lying back (head low, left) to sitting up; hands crossed on the chest.
      const t = beat(0,.5,1,.5)
      rig.hip = [3,25]
      rig.chest = [-5+7*t,26-8*t]; rig.face = [-11.4+13*t,25-13.4*t]
      rig.span = 3
      rig.legs = [[[9,21],[13.6,25.6]],[[10.2,20.4],[14.6,25]]]
      for (const i of [0,1]) rig.arms[i] = joint(shoulderAt(rig,i,bulk),[rig.chest[0]+2.4+i*1.2,rig.chest[1]+1],-1)
      break
    }
    case 'calfraise': {
      // Shoulders under the pads, the whole body rises onto the toes.
      const r = beat(0,.6,1,.6)*1.6
      rig.hip = [0,21.6-r]
      stand(0,14.6-r,.6)
      rig.legs = [[[-strideWidth+.8,26.7-r],[-strideWidth+.2,33-r*.6]],[[strideWidth,26-r],[strideWidth+.6,31.6-r*.6]]]
      for (const i of [0,1]) rig.arms[i] = joint(shoulderAt(rig,i,bulk),[rig.chest[0]+(i?1.6:-.6),rig.chest[1]-3],-1)
      break
    }
    case 'run': {
      rig.hip=[0,21-Math.abs(stride)]
      stand(2,rig.hip[1]-6.8,1)
      rig.span=2
      for(const i of [0,1]){
        const s=(i?1:-1)*stride
        const kick=f===(i?3:1)
        rig.legs[i]=[[3+s*4,26-Math.max(0,s)*3],[s*9-(kick?6:0),kick?28:32-s*1.6]]
        rig.arms[i]=[[1-s*5,19],[6-s*6,18+s*3]]
      }
      break
    }
    case 'crosstrainer': {
      rig.hip=[-1,21.5]
      stand(1,14.5,.8)
      rig.span=3
      for(const i of [0,1]){
        const s=(i?1:-1)*stride
        const foot:Point=[-4+i*5+3*s,33-i*1.6-s*.65]
        rig.legs[i]=[knee(plus(rig.hip,i?2:-2,-1),foot),foot]
        rig.arms[i]=joint(shoulderAt(rig,i,bulk),[7+i*7-1.2*s,10-i*2.5],1)
      }
      break
    }
    case 'erg': {
      // Sliding seat, then a torso hinge and arm pull; shoes remain strapped in.
      const drive=beat(0,.85,1,.35),pull=beat(0,.2,1,.15)
      rig.hip=[1-9*drive,27.5+3*drive]
      stand(rig.hip[0]+4-8*pull,rig.hip[1]-7)
      rig.span=2
      for(const i of [0,1]){
        const foot:Point=[6+i*4,27-i*1.5]
        rig.legs[i]=[knee(plus(rig.hip,i?2:-2,0),foot),foot]
        rig.arms[i]=joint(shoulderAt(rig,i,bulk),[13-18*pull+i*2,22+2*pull-i],1)
      }
      rig.cable=[16,22]
      break
    }
    default: {
      const bob = wave*(fatigue>=2?.6:.24)
      const lean = id==='tiina'||id==='jonna'||id==='mirror' ? -1.4 : id==='make' ? 0 : .9
      const w = strideWidth + (id==='lifter'?1:['jonna','tiina','tuula','fan','kalle'].includes(id)?-1.25:0)
      rig.hip = [lean,21.6]
      stand(-lean*.3+slump,14.5+slump+bob,.6+slump)
      rig.legs = [[[-w+.8+lean,26.7],[-w-.5,33]],[[w+lean*.5,26],[w+1.3,31.6]]]
      rig.arms = [
        [[-span-1.8,20.3+bob],[-span+.8+stride*.45,25.1+bob]],
        [[span+1.5,19.2+bob],[span+2-stride*.4,24.3+bob]],
      ]
      if(id==='tuula'||id==='jonna'||id==='lifter')rig.arms[1]=[[span+4.5,18+bob],[span-.8,21.3]]
      if(id==='tiina'||id==='mirror'||id==='kalle')rig.arms[0]=[[-span-5,18.5+bob],[-span+.4,21.2]]
      if(id==='fan')rig.arms=[[[-7,20],[-3,15+bob]],[[8,19],[4,14+bob]]]
      if(id==='pena')rig.arms[1]=[[10,20],[12,15+bob]]
      if(id==='make')rig.arms[0]=[[-12,19.5+bob],[-9,24.5+bob]]
      break
    }
  }
  return rig
}
