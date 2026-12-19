import * as T from 'three'
let seed=458791
export function rnd(){seed=seed*16807%2147483647;return seed/2147483647}
export function paint(w,h,fn){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
 const c=canvas.getContext('2d');fn(c,w,h)
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;return texture
}
export function meadow(c,w,h){
 c.fillStyle='#a5b39e';c.fillRect(0,0,w,h)
 for(let i=0;i<650;i++){
  const x=rnd()*w,y=rnd()*h,r=50+220*rnd()
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,i%2?'#e9ddae53':'#547c723f');g.addColorStop(1,'#00000000')
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
 }
 for(let i=0;i<45000;i++){
  const x=rnd()*w,y=rnd()*h
  c.fillStyle=i%2?'#fff3c644':'#54746044'
  c.beginPath();c.ellipse(x,y,1+rnd()*3,1,rnd()*Math.PI,0,Math.PI*2);c.fill()
 }
}
export function oak(c,w,h,count=52){
 const dy=h/count
 c.fillStyle='#a38a73';c.fillRect(0,0,w,h)
 for(let j=0;j<count;j++){
  let x=-rnd()*750
  while(x<w){
   const y=dy*j,dx=560+530*rnd(),tone=73+9*rnd()
   c.fillStyle=`hsl(${31+6*rnd()},42%,${tone}%)`;c.fillRect(x,y,dx-1,dy-1.25)
   c.save();c.beginPath();c.rect(x,y,dx-1,dy-1);c.clip()
   let knot=dx*rnd(),ky=rnd()*dy
   for(let l=0;l<90;l++){
    const y0=rnd()*dy, f=rnd()*.9
    c.beginPath();c.strokeStyle=rnd()>.36?`rgba(100,59,31,${rnd()*.125})`:`rgba(255,252,235,${rnd()*.32})`;c.lineWidth=.15+2*rnd()
    for(let i=0;i<=dx+20;i+=10){let a=i-knot,b=y0-ky; c.lineTo(x+i,y+y0+1.4*Math.sin(i*.019+f+y0*.11)+2*Math.sin(i*.008+f)+b*2*Math.exp(-a*a/5500-b*b/88))}c.stroke()
   }
   c.fillStyle='#fffff744';c.fillRect(x,y,dx,1);c.restore();x+=dx
  }
 }
}
export function vista(c,w,h){
 const grad=(y,b,colors)=>{let g=c.createLinearGradient(0,y,0,b);colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));c.fillStyle=g;c.fillRect(0,y,w,b-y)}
 grad(0,h,['#91cde6','#fffff0','#fff4ce'])
 function pine(x,y,size,col){
  c.save();c.translate(x,y);c.scale(size,size);c.fillStyle=col;c.fillRect(-.005,-.95,.009,1)
  for(let i=0;i<66;i++){
   let t=.02+.9*rnd(),a=(.014+t*.157)*(.5+.5*rnd())*(i%2?1:-1)
   c.beginPath();c.moveTo(0,t-1.03)
   for(let j=0;j<8;j++){let f=j/7;c.lineTo(f*a,t-1+Math.abs(f*a)*.6-.05*rnd());c.lineTo(f*a,t-1+Math.abs(f*a)*.6)}
   c.lineTo(0,t-.96);c.fill()
  }c.restore()
 }
 const level=h*.55
 for(let l=0;l<4;l++){
  const color=['#cee1e2','#b4d0d3','#93babb','#659695'][l]
  for(let x=0;x<w;x+=3){let y=level-(1-l*.22)*h*(.2+Math.sin(x*.007+l)*.041+Math.cos(x*.0025+l)*.085+Math.sin(x*.028)*.006)
   c.fillStyle=color;c.fillRect(x,y,4,h-y);pine(x,y+8,10+rnd()*l*17,color)}
 }
 grad(level,h,['#d6edef','#8fc1c9','#648e98'])
 for(let i=0;i<3400;i++){
  c.fillStyle=rnd()<.56?'#fffdeba1':'#56808650';c.fillRect(rnd()*w,level+rnd()*h*.45,rnd()*82,.5+rnd()*2)
 }
 for(let l=0;l<3;l++)for(let i=0;i<65;i++){
  let x=rnd()*w;if(x>w*.18&&x<w*.75)continue
  pine(x,h*1.18,h*(.37+rnd()*.45),['#709992','#467871','#315f5a'][l])
 }
 for(let i=0;i<35;i++){let x=w*rnd();pine(x,h*1.15,h*(.14+rnd()*.28),'#285854')}
 pine(w*.27,h*1.075,h*.95,'#47736b');pine(w*.315,h*1.055,h*.76,'#608e7e');pine(w*.69,h*1.13,h*.73,'#386861')
 let g=c.createRadialGradient(w*.41,h*.3,0,w*.41,h*.3,h*.78);g.addColorStop(0,'#fffef3ee');g.addColorStop(1,'#fff4d600');c.fillStyle=g;c.fillRect(0,0,w,h)
}
export function poster(c,w,h,n){
 let colors=['#c25e39','#244b48','#819b89'];c.fillStyle='#fffae9';c.fillRect(0,0,w,h)
 c.save();c.beginPath();c.rect(34,34,w-68,h-120);c.clip();c.fillStyle=['#edd7b6','#f5c784','#cbd8cc'][n];c.fillRect(0,0,w,h)
 c.fillStyle=n==1?'#fff3d7':'#cd6840';c.beginPath();c.arc(n==1?121:245,161,83,0,Math.PI*2);c.fill()
 for(let j=0;j<3;j++){
  c.fillStyle=colors[(j+n)%3];c.beginPath();c.moveTo(0,h)
  for(let x=0;x<w;x++)c.lineTo(x,270+j*66+83*Math.sin(.012*x+j*.92+n*2)+rnd()*4);c.lineTo(w,h);c.fill()
 }
 c.restore();c.textAlign='center';c.fillStyle='#203c34';c.font='600 27px sans-serif';c.fillText(['V O I M A','S I S U','R A U H A'][n],200,561)
}
/** Painted white brick, `px` canvas pixels per tile unit (running bond, soft mortar, a little wear). */
export function bricks(c,w,h,px=128){
 c.fillStyle='#d9d5cb';c.fillRect(0,0,w,h)
 const bw=.33*px,bh=.088*px,m=Math.max(1.5,px*.012)
 for(let row=0,y=h;y>-bh;row++,y-=bh){
  for(let x=(row%2)*-bw/2;x<w;x+=bw){
   const t=238+Math.floor(rnd()*12)
   c.fillStyle=`rgb(${t},${t-2},${t-8})`
   c.fillRect(x+m/2,y-bh+m/2,bw-m,bh-m)
   if(rnd()<.18){c.fillStyle='#ffffff55';c.fillRect(x+m/2,y-bh+m/2,bw-m,(bh-m)*.35)}
   if(rnd()<.08){c.fillStyle='#cfc8ba33';c.fillRect(x+bw*rnd()*.6,y-bh*.8,bw*.3,bh*.5)}
  }
 }
 const g=c.createLinearGradient(0,h*.82,0,h);g.addColorStop(0,'#00000000');g.addColorStop(1,'#5b524418');c.fillStyle=g;c.fillRect(0,0,w,h)
}
export function whiteboard(c,w,h,greeting){
 const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#fbfcfc');g.addColorStop(1,'#eef1f2');c.fillStyle=g;c.fillRect(0,0,w,h)
 // Ghosts of wiped-off writing.
 for(let i=0;i<14;i++){c.fillStyle='#c9d3d830';c.fillRect(rnd()*w,rnd()*h,60+rnd()*w*.25,6+rnd()*10)}
 if(!greeting)return
 const pick=choices=>choices[Math.floor(Math.random()*choices.length)]
 c.scale(w/245,h/100)
 c.lineCap='round';c.lineJoin='round';c.lineWidth=4
 c.fillStyle='#1d4fa8';c.font='italic 900 35px Arial'
 c.fillText(pick(['MORO!','HEIPPA!','MOIKKA!','TERVE!']),10,41,151)
 c.fillStyle='#1f7a4c';c.font='italic 700 21px Arial'
 c.fillText(pick(['Hyvä treeni!','Vielä yksi!','Rauta ylös!','Hyvä sie!']),12,76,148)
 c.strokeStyle='#c0392b'
 c.stroke(new Path2D(pick([
  'M201 76 C143 34 190 10 201 36 C220 5 257 39 201 76 Z',
  'M171 45 a30 30 0 1 0 60 0 a30 30 0 1 0 -60 0 M190 33 v6 M211 33 v6 M185 51 Q201 73 216 51',
  'M169 48 h65 M176 34 v28 M184 26 v44 M219 26 v44 M227 34 v28',
 ])))
}
