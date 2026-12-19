export const ids = ['make','jonna','tuula','tiina','kalle'] as const
export type Id = typeof ids[number]
export type Character = { id: Id; L: number; V: number; T: number }
export const characters: Character[] = [
  {id:'make',L:2,V:9,T:4}, {id:'jonna',L:8,V:2,T:5}, {id:'tuula',L:5,V:5,T:5},
  {id:'tiina',L:4,V:4,T:7}, {id:'kalle',L:6,V:3,T:6}
]
export const groups = ['legs','push','pull','core'] as const
export type Group = typeof groups[number]
// `stiff` says what happens when the character's flexibility L is below `mobility`:
// 'risk' = available with extra risk, 'fail' = available with a severe risk floor,
// absent = locked.
// `power`: extra capacity per strength point above 5 on the big barbell lifts.
export type Exercise = {id:string; station:string; groups:Group[]; base:number; mobility:number; c:number; k:number; s:number; stiff?:'risk'|'fail'; power?:number}
// Time is active milliseconds from the start; a lift's `at` is the start of the set.
export type Lift = {kind:'lift'; at:number; exercise:string; kg:number; reps:number; success:boolean; viewers:number}
// 'out' marks the moment the steady drain emptied the tank (a set that overdraws needs no marker).
export type Action = Lift | {kind:'roar'|'cross'|'plate'|'out'; at:number}
export type Result = {
  score:number; energy:number; points:number; show:number; fines:number; multiplier:number;
  coverage:Record<Group,number>; unbalanced:boolean; boost:number; expires:number
  /** True when the athlete ran out of energy instead of finishing; `lost` is what that cost. */
  exhausted:boolean; lost:number; roars:number
}
export type Entry = {nick:string; charId:Id; score:number; ts:number}
export type Submission = {nick:string; charId:Id; score:number; sets:Action[]; token:string; version:1}
