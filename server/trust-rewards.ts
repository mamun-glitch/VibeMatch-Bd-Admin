import type { DurationRewardProgress } from "../shared/types";

// Count only time between reciprocal accepted texts. Ignore long idle gaps.
export const TRUST_DURATION_MS=10*60_000;
export const MAX_TEXT_REPLY_GAP_MS=2*60_000;
export interface TextActivity {lastSender?:string;lastAt?:number;activeMs:number}
export function recordReciprocalText(activity:TextActivity,sender:string,now=Date.now()):boolean{
  const elapsed=now-(activity.lastAt??now);
  if(activity.lastSender&&activity.lastSender!==sender&&elapsed>0&&elapsed<=MAX_TEXT_REPLY_GAP_MS)activity.activeMs+=elapsed;
  activity.lastSender=sender;activity.lastAt=now;
  return activity.activeMs>=TRUST_DURATION_MS;
}

// Call clients report connection state only, not audio/video. Count elapsed
// time only while both have recent connected heartbeats.
export interface CallActivity {lastSeen:Map<string,number>;lastAt?:number;activeMs:number}
export function recordConnectedHeartbeat(activity:CallActivity,sender:string,a:string,b:string,now=Date.now()):boolean{
  const last=activity.lastAt;
  if(last!==undefined&&now>=last&&now-last<=20_000&&[a,b].every(id=>activity.lastSeen.has(id)&&now-activity.lastSeen.get(id)!<=20_000))
    activity.activeMs+=now-last;
  activity.lastSeen.set(sender,now);activity.lastAt=now;
  return activity.activeMs>=TRUST_DURATION_MS;
}

// Display confirmed server measurements, not wall-clock time or an optimistic client timer.
// Both measurement types are independent; a stranger room has just one duration reward.
export function durationProgress(input:{
  textMs?:number;callMs?:number;checked?:boolean;awardedPoints?:number;
}):DurationRewardProgress{
  const targetSeconds=TRUST_DURATION_MS/1000;
  const seconds=(ms:number|undefined)=>ms===undefined?null:Math.max(0,Math.min(targetSeconds,Math.floor(ms/1000)));
  const textSeconds=seconds(input.textMs),callSeconds=seconds(input.callMs);
  return {targetSeconds,textSeconds,callSeconds,
    status:input.awardedPoints!==undefined?'earned':input.checked?'unavailable':
      textSeconds!==null||callSeconds!==null?'tracking':'idle',
    awardedPoints:input.awardedPoints??null};
}
