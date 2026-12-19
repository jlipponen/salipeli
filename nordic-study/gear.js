// New equipment for the 240 m² gym, in the same Nordic daylight kit as training.js.
// Every builder draws into parent P around its local origin; +z is the user's side unless noted.
import * as T from 'three'
export function gearKit(k,t){
const {group,shadow,box,cyl,ball,ring,rail,badge,plane,paint,steel,both,dark,graph,black,gray,oak2,timber,bone,cream,mint,sage,rust,leather,pi,H}=k
const {feet,cushion,disc,bar,stack}=t
const white='#f4f1e6',fern='#306055',shell='#eeeadf'
const wallMat=new T.MeshStandardMaterial({color:'#dbe9e6',transparent:true,opacity:.34,roughness:.55,metalness:0,depthWrite:false,side:T.DoubleSide})
const edgeMat=new T.MeshStandardMaterial({color:'#eef6f4',transparent:true,opacity:.7,roughness:.4,depthWrite:false})
const glassMat=new T.MeshStandardMaterial({color:'#d7ecee',transparent:true,opacity:.16,roughness:.08,metalness:.1,depthWrite:false,side:T.DoubleSide})
const frost=new T.MeshStandardMaterial({color:'#f6fbf8',transparent:true,opacity:.42,roughness:.5,depthWrite:false,side:T.DoubleSide})
function mat(p,w,d,y=.044){
 const q=group(0,y,0,p)
 shadow(q,0,0,w*1.5,d*1.5,-.04,.6)
 box(q,0,-.029,0,w,.029,d,'#2a3736',.014);box(q,0,-.012,0,w-.012,.024,d-.012,'#485655',.013)
 return q
}
const mover=p=>{const m=group(0,0,0,p);m.name='mover';return m}
function handle(p,x,y,z){cyl(p,x,y,z,.022,.2,black,'x');ring(p,x,y+.06,z,.05,.008,steel)}
function cable(p,a,b){rail(p,a,b,.012,black,true)}
// Tall pulley tower with an adjustable carriage on the inner face.
function tower(p,x,z,rot,h=2.75){
 const q=group(x,0,z,p,rot)
 stack(q,0,h,.86)
 box(q,0,h*.5,.33,.15,h-.1,.12,graph,.02)
 for(let i=0;i<14;i++)cyl(q,0,.35+i*.16,.395,.016,.012,black,'z')
 const y=1.35;box(q,0,y,.43,.2,.24,.16,black,.03);cyl(q,0,y-.02,.53,.06,.05,steel,'x');cyl(q,0,y-.02,.53,.034,.06,black,'x')
 const m=mover(q);cable(m,[0,y-.08,.55],[0,y-.55,.62]);handle(m,0,y-.62,.62)
 box(q,0,h+.05,.12,.98,.08,.66,dark,.03)
 return q
}
function crossover(P,span){
 const m=mat(P,span+.4,1.1)
 for(const s of both)box(m,s*span/2,.01,0,1.1,.02,.9,'#3d4b4a',.01)
 box(P,0,.07,.3,span-.9,.06,.12,graph,.015);box(P,0,.07,-.3,span-.9,.06,.12,graph,.015)
 tower(P,-span/2+.45,0,H);tower(P,span/2-.45,0,-H)
 // A slim top beam with a pull-up handle ties the pair together.
 for(const s of both)rail(P,[s*(span/2-.45),2.86,-.2],[s*(span/2-.45),2.86,.2],.1,graph)
 box(P,0,2.86,0,span-.9,.1,.1,graph,.02);box(P,0,2.86,0,span-1.1,.016,.104,rust)
 for(const s of both)cyl(P,s*.55,2.72,.0,.025,.18,black)
 badge(P,0,2.86,.053,.9,.07,'S I S U',graph,cream)
}
function highPulley(P){
 mat(P,1.4,1.5)
 const q=group(0,0,-.35,P);stack(q,0,2.45,.86)
 rail(P,[0,2.32,-.25],[0,2.42,.55],.11,graph)
 cyl(P,0,2.35,.58,.075,.06,steel,'x');cyl(P,0,2.35,.58,.04,.07,black,'x')
 // Cable and rope attachment hang free; hidden while a body draws its own cable.
 const m=mover(P)
 cable(m,[0,2.3,.62],[0,1.55,.62])
 for(const s of both){rail(m,[0,1.55,.62],[s*.1,1.25,.64],.035,'#d9c9a4',true);ball(m,s*.1,1.23,.64,.04,.04,.04,black)}
 box(P,0,.07,.85,.55,.06,.4,sage,.03)
}
function lowRow(P){
 mat(P,1.2,2.4)
 const q=group(0,0,-.85,P);stack(q,0,1.75,.82)
 box(P,0,.17,.15,.16,.14,2.0,graph,.02)
 cyl(P,0,.26,-.55,.06,.05,steel,'x')
 const m=mover(P)
 cable(m,[0,.26,-.5],[0,.55,.1]);cyl(m,0,.56,.1,.022,.36,black,'x')
 // Footplate and seat.
 const f=group(0,.33,-.18,P);f.rotation.x=-.75;box(f,0,0,0,.62,.36,.05,dark,.02);for(const s of both)box(f,s*.17,0,.03,.18,.3,.02,'#56635f',.008)
 rail(P,[0,.2,-.25],[0,.33,-.18],.06,graph)
 box(P,0,.3,.6,.1,.2,.1,graph,.01)
 cushion(P,0,.46,.62,.42,.48,sage)
 feet(P,0,.98,.55)
}
function shoulderPress(P){
 mat(P,1.5,1.3)
 const q=group(0,0,-.5,P);stack(q,0,1.95,.8)
 box(P,0,.18,.05,.12,.14,1.1,graph,.02)
 box(P,0,.35,.25,.1,.36,.1,steel,.01)
 cushion(P,0,.54,.27,.46,.42,leather)
 cushion(P,0,1.0,-.02,.42,.6,leather,-1.45)
 rail(P,[0,.2,-.2],[0,1.35,-.13],.1,graph)
 // Converging press arms on a rear pivot.
 for(const s of both){
  rail(P,[s*.18,1.62,-.25],[s*.36,1.3,.25],.07,graph)
  cyl(P,s*.36,1.3,.31,.03,.2,black,'z')
  cyl(P,s*.43,1.62,-.25,.05,.04,rust,'x')
 }
 cyl(P,0,1.62,-.25,.045,.9,steel,'x')
 feet(P,0,.48,.7)
}
function hack(P){
 mat(P,1.6,2.6)
 for(const s of both){
  box(P,s*.5,.12,0,.12,.12,2.3,graph,.02)
  rail(P,[s*.38,.18,.95],[s*.38,2.15,-.75],.12,graph)
  rail(P,[s*.38,2.15,-.75],[s*.5,.12,-1.05],.1,dark)
  cyl(P,s*.62,1.4,-.07,.03,.32,steel,'x')
  for(let j=0;j<2;j++)disc(P,s*(.57+j*.1),1.4,-.07,.25,.09,black,j?mint:bone,s)
 }
 // Sled: back pad and shoulder pads ride the rails.
 const sled=group(0,1.22,.12,P);sled.rotation.x=-.88
 box(sled,0,0,-.04,.78,1.05,.08,dark,.02);cushion(sled,0,.0,.02,.44,.86,sage,H)
 for(const s of both)cushion(sled,s*.16,.5,.1,.14,.22,sage,H)
 const plate=group(0,.22,.98,P);plate.rotation.x=-.5
 box(plate,0,0,0,.9,.05,.5,dark,.02);for(let i=0;i<5;i++)box(plate,0,.03,-.2+i*.1,.86,.01,.03,black)
 feet(P,0,1.05,1.1);feet(P,0,-1.05,1.1)
}
function flatBench(P,len=1.45){
 box(P,0,.2,0,.09,.1,len*.8,graph,.015)
 feet(P,0,len/2-.08,.48);feet(P,0,-len/2+.08,.48)
 for(const z of [-.4,.4])box(P,0,.3,z*len/1.45,.09,.2,.09,graph,.01)
 cushion(P,0,.46,0,.36,len,sage)
 shadow(P,0,0,.9,len*1.3)
}
function abBench(P){
 const a=.32
 box(P,0,.14,0,.1,.1,1.7,graph,.015)
 feet(P,0,.8,.55);feet(P,0,-.8,.55)
 rail(P,[0,.15,-.7],[0,.9,-.7],.09,graph)
 const pad=group(0,.62,-.02,P);pad.rotation.x=a;cushion(pad,0,0,0,.38,1.45,leather)
 for(const s of both){cyl(P,s*.13,.98,-.78,.075,.18,black,'x');cyl(P,s*.13,.72,-.6,.075,.18,black,'x')}
 cyl(P,0,.98,-.78,.02,.5,steel,'x');cyl(P,0,.72,-.6,.02,.5,steel,'x')
 shadow(P,0,0,1,2.2)
}
function abCrunch(P){
 mat(P,1.4,1.7)
 const q=group(0,0,-.55,P);stack(q,0,1.7,.76)
 box(P,0,.18,.15,.12,.14,1.1,graph,.02)
 cushion(P,0,.52,.35,.44,.42,leather)
 cushion(P,0,.95,.02,.4,.5,leather,-1.35)
 // Overhead crunch arm with chest pads.
 rail(P,[0,.2,-.15],[0,1.75,-.15],.1,graph)
 rail(P,[0,1.75,-.15],[0,1.6,.45],.08,graph)
 for(const s of both){rail(P,[0,1.6,.45],[s*.2,1.3,.5],.06,graph);cushion(P,s*.2,1.25,.5,.16,.22,leather,H);cyl(P,s*.32,1.48,.45,.022,.16,black)}
 cyl(P,0,1.75,-.15,.06,.16,rust,'x')
 feet(P,0,.62,.6)
}
function calf(P){
 mat(P,1.3,1.5)
 const q=group(0,0,-.55,P);stack(q,0,2.05,.76)
 rail(P,[0,.18,-.25],[0,2.0,-.3],.11,graph)
 rail(P,[0,1.62,-.3],[0,1.55,.22],.09,graph)
 for(const s of both){cushion(P,s*.17,1.5,.22,.18,.3,sage);cyl(P,s*.3,1.66,.16,.022,.14,black)}
 const block=group(0,.1,.25,P);box(block,0,0,0,.66,.14,.3,dark,.03);box(block,0,.08,-.05,.62,.02,.18,'#5a6662',.005)
 cyl(P,0,1.62,-.3,.05,.14,rust,'x')
}
function dip(P){
 mat(P,1.45,1.45)
 for(const x of [-.32,.32]){
  for(const z of [-.5,.5])box(P,x,.68,z,.08,1.3,.08,graph,.015)
  box(P,x,.06,0,.12,.08,1.16,dark,.02)
  rail(P,[x,1.32,-.62],[x,1.32,.5],.07,steel,true)
  box(P,x,1.32,.05,.06,.075,.48,black,.03)
 }
 box(P,0,.68,-.5,.64,.08,.07,graph,.01)
 cushion(P,0,1.05,-.56,.42,.5,sage,-H)
 for(const s of both)box(P,s*.24,1.35,-.38,.14,.06,.26,sage,.02)
 box(P,0,.11,.25,.4,.1,.3,timber,.02)
}
function pullUp(P,span=2.4){
 for(const s of both){
  const x=s*span/2
  box(P,x,1.46,0,.1,2.92,.1,graph,.015);box(P,x,.05,0,.16,.1,.6,dark,.02)
  rail(P,[x,2.6,0],[x,2.75,-.38],.07,graph)
  box(P,x,2.75,-.41,.2,.2,.04,dark,.01)
 }
 cyl(P,0,2.86,0,.025,span+.06,steel,'x')
 for(const s of both)cyl(P,s*.55,2.86,0,.032,.3,black,'x')
 shadow(P,0,0,span+.6,.9)
}
function hipThrust(P){
 box(P,0,.25,-.2,1.3,.42,.34,graph,.04)
 cushion(P,0,.48,-.2,1.32,.36,leather)
 cushion(P,0,.32,-.03,1.3,.22,leather,H)
 const q=group(0,0,.28,P);bar(q,.22,0,1)
 q.traverse(o=>{o.name=o.name==='barbell'?'':o.name})
 q.scale.setScalar(.72)
 shadow(P,0,0,1.8,1.2)
}
function wallBars(P,len=1.9){
 const sections=2,w=len/sections
 for(let s=0;s<=sections;s++){
  const z=-len/2+s*w
  box(P,0,1.42,z,.12,2.84,.07,oak2,.02)
 }
 for(let s=0;s<sections;s++)for(let i=0;i<14;i++)cyl(P,.02,.18+i*.19,-len/2+(s+.5)*w,.022,w-.07,timber,'z')
 for(const s of [-1,0,1])box(P,-.09,2.7,s*len/2,.06,.12,.05,graph)
 cushion(P,.32,.04,0,.5,1.4,sage)
}
function bike(P){
 feet(P,0,-.55,.62,shell);feet(P,0,.5,.56,shell)
 box(P,0,.2,0,.1,.12,1.0,graph,.02)
 // Flywheel shell, frame, saddle and bars.
 const f=group(0,.48,-.35,P);cyl(f,0,0,0,.3,.13,shell,'x');ring(f,.07,0,0,.24,.012,oak2,'x');cyl(f,.07,0,0,.08,.01,rust,'x')
 rail(P,[0,.25,.2],[0,.62,-.05],.09,graph)
 rail(P,[0,.4,.35],[0,.95,.4],.07,steel);box(P,0,1.0,.42,.16,.07,.28,black,.03)
 rail(P,[0,.55,-.45],[0,1.18,-.4],.08,graph)
 rail(P,[-.22,1.2,-.36],[.22,1.2,-.36],.04,black,true)
 for(const s of both)rail(P,[s*.22,1.2,-.36],[s*.22,1.25,-.2],.04,black,true)
 const c=group(0,1.32,-.47,P);c.rotation.x=.6;box(c,0,0,0,.26,.04,.18,dark,.02);box(c,0,.022,0,.2,.006,.12,'#7fbcae',.002)
 for(const s of both){rail(P,[s*.09,.48,-.05],[s*.12,.36+s*.12,-.05-s*.12],.035,graph);box(P,s*.15,.36+s*.12,-.05-s*.12,.1,.03,.06,black)}
 shadow(P,0,0,.8,1.6)
}
function elliptical(P){
 box(P,0,.1,.1,.24,.1,2.2,graph,.02)
 feet(P,0,-1.0,.6);feet(P,0,1.05,.58)
 const f=group(0,.38,.95,P);box(f,0,0,0,.36,.5,.5,shell,.12);ring(f,.19,0,0,.17,.012,oak2,'x')
 const m=group(0,0,0,P)
 for(const s of both){
  rail(m,[s*.13,.5,.85],[s*.13,.3,-.2],.05,graph)
  box(m,s*.13,.32,.1+s*.15,.11,.04,.36,dark,.02)
  rail(m,[s*.2,.32,-.4],[s*.2,1.6,-.62],.045,steel,true)
  box(m,s*.2,1.62,-.6,.05,.16,.05,black,.02)
 }
 rail(P,[0,.15,-.85],[0,1.25,-.78],.08,graph)
 const c=group(0,1.32,-.76,P);c.rotation.x=.55;box(c,0,0,0,.32,.05,.22,dark,.02);box(c,0,.028,0,.25,.006,.15,'#7fbcae',.002)
 shadow(P,0,0,.9,2.6)
}
function treadmill(P,len=3.3){
 box(P,0,.13,.1,.82,.16,len-.3,graph,.03)
 box(P,0,.215,.15,.66,.015,len-.5,'#222a2b',.006)
 for(const s of both)box(P,s*.38,.23,.15,.08,.04,len-.5,'#5a6662',.01)
 box(P,0,.25,-len/2+.32,.86,.26,.5,shell,.08)
 box(P,0,.33,-len/2+.32,.6,.06,.08,oak2,.02)
 for(const s of both){
  rail(P,[s*.4,.3,-len/2+.45],[s*.4,1.36,-len/2+.22],.1,graph)
  rail(P,[s*.4,1.12,-len/2+.3],[s*.4,1.14,-len/2+.95],.05,black,true)
  box(P,s*.4,.36,.15,.1,.08,len-.6,shell,.02)
 }
 rail(P,[-.4,1.36,-len/2+.22],[.4,1.36,-len/2+.22],.07,graph)
 const c=group(0,1.44,-len/2+.3,P);c.rotation.x=.75;box(c,0,0,0,.84,.08,.4,shell,.04);box(c,0,.044,-.02,.6,.006,.24,'#203f38',.002);box(c,0,.048,-.02,.5,.004,.16,'#7fbcae',.002);box(c,.33,.05,.12,.06,.01,.06,rust)
 shadow(P,0,0,1.2,len*1.15)
}
function rower(P,len=2.6){
 const f=group(0,.32,-len/2+.32,P);cyl(f,0,0,0,.3,.24,shell,'x');ring(f,.13,0,0,.24,.012,oak2,'x');cyl(f,.13,0,0,.06,.01,rust,'x')
 box(P,0,.22,.1,.09,.06,len-.4,steel,.015)
 rail(P,[0,.1,-len/2+.3],[0,.2,-len/2+.7],.08,graph)
 feet(P,0,len/2-.12,.45);box(P,0,.05,-len/2+.32,.5,.08,.16,graph,.02)
 for(const s of both){const q=group(s*.12,.24,-len/2+.85,P);q.rotation.x=-.6;box(q,0,0,0,.14,.04,.28,black,.02)}
 box(P,0,.32,.25,.3,.07,.28,black,.03)
 cable(P,[0,.42,-len/2+.4],[0,.42,-len/2+.7]);cyl(P,0,.42,-len/2+.72,.02,.38,black,'x')
 const c=group(0,.78,-len/2+.4,P);rail(P,[0,.35,-len/2+.35],[0,.76,-len/2+.4],.04,graph);c.rotation.x=.5;box(c,0,0,0,.2,.03,.14,dark,.01)
 shadow(P,0,0,.8,len*1.2)
}
function squatStand(P){
 mat(P,1.9,1.4)
 for(const s of both){
  const x=s*.62
  box(P,x,.05,0,.2,.08,.9,dark,.02);box(P,x,.12,.0,.14,.1,.7,graph,.015)
  box(P,x,.92,-.05,.1,1.7,.1,graph,.015)
  for(let i=0;i<14;i++)cyl(P,x,.6+i*.08,.0,.014,.008,black,'z')
  box(P,x,1.48,.05,.12,.14,.16,black,.012);cyl(P,x+s*.075,1.48,.05,.03,.03,rust,'x')
  rail(P,[x,.18,.32],[x,.45,-.05],.06,gray)
 }
 bar(P,1.56,.08,2)
}
function plateTree(P){
 box(P,0,.05,0,.5,.08,.5,dark,.03);box(P,0,.62,0,.1,1.2,.1,graph,.015)
 const kinds=[[.26,black,bone],[.24,black,mint],[.2,dark,rust],[.16,dark,gray]]
 kinds.forEach(([r,c,ink],i)=>{const y=.32+i*.25,q=group(0,y,0,P);for(const s of both){cyl(q,s*.1,0,0,.025,.14,steel,'x');disc(q,s*.13,0,0,r,.06,c,ink,s);disc(q,s*.2,0,0,r,.06,c,ink,s)}})
 shadow(P,0,0,1,1)
}
function storage(P,len){
 const d=.78
 box(P,0,.3,0,len,.56,d,timber,.03)
 for(let i=0;i<Math.round(len/.09);i++)box(P,-len/2+.045+i*.09,.3,d/2+.002,.07,.54,.012,i%3?oak2:'#d6a876',.006)
 box(P,0,.59,0,len+.04,.04,d+.04,oak2,.012)
 const bins=3,w=len/bins
 for(let b=0;b<bins;b++){
  const x=-len/2+w*(b+.5)
  box(P,x,.54,0,w-.12,.1,d-.12,'#2d3838',.015)
  if(b===0)for(let i=0;i<9;i++)ball(P,x-w*.35+(i%5)*w*.17,.66,-.18+Math.floor(i/5)*.32,.12,.12,.12,[rust,fern,'#d8b250',graph][i%4])
  if(b===1)for(let i=0;i<6;i++){cyl(P,x-w*.38+i*w*.15,.68,0,.1,d-.2,[sage,'#2b6d8c',rust,'#7e5d9a',sage,graph][i],'z')}
  if(b===2)for(let i=0;i<4;i++){const z=-.2+i*.14;for(let j=0;j<2;j++)ring(P,x-.3+j*.6,.62,z,.16,.025,[rust,'#d8b250','#2b6d8c',fern][i],'y')}
 }
 // Kettlebells lined up along the lid.
 for(let i=0;i<Math.floor(len/.5);i++){
  const x=-len/2+.32+i*.5,r=.1+(i%4)*.018
  ball(P,x,.61+r,.12,r,r*.95,r,i%4===3?rust:black);ring(P,x,.61+r*2.05,.12,r*.55,.028,black,'z')
 }
 shadow(P,0,0,len*1.1,1.5)
}
/** Plain low wooden crate with a black military stencil on the front: "HERWANNAN HAUISKÄÄNTÖ". */
function crate(P,len){
 const d=.9,h=.46,wood='#c9a173'
 box(P,0,h/2,0,len,h,d,wood,.02)
 // Plain boards with corner battens, no gear on top.
 for(const s of both){box(P,s*(len/2-.05),h/2,d/2+.012,.1,h,.024,'#b78f62',.006);box(P,s*(len/2+.006),h/2,0,.024,h,d-.02,'#b78f62',.006)}
 box(P,0,h+.008,0,len+.02,.016,d+.02,'#d2ab7c',.006)
 const text=paint(2400,240,(c,w,hh)=>{
  c.clearRect(0,0,w,hh)
  c.fillStyle='#141414';c.font=`900 ${hh*.78}px "Arial Black","Impact",sans-serif`;c.textAlign='center';c.textBaseline='middle'
  c.fillText('HERWANNAN HAUISKÄÄNTÖ',w/2,hh*.55,w*.94)
  // Stencil bridges and a worn spray edge.
  c.globalCompositeOperation='destination-out'
  const m=c.measureText('HERWANNAN HAUISKÄÄNTÖ'),span=Math.min(m.width,w*.94),x0=(w-span)/2
  for(let i=0;i<22;i++){const x=x0+(i+.5)*span/21;c.fillRect(x-4,hh*.48,8,hh*.1)}
  for(let i=0;i<600;i++){c.fillRect(Math.random()*w,Math.random()*hh,2,2)}
 })
 text.premultiplyAlpha=false
 const m=plane(P,0,h*.52,d/2+.03,len*.9,h*.62,text);m.material.transparent=true;m.material.alphaTest=.3
 shadow(P,0,0,len*1.1,1.5)
}
/** A see-through partition wall: one continuous tinted slab with a skirting and a wall cap, no frames or glazing bars. */
function glass(P,len){
 const h=2.98,t=.16
 box(P,len/2,.06,0,len,.12,t+.02,'#e9e6de',.01)
 const slab=box(P,len/2,h/2+.06,0,len,h-.12,t,wallMat);slab.castShadow=false
 box(P,len/2,h-.03,0,len,.06,t+.02,'#f1eee6',.006)
 // Light edges on the open ends show the wall's thickness.
 for(const x of [.02,len-.02]){const e=box(P,x,h/2,0,.04,h,t,edgeMat);e.castShadow=false}
}
function longPlatform(P,len,width,lanes){
 // Rubber base, a timber stand for each lane, painted lane numbers.
 box(P,0,.05,0,width,.1,len,black,.02)
 box(P,0,.105,0,width-.04,.02,len-.04,'#283232',.01)
 const flat=[]
 lanes.forEach((z,i)=>{
  const q=group(0,.11,z,P)
  box(q,0,.008,0,width*.86,.02,1.4,timber,.01)
  for(let j=0;j<7;j++)box(q,-width*.43+(j+.5)*width*.86/7,.022,0,width*.86/7-.012,.012,1.38,[oak2,'#dab280','#e9bd8b','#d8ab77'][j%4],.004)
  badge(q,-width*.33,.03,0,.3,.3,String(i+1),'#c98f5e',cream,0).rotation.x=-H
  for(const s of both)for(const t of both)cyl(q,s*width*.4,.02,t*1.2,.02,.01,gray)
  flat.push(q)
 })
 shadow(P,width*.5+.1,0,.6,len,.003,.5)
 return flat
}
return {crate,crossover,highPulley,lowRow,shoulderPress,hack,flatBench,abBench,abCrunch,calf,dip,pullUp,hipThrust,wallBars,bike,elliptical,treadmill,rower,squatStand,plateTree,storage,glass,longPlatform,glassMat}
}
