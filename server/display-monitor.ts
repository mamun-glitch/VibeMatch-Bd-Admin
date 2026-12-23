import type {DisplayAck,DisplayItem,DisplayRecord} from '../shared/display-monitor';
const HOURS=24, TTL=HOURS*3600000, MAX_ENTRIES=20000, MAX_PER_VISITOR=200;
type Internal={visitorId:string;record:DisplayRecord;updated:number};
const key=(visitor:string,source:string,id:string)=>JSON.stringify([visitor,source,id]);
export class DisplayMonitor {
 private records=new Map<string,Internal>();
 private byVisitor=new Map<string,Set<string>>();
 private put(k:string,item:Internal){this.records.delete(k);this.records.set(k,item);let keys=this.byVisitor.get(item.visitorId);if(!keys){keys=new Set();this.byVisitor.set(item.visitorId,keys);}keys.delete(k);keys.add(k);}
 private drop(k:string){const item=this.records.get(k);if(!item)return;this.records.delete(k);const keys=this.byVisitor.get(item.visitorId);keys?.delete(k);if(!keys?.size)this.byVisitor.delete(item.visitorId);}
 readonly retentionHours=HOURS;
 constructor(private now=()=>Date.now()){}
 served(visitorId:string,items:DisplayItem[]){
  if(!items.length)return;
  const now=this.now();
  // Request delivery is recorded only for content served to this user's
  // authenticated visitor cookie, never for IDs supplied by a different visitor.
  for(const item of items){
   const k=key(visitorId,item.source,item.id),prev=this.records.get(k);
   if(prev){prev.record={...prev.record,...item,sentAt:prev.record.sentAt??now};prev.updated=now;this.put(k,prev);}
   else this.put(k,{visitorId,record:{...item,sentAt:now},updated:now});
  }
  this.trim(visitorId);
 }
 acknowledge(visitorId:string,receipt:DisplayAck){
  const k=key(visitorId,receipt.source,receipt.id),x=this.records.get(k);
  if(!x||this.now()-x.updated>TTL||x.record.dismissedAt!==undefined)return false;
  const now=this.now();
  x.record.deliveredAt??=now;
  if(receipt.stage==='displayed'){x.record.displayedAt??=now;x.record.lastDisplayedAt=now;}
  x.updated=now;return true;
 }
 dismiss(visitorId:string,item:DisplayItem){
  const k=key(visitorId,item.source,item.id),x=this.records.get(k);
  if(x){x.record.dismissedAt??=this.now();x.updated=this.now();}
  else {this.put(k,{visitorId,record:{...item,dismissedAt:this.now()},updated:this.now()});this.trim(visitorId);}
 }
 snapshot(visitorId:string,pending:DisplayItem[]):DisplayRecord[]{
  const all=new Map<string,DisplayRecord>();
  for(const item of pending)all.set(item.source+':'+item.id,{...item});
  for(const k of this.byVisitor.get(visitorId)||[]){const x=this.records.get(k);if(x&&this.now()-x.updated<=TTL)all.set(x.record.source+':'+x.record.id,{...x.record});}
  return [...all.values()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,MAX_PER_VISITOR);
 }
 clearSupport(visitorId:string){for(const k of [...(this.byVisitor.get(visitorId)||[])]){const x=this.records.get(k);if(x&&(x.record.source==="support"||(x.record.source==="notice"&&["warning","message"].includes(x.record.kind))))this.drop(k);}}
 removeVisitor(visitorId:string){for(const k of [...(this.byVisitor.get(visitorId)||[])])this.drop(k);}
 sweep(valid?:(visitorId:string)=>boolean){const now=this.now();for(const [k,x]of this.records)if(now-x.updated>TTL||(valid&&!valid(x.visitorId)))this.drop(k);}
 private trim(visitorId:string){
  const keys=this.byVisitor.get(visitorId);while(keys&&keys.size>MAX_PER_VISITOR){const first=keys.keys().next().value;if(first===undefined)break;this.drop(first);}
  while(this.records.size>MAX_ENTRIES){const first=this.records.keys().next().value;if(first===undefined)break;this.drop(first);}
 }
}
