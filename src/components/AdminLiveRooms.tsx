import { useEffect, useState } from 'react';
import { Camera, Clock, MessageSquare, ShieldCheck, Users } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ActiveRoomSummary, ChatMessage, LiveReviewStatus, LiveTextReviewAudit } from '../../shared/types';
import { api } from '../lib/api';

const duration=(started:string,now:number)=>{
  const sec=Math.max(0,Math.floor((now-Date.parse(started))/1000)||0);
  return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':');
};
const button='rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs font-semibold disabled:opacity-40';
function RoomReview({room,user,onClose,onChanged}:{room:ActiveRoomSummary;user:User;onClose:()=>void;onChanged:()=>void}){
  const [review,setReview]=useState<LiveReviewStatus|null>(null);
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [owned,setOwned]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [initialized,setInitialized]=useState(false);
  const [reviewReason,setReviewReason]=useState('');
  useEffect(()=>{
    let live=true;
    const poll=async()=>{try{const r=await api.getAdminLiveReview(await user.getIdToken(),room.roomId);if(!live)return;setMessages(r.messages);setReview(r.review);setOwned(r.owned);setInitialized(true);}catch(e){if(live){setMessages([]);setReview(null);setOwned(false);setError(e instanceof Error?e.message:'Live review unavailable.');}}};
    void poll();const t=window.setInterval(()=>void poll(),2500);
    return()=>{live=false;clearInterval(t);};
  },[room.roomId,user]);
  async function change(action:'request'|'stop'){
    if(busy||(action==='request'&&reviewReason.trim().length<5))return;setBusy(true);setError('');
    try{const r=await api.changeAdminLiveReview(await user.getIdToken(),room.roomId,action,action==='request'?reviewReason.trim():undefined);setReview(r.review);setOwned(!!r.review);setMessages([]);onChanged();}
    catch(e){setError(e instanceof Error?e.message:'Unable to update review.');}
    finally{setBusy(false);}
  }
  return <div className="mt-3 space-y-3 rounded-lg border border-[#795052] bg-[var(--color-canvas)] p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Live text review</h3><button className={button} onClick={onClose}>Close panel</button></div>
    <p className="text-xs text-[var(--color-ink-muted)]">Both participants must have accepted the Safety Audit policy before matching. New text is visible for up to ten minutes, with a visible notice for both visitors. Closing this panel does not stop the review. No audio, video or earlier messages are accessible.</p>
    {!review?<div className="space-y-2"><label className="block text-xs">Safety audit reason<textarea value={reviewReason} onChange={e=>setReviewReason(e.target.value)} rows={2} maxLength={500} placeholder="Explain why a live safety review is needed" className="mt-1 w-full rounded border border-[var(--color-line)] bg-[var(--color-surface)] p-2 text-sm"/></label><button disabled={busy||!initialized||reviewReason.trim().length<5} onClick={()=>void change('request')} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Start live text audit</button></div>:<div className="flex items-center justify-between gap-2"><span className="text-xs text-[var(--color-brand)]">{review.state==='active'?'Review active':'Waiting for both visitors'} · {review.consents}/2 consented</span>{owned&&<button disabled={busy} onClick={()=>void change('stop')} className={button}>Stop review</button>}</div>}
    {review?.state==='active'&&owned&&<div className="max-h-64 space-y-2 overflow-auto rounded-lg border border-[var(--color-line)] p-3">{messages.length?messages.map(m=><div key={m.id} className="rounded bg-[var(--color-surface)] p-2 text-sm"><div className="flex justify-between gap-2 text-xs"><strong>{m.senderHandle}</strong><span className="text-[var(--color-ink-muted)]">{new Date(m.createdAt).toLocaleTimeString()}</span></div><p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p></div>):<p className="text-xs">Waiting for new messages.</p>}</div>}
    {error&&<p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
  </div>;
}
export function AdminLiveRooms({rooms,user,onProfile,onMessage,onChanged}:{rooms:ActiveRoomSummary[];user:User;onProfile:(id:string)=>void;onMessage:(id:string)=>void;onChanged:()=>void}){
  const [now,setNow]=useState(Date.now());
  const [reviewRoom,setReviewRoom]=useState<string|null>(null);
  const [action,setAction]=useState<{roomId:string;visitorId?:string;kind:'selfie'|'end';name:string}|null>(null);
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  useEffect(()=>{const t=window.setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
  useEffect(()=>{if(reviewRoom&&!rooms.some(r=>r.roomId===reviewRoom))setReviewRoom(null);},[rooms,reviewRoom]);
  async function submit(){
    if(!action||busy||reason.trim().length<5)return;setBusy(true);setNotice('');
    try{const token=await user.getIdToken();
      if(action.kind==='selfie'&&action.visitorId)await api.requestNewSelfie(token,action.visitorId,reason.trim(),true);
      else await api.endAdminLiveRoom(token,action.roomId,reason.trim());
      setNotice(action.kind==='selfie'?'New selfie requested. Chat is paused until approval.':'Conversation ended by admin.');setAction(null);setReason('');onChanged();
    }catch(e){setNotice(e instanceof Error?e.message:'Action failed.');}
    finally{setBusy(false);}
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-2xl font-bold">Live Chat</h2><p className="mt-1 text-sm text-[var(--color-ink-muted)]">Live stranger conversations, elapsed time and safety controls.</p></div><span className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs"><Users className="mr-1 inline h-4 w-4"/>{rooms.length} active</span></div>
    {notice&&<p role="status" className="rounded-lg border border-[var(--color-line)] p-3 text-sm">{notice}</p>}
    {!rooms.length&&<p className="rounded-xl border border-[var(--color-line)] p-8 text-center text-sm text-[var(--color-ink-muted)]">No active stranger conversations.</p>}
    {rooms.map(r=><article key={r.roomId} className="space-y-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
      <div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm font-semibold">{r.userAHandle} <span className="text-[var(--color-ink-muted)]">↔</span> {r.userBHandle}</p><p className="mt-1 font-mono text-xs text-[var(--color-ink-muted)]">{r.roomId}</p></div><div className="text-right"><span className="text-xs text-[var(--color-ink-muted)]">Chat time</span><p className="font-mono text-lg font-semibold text-[var(--color-brand)]"><Clock className="mr-1 inline h-4 w-4"/>{duration(r.startedAt,now)}</p>{r.callStartedAt&&<p className="text-xs font-semibold">{r.callMode==='voice'?'Audio':'Video'} call · {duration(r.callStartedAt,now)}</p>}</div></div>
      <div className="grid gap-3 sm:grid-cols-2">{[{id:r.userAId,name:r.userAHandle},{id:r.userBId,name:r.userBHandle}].map(v=><div key={v.name+(v.id||'')} className="rounded-lg border border-[var(--color-line)] p-3"><p className="font-semibold">{v.name}</p><p className="mt-1 break-all font-mono text-xs text-[var(--color-ink-muted)]">{v.id}</p><div className="mt-3 flex flex-wrap gap-2"><button className={button} disabled={!v.id} onClick={()=>v.id&&onProfile(v.id)}>View profile</button><button className={button} disabled={!v.id} onClick={()=>v.id&&onMessage(v.id)}><MessageSquare className="mr-1 inline h-3 w-3"/>Message</button><button className={button} disabled={!v.id||busy} onClick={()=>{setAction({kind:'selfie',roomId:r.roomId,visitorId:v.id,name:v.name});setReason('');}}><Camera className="mr-1 inline h-3 w-3"/>Request camera check</button></div></div>)}</div>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-[var(--color-ink-muted)]">{r.messageCount} recent texts</span><button onClick={()=>setReviewRoom(r.roomId===reviewRoom?null:r.roomId)} className={button}><ShieldCheck className="mr-1 inline h-3 w-3"/>Live text review{r.liveReview?' · '+r.liveReview.state:''}</button><button className="rounded-lg border border-[#8b3d42] px-3 py-2 text-xs font-semibold text-[#ffafb6]" disabled={busy} onClick={()=>{setAction({kind:'end',roomId:r.roomId,name:r.userAHandle+' & '+r.userBHandle});setReason('');}}>End conversation</button></div>
      {reviewRoom===r.roomId&&<RoomReview key={r.roomId} room={r} user={user} onClose={()=>setReviewRoom(null)} onChanged={onChanged}/>}
      {action?.roomId===r.roomId&&<form onSubmit={e=>{e.preventDefault();void submit();}} className="space-y-2 rounded-lg border border-[var(--color-line)] p-3"><h3 className="text-sm font-semibold">{action.kind==='selfie'?'Request a fresh selfie from ':'End chat for '}{action.name}</h3><p className="text-xs text-[var(--color-ink-muted)]">{action.kind==='selfie'?'The visitor receives an official request and must choose to open their camera and resubmit the selfie. The admin cannot activate their camera remotely.':'Both members receive an admin message with the reason.'}</p><textarea required minLength={5} maxLength={500} rows={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reviewed reason" className="w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-sm"/><div className="flex gap-2"><button disabled={busy||reason.trim().length<5} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Confirm</button><button type="button" disabled={busy} onClick={()=>setAction(null)} className={button}>Cancel</button></div></form>}
    </article>)}
    <AuditHistory user={user}/>
  </section>;
}

function AuditHistory({user}:{user:User}){
  const [audits,setAudits]=useState<LiveTextReviewAudit[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function refresh(){
    setBusy(true);setError('');
    try{const r=await api.getLiveReviewAudit(await user.getIdToken());setAudits(r.audits);}
    catch(e){setError(e instanceof Error?e.message:'Unable to load audit history.');}
    finally{setBusy(false);}
  }
  return <details className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4" onToggle={e=>{if(e.currentTarget.open)void refresh();}}><summary className="cursor-pointer font-semibold">Safety Audit history</summary>
    <div className="mt-3 space-y-3"><button className={button} disabled={busy} onClick={()=>void refresh()}>Refresh audit history</button>
      {error&&<p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
      <p className="text-xs text-[var(--color-ink-muted)]">Most recent 100 reviews. Metadata only, no chat transcripts.</p>
      {audits.map(a=><div key={a.id} className="space-y-1 rounded-lg border border-[var(--color-line)] p-3 text-xs"><p className="font-semibold">{new Date(a.startedAt).toLocaleString()} · {a.endedAt?'Ended':'Started'}</p><p>Admin: {a.reviewedBy}</p><p className="break-all">Room: {a.roomId} · {a.userAId} / {a.userBId}</p><p>Reason: {a.reason}</p>{a.endedAt&&<p>Ended: {new Date(a.endedAt).toLocaleString()} · {a.endReason}</p>}</div>)}
      {!audits.length&&!busy&&!error&&<p className="text-xs">No recorded reviews.</p>}
    </div>
  </details>;
}
