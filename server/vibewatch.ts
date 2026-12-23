import {randomBytes} from 'node:crypto';
import {parseYouTubeVideo,watchPosition,WATCH_MAX_SECONDS,type WatchView,type WatchAction} from '../shared/vibewatch';
import type {Seat} from '../shared/vibeplay';
type Watch=Omit<WatchView,'you'>&{members:[string,string];updated:number};
export class WatchError extends Error{}
export class VibeWatch {
 private sessions=new Map<string,Watch>();
 constructor(private now=()=>Date.now()){}
 private view(w:Watch,id:string):WatchView{
  const {members,updated,...data}=w;
  return {...data,you:members.indexOf(id) as Seat};
 }
 private close(w:Watch,reason:string){w.position=watchPosition(w,this.now());w.playing=false;w.status='closed';w.reason=reason;w.revision++;w.updated=w.changedAt=this.now();}
 private current(key:string,members:[string,string]){
  const w=this.sessions.get(key);
  if(!w)return undefined;
  if(!members.every((id,i)=>id===w.members[i])||this.now()-w.updated>(w.status==='invited'?60000:w.status==='active'?4*3600000:600000)){this.sessions.delete(key);return undefined;}
  return w;
 }
 state(key:string,members:[string,string],id:string,enabled:boolean,peerOnline:boolean){
  if(!members.includes(id))return null;
  const w=this.current(key,members);
  if(!w)return null;
  if(w.status!=='closed'&&(!enabled||!peerOnline))this.close(w,enabled?'Your partner left the watch session.':'VibeWatch is disabled.');
  return this.view(w,id);
 }
 action(key:string,members:[string,string],id:string,enabled:boolean,peerOnline:boolean,a:WatchAction){
  const seat=members.indexOf(id) as Seat;
  if(seat!==0&&seat!==1)throw new WatchError('Conversation unavailable.');
  let w=this.current(key,members);
  if(a.action==='invite'){
   const videoId=parseYouTubeVideo(a.url);
   if(!videoId)throw new WatchError('Paste a valid HTTPS YouTube video link.');
   if(!enabled||!peerOnline)throw new WatchError('VibeWatch or partner unavailable.');
   if(w&&w.status!=='closed')throw new WatchError('Finish the current watch invitation or session first.');
   this.sweep(()=>true);
   if(this.sessions.size>=1000&&!this.sessions.has(key))throw new WatchError('Watch capacity reached. Try again later.');
   for(const [k,x] of this.sessions)if(k!==key&&x.status!=='closed'&&x.members.some(p=>members.includes(p)))throw new WatchError('One player already has a watch session.');
   const now=this.now();
   w={id:'watch_'+randomBytes(12).toString('hex'),videoId,members:[...members],inviter:seat,status:'invited',revision:1,playing:false,position:0,changedAt:now,updated:now,reason:''};
   this.sessions.set(key,w);
   return this.view(w,id);
  }
  if(!w||w.id!==a.id||w.revision!==a.revision||w.status==='closed')throw new WatchError('Watch session changed. Refresh and try again.');
  if(a.action==='exit'){this.close(w,'Watch session ended.');return this.view(w,id);}
  if(!enabled||!peerOnline){this.close(w,'Watch session unavailable.');throw new WatchError(w.reason);}
  if(w.status==='invited'){
   if(seat===w.inviter||!['accept','decline'].includes(a.action))throw new WatchError('Only your partner may accept or decline.');
   if(a.action==='decline')this.close(w,'Invitation declined.');
   else {w.status='active';w.revision++;w.updated=w.changedAt=this.now();}
   return this.view(w,id);
  }
  if(a.action!=='sync'||!Number.isFinite(a.position)||a.position<0||a.position>WATCH_MAX_SECONDS)throw new WatchError('Invalid playback control.');
  w.position=a.position;w.playing=a.playing;w.changedAt=w.updated=this.now();w.revision++;
  return this.view(w,id);
 }
 endKey(key:string){const w=this.sessions.get(key);if(w){this.sessions.delete(key);return w.members;}return [];}
 endVisitor(id:string){const affected=new Set<string>();for(const [key,w]of this.sessions)if(w.members.includes(id)){this.sessions.delete(key);w.members.forEach(p=>affected.add(p));}return [...affected];}
 sweep(valid:(key:string,members:[string,string])=>boolean){
  const affected=new Set<string>();
  for(const [key,w]of this.sessions){
   if(this.now()-w.updated>(w.status==='invited'?60000:w.status==='active'?4*3600000:600000)||!valid(key,w.members)){
    this.sessions.delete(key);w.members.forEach(p=>affected.add(p));
   }
  }
  return [...affected];
 }
}
