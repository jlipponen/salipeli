import Phaser from 'phaser'
import { WORLD, TH, TW, OX, OY, project, type Point } from './floor'

/** The visible world rectangle in logical units and the zoom on top of the 1600/960 backing factor. */
export type View={x:number;y:number;w:number;h:number;z:number}
const BACKING=1600/960
// A finger may wander this far (CSS px) and still count as a tap.
const SLOP=12
const front=project({x:29.5,y:17.5})
/**
 * Follow camera over the 1760×1060 world. Drag to pan (canvas or a station label),
 * area chips pan to a place, walking re-centres on the player.
 * The DOM overlay stays 960×540 logical; toScreen()/toWorld() convert.
 */
export class Camera {
  cx=WORLD.width/2
  cy=WORLD.height/2
  z=1
  /** Set by a drag or chip: the camera stops following until the player walks. */
  free=false
  /** True from the moment a press turns into a drag until the next press. Swallows the click. */
  dragged=false
  private goal?:Point
  private recentre=false
  /** Extra room below the world so the deck never hides the player at the bottom wall. */
  private extra=0
  private press?:{id:number;x:number;y:number;cx:number;cy:number;moved:boolean;floor:boolean}
  width=960
  height=540
  private cam:Phaser.Cameras.Scene2D.Camera
  constructor(private scene:Phaser.Scene,private canvas:HTMLCanvasElement,private ui:HTMLElement,private tap:(e:PointerEvent)=>void){
    this.cam=scene.cameras.main
    this.resize()
    canvas.addEventListener('pointerdown',this.down)
    ui.addEventListener('pointerdown',this.down)
    window.addEventListener('pointermove',this.moveTo)
    window.addEventListener('pointerup',this.up)
    window.addEventListener('pointercancel',this.up)
    window.addEventListener('click',this.swallow,true)
    const observer=new ResizeObserver(this.resize)
    observer.observe(canvas.parentElement!)
    scene.events.once('destroy',()=>{
      canvas.removeEventListener('pointerdown',this.down)
      ui.removeEventListener('pointerdown',this.down)
      window.removeEventListener('pointermove',this.moveTo)
      window.removeEventListener('pointerup',this.up)
      window.removeEventListener('pointercancel',this.up)
      window.removeEventListener('click',this.swallow,true)
      observer.disconnect()
    })
  }
  /** Extend the world beyond the safe 960x540 HUD instead of letterboxing it. */
  private resize=()=>{
    const parent=this.canvas.parentElement!
    this.width=parent.clientWidth
    this.height=parent.clientHeight
    this.z=Math.max(1.25,this.width/1040,this.height/650)
    this.scene.scale.resize(Math.round(this.width*BACKING),Math.round(this.height*BACKING))
    this.cam.setZoom(BACKING*this.z)
    this.apply()
  }
  get view():View{
    const w=this.width/this.z,h=this.height/this.z
    return {x:this.cx-w/2,y:this.cy-h/2,w,h,z:this.z}
  }
  toScreen(p:Point){return {x:480+(p.x-this.cx)*this.z,y:270+(p.y-this.cy)*this.z}}
  toWorld(s:Point){return {x:this.cx+(s.x-480)/this.z,y:this.cy+(s.y-270)/this.z}}
  /** Logical 960×540 point of a client (CSS px) position. */
  logical(clientX:number,clientY:number){
    const r=this.canvas.getBoundingClientRect()
    return {x:480+((clientX-r.left)/r.width-.5)*this.width,y:270+((clientY-r.top)/r.height-.5)*this.height}
  }
  inView(p:Point,margin=0,top=margin,bottom=margin){
    const v=this.view
    return p.x>=v.x-margin&&p.x<=v.x+v.w+margin&&p.y>=v.y-top&&p.y<=v.y+v.h+bottom
  }
  private clamp(){
    const {w,h}=this.view
    this.cx=Math.min(Math.max(this.cx,w/2),WORLD.width-w/2-72)
    // Keep even a manual pan over the diagonal footprint rather than the empty corners.
    const rearLimit=OY+Math.abs(this.cx-OX)*TH/TW
    const frontLimit=front.y-Math.abs(this.cx-front.x)*TH/TW
    this.cy=Math.min(Math.max(this.cy,h/2,rearLimit),Math.min(WORLD.height-h/2,frontLimit-65)+this.extra)
  }
  private apply(){this.clamp();this.cam.centerOn(this.cx,this.cy)}
  /** Jump straight to a point (spawn). */
  jump(p:Point){this.cx=p.x;this.cy=p.y;this.goal=undefined;this.recentre=false;this.free=false;this.apply()}
  /** Glide to a world point and stay there (area chip). */
  panTo(p:Point){this.goal={...p};this.free=true;this.recentre=false}
  /** Resume following and bring the player back to the middle (walking started). */
  follow(){this.free=false;this.goal=undefined;this.recentre=true}
  /**
   * Per frame. `player` is the body centre in world units; `deck` keeps the player
   * above the open exercise deck at the bottom of the screen.
   */
  update(dt:number,player:Point,deck:boolean){
    this.extra=deck?280:0
    const k=1-Math.exp(-dt/(this.recentre||this.goal?190:140))
    let tx=this.cx,ty=this.cy
    if(this.press?.moved){/* the finger owns the camera */}
    else if(this.goal&&this.free){
      tx=this.goal.x;ty=this.goal.y
    }else if(!this.free||deck){
      // Allowed screen box for the player: a dead zone, the upper band over the deck, or the middle.
      const [x0,x1,y0,y1]=deck?[140,820,150,280]:this.recentre?[440,520,250,310]:[300,660,180,380]
      const {z}=this
      tx=Math.min(Math.max(this.cx,player.x+(480-x1)/z),player.x+(480-x0)/z)
      ty=Math.min(Math.max(this.cy,player.y+(270-y1)/z),player.y+(270-y0)/z)
      if(deck)this.free=false
    }
    const x=this.cx,y=this.cy
    this.cx+=(tx-this.cx)*k;this.cy+=(ty-this.cy)*k
    this.apply()
    const settled=Math.hypot(this.cx-x,this.cy-y)<.05
    if(this.recentre&&(settled||Math.hypot(tx-this.cx,ty-this.cy)<3))this.recentre=false
    // A chip target near an edge is clamped; stop once the camera no longer moves.
    if(this.goal&&settled)this.goal=undefined
  }
  private down=(e:PointerEvent)=>{
    this.dragged=false
    if(this.press||!e.isPrimary)return
    const t=e.target as Element
    if(t!==this.canvas&&!t.closest?.('.labels button'))return
    if(e.button!==0)return
    this.press={id:e.pointerId,x:e.clientX,y:e.clientY,cx:this.cx,cy:this.cy,moved:false,floor:t===this.canvas}
  }
  private moveTo=(e:PointerEvent)=>{
    const p=this.press
    if(!p||e.pointerId!==p.id)return
    if(!p.moved&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<SLOP)return
    // While the deck is open a drag is swallowed (no pan, no tap that would close the deck).
    if(!p.moved){p.moved=true;if(!this.locked){this.free=true;this.goal=undefined;this.recentre=false}}
    if(this.locked)return
    const a=this.logical(p.x,p.y),b=this.logical(e.clientX,e.clientY)
    this.cx=p.cx-(b.x-a.x)/this.z;this.cy=p.cy-(b.y-a.y)/this.z
    this.apply()
    // Keep the clamped origin so dragging back past an edge responds at once.
    const c=this.logical(e.clientX,e.clientY)
    p.cx=this.cx+(c.x-a.x)/this.z;p.cy=this.cy+(c.y-a.y)/this.z
  }
  private up=(e:PointerEvent)=>{
    const p=this.press
    if(!p||e.pointerId!==p.id)return
    this.press=undefined
    if(p.moved)this.dragged=true
    else if(p.floor&&e.type==='pointerup'&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<SLOP)this.tap(e)
  }
  private swallow=(e:MouseEvent)=>{
    if(!this.dragged)return
    this.dragged=false;e.stopPropagation();e.preventDefault()
  }
  /** No panning while the deck is open. */
  locked=false
}
