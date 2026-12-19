import { ids, type Entry, type Submission } from '../shared/types'
import { version } from '../package.json'
import fi from './fi.json'

// Writes always land in memory too. Prefer real storage so other tabs' scores are not
// overwritten, but fall back to memory when storage throws or a write was refused.
const memory = new Map<string,string>()
let temporary = false
function probe(){
  try{localStorage.setItem('salipeli.probe','1');localStorage.removeItem('salipeli.probe');return false}catch{return true}
}
export const storage = {
  read(k:string){
    if(temporary&&memory.has(k))return memory.get(k)!
    try{const v=localStorage.getItem(k);if(v!==null)return v}catch{temporary=true}
    return memory.get(k)??''
  },
  put(k:string,v:string){memory.set(k,v);try{localStorage.setItem(k,v)}catch{temporary=true}},
  /** True when results only survive until the page is closed. */
  get temporary(){return temporary||(temporary=probe())}
}
const remote = import.meta.env.VITE_USE_REMOTE_LEADERBOARD === 'true'
const key = 'salipeli.bests.3'
function valid(e:Entry){return !!e && typeof e==='object' && ids.includes(e.charId) && typeof e.nick==='string' && Number.isFinite(e.score)}
const byScore=(a:Entry,b:Entry)=>b.score-a.score||(a.ts||0)-(b.ts||0)
// Tolerate corrupted, non-array or hand-edited data: keep one best entry per nickname.
function local():Entry[]{
  let raw:unknown
  try{raw=JSON.parse(storage.read(key))}catch{return []}
  if(!Array.isArray(raw))return []
  const best=new Map<string,Entry>()
  for(const e of raw.filter(valid)){
    const k=e.nick.toLowerCase(), old=best.get(k)
    if(!old||byScore(e,old)<0)best.set(k,e)
  }
  return [...best.values()].sort(byScore)
}
/** Competition ranking for a sorted board: equal scores share a place, like the server. */
export function places(scores:Entry[]){
  let place=0
  return scores.map((s,i)=>place=i&&scores[i-1].score===s.score?place:i+1)
}
async function request<T>(path:string, body?:object):Promise<T>{
  const ctrl = new AbortController(), timer=setTimeout(()=>ctrl.abort(),4000)
  try{
    const res=await fetch('/api/'+path,{signal:ctrl.signal,...(body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
    if(!res.ok)throw new Error(res.status<500?'rejected':'offline')
    return await res.json()
  }finally{clearTimeout(timer)}
}
export type Rank = {best:Entry;rank:number}
export interface LeaderboardService {
  begin():Promise<string>
  record(s:Submission):Promise<Rank>
  top():Promise<Entry[]>
}
const device:LeaderboardService={
  async begin(){return ''},
  async record(s){
    const all=local(), ix=all.findIndex(e=>e.nick.toLowerCase()===s.nick.toLowerCase())
    let best:Entry={nick:s.nick,score:s.score,charId:s.charId,ts:Date.now()}
    if(ix<0) all.push(best)
    else if(all[ix].score<s.score) all[ix]=best
    else best=all[ix]
    all.sort(byScore)
    storage.put(key,JSON.stringify(all))
    return {best,rank:1+all.filter(e=>e.score>best.score).length}
  },
  async top(){return local().slice(0,50)}
}
const cloud:LeaderboardService={
  async begin(){
    const {token}=await request<{token:string}>('session',{})
    if(typeof token!=='string'||!token)throw Error('offline')
    return token
  },
  async record(s){
    const r=await request<{stored:boolean;best:number;rank:number}>('scores',{...s,version})
    // The rank is rendered as HTML by the result screen: accept only a positive integer.
    if(!r||typeof r.stored!=='boolean'||!Number.isSafeInteger(r.best)||r.best<0||!Number.isSafeInteger(r.rank)||r.rank<1)throw Error('offline')
    // Only the best score is returned; keep the game's Entry-shaped result.
    return {best:{nick:s.nick,charId:s.charId,score:r.best,ts:Date.now()},rank:r.rank}
  },
  async top(){return (await request<{scores:Entry[]}>('scores?limit=50')).scores.filter(valid).sort(byScore)}
}
const join=(...notes:string[])=>notes.filter(Boolean).join(' ')
export async function begin(){return remote?cloud.begin().catch(()=> ''):device.begin()}
export type Recorded = Rank & {label:string;note:string}
// One submission per session token, even if the finish is triggered twice.
const sent=new Map<string,Promise<Recorded>>()
export function record(s:Submission,duration:number):Promise<Recorded>{
  if(!s.token)return submit(s,duration)
  if(!sent.has(s.token))sent.set(s.token,submit(s,duration))
  return sent.get(s.token)!
}
async function submit(s:Submission,duration:number):Promise<Recorded>{
  const backup=await device.record(s)
  const kept=storage.temporary?fi.sessionOnly:''
  let note=''
  if(remote){
    if(!s.token)note=fi.network
    else if(duration<60000)note=fi.short
    else if(s.score<0)note=fi.error
    else try{return {...await cloud.record(s),label:fi.global,note:''}}
    catch(err){note=err instanceof Error && err.message==='rejected'?fi.error:fi.network}
  }
  // Never claim a global result here: this is the device board.
  return {...backup,label:fi.local,note:join(note,kept)}
}
export async function leaderboard(){
  if(remote)try{return {scores:await cloud.top(),label:fi.global,note:''}}catch{/* show device board */}
  return {scores:await device.top(),label:fi.local,note:join(remote?fi.network:'',storage.temporary?fi.sessionOnly:'')}
}
