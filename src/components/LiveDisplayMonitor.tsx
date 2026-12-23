import {useEffect,useRef,useState} from 'react';
import type {User} from 'firebase/auth';
import {Monitor,Smartphone,RefreshCw,Eye,CheckCircle2,Clock,AlertCircle} from 'lucide-react';
import type {AdminVisitorRecord} from '../../shared/types';
import type {DisplayRecord,DisplaySnapshot} from '../../shared/display-monitor';
import {api} from '../lib/api';
const time=(n?:number|null)=>n?new Date(n).toLocaleTimeString():'—';
const labels:Record<string,string>={advertisement:'Advertisement',announcement:'Announcement',emergency:'Emergency announcement',warning:'Warning',message:'Admin message',reward:'Reward popup',trust:'Trust update',name:'Name update',restriction_notice:'Restriction notice',reupload_request:'Selfie request'};
function statusOf(r:DisplayRecord){
 if(r.dismissedAt)return 'Dismissed';
 if(r.displayedAt)return 'Displayed';
 if(r.deliveredAt)return 'Delivered';
 if(r.sentAt)return Date.now()-r.sentAt>15000?'Unconfirmed':'Sent';
 return 'Pending';
}
function DeliveryPreview({record,device}:{record:DisplayRecord;device:'mobile'|'desktop'}){
 const danger=record.kind==='warning'||record.kind==='emergency'||record.kind==='restriction_notice'||(record.delta??0)<0;
 const notice=record.source==='notice';
 const bg=record.source==='advertisement'?'#10291f':record.source==='announcement'?(danger?'#65312e':'#153747'):danger?'#451a1d':notice?'#163f2b':'#451a1d';
 return <div className={'mx-auto w-full rounded-xl border border-slate-500/30 bg-[#090d0b] p-3 '+(device==='mobile'?'max-w-[360px]':'max-w-3xl')} aria-label="Reconstructed app notification preview">
   <div className="flex items-center justify-between border-b border-slate-700 pb-2 text-xs text-slate-400"><span>VibeMatch BD</span>{device==='mobile'?<Smartphone size={14}/>:<Monitor size={14}/>}</div>
   <div className={notice&&record.placement==='popup'?'pt-16':'pt-3'}>
    <div className="rounded-md border border-white/15 p-3 text-sm text-white break-words" style={{background:bg}}>
     <span className="text-[10px] font-bold tracking-wide opacity-80">{record.kind==='warning'?'IMPORTANT · VIBEMATCH ADMIN':record.source==='advertisement'?'ADVERTISEMENT':record.kind==='reward'?'VIBEMATCH REWARDS':labels[record.kind]||record.source}</span>
     <h4 className="mt-1 font-bold">{record.title}</h4>
     {record.delta!==undefined&&<p className="text-lg font-bold">{record.delta>0?'+':''}{record.delta} points · Trust {record.score}/100</p>}
     <p className="mt-1 whitespace-pre-wrap">{record.text}</p>
     {notice&&<span className="mt-3 inline-block rounded border border-white/30 px-2 py-1 text-xs">{record.kind==='warning'?'Acknowledge':'Dismiss'}</span>}
    </div>
   </div>
 </div>;
}
export function LiveDisplayMonitor({visitors,user}:{visitors:AdminVisitorRecord[];user:User}){
 const [search,setSearch]=useState(''),[selected,setSelected]=useState(''),[snapshot,setSnapshot]=useState<DisplaySnapshot|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[device,setDevice]=useState<'mobile'|'desktop'>('mobile'),[focus,setFocus]=useState('');
 const [busy,setBusy]=useState(false),busyRef=useRef(false);
 const filtered=visitors.filter(v=>!search||v.displayHandle.toLowerCase().includes(search.toLowerCase())||v.visitorId.includes(search)).sort((a,b)=>Number(b.online)-Number(a.online)).slice(0,150);
 const id=selected||filtered[0]?.visitorId||'';
 useEffect(()=>{
  setSnapshot(null);setError('');setFocus('');setNotice('');
  if(!id)return;let active=true,loading=false;
  const load=async()=>{
   if(loading||document.hidden)return;loading=true;
   try{const r=await api.controlAction<DisplaySnapshot>(await user.getIdToken(),'display-monitor/'+encodeURIComponent(id),'GET');if(active){setSnapshot(r);setError('');}}
   catch(e){if(active)setError(e instanceof Error?e.message:'Monitor unavailable.');}
   finally{loading=false;}
  };
  void load();const t=window.setInterval(()=>void load(),5000);
  return()=>{active=false;window.clearInterval(t);};
 },[id,user]);
 async function refresh(){
  if(!id||busyRef.current)return;busyRef.current=true;setBusy(true);setNotice('');
  try{const r=await api.controlAction<{online:boolean}>(await user.getIdToken(),'display-monitor/'+encodeURIComponent(id)+'/refresh','POST');setNotice(r.online?'Refresh requested. Wait for visitor delivery receipts.':'Visitor offline. Pending messages remain in the normal delivery queue.');}
  catch(e){setNotice(e instanceof Error?e.message:'Refresh failed.');}
  finally{busyRef.current=false;setBusy(false);}
 }
 const record=snapshot?.items.find(r=>r.source+':'+r.id===focus)||snapshot?.items[0];
 return <section className="vc-panel space-y-4">
   <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="flex items-center gap-2 font-semibold"><Eye size={19} className="text-cyan-300"/>Live Display Monitor</h3><p className="mt-1 text-xs text-slate-400">App notifications only. Displayed means the browser reported visibility, not that the person read it. No screen recording.</p></div><button type="button" disabled={!id||busy} onClick={()=>void refresh()} className="rounded-lg border border-cyan-400/30 px-3 py-2 text-xs text-cyan-200 disabled:opacity-50"><RefreshCw size={14} className="inline mr-1"/>Request delivery refresh</button></div>
   <div className="grid gap-2 sm:grid-cols-2">
     <label className="text-xs text-slate-400">Search visitor<input className="mt-1 block w-full rounded-lg border border-slate-700 bg-[#0d1715] p-2 text-sm text-white" placeholder="Name or visitor ID" value={search} onChange={e=>{setSearch(e.target.value);setSelected('');}}/></label>
     <label className="text-xs text-slate-400">Select visitor<select className="mt-1 block w-full rounded-lg border border-slate-700 bg-[#0d1715] p-2 text-sm text-white" value={id} onChange={e=>setSelected(e.target.value)}><option value="">Choose a visitor</option>{filtered.map(v=><option key={v.visitorId} value={v.visitorId}>{v.displayHandle} · {v.online?'Online':'Offline'}</option>)}</select></label>
   </div>
   {error&&<p className="text-sm text-red-300" role="alert">{error}</p>}{notice&&<p className="text-sm text-cyan-200" role="status">{notice}</p>}
   {!snapshot&&!error&&<p className="text-xs text-slate-400">{id?'Loading delivery status…':'No visitors found.'}</p>}
   {snapshot&&snapshot.visitorId===id&&<>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">{[['Visitor',snapshot.handle],['Status',snapshot.online?'Online':'Offline'],['Current page',snapshot.view],['Device',snapshot.device]].map(([key,value])=><div key={key} className="rounded-lg border border-[#34433f] p-3"><p className="text-xs text-slate-400">{key}</p><p className="mt-1 text-sm font-semibold break-words">{value}</p></div>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-400">Preview reconstructed from the notification sent to this visitor.</p><div className="flex gap-2">{(['mobile','desktop'] as const).map(d=><button key={d} className={'rounded-md border px-3 py-1 text-xs capitalize '+(device===d?'border-cyan-300 text-cyan-200':'border-slate-600 text-slate-400')} onClick={()=>setDevice(d)}>{d}</button>)}</div></div>
    {record?<DeliveryPreview record={record} device={device}/>:<p className="rounded-lg border border-slate-700 p-4 text-sm text-slate-400">No display events recorded yet.</p>}
    <h4 className="font-semibold text-sm">Delivery history</h4>
    <div className="max-h-[460px] overflow-y-auto space-y-2">{snapshot.items.map(r=>{
     const k=r.source+':'+r.id,status=statusOf(r),isDisplayed=status==='Displayed';
     return <button type="button" key={k} onClick={()=>setFocus(k)} className={'w-full rounded-lg border text-left p-3 '+(record?.id===r.id?'border-cyan-400/70':'border-slate-700')}>
       <div className="flex flex-wrap justify-between items-start gap-2"><div className="min-w-0"><p className="font-medium text-sm break-words">{r.title}</p><p className="text-xs text-slate-400">{labels[r.kind]||r.kind} · {r.source==='support'?'Support inbox':r.placement==='popup'?'Popup':r.source}</p></div><span className={'inline-flex items-center gap-1 rounded border px-2 py-1 text-xs '+(isDisplayed?'border-emerald-500/50 text-emerald-200':status==='Dismissed'?'border-slate-500 text-slate-300':'border-amber-500/40 text-amber-200')}>{isDisplayed?<CheckCircle2 size={13}/>:status==='Pending'?<Clock size={13}/>:<AlertCircle size={13}/>} {status}</span></div>
       <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 text-[11px] text-slate-400">{[['Sent',r.sentAt],['Delivered',r.deliveredAt],['Displayed',r.displayedAt],['Dismissed',r.dismissedAt]].map(([l,t])=><span key={String(l)}>{l}: {time(t as number|undefined)}</span>)}</div>
       {r.lastDisplayedAt&&<p className="text-[11px] text-slate-400 mt-1">Last visibility report: {time(r.lastDisplayedAt)}</p>}
     </button>;
    })}</div>
    <p className="text-xs text-slate-400">Refreshes every 5 seconds. Recent receipts are held in memory for up to {snapshot.retentionHours} hours after the last receipt; restarting the host clears them. Unconfirmed means no receipt has arrived yet; it is not proof of failure. Refresh never reopens dismissed alerts.</p>
   </>}
 </section>;
}
