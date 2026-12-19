import { storage } from './board'
import normalUrl from './music/normal.mp3'
import boostUrl from './music/boost.mp3'
import meta from './music/soundtrack.json'

// Effects are small synthesised voices; music is a looping recording. Nothing plays before a tap.
let ctx:AudioContext|undefined
let mute=storage.read('salipeli.mute')==='1', running=false, fast=false
export const muted=()=>mute
export function unlock(){
  if(mute || !window.AudioContext)return
  ctx??=new AudioContext()
  if(ctx.state!=='running')void ctx.resume().then(sync,()=>{})
  else void sync()
}
export function toggle(){
  mute=!mute; storage.put('salipeli.mute',mute?'1':'0')
  if(mute)void ctx?.suspend();else{unlock();fx('select')}
}
function note(freq:number,duration:number,level:number,type:OscillatorType='square',delay=0,end=freq){
  if(!ctx||mute||document.hidden||ctx.state!=='running')return
  const t=ctx.currentTime+delay, osc=ctx.createOscillator(), g=ctx.createGain()
  osc.type=type;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(end,t+duration)
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(level,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+duration)
  osc.connect(g).connect(ctx.destination);osc.start(t);osc.stop(t+duration+.01)
}
const riffs={select:[523,784], start:[330,494,659,988],good:[440,659,880],fail:[220,164,98],warn:[698,698],finish:[392,494,587,784,988,1175,1568],drink:[262,330,392,523],roast:[392,370,330,262]}
export function fx(kind:keyof typeof riffs|'rep'|'roar'|'plate'){
  if(kind==='roar'){[80,120,159].forEach(f=>note(f,.56,.053,'sawtooth',0,3*f));return}
  if(kind==='rep'||kind==='plate'){
    note(165,.13,.1,'sine',0,42);note(1160,.07,.016,'square',.02,kind==='rep'?800:240);return
  }
  riffs[kind].forEach((f,i)=>note(f,.17,.045,'square',i*(kind==='select'?.045:.09)))
}
// ── Soundtrack: pre-rendered loops from `npm run music` (tools/soundtrack.mjs). Replace the MP3s to change it.
type Kind='normal'|'boost'
const urls:Record<Kind,string>={normal:normalUrl,boost:boostUrl}
const bytes:Partial<Record<Kind,Promise<ArrayBuffer>>>={}
const fetchTrack=(k:Kind)=>bytes[k]??=fetch(urls[k]).then(r=>r.arrayBuffer())
void fetchTrack('normal').catch(()=>{})
type Track={buffer:AudioBuffer;start:number;loop:number}
const tracks:Partial<Record<Kind,Promise<Track|undefined>>>={}
function load(k:Kind){
  return tracks[k]??=fetchTrack(k).then(b=>ctx!.decodeAudioData(b.slice(0))).then(buffer=>{
    // MP3 decoders may add a few milliseconds of priming silence: find the first downbeat.
    const data=buffer.getChannelData(0),scan=Math.min(data.length,Math.round(buffer.sampleRate*.4))
    let peak=0;for(let i=0;i<scan;i++)peak=Math.max(peak,Math.abs(data[i]))
    let onset=0;while(onset<scan&&Math.abs(data[onset])<.25*peak)onset++
    return {buffer,start:Math.max(0,onset/buffer.sampleRate-meta[k].onset),loop:meta[k].seconds}
  }).catch(()=>{delete tracks[k];return undefined})
}
let bus:GainNode|undefined
let playing:{kind:Kind;source:AudioBufferSourceNode;gain:GainNode;at:number;from:number;loop:number}|undefined
const resumeAt:Record<Kind,number>={normal:0,boost:0}
const wanted=():Kind|undefined=>running&&ctx&&ctx.state==='running'&&!mute?fast?'boost':'normal':undefined
let syncing=false
async function sync(){
  if(syncing||!ctx)return
  syncing=true
  try{
    for(;;){
      const want=wanted()
      if(playing?.kind===want)return
      if(playing){
        const p=playing,now=ctx.currentTime
        resumeAt[p.kind]=p.kind==='boost'?0:(p.from+now-p.at)%p.loop
        p.gain.gain.cancelScheduledValues(now);p.gain.gain.setValueAtTime(p.gain.gain.value,now);p.gain.gain.linearRampToValueAtTime(0,now+.35)
        p.source.stop(now+.4);playing=undefined
      }
      if(!want)return
      const track=await load(want)
      if(!track||wanted()!==want||playing)continue
      bus??=ctx.createGain();bus.gain.value=.5;bus.connect(ctx.destination)
      const source=ctx.createBufferSource(),gain=ctx.createGain(),now=ctx.currentTime+.03
      source.buffer=track.buffer;source.loop=true
      source.loopStart=track.start;source.loopEnd=track.start+track.loop
      gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(1,now+.35)
      source.connect(gain).connect(bus)
      const from=resumeAt[want]%track.loop
      source.start(now,track.start+from)
      playing={kind:want,source,gain,at:now,from,loop:track.loop}
      // Warm the boost loop once the main one plays.
      if(want==='normal')void fetchTrack('boost').catch(()=>{})
    }
  }finally{syncing=false}
}
export function music(on:boolean,boost=false){
  fast=boost;running=on
  void sync()
}
document.addEventListener('visibilitychange',()=>{
  if(!ctx)return
  if(document.hidden)void ctx.suspend()
  else if(!mute)void ctx.resume().then(sync,()=>{})
})
