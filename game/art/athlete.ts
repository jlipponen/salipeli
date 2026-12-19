import { paintFace } from './faces'
import { illustrate } from './athletes/figure'
import { poseRig, isIdlePose, standRise, drinkAngle, drawAs, shoulderAt } from './sprites/pose'
import type { Point } from './sprites/pixels'

type Paint = string | CanvasGradient
type Cloth = [string,string,string]
const fair: Cloth = ['#ffdfc4','#eab08d','#b67259']
const tan: Cloth = ['#ffd6af','#da9367','#a85a42']
const brown: Cloth = ['#eda77b','#b66c51','#804136']
const red: Cloth = ['#ff9775','#be4435','#742f32']
const mint: Cloth = ['#aff6e3','#50cbbb','#228d88']
const maize: Cloth = ['#ffefa2','#f0b634','#b96925']
const berry: Cloth = ['#ffabbb','#e7527e','#902758']
const azure: Cloth = ['#8bc9ef','#3073b6','#233968']
const pine: Cloth = ['#9fceaa','#448873','#234e42']
const coal: Cloth = ['#52616b','#25323b','#111923']
const ginger: Cloth = ['#ffb671','#d96931','#703728']
const plum: Cloth = ['#d49fc8','#865481','#432943']
const lime: Cloth = ['#fcfc94','#c5d947','#739536']
const cast: Record<string,[Cloth,Cloth,number]> = {
  make:[fair,red,2], jonna:[tan,mint,0], tuula:[fair,maize,1],
  tiina:[brown,berry,1], kalle:[fair,azure,0], lifter:[tan,ginger,2],
  fan:[fair,pine,0], phone:[brown,plum,0], mirror:[tan,lime,1], pena:[fair,pine,1],
  runner:[tan,azure,0], calis:[brown,coal,0], bro:[fair,azure,2], pt:[tan,coal,1], client:[fair,mint,1], stretch:[brown,maize,0],
}
/** Area regulars reuse an existing body and face (`as`) with their own palette and hair dye. */
export const variants: Record<string,{as:string;dye?:string;tone?:string}> = {
  runner:{as:'jonna',dye:'violet'}, calis:{as:'kalle',dye:'russet'}, bro:{as:'make',dye:'gold'},
  pt:{as:'tuula',dye:'navy'}, client:{as:'tiina',dye:'gold',tone:'warm'}, stretch:{as:'fan',dye:'violet',tone:'deep'},
}
const white = '#fff8e6', ink = '#192123'
const plus = ([x,y]:Point,u:number,v:number):Point => [x+u,y+v]
const mix = ([x,y]:Point,[u,v]:Point,t=.5):Point => [x+(u-x)*t,y+(v-y)*t]

/** Hand-painted, articulated daylight figures. Coordinates are logical pixels, origin at top centre. */
export function body(id:string,pose:string,frame:number,fatigue:number,resolution=2,cable?:number[]):HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  // Crossover cables reach both towers: a wider, taller canvas with the feet still at the bottom centre.
  const [w,top] = cable?.length===4 ? [256,72] : [128,0]
  canvas.width = w*resolution; canvas.height = (108+top)*resolution
  const c = canvas.getContext('2d')!
  c.scale(resolution,resolution); c.translate(w/2,top); c.lineJoin='round'; c.lineCap='round'
  drawAthlete(c,id,pose,frame,fatigue,cable)
  return canvas
}

