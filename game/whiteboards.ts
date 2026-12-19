import type Phaser from 'phaser'
import { leaderboard, places } from './board'
import { BACKGROUND_DEPTH, TH, TW, type Point } from './floor'
import fi from './fi.json'
import { number, overlay } from './view'

// Top-left corners on the baked west wall, in world units.
const boards=[
  {x:116.32,y:343.24,w:187.31,h:70.24,action:'board'},
  {x:318.62,y:248.60,w:187.31,h:70.24,action:'records'},
  {x:624,y:95.3,w:123.63,h:63.22,action:''}
]
export function boardAt(p:Point){
  return boards.find(b=>{
    const dx=p.x-b.x,dy=p.y-b.y+dx*TH/TW
    return dx>=0&&dx<=b.w&&dy>=0&&dy<=b.h
  })?.action
}

export function whiteboards(scene:Phaser.Scene){
  const key='wall-writing'
  const texture=scene.textures.createCanvas(key,1360,800)!
  const g=texture.context
  scene.add.image(110,25,key).setOrigin(0).setScale(.5).setDepth(BACKGROUND_DEPTH+1)
  let disposed=false
  scene.events.once('destroy',()=>{
    disposed=true
    scene.textures.remove(key)
  })
  function panel(index:number,lines:string[]){
    const b=boards[index]
    g.setTransform(2,-2*TH/TW,0,2,2*(b.x-110),2*(b.y-25))
    g.fillStyle='#f5f6f5'
    g.fillRect(1,1,b.w-2,b.h-2)
    lines.forEach((line,i)=>{
      g.fillStyle=['#164986','#153e37','#a03923','#153e37'][i]
      g.font=i?'bold 12px Barlow Condensed':'italic 900 15px Barlow Condensed'
      g.fillText(line,7,15+i*16,b.w-14)
    })
    texture.refresh()
  }
  panel(0,[fi.leaderboard,fi.loading])
  panel(1,[fi.records,fi.squatRecords,fi.squatBests,fi.openRecords])
  const pick=(options:string[])=>options[Math.floor(Math.random()*options.length)]
  panel(2,[pick(fi.greetings),pick(fi.encouragement)])
  g.strokeStyle='#ba4030';g.lineWidth=2;g.lineCap='round'
  g.stroke(new Path2D(pick([
    'M12 48 H60 M17 42 V54 M23 39 V57 M49 39 V57 M55 42 V54',
    'M24 57 C-4 38 21 33 24 43 C30 31 51 39 24 57 Z',
    'M33 48 a10 10 0 1 0 -20 0 a10 10 0 1 0 20 0 M20 44 v2 M26 44 v2 M18 50 Q23 56 28 50'
  ])))
  texture.refresh()
  void leaderboard().then(({scores,label})=>{
    if(disposed)return
    const ranks=places(scores)
    panel(0,[label,...(scores.length?scores.slice(0,3).map((s,i)=>`${ranks[i]}.  ${s.nick}   ·   ${number(s.score)}`):[fi.empty])])
  })
}

export function records(){
  const women=new URL('./art/records-women.webp',import.meta.url)
  const men=new URL('./art/records-men.webp',import.meta.url)
  overlay(fi.records,`<div class="scroll posters"><img src="${women}" alt="${fi.women}"><img src="${men}" alt="${fi.men}"></div>`)
}
