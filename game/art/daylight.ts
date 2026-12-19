// The title, result and share card backdrop: the gym itself (the same baked room as the training floor),
// softened and washed so the cards and the logo stay readable on top of it.
import room from './room240/room240.json'

const urls=import.meta.glob('./room240/*.webp',{eager:true,query:'?url',import:'default'}) as Record<string,string>
const image=(file:string)=>new Promise<HTMLImageElement|null>(done=>{
  const img=new Image();img.onload=()=>done(img);img.onerror=()=>done(null);img.src=urls['./room240/'+file]
})
/** Logical 1760×540 backdrop at 2× (3520×1080). Paints a plain wash at once and the gym when its art has loaded. */
export function gymBackdrop(){
  const a=document.createElement('canvas');a.width=3520;a.height=1080
  const c=a.getContext('2d')!
  c.scale(2,2)
  const wash=()=>{
    const top=c.createLinearGradient(0,0,0,540)
    top.addColorStop(0,'#f4efe2e6');top.addColorStop(.22,'#f4efe2a8');top.addColorStop(.5,'#eae4d433');top.addColorStop(.72,'#12393280');top.addColorStop(1,'#0c302ae8')
    c.fillStyle=top;c.fillRect(0,0,1760,540)
  }
  c.fillStyle='#e4ddcc';c.fillRect(0,0,1760,540);wash()
  // World window: the hall, with its back wall at the top of the screen.
  const S=1.32,X=-262,Y=-310
  // Paint the room small and scale it up: the upscale is the soft focus (no per-draw blur filter, which is slow).
  const paintRoom=()=>void Promise.all([...room.background.map(b=>image(b.file)),...room.pages.map(p=>image(p.file))]).then(images=>{
    const bg=images.slice(0,room.background.length),pages=images.slice(room.background.length)
    if(bg.some(i=>!i))return
    const small=document.createElement('canvas'),k=.3;small.width=Math.round(1760*k);small.height=Math.round(540*k)
    const g=small.getContext('2d')!
    g.fillStyle='#e4ddcc';g.fillRect(0,0,small.width,small.height)
    g.scale(k,k);g.translate(X,Y);g.scale(S,S)
    room.background.forEach((b,i)=>g.drawImage(bg[i]!,b.x,b.y,b.w+1,b.h+1))
    for(const p of room.pieces){
      const page=pages[p.page],f=(room.pages[p.page].atlas.frames as Record<string,{frame:{x:number;y:number;w:number;h:number}}>)[p.frame]
      if(page&&f)g.drawImage(page,f.frame.x,f.frame.y,f.frame.w,f.frame.h,p.x,p.y,p.w,p.h)
    }
    c.imageSmoothingQuality='high';c.drawImage(small,0,0,1760,540);wash()
  })
  // After the page has loaded: the menu is usable at once with the plain wash.
  if(document.readyState==='complete')setTimeout(paintRoom,0);else addEventListener('load',()=>setTimeout(paintRoom,0),{once:true})
  return a
}

export function logo(){
  const a=document.createElement('canvas');a.width=896;a.height=216
  const c=a.getContext('2d')!;c.scale(2,2);c.translate(33,10)
  c.beginPath();c.arc(72,22,13,0,Math.PI*2);c.fillStyle='#d86136';c.fill()
  c.fillStyle='#153d36';c.beginPath();c.moveTo(0,77);c.lineTo(48,10);c.lineTo(86,77);c.lineTo(65,77);c.lineTo(47,44);c.lineTo(24,77);c.fill()
  c.beginPath();c.moveTo(34,77);c.lineTo(47,58);c.lineTo(57,77);c.fill()
  c.font='italic 900 96px Barlow Condensed';c.textBaseline='alphabetic';c.fillText('SALIPELI',96,78,283)
  return a
}