/** Also used for selection and results: crop the vector art before rasterising. */
export function drawAthlete(c:CanvasRenderingContext2D,id:string,move:string,frame:number,fatigue:number,cable?:number[]){
  // New machine moves borrow a body set-up (treadmill = walk, bench dumbbells = bench); the rig still knows the move.
  const pose = drawAs(move)
  const [base,shirt,bulk] = cast[id] ?? cast.tuula
  const skin: Cloth = fatigue < 2 ? base : base===brown ? ['#ec9b79','#ba5c4b','#893538'] : ['#ffd1b0','#e89073','#ae4a41']
  const f = frame & 3, bob = [0,-1,0,1][f]
  const look = variants[id], shape = look?.as ?? id
  const rig = poseRig(shape,move,frame,fatigue,bulk)
  const idle = isIdlePose(pose)
  const down = pose==='down', bench = pose==='bench', flex = pose==='flex', walking = pose==='walk'
  if(down)c.translate(0,-3)
  const convert = ([x,y]: Point):Point => [x*2.1,106.5-(35-y)*2.85]
  const standing = !['bench','phone','down','press','extension','row','crunch','pulldown','machinepress','machinecrunch','cycle','dip','pullup','legraise','hipthrust','situp'].includes(pose)
  const rise = standing ? standRise(shape) : 0
  const chest = plus(convert(rig.chest),0,down ? 8 : -2-rise)
  const hip = plus(convert(rig.hip),0,down ? 7 : -1-rise)
  const face = plus(convert(rig.face),0,down ? 9 : bench ? 5 : 8-rise)
  const shoulder = (i:number):Point => bench?convert(shoulderAt(rig,i,bulk)):plus(chest,(i ? 1 : -1)*rig.span*(bulk===2?1.87:bulk===1?1.56:2.07), i ? -.5 : 1.2)
  const arms = rig.arms.map(([a,b])=>[convert(a),convert(b)])
  const legs = rig.legs.map(([a,b])=>[convert(a),convert(b)])
  for(const [,heel] of legs)heel[1]=Math.min(100.7,heel[1])
  // Overhead extension is limited by the upper margin rather than the legs' scale.
  for (const [a,b] of arms) {
    // Idle rigs solve their own arm lengths and reach above the head on purpose.
    if(idle){b[1]-=rise;a[1]-=rise;continue}
    if(!bench&&b[1]<23){b[1]=Math.max(14,20+(b[1]-8)*.55);a[1]=(chest[1]+b[1])*.5}
    if (pose==='idle'||walking||flex){b[1]-=rise; a[1]-=rise}
  }
  if (move==='walk') {
    const swing = Math.max(0, -Math.cos(frame*Math.PI/2))
    arms[1][1]=mix(arms[1][1],plus(hip,4,-5),swing)
  }
  if (pose==='shake') {
    arms[1][1]=plus(face,[23,20,16,20][f],[18,11,2,11][f])
    arms[1][0]=plus(arms[1][1],2,12)
  }
  if (pose==='phone') {
    arms[1][1][0]+=2; arms[0][1][1]+=1+bob
  }
  function at([x,y]:Point,rotation:number,draw:()=>void,sx=1,sy=1) {
    c.save(); c.translate(x,y); c.rotate(rotation); c.scale(sx,sy); draw(); c.restore()
  }
  function grad(x:number,y:number,u:number,v:number,colors:string[]) {
    const g=c.createLinearGradient(x,y,u,v)
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g
  }
  const tone = (p:Cloth,r:number) => grad(-r,-r*.4,r,r*.2,p)
  function path(d:string,paint:Paint,width=0) {
    const p = new Path2D(d)
    if(width){c.lineWidth=width;c.strokeStyle=paint;c.stroke(p)}
    else {c.fillStyle=paint;c.fill(p)}
  }
  function oval(x:number,y:number,w:number,h:number,color:Paint,rot=0){
    c.beginPath();c.ellipse(x,y,w,h,rot,0,Math.PI*2);c.fillStyle=color;c.fill()
  }
  function stroke(a:Point,b:Point,w:number,color:Paint){
    c.lineWidth=w;c.strokeStyle=color;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke()
  }
  function box(x:number,y:number,w:number,h:number,color:Paint,r=1){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill()
  }
  const {arm,leg,torso,grip} = illustrate({c,id:shape,pose,frame,bulk,skin,shirt,arms,legs,shoulder,chest,face,hip})
  function steel(a:Point,b:Point,w:number){
    stroke(a,b,w+.75,coal[2]);stroke(a,b,w,'#767e7d');stroke(plus(a,0,-w*.2),plus(b,0,-w*.2),w*.34,'#e6e4d9')
  }
  function weight([x,y]:Point,small:boolean,side:number){
    const r=small?5.7:11.2,thick=small?2.75:5.2
    at([x,y],-.055,()=>{
      const rubber=grad(0,-r,0,r,['#777976','#333638','#191e22','#0f1417'])
      for (const dx of [-thick*.6,0]){
        oval(dx,0,r*.57,r,rubber)
        box(dx,-r,thick*.76,2*r,rubber,.65)
        oval(dx+thick*.76,0,r*.57,r,coal[2])
      }
      const face=thick*.76
      oval(face,0,r*.46,r*.86,small?'#485053':'#bc5634')
      oval(face,0,r*.4,r*.79,ink)
      oval(face,0,r*.25,r*.41,'#101416')
      oval(face,0,r*.2,r*.31,'#949896')
      if(!small)steel([face,0],[face+4.8,-.2],2.6)
      oval(face+.75,-r*.72,r*.14,.5,white)
    },side)
  }
  function barbell(){
    const [l,r]=arms.map(a=>a[1])
    const mid=mix(l,r), half=bench?31:Math.max(36,(r[0]-l[0])/2+10)
    const drop=half*(r[1]-l[1])/(r[0]-l[0])
    const a=plus(mid,-half,-drop),b=plus(mid,half,drop)
    steel(a,b,3.1)
    for(const [p,d] of [[a,-1],[b,1]] as const){
      stroke(plus(p,-d*8,0),plus(p,-d*4,0),4.6,coal[2]); weight(p,false,d)
    }
  }
  function handle(){
    if (!rig.cable)return
    const [left,right]=arms.map(a=>a[1])
    if(pose==='fly'){
      // One D-handle per hand, each cable running to its own tower.
      for(const [i,h] of [left,right].entries()){
        const end:Point=cable?.length===4?[cable[i*2],cable[i*2+1]+106]:convert([i?26:-26,0])
        stroke(end,h,1.65,ink);stroke(end,h,.6,'#999e9b');oval(...h,2.8,2.8,coal[1])
      }
      return
    }
    const end=cable?plus(cable as Point,0,106):convert(rig.cable)
    const p=pose==='pulldown'?mix(left,right):pose==='crunch'?plus(mix(left,right),0,-14):plus(right,6,0)
    stroke(end,p,1.65,ink);stroke(end,p,.6,'#999e9b')
    if(pose==='pulldown')steel(plus(left,-6,2.6),plus(right,6,-2.6),3)
    else for(const h of [left,right])stroke(p,h,2.9,coal[1])
    oval(...p,2.6,2.6,ginger[1])
  }
  function line(x:number,y:number,u:number,v:number,color:string,w:number){stroke([x,y],[u,v],w,color)}
  function towel(){
    // Folded gym towel under the near palm; it skids with the hand.
    const [elbow,palm]=arms[0]
    at(plus(palm,2.5,2.6),[-.06,.05,.08,-.03][f],()=>{
      box(-8.5,-2.6,17,5.4,ink,1.8);box(-7.8,-2,15.6,4.2,grad(-7,0,7,0,['#fffaf0','#e9e2d6','#c9c2b8']),1.3)
      box(-7.8,-.2,15.6,1.2,mint[1],.3);line(4.5,-1.8,7,2,'#bdb4a8',.6)
    })
    void elbow
  }
  function watchFace(){
    const [elbow,palm]=arms[0], p=mix(elbow,palm,.8), glow=[0,1,1,1][f]
    at(p,Math.atan2(palm[1]-elbow[1],palm[0]-elbow[0]),()=>{
      box(-2.4,-2.6,4.8,5.2,ink,1.3);box(-1.7,-1.9,3.4,3.8,glow?'#7ff0e4':'#2d4a50',.7)
      if(glow)box(-1,-.9,2,.8,white,.3)
    })
  }
  function offHand(){
    const palm=arms[1][1]
    if(pose==='wipe')towel()
    if(pose==='watch')watchFace()
    if(pose==='shake'||(shape==='pena'&&(pose==='idle'||walking))){
      at(palm,pose==='shake'?[0,-.5,-1.76,-.6][f]:.12,()=>{
        box(-4,-9,8,15,tone(mint,4),2);box(-4.5,-11,9,3.2,white);box(-3,-13,3,2.2,ginger[1])
        box(0,-6,3,2,white)
      })
    }
    if(pose==='drink')at(palm,drinkAngle(frame),()=>{
      // Sports bottle: clear blue body, white label, push cap towards the mouth.
      box(-3.2,-8,6.4,13,grad(-3,0,3,0,['#bfe8f6','#6fb9de','#3c7fae']),2.2)
      box(-3.2,-3.5,6.4,4,white,.6);box(-1.8,-2.6,3.6,1.2,azure[1],.4)
      box(-2.3,-10.6,4.6,3,ink,1);box(-1,-12.6,2,2.4,'#e7e4da',.8)
      line(-2.1,-6.8,-2.1,3.6,'#ffffffb0',.8)
    })
    if(pose==='phone'||pose==='scroll')at(palm,-.15,()=>{
      box(-8,-12,8,14,ink,1.6);box(-7,-11,6,11,'#a3efec',.8)
      box(-6,-10+f,3,2,pine[1]);box(-5,-6+f,3,2,'#fff')
    })
    grip(1)
  }
  if(pose==='crunch')handle()
  if(rig.bar==='back')barbell()
  leg(1);leg(0)
  // Trapezius under both moving shoulders. Keep the singlet straps on top.
  for(const i of [0,1]){
    const width=bulk===2?9:6
    const collar=mix(chest,face,.26)
    stroke(collar,shoulder(i),width+.8,ink)
    stroke(collar,shoulder(i),width,skin[1])
  }
  const farHand=arm(1,['scroll','stretch-arm','drink'].includes(pose))
  if(walking)offHand()
  // A flex opens the chest square to camera, with both deltoids behind the straps.
  const open=flex||pose==='idle'||pose==='roar'||['stretch-reach','stretch-side','pose-double','pose-lat'].includes(pose)
  const nearHand=open?arm(0):undefined
  torso()
  if(!open)arm(0)
  farHand?.();nearHand?.()
  paintFace(c,face,shape,pose,frame,fatigue,look?.dye,look?.tone)
  if(rig.bar==='front')barbell()
  if(pose==='machinepress')for(const [i,[,p]] of arms.entries()){
    steel([i?-8:-24,i?40:49],p,3.5)
    stroke(plus(p,-3,1),plus(p,3,-1),4,coal[1])
  }
  if(pose==='raise'||pose==='overhead'||pose==='curl'||move==='dbpress')for(const [,p] of arms){
    steel(plus(p,-8,0),plus(p,8,0),2.4)
    for(const d of [-1,1])weight(plus(p,d*7,0),true,d)
  }
  if(pose==='extension'){
    const a=plus(legs[0][1],-2,-4),b=plus(legs[1][1],3,-4)
    steel(legs[0][0],a,3)
    stroke(a,b,8,coal[1]);stroke(plus(a,0,-2),plus(b,0,-2),2,coal[0]);oval(...a,4,4,ink);oval(...a,1.7,1.7,ginger[1])
  }
  if(pose!=='crunch')handle()
  if(!walking)offHand()
  grip(0)
}
