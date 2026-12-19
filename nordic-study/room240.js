// The 240 m² gym (game/gym-240.json) in the Nordic daylight style.
// Game point (x,y) = tile centre = three.js (x,0,y); a Tiled rectangle [x,y,w,h] covers [x-.5,x+w-.5].
// Baked into: a background (floor, walls, flat items) in chunks + one atlas of depth-sorted equipment pieces.
import * as T from 'three'
import map from '../game/gym-240.json'
import {makeKit} from './kit.js'
import {trainingKit} from './training.js'
import {gearKit} from './gear.js'
import {paint,oak,bricks,whiteboard} from './surfaces.js'
import {develop,idPass} from './post.js'

export const OX=760,OY=170,WORLD=[1760,1060],KX=37.46261,KY=17.52461
const S=KX*Math.SQRT2, EL=Math.asin(KY/KX), HY=S*Math.cos(EL) // px per unit, elevation, px per unit of height
export const SCALE=5/3 // backing px per logical px in the bake
const params=new URLSearchParams(location.search),draft=params.has('draft')
const SS=draft?1:2 // supersampling
const root=new T.Scene();root.background=new T.Color('#eae5d9')
const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true,alpha:true,antialias:false})
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false
document.body.appendChild(renderer.domElement)
const k=makeKit(root),{pi,H,both,group,box,cyl,ball,ring,rail,plane,shadow,badge,palm,bone,cream,timber,oak2,dark,black,graph,gray,sage,rust,leather,mint}=k
const t=trainingKit(k),g=gearKit(k,t)
const objects=map.layers[0].objects.map(o=>({...o,x:o.x/32,y:o.y/32,width:(o.width??0)/32,height:(o.height??0)/32,props:Object.fromEntries((o.properties??[]).map(p=>[p.name,p.value]))}))
const named=(type,name)=>objects.find(o=>o.type===type&&o.name===name)
// ---------- Camera: an orthographic view that reproduces the game projection exactly ----------
const target=new T.Vector3((20.5426+3.2033)/2,0,(20.5426-3.2033)/2)
const look=new T.Vector3(Math.cos(EL)/Math.SQRT2,Math.sin(EL),Math.cos(EL)/Math.SQRT2)
const camera=new T.OrthographicCamera(-1,1,1,-1,.1,120)
camera.position.copy(target).addScaledVector(look,50);camera.lookAt(target)
/** Frame a logical world rectangle. */
function frame([x,y,w,h]){
 const cx=WORLD[0]/2,cy=WORLD[1]/2
 Object.assign(camera,{left:(x-cx)/S,right:(x+w-cx)/S,top:(cy-y)/S,bottom:(cy-y-h)/S});camera.updateProjectionMatrix()
}
export const screen=(x,y,z)=>[OX+(x-z)*KX,OY+(x+z)*KY-y*HY]
// ---------- Light: low sun through the west glazing, sky fill ----------
const lights=[]
function light(dx,dy,dz,col,power,cast=false){
 const l=new T.DirectionalLight(col,power),c=new T.Vector3(14.5,0,8.5)
 l.position.set(c.x+dx,dy,c.z+dz);l.target.position.copy(c);root.add(l,l.target);lights.push(l)
 if(cast){
  const size=renderer.capabilities.maxTextureSize>=8192&&!draft?8192:4096
  l.castShadow=true;Object.assign(l.shadow.camera,{left:-21,right:21,bottom:-15,top:15,near:1,far:70});l.shadow.mapSize.setScalar(size)
  l.shadow.bias=-.00022;l.shadow.normalBias=.009;l.shadow.radius=draft?2:4;l.shadow.camera.layers.enableAll()
 }
 return l
}
const hemi=new T.HemisphereLight(0xd2e3ff,0xffdebd,1.88);root.add(hemi);lights.push(hemi)
light(-16,7.7,4.5,'#ffebc4',4.14,true);light(8,10,-3,'#fffffa',.72);light(-10,4,0,'#ecffff',.5)
for(const l of lights)l.layers.enableAll()
// ---------- Shell: slab, floor, walls ----------
const HW=3 // wall height
const hall=[-.5,5.5,29.5,17.5],back=[-.5,-.5,10.5,5.5]
for(const [x0,z0,x1,z1] of [hall,back]){
 const cx=(x0+x1)/2,cz=(z0+z1)/2,w=x1-x0,d=z1-z0
 box(root,cx,-.52,cz,w-.02,.85,d-.02,'#afaaa0',.06)
 box(root,cx,-.18,cz,w,.14,d,dark,.02)
 box(root,cx,-.094,cz,w+.02,.18,d+.02,oak2,.028)
}
box(root,14,-1.05,8,80,.17,60,'#b4bfbc').castShadow=false
// White brick on the cut-away faces (south and east of the hall, east of the back room): no timber cladding.
function cladding(x0,z0,x1,z1){
 const len=Math.hypot(x1-x0,z1-z0),alongX=z0===z1,px=draft?48:110
 const m=plane(root,(x0+x1)/2+(alongX?0:.012),-.571,(z0+z1)/2+(alongX?.012:0),len,.6,paint(Math.round(len*px),Math.round(.6*px),(c,w,h)=>bricks(c,w,h,px)),alongX?0:H)
 m.receiveShadow=true
}
cladding(-.5,17.5,29.5,17.5);cladding(29.5,5.5,29.5,17.5);cladding(10.5,-.5,10.5,5.5)
{
 const px=draft?90:220
 const f=plane(root,14.5,0,11.5,30,12,paint(30*px,12*px,(c,w,h)=>oak(c,w,h,50)));f.rotation.x=-H
 const b=plane(root,5,0,2.5,11,6,paint(11*px,6*px,(c,w,h)=>oak(c,w,h,25)));b.rotation.x=-H
}
// Walls: painted white brick everywhere (owner, 19 Dec): no wood panelling, no windows, no paintings.
const brickTex=new Map()
function brickWall(p,start,end,y=HW/2,h=HW){
 const len=end-start,px=draft?48:120,key=[len.toFixed(2),h.toFixed(2)].join()
 if(!brickTex.has(key))brickTex.set(key,paint(Math.round(len*px),Math.round(h*px),(c,w,hh)=>bricks(c,w,hh,px)))
 box(p,(start+end)/2,y,-.143,len,h,.21,'#e9e6de')
 plane(p,(start+end)/2,y,-.035,len,h,brickTex.get(key))
}
/** Aluminium-framed whiteboard on a wall; `title` and `lines` are marker writing. */
function board(p,x,y,len,height,title,lines){
 const px=draft?100:260
 box(p,x,y,-.01,len+.08,height+.08,.05,'#aeb6b8',.012)
 plane(p,x,y,.018,len,height,paint(Math.round(len*px),Math.round(height*px),(c,w,h)=>whiteboard(c,w,h,title,lines)))
 box(p,x,y-height/2-.06,.05,len*.92,.04,.1,'#9aa3a5',.01)
 for(const [dx,col] of [[-.3,'#1d4fa8'],[-.18,'#c0392b'],[-.06,'#1f7a4c']])cyl(p,x+len*.3+dx,y-height/2-.03,.06,.016,.11,col,'x')
}
function cap(p,len){
 box(p,len/2,HW-.06,.025,len,.13,.29,'#f1eee6',.006)
 box(p,len/2,.072,.021,len,.14,.1,'#d2cdc2')
 shadow(p,len/2,.072,len+6,.68,.006,.49)
}
function mirror(p,start,len,bottom,height){
 const glassTex=paint(2048,256,(c,w,h)=>{
  const gr=c.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#dfe9e8');gr.addColorStop(.6,'#c4d3d3');gr.addColorStop(1,'#b3c3c2');c.fillStyle=gr;c.fillRect(0,0,w,h)
  for(let i=0;i<18;i++){const x=i*w/18+40;c.fillStyle=`rgba(255,255,250,${.18+.12*(i%3)})`;c.beginPath();c.moveTo(x,0);c.lineTo(x+70+30*(i%2),0);c.lineTo(x-40,h);c.lineTo(x-110-30*(i%2),h);c.fill()}
  c.fillStyle='#9fb2b1';c.fillRect(0,h*.86,w,h*.14)
 })
 box(p,start+len/2,bottom+height/2,.0,len+.1,height+.1,.12,'#aab3b2',.01)
 const m=plane(p,start+len/2,bottom+height/2,.065,len,height,glassTex,0,true);m.material.color=new T.Color('#f4f8f6')
 for(let i=1;i<7;i++)box(p,start+i*len/7,bottom+height/2,.07,.014,height,.012,'#93a5a3')
 box(p,start+len/2,bottom-.03,.07,len+.16,.06,.14,'#b8bfbd',.01)
}
const blue='#1d4fa8',red='#c0392b',green='#1f7a4c',black2='#222'
// Back room: north wall with logo and clock; west wall with a whiteboard (was a window) and wall bars.
{
 const p=group(0,0,-.5,root)
 brickWall(p,-.5,10.5);cap(p,11)
 const logo=paint(1120,500,(c,w,h)=>{
  c.fillStyle='#f7f2e3';c.fillRect(0,0,w,h);c.fillStyle='#203f38';c.beginPath();c.moveTo(65,315);c.lineTo(206,110);c.lineTo(349,315);c.closePath();c.fill();c.fillStyle='#fbf7ed';c.beginPath();c.moveTo(127,315);c.lineTo(204,202);c.lineTo(288,315);c.fill();c.fillStyle='#bc5e39';c.beginPath();c.arc(283,130,40,0,pi*2);c.fill();c.fillStyle='#203f38';c.font='900 266px Arial';c.fillText('SISU',383,315,660);c.font='600 57px Arial';c.fillText('V O I M A S A L I',389,402)
 })
 box(p,1.2,2.15,.094,2.28,1.04,.092,graph,.012);plane(p,1.2,2.15,.142,2.225,.99,logo)
 const cx=4.6,cy=2.55
 cyl(p,cx,cy,.12,.3,.14,dark,'z');cyl(p,cx,cy,.194,.27,.02,cream,'z')
 for(let i=0;i<12;i++){let a=i*pi/6;box(p,cx+Math.cos(a)*.235,cy+Math.sin(a)*.235,.207,.042,.012,.01,dark).rotation.z=a}
 for(const [x,y] of [[-.12,.07],[.17,.1],[.04,-.2]])rail(p,[cx,cy,.22],[cx+x,cy+y,.22],y<0?.012:.024,y<0?rust:dark)
}
{
 const p=group(-.5,0,5.5,root,H)
 brickWall(p,0,6);cap(p,6)
 board(p,4,1.6,3.3,1.35,'VENYTTELY',[['Lonkankoukistajat 2 × 45 s',blue],['Rintaranka rullalla 1 min',blue],['Takareidet 3 × 30 s',red],['Muista hengittää!',green,.9]])
}
// Hall: north wall with the mirror over the dumbbell racks and a whiteboard behind the bikes.
{
 const p=group(10.5,0,5.5,root)
 brickWall(p,0,19);cap(p,19)
 mirror(p,.1,13.8,.34,2.02)
 board(p,16.6,1.62,4.4,1.5,'ENNÄTYKSET',[['Raudo  maastaveto 230',black2],['Jonna  tempaus 72,5',black2],['Tiina  penkki 85',black2],['Kalle  "teoriassa" 300',red],['Tuula  kyykky 120',black2],['Pena  shaker 3 l',green]])
}
// Hall: west wall behind the platform, one long whiteboard where the glazing was.
{
 const p=group(-.5,0,17.5,root,H)
 brickWall(p,0,12);cap(p,12)
 board(p,6,1.62,10.4,1.5,'PÄIVÄN TREENI',[['A: Takakyykky 5 × 5',blue],['B: Penkki 4 × 8',blue],['C: Maastaveto 3 × 3',blue],['D: Leuanveto max',red],['E: Dipit 3 × 10',red],['Finisher: soutu 500 m',green],['Kaikki ylös!! ->  ↑↑↑',red,.9],['Ei tankoja lattialle >:(',black2,.85],['Magnesium = ok',green,.8]])
}
// ---------- Floor ----------
// The platform danger segment (map type 'paint') is game logic only: nothing is painted on the floor (owner decision).
{
 const tex=paint(300,600,(c,W,Hh)=>{c.fillStyle='#2b3434';c.fillRect(0,0,W,Hh);c.strokeStyle='#4b5856';c.lineWidth=10;c.strokeRect(14,14,W-28,Hh-28)}) // plain entrance mat, no text
 const m=plane(root,28.85,.006,9,1.1,2.4,tex);m.rotation.x=-H
}
// ---------- Equipment ----------
/** Placed items: footprint cells, station cells and the group holding the geometry. */
export const items=[]
function footprint(o){return {i0:o.x,j0:o.y,w:Math.max(1,o.width),h:Math.max(1,o.height)}}
function item(name,fp,build,opts={}){
 const G=group(0,0,0,root);G.name=name
 build(G)
 const stations=objects.filter(o=>(o.type==='station'||o.type==='use')&&o.x>=fp.i0&&o.x<fp.i0+fp.w&&o.y>=fp.j0&&o.y<fp.j0+fp.h).map(o=>({name:o.name,i:o.x,j:o.y,front:o.props.front}))
 items.push({name,G,fp,stations,kind:opts.kind,model:opts.model??opts.kind,flat:!!opts.flat})
 return G
}
const at=(G,x,z,rot=0,s=1)=>{const q=group(x,0,z,G,rot);q.scale.setScalar(s);return q}
const stationOf=n=>objects.find(o=>o.type==='station'&&o.name===n)
// The protein bar was removed from the game (owner decision); older maps may still carry its footprint.
for(const o of objects.filter(o=>(o.type==='equipment'||o.type==='scenery')&&o.props.kind!=='bar')){
 const fp=footprint(o),kind=o.props.kind,name=o.name
 const cx=o.x+o.width/2-.5,cz=o.y+o.height/2-.5
 const use=objects.find(s=>(s.type==='station'||s.type==='use')&&s.name===name)
 // Machine model inside a kind (stance tables in game/room.ts are keyed kind:model:front).
 const label=o.props.label??''
 const model={cable:o.width>=6?'crossover':/^Ylä/.test(label)?'high':'low',press:/hack/i.test(label)?'hack':'legpress',bench:/^Vino/.test(label)?'incline':'flat',rack:/teline/i.test(label)?'stand':'cage'}[kind]??kind
 const build={
  platform:G=>{
   const q=at(G,cx,cz)
   const lanes=objects.filter(s=>s.type==='station'&&s.props.kind==='platform').map(s=>s.y-cz)
   g.longPlatform(q,o.height,o.width,lanes).forEach(()=>{})
   q.traverse(m=>{if(m.isMesh)m.userData.flat=true})
   const laneX=objects.find(s=>s.type==='station'&&s.props.kind==='platform').x-cx
   lanes.forEach((z,i)=>{const b=group(laneX+.22,.11,z,q,H);t.bar(b,.27,0,3);b.children.at(-1).userData.station=`platform-${i+1}`})
  },
  dumbbells:G=>{const q=at(G,cx,cz+.03);q.scale.z=.62;t.into(q);t.dumbbells(0,0,0,Math.floor((o.width-.4-.69)/.33))},
  flatbench:G=>{const q=at(G,use.x,cz);g.flatBench(q,1.5)},
  cable:G=>{
   if(model==='crossover')g.crossover(at(G,cx,cz),Math.min(o.width-.8,6.2))
   // Turned to face the camera (owner, 19 Dec): the stack stands behind the user, back to back with the low row.
   else if(model==='high')g.highPulley(at(G,use.x,use.y+.7,pi))
   else g.lowRow(at(G,use.x,use.y-.6))
  },
  rack:G=>{
   if(model==='stand'){g.squatStand(at(G,cx,use.y-.3));return}
   // Both cages open towards the camera (south) so the lifter stays visible in front of the uprights.
   const north=use.props.front==='n'
   t.into(G);t.squatRack(use.x,use.y+(north?.35:-.25),0)
   g.plateTree(at(G,use.x+2,north?use.y+1.15:use.y-.55))
  },
  // Stacks stand behind the user as seen from the camera.
  // Turned 180° (owner, 19 Dec): the user sits facing the camera with the stack behind.
  pulldown:G=>{t.into(at(G,use.x,use.y+.45,pi,.8));t.lat(0,0,0)},
  shoulderpress:G=>g.shoulderPress(at(G,use.x,use.y+.25,pi,.9)),
  extension:G=>{t.into(at(G,use.x-.02,use.y-.33,0,.85));t.extension(0,0,0)},
  press:G=>{t.into(at(G,use.x,use.y-1,0,.95));t.legPress(0,0,0,sage)},
  // A real hack squat: the user stands on the footplate, back on the sled, facing the camera.
  hack:G=>g.hack(at(G,use.x,use.y-.68,0,.75)),
  bench:G=>{
   const incline=model==='incline'
   if(use.props.front==='e'){t.into(G);t.benchPress(use.x-.4,use.y,0)}
   else {t.into(G);t.benchPress(use.x,Math.min(cz+.1,16.6),pi,incline?leather:sage,incline?.42:.041)}
  },
  box:G=>g.crate(at(G,cx,cz+.25),o.width-.3),
  bike:G=>g.bike(at(G,use.x,cz+.1)),
  // Cardio turned 180° (owner, 19 Dec): users face west, into the hall.
  elliptical:G=>g.elliptical(at(G,cx,cz,H)),
  treadmill:G=>g.treadmill(at(G,cx-.1,cz,H),3.4),
  rower:G=>g.rower(at(G,cx,cz,H),2.6),
  dip:G=>g.dip(at(G,cx,cz)),
  pullup:G=>g.pullUp(at(G,cx,cz-.05),2.4),
  hipthrust:G=>g.hipThrust(at(G,cx,cz)),
  wallbars:G=>g.wallBars(at(G,-.32,cz),1.9),
  // Stretch room, east side: turned 180° (owner, 19 Dec) so the users face into the room.
  abcrunch:G=>g.abCrunch(at(G,cx,cz,-H)),
  abbench:G=>g.abBench(at(G,cx,cz,-H)),
  calf:G=>g.calf(at(G,cx,cz,-H)),
 }[kind]
 if(!build)throw Error('No builder for '+kind)
 item(name,fp,build,{kind,model,flat:kind==='platform'})
}
// Entrance door frame. The glass partition and the plants were removed (owner, 19 Dec).
for(const w of objects.filter(o=>o.type==='wall'&&o.name==='glass')){
 const [a,b]=w.polyline,x0=a.x/32-.5,x1=b.x/32-.5,len=x1-x0,n=Math.round(len/1.25)
 item(`glass-${a.x/32}`,{i0:a.x/32,j0:5.5,w:len,h:1},G=>g.glass(at(G,x0,5.5),len,Array.from({length:n+1},(_,i)=>i*len/n)),{kind:'glass'})
}
{
 // Entrance: the front wall is cut away, so the door is an aluminium threshold in the cladding and a mat.
 const d=objects.find(o=>o.type==='door'),[a,b]=d.polyline,z0=a.y/32-.5,z1=b.y/32-.5
 box(root,29.47,.01,(z0+z1)/2,.1,.03,z1-z0,'#aab3b0',.005)
 for(const z of [z0,z1])box(root,29.42,.08,z,.16,.16,.16,oak2,.02)
}
// ---------- Layers: flat parts stay in the background, the rest becomes atlas pieces ----------
const box3=new T.Box3()
for(const it of items){
 it.G.updateMatrixWorld(true)
 it.G.traverse(m=>{
  if(!m.isMesh)return
  let flat=it.flat&&!inBar(m),o=m
  while(o&&!flat){flat=!!o.userData.flat;o=o.parent}
  if(!flat){box3.setFromObject(m);flat=box3.max.y<.075}
  m.userData.tall=!flat
  m.userData.bar=!!inBar(m)
  if(m.userData.bar)m.castShadow=false
  if(!flat)m.layers.set(1)
 })
}
function inBar(m){for(let o=m;o;o=o.parent)if(o.name==='barbell'||o.name==='mover')return o;return null}
function barStation(m,it){
 const b=inBar(m);if(b?.userData.station)return b.userData.station
 return it.stations.find(s=>objects.find(o=>o.name===s.name&&o.type==='station'))?.name??it.stations[0]?.name??null
}
// ---------- Piece ids: one per footprint cell; station cells split by the actor's depth plane ----------
const idMaterial=new T.ShaderMaterial({
 uniforms:{fp:{value:new T.Vector4()},st:{value:Array.from({length:4},()=>new T.Vector3())}},
 vertexShader:`varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
 fragmentShader:`varying vec3 w;uniform vec4 fp;uniform vec3 st[4];
 void main(){
  float i=clamp(floor(w.x+.5),fp.x,fp.x+fp.z-1.),j=clamp(floor(w.z+.5),fp.y,fp.y+fp.w-1.);
  if(fp.w==1.&&fract(fp.y)>.1)j=fp.y;
  float id=(i-fp.x)+(j-fp.y)*fp.z;
  for(int s=0;s<4;s++)if(st[s].z>0.&&st[s].x==i&&st[s].y==j&&w.x+w.z>i+j)id=fp.z*fp.w+float(s);
  gl_FragColor=vec4((id+1.)/255.,0.,0.,1.);
 }`,
 side:T.DoubleSide
})
function bounds(meshes){
 const b=new T.Box3();for(const m of meshes)b.union(new T.Box3().setFromObject(m))
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9
 for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){const [u,v]=screen(x,y,z);x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)}
 x0=Math.max(0,Math.floor(x0-4));y0=Math.max(0,Math.floor(y0-4));x1=Math.min(WORLD[0],Math.ceil(x1+4));y1=Math.min(WORLD[1],Math.ceil(y1+4))
 return [x0,y0,x1-x0,y1-y0]
}
/** Render a set of meshes alone (others still cast shadows) and cut it into pieces. */
function cut(it,meshes,role,station){
 if(!meshes.length)return []
 const rect=bounds(meshes);frame(rect)
 const ow=Math.ceil(rect[2]*SCALE),oh=Math.ceil(rect[3]*SCALE),rw=ow*SS,rh=oh*SS
 for(const m of meshes)m.layers.set(2)
 camera.layers.set(2)
 const img=develop(renderer,root,camera,{rw,rh,ow,oh,alpha:true,bloom:false,grain:3})
 const {i0,j0,w,h}=it.fp
 idMaterial.uniforms.fp.value.set(i0,j0,w,h)
 it.stations.forEach((s,n)=>n<4&&idMaterial.uniforms.st.value[n].set(s.i,s.j,1))
 for(let n=it.stations.length;n<4;n++)idMaterial.uniforms.st.value[n].set(0,0,0)
 const ids=idPass(renderer,root,camera,idMaterial,rw,rh)
 for(const m of meshes)m.layers.set(1)
 camera.layers.set(0)
 const ctx=img.getContext('2d'),data=ctx.getImageData(0,0,ow,oh).data
 const owner=new Uint8Array(ow*oh)
 for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){
  const p=y*ow+x;if(!data[p*4+3])continue
  const votes=new Map();let best=0,id=0
  for(let r=0;r<4&&!id;r++){
   for(let v=y*SS-r;v<(y+1)*SS+r;v++)for(let u=x*SS-r;u<(x+1)*SS+r;u++){
    if(u<0||v<0||u>=rw||v>=rh)continue
    const q=ids[v*rw+u];if(!q)continue
    const c=(votes.get(q)??0)+1;votes.set(q,c);if(c>best){best=c;id=q}
   }
  }
  owner[p]=id
 }
 const pieces=[]
 for(const id of new Set(owner)){
  if(!id)continue
  let x0=ow,y0=oh,x1=-1,y1=-1
  for(let y=0;y<oh;y++)for(let x=0;x<ow;x++)if(owner[y*ow+x]===id){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  const pw=x1-x0+1,ph=y1-y0+1,c=document.createElement('canvas');c.width=pw;c.height=ph
  const pc=c.getContext('2d'),out=pc.createImageData(pw,ph)
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const p=y*ow+x;if(owner[p]!==id)continue;const q=((y-y0)*pw+x-x0)*4;for(let n=0;n<4;n++)out.data[q+n]=data[p*4+n]}
  pc.putImageData(out,0,0)
  const n=id-1,cells=w*h
  let ci,cj,key
  if(n<cells){ci=i0+n%w;cj=j0+Math.floor(n/w);key=ci+cj-(it.stations.some(s=>s.i===ci&&s.j===cj)?.5:0)}
  else {const s=it.stations[n-cells];ci=s.i;cj=s.j;key=ci+cj+.5}
  pieces.push({item:it.name,kind:it.kind,role,station,cell:[ci,cj],key,canvas:c,x:rect[0]+x0/SCALE,y:rect[1]+y0/SCALE})
 }
 return pieces
}
function itemPieces(it){
 const tall=[],bars=new Map()
 it.G.traverse(m=>{if(!m.isMesh||!m.userData.tall)return;if(m.userData.bar){const s=barStation(m,it);if(!bars.has(s))bars.set(s,[]);bars.get(s).push(m)}else tall.push(m)})
 const out=cut(it,tall,'item',null)
 for(const [s,meshes] of bars)out.push(...cut(it,meshes,'bar',s))
 return out
}
// ---------- Bake API (driven by bake.mjs and tests) ----------
function background(rect){
 // Pad the view so obscurance samples near a chunk edge see the same depth as the neighbour chunk.
 const pad=24,padded=[rect[0]-pad,rect[1]-pad,rect[2]+2*pad,rect[3]+2*pad]
 frame(padded)
 camera.layers.set(0)
 const ow=Math.round(padded[2]*SCALE),oh=Math.round(padded[3]*SCALE)
 const full=develop(renderer,root,camera,{rw:ow*SS,rh:oh*SS,ow,oh,grain:draft?0:2.2,glow:ctx=>{
  // Warm spill around the west glazing.
  const [x,y]=screen(1,1.2,11).map((v,i)=>(v-padded[i])*SCALE)
  const r=ctx.createRadialGradient(x,y,10,x,y,700*SCALE);r.addColorStop(0,'#fff9c938');r.addColorStop(1,'#ffefc000');ctx.fillStyle=r;ctx.fillRect(0,0,ow,oh)
 }})
 const out=document.createElement('canvas');out.width=Math.round(rect[2]*SCALE);out.height=Math.round(rect[3]*SCALE)
 out.getContext('2d').drawImage(full,-Math.round(pad*SCALE),-Math.round(pad*SCALE))
 return out
}
renderer.shadowMap.needsUpdate=true
window.bake={
 OX,OY,KX,KY,WORLD,SCALE,
 items:()=>items.map(it=>({name:it.name,kind:it.kind,model:it.model,fp:it.fp,stations:it.stations})),
 background:(rect,q=.82)=>background(rect).toDataURL('image/webp',q),
 backgroundCanvas:background,
 pieces:name=>itemPieces(items.find(it=>it.name===name)),
 allPieces(){const all=[];for(const it of items)all.push(...itemPieces(it));return all},
}
window.done=true
