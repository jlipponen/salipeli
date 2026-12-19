import fi from './fi.json'
import { characters, type Character, type Id, type Result } from '../shared/types'
import { portrait } from './art/portrait'
import { logo, gymBackdrop } from './art/daylight'
import { storage, leaderboard, places } from './board'
import { muted } from './audio'

export const $=<T extends HTMLElement=HTMLElement>(q:string)=>document.querySelector<T>(q)!
export const ui=$('#ui'), modal=$('#modal')
export const number=(n:number)=>n.toLocaleString('fi-FI',{maximumFractionDigits:2})
export const text=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icons={
  trophy:'M7 3h10v6a5 5 0 0 1-10 0V3z M7 5H3v2q0 5 5 5 M17 5h4v2q0 5-5 5 M12 14v4 M7 21h10l-2-3H9z',
  volume:'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q6 7 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3z M16 9l6 6 M22 9l-6 6',
  play:'M5 3l15 9-15 9z',help:'M6 8a6 5.4 0 1 1 9.5 4.3C13 14 12 14 12 16 M12 20v.1',
  pause:'M8 5v14 M16 5v14',menu:'M4 6.5h16 M4 12h16 M4 17.5h16',close:'M5 5l14 14 M19 5 5 19',bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 6 0 1 1 16 0',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  eye:'M2 12Q12-3 22 12 12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  expand:'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',shrink:'M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5'
}
export function icon(k:keyof typeof icons){return `<svg class="icon ${k}" aria-hidden="true" viewBox="0 0 24 24"><path stroke="currentColor" stroke-width="${k==='pause'?4:k==='menu'?2.8:2.4}" stroke-linecap="round" stroke-linejoin="round" fill="${k==='bolt'||k==='play'?'currentColor':'none'}" d="${icons[k]}"/></svg>`}
export const ctl=(action:string,k:keyof typeof icons,label:string)=>`<button type="button" class="square" data-do="${action}" title="${label}" aria-label="${label}">${icon(k)}</button>`
export const sound=()=>ctl('sound',muted()?'muted':'volume',muted()?fi.soundOn:fi.soundOff)
const doc=document as Document&{webkitFullscreenEnabled?:boolean;webkitFullscreenElement?:Element|null}
export const isFullscreen=()=>!!(document.fullscreenElement??doc.webkitFullscreenElement)
export const canFullscreen=()=>!!(document.fullscreenEnabled||doc.webkitFullscreenEnabled)
/** Running from the Home Screen: already full screen, no browser toolbars. */
export const standalone=()=>!!(navigator as Navigator&{standalone?:boolean}).standalone||matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches
const iOS=/iPhone|iPod|iPad/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
/** Fullscreen toggle. iPhone Safari has no page fullscreen: there the button explains the Home Screen way. */
export const screenBtn=()=>canFullscreen()||iOS&&!standalone()?ctl('fullscreen',isFullscreen()?'shrink':'expand',isFullscreen()?fi.exitFullscreen:fi.fullscreen):''
export function fullscreenHelp(){
  const [intro,...steps]=fi.fullscreenHelp
  overlay(fi.fullscreen,`<p>${intro}</p><ol class="steps">${steps.map(s=>`<li>${s}</li>`).join('')}</ol>`)
}
export const tools=()=>`<nav>${sound()}${screenBtn()}${ctl('help','help',fi.help)}</nav>`
export const boardBtn=`<button type="button" class="boardBtn" data-do="board">${icon('trophy')}${fi.leaderboard}</button>`
const portraits=new Map<Id,HTMLCanvasElement>()
export function face(id:Id){if(!portraits.has(id))portraits.set(id,portrait(id));return portraits.get(id)!}
let title=logo()
export function background(){
  void document.fonts.load('italic 900 96px Barlow Condensed').then(()=>{const old=title;title=logo();old.replaceWith(title)})
  const sky=gymBackdrop();sky.id='sky';$('#backdrop').append(sky)
  $('#rotate').lastChild!.textContent=fi.rotate
}
let noticeTimer=0
export function toast(msg:string,time=2100){
  window.clearTimeout(noticeTimer)
  $('#notice').textContent=msg
  noticeTimer=window.setTimeout(()=>$('#notice').textContent='',time)
}
export function choose(c:Character){
  for(const btn of ui.querySelectorAll('button[data-id]'))btn.setAttribute('aria-pressed',String(btn.getAttribute('data-id')===c.id))
  $('#profile').innerHTML=`<div class="bio"><b>${fi.names[c.id]}</b><span>${fi.lines[c.id]}</span></div>
  <div class="stats">${[c.L,c.V,c.T].map((n,i)=>`<div title="${fi.stats[i]} ${n}/10">${fi.stats[i]} <strong>${n}</strong><i style="--pct:${n*10}%"></i></div>`).join('')}</div>`
}
export function menu(c:Character){
  document.body.className='menu'
  ui.innerHTML=`${boardBtn}${tools()}<div class="logo"></div><h1 class="choose">${fi.choose}</h1>
    <div class="roster">${characters.map(({id})=>`<button class="fighter ${id}" data-do="select" data-id="${id}" aria-label="${fi.names[id]}"><span class="rays"></span><span class="name">${fi.names[id]}</span><b>✓</b></button>`).join('')}</div>
    <div id="profile" aria-live="polite"></div>
    <form id="login" autocomplete="off"><label>${icon('user')}<input aria-label="${fi.nick}" maxlength="12" placeholder="${fi.nick}" autocapitalize="words" spellcheck="false" enterkeyhint="go"></label><button class="primary" type="submit">${fi.start} ${icon('play')}</button><small>${fi.privacy}</small></form>`
  $('.logo').append(title)
  for(const {id} of characters)$('.fighter.'+id).append(face(id))
  $<HTMLInputElement>('#login input').value=storage.read('salipeli.nick')
  choose(c)
}
export function overlay(title:string,content:string,kind=''){
  modal.innerHTML=`<section role="dialog" aria-modal="true" aria-label="${title}" class="window ${kind}">${ctl('close','close',fi.close)}<h2>${title}</h2>${content}</section>`
  modal.querySelector('button')?.focus({preventScroll:true})
}
/** Coach speech bubble shown before an early finish. The workout stays paused underneath. */
export function roastCard(line:string){
  overlay(fi.roast.title,`<div class="bubble"><b>${fi.roast.coach}</b><p>“${text(line)}”</p></div><div class="pauseActions"><button data-do="close" class="primary">${fi.roast.back}</button><button data-do="quit">${fi.roast.stay}</button></div>`,'pause roast')
  modal.querySelector<HTMLButtonElement>('.primary')?.focus({preventScroll:true})
}
export function leaveCard(){
  overlay(fi.door.title,`<div class="bubble"><b>${fi.door.sign}</b><p>${fi.door.text}</p></div><div class="pauseActions"><button data-do="close" class="primary">${fi.door.stay}</button><button data-do="quit">${fi.door.leave}</button></div>`,'pause roast')
  modal.querySelector<HTMLButtonElement>('.primary')?.focus({preventScroll:true})
}
export function help(){
  overlay(fi.help,`<div class="scroll">${fi.tips.map(([title,body])=>`<h3>${title}</h3><p>${body}</p>`).join('')}</div>`)
}
export async function board(nick:string){
  overlay(fi.leaderboard,`<div id="scores">${fi.loading}</div>`)
  const target=$('#scores')
  const {scores,label,note}=await leaderboard(), place=places(scores)
  target.innerHTML=`<h3>${label}</h3>${note?`<small>${note}</small>`:''}<div class="scroll">${scores.length?scores.map((s,i)=>`<div class="row ${s.nick.toLowerCase()===nick.toLowerCase()?'me':''}"><b>${place[i]}.</b><span>${text(s.nick)}</span><span>${fi.names[s.charId]}</span><strong>${number(s.score)}</strong></div>`).join(''):fi.empty}</div>`
}
export function result(c:Character,nick:string,r:Result,roasted=false){
  document.body.className='result'
  const tier=[250,750,1750,3000].filter(n=>r.score>=n).length
  const title=roasted?fi.roast.short:fi.titles[tier]
  ui.innerHTML=`${boardBtn}${tools()}<h1 class="finish">${r.exhausted?fi.exhausted:fi.done}</h1>
    <section class="recap"><div class="award"><div class="medal ${c.id}"></div><h2>${title}</h2><span>“${roasted?fi.roast.shortCoach:fi.coach[tier]}”</span></div>
    <div class="breakdown"><h3>${text(nick)}</h3>
    ${[[fi.sets,number(r.points)],[fi.dream+(r.unbalanced?` (${fi.imbalance})`:''),'× '+number(r.multiplier)],[fi.show,number(r.show)],[fi.fines,number(-Math.abs(r.fines)||0)],...(r.lost?[[fi.exhaustion,number(-Math.round(r.lost))]]:[])].map(([k,v])=>`<div>${k}<b>${v}</b></div>`).join('')}
    <div class="total">${fi.score}<b>${number(r.score)}</b></div></div></section>
    <div class="ranking">${fi.loading}</div><div class="actions"><button data-do="share">${fi.share}</button><button class="primary" data-do="again">${fi.again} ${icon('play')}</button></div>`
  $('.medal').append(face(c.id))
  return title
}
export function shareCard(id:Id,nick:string,title:string,score:number){
  const card=document.createElement('canvas');card.width=960;card.height=540
  const g=card.getContext('2d')!;g.imageSmoothingQuality='high'
  g.drawImage($('#sky') as HTMLCanvasElement,-400,0,1760,540);g.drawImage(logo(),256,22,448,108)
  g.fillStyle='#163e37';g.fillRect(64,158,832,310);g.drawImage(face(id),76,165,300,300)
  g.textAlign='center';g.font='700 40px Barlow';g.fillStyle='#fff6d9';g.fillText(nick,626,234)
  g.font='italic 900 49px Barlow Condensed';g.fillStyle='#c0e0c3';g.fillText(title,626,310,465)
  g.font='italic 900 84px Barlow Condensed';g.fillStyle='#ffbc78';g.fillText(number(score),626,412)
  return new Promise<File|null>(resolve=>card.toBlob(blob=>resolve(blob?new File([blob],'salipeli.png',{type:'image/png'}):null)))
}
// Native share sheet when files are supported; a cancelled sheet is not an error. Anything
// else (unsupported, denied, failed) saves the image locally instead. Nothing is uploaded.
export async function share(file:File|null|Promise<File|null>):Promise<'shared'|'cancelled'|'downloaded'|'none'>{
  file=await file
  if(!file)return 'none'
  if(typeof navigator.share==='function'&&navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]});return 'shared'}catch(e){if(e instanceof Error&&e.name==='AbortError')return 'cancelled'}
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  return 'downloaded'
}
