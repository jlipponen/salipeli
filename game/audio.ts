import { storage } from './board'

// Small monophonic voices with separate envelopes; no samples or autoplay.
let ctx:AudioContext|undefined, timer:number|undefined, step=0
let mute=storage.read('salipeli.mute')==='1', running=false, fast=false
export const muted=()=>mute
export function unlock(){
  if(mute || !window.AudioContext)return
  ctx??=new AudioContext()
  if(ctx.state==='suspended')void ctx.resume().catch(()=>{})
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
// Four bars of syncopated low-string hits. Negative frets leave space for the drums.
const riff=[
  0,0,-1,0,-1,-1,1,0,-1,0,0,-1,6,-1,5,-1,
  0,-1,0,0,-1,3,-1,0,0,-1,-1,1,-1,-1,6,5,
  0,0,-1,0,-1,-1,1,0,-1,0,0,-1,8,-1,6,-1,
  3,-1,-1,3,1,-1,0,-1,0,0,-1,0,-1,1,-1,-1
]
let nextBeat=0, noise:AudioBuffer|undefined, amp:WaveShaperNode|undefined
function chug(audio:AudioContext,hz:number,t:number,hold:number){
  if(!amp){
    amp=audio.createWaveShaper()
    amp.curve=Float32Array.from({length:1025},(_,i)=>Math.tanh((i-512)/85))
    const cab=audio.createBiquadFilter(),level=audio.createGain()
    cab.frequency.value=1800;level.gain.value=.082
    amp.connect(cab).connect(level).connect(audio.destination)
  }
  const env=audio.createGain()
  env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(.7,t+.004)
  env.gain.exponentialRampToValueAtTime(.001,t+hold)
  env.connect(amp)
  for(const ratio of [1,1.008,1.5]){
    const osc=audio.createOscillator()
    osc.type='sawtooth'
    osc.frequency.setValueAtTime(hz*ratio*1.08,t)
    osc.frequency.exponentialRampToValueAtTime(hz*ratio,t+.024)
    osc.connect(env);osc.start(t);osc.stop(t+hold)
  }
}
function metal(audio:AudioContext,t:number,snare:boolean){
  if(!noise){
    noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*.2),audio.sampleRate)
    const samples=noise.getChannelData(0)
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
  }
  const src=audio.createBufferSource(),filter=audio.createBiquadFilter(),env=audio.createGain()
  src.buffer=noise;filter.type='highpass';filter.frequency.value=snare?950:6700
  env.gain.setValueAtTime(snare?.135:.055,t)
  env.gain.exponentialRampToValueAtTime(.0001,t+(snare?.18:.055))
  src.connect(filter).connect(env).connect(audio.destination);src.start(t)
}
function beat(){
  if(!running)return
  if(ctx&&!mute&&ctx.state==='running'&&!document.hidden){
    nextBeat=Math.max(ctx.currentTime,nextBeat)
    while(nextBeat<ctx.currentTime+.08){
      const i=step++%riff.length,fret=riff[i],delay=nextBeat-ctx.currentTime
      const tick=15/(fast?162:136)
      if(fret>=0){
        const hz=46.25*2**(fret/12)
        chug(ctx,hz,nextBeat,tick*(riff[(i+1)%riff.length]<0?1.85:.87))
        note(hz,tick*1.4,.075,'sine',delay)
      }
      if(i%8===0||fret===0||fast&&i%2===0)note(158,.143,.17,'sine',delay,36)
      if(i%8===4)note(200,.12,.072,'triangle',delay,112)
      if(i%2===0||fast)metal(ctx,nextBeat,i%8===4)
      nextBeat+=tick
    }
  }
  timer=window.setTimeout(beat,35)
}
export function music(on:boolean,boost=false){
  fast=boost
  if(on===running)return
  running=on;clearTimeout(timer);nextBeat=0;if(on)beat()
}
