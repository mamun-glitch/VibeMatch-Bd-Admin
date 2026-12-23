export const INTERESTS=['music','movies','gaming','technology','sports','travel','books','food','study','art'] as const;
export type Interest=typeof INTERESTS[number];
export const AVATARS=['vibe','star','moon','fox','cat','panda','robot','rocket'] as const;
export type Avatar=typeof AVATARS[number];
export type Receipt='sent'|'delivered'|'seen';
export const DEFAULT_AVATAR:Avatar='vibe';
export const receiptRank=(value?:Receipt)=>value==='seen'?2:value==='delivered'?1:0;
export const latestReceipt=(a?:Receipt,b?:Receipt):Receipt=>receiptRank(a)>=receiptRank(b)?a||'sent':b||'sent';
export function sharedInterests(a:readonly Interest[]=[], b:readonly Interest[]=[]){return a.filter(i=>b.includes(i));}
export function selectInterestPeer<T extends {id:string;interests:Interest[]}>(own:Interest[], candidates:T[], waitedMs:number, graceMs=8000):T|undefined{
  let best:T|undefined;let score=-1;
  for(const peer of candidates){const n=sharedInterests(own,peer.interests).length;if(n>score){score=n;best=peer;}}
  if(score>0||!own.length||waitedMs>=graceMs)return best;
  return undefined;
}
export function advanceReceipts<T extends {id:string;senderId:string;receipt?:Receipt}>(messages:T[],recipient:string,ids:string[],stage:'delivered'|'seen'):string[]{
  const requested=new Set(ids),changed:string[]=[];
  for(const message of messages){
    if(message.senderId===recipient||!requested.has(message.id)||receiptRank(message.receipt)>=receiptRank(stage))continue;
    message.receipt=stage;changed.push(message.id);
  }
  return changed;
}
