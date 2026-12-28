import {AdminAccessManagement} from './AdminAccessManagement';
import {BadgeManagement} from './BadgeManagement';
import {useState} from 'react';
import type {User} from 'firebase/auth';
import {Activity,Users,ShieldCheck,MessageSquare,Phone,Award,Flag,Megaphone,Bell,Settings,Server,FileText,ClipboardList,Lock,Power,Clock,Search,RotateCcw,Gamepad2,Monitor} from 'lucide-react';
import type {AdminDashboardData,PlatformConfig} from '../../shared/types';
import {platformClosed,reportPriority} from '../../shared/control';
import {api} from '../lib/api';
const stamp=(ms:number)=>new Date(ms).toLocaleString();
const btn='rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold hover:border-cyan-500/50 disabled:opacity-50';
const field='w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2.5 text-sm';
const tiles=[
 ['visitors','User management','Search, rename, restrict',Users],
 ['verifications','Verification','Review and accept eligible',ShieldCheck],
 ['live','Live chat','Session status and safety actions',MessageSquare],
 ['calls','Call management','Applications and approvals',Phone],
 ['badges','Badge management','Assign, expire, revoke',Award],
 ['reports','Reports','Priority queue and resolution',Flag],
 ['advertisements','Advertisement','Publish, schedule, analytics',Megaphone],
 ['announcements','Announcements','Send, schedule, remove',Bell],
 ['rules','Rules & settings','Edit moderation and policy',Settings],
 ['usage','Server management','TURN usage and safety budget',Server],
 ['audit','Admin logs','Search and export activity',ClipboardList],
 ['restrictions','Restrictions','Ban, unban and warnings',Lock],
 ['inbox','Admin messages','Private support and warnings',MessageSquare],
 ['safety','Trust & appeals','Review points and appeals',ShieldCheck],
 ['spectators','Live visitors','Presence and activity',Activity],
 ['games','Game & Watch Management','Control VibePlay and VibeWatch',Gamepad2],
 ['display_monitor','Live Display Monitor','Notification delivery and preview',Monitor],
] as const;
export function VibeControl({data,selected,onSelect,onConfig,user,refresh}:{data:AdminDashboardData;selected:string|null;onSelect:(section:string)=>void;onConfig:(p:Partial<PlatformConfig>)=>Promise<void>;user:User;refresh:()=>void}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const c=data.config,h=data.control?.health,m=data.metrics;
 const closed=platformClosed(c);
 const toggles:[string,keyof PlatformConfig,boolean][]=[
 ['Pause matching','matchingPaused',!!c.matchingPaused],['Disable new entry','newEntryDisabled',!!c.newEntryDisabled],['Disable text chat','textChatDisabled',!!c.textChatDisabled],['Disable audio calls','voiceCallsEnabled',!c.voiceCallsEnabled],['Disable video calls','videoCallsEnabled',!c.videoCallsEnabled],['Maintenance mode','maintenanceMode',c.maintenanceMode],['Public shutdown','publicShutdown',!!c.publicShutdown]];
 async function change(key:keyof PlatformConfig,active:boolean,label:string){
   if(busy||!window.confirm('Confirm '+(key==='vibeMateProEnabled'?(active?'turn off: ':'turn on: '):(active?'release: ':'activate: '))+label+'?'))return;
   setBusy(true);try{await onConfig({[key]:key==='voiceCallsEnabled'||key==='videoCallsEnabled'?active:!active});}finally{setBusy(false);}
 }
 async function bulk(){if(busy||!window.confirm('Approve all currently eligible requests with valid independent adult/liveness assurance? Other pending requests stay pending.'))return;setBusy(true);setNotice('');try{const r=await api.controlAction<{approved:number}>(await user.getIdToken(),'verifications/eligible','POST');setNotice(r.approved+' eligible requests approved.');refresh();}catch(e){setNotice(e instanceof Error?e.message:'Unable to approve.');}finally{setBusy(false);}}
 async function restartService(){
   if(busy||window.prompt('Active chats and calls will end. Saved accounts and settings stay unchanged. Type RESTART to continue.')!=='RESTART')return;
   setBusy(true);setNotice('Requesting server restart…');
   try{
     const {bootId}=await api.controlAction<{bootId:string}>(await user.getIdToken(),'system/restart','POST',{confirm:'RESTART'});
     setNotice('Restart accepted. Waiting for the new server…');
     for(let i=0;i<45;i++){
       await new Promise(r=>setTimeout(r,1000));
       try{
         const response=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(2000)});
         const health=await response.json();
         if(response.ok&&health.bootId&&health.bootId!==bootId){setNotice('Server restarted successfully.');refresh();return;}
       }catch{}
     }
     setNotice('Restart was requested, but the new server could not be confirmed. Check your terminal.');
   }catch(e){setNotice(e instanceof Error?e.message:'Restart request failed.');}
   finally{setBusy(false);}
 }
 async function reopenRemoved(){
   if(busy||window.prompt('Allow eligible removed visitors to register again? They must submit a new selfie and pass verification. Deleted data cannot be restored; accounts with retained safety flags stay blocked. Type REOPEN REMOVED to continue.')!=='REOPEN REMOVED')return;
   setBusy(true);setNotice('');
   try{
     const r=await api.controlAction<{authorized:number;skipped:number;alreadyAllowed:number}>(await user.getIdToken(),'system/recover-removed','POST',{confirm:'REOPEN REMOVED'});
     setNotice(r.authorized+' removed sessions authorized; '+r.alreadyAllowed+' already authorized; '+r.skipped+' safety-blocked. Visitors can refresh and verify again.');
     refresh();
   }catch(e){setNotice(e instanceof Error?e.message:'Recovery request failed.');}
   finally{setBusy(false);}
 }
 const hours=h?Math.floor(h.uptimeSeconds/3600):0,minutes=h?Math.floor((h.uptimeSeconds%3600)/60):0;
 return <div className="space-y-5">
   <section className="vc-hero">
      <div className="min-w-0">
        <p className="vc-eyebrow">VIBEMATCH BD · OPERATIONS</p>
        <h2 className="vc-heading">Vibe Control Panel</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><span className={'vc-status '+(closed?'vc-alert':'')}>{closed?'Public platform paused':'Server connected'}</span>{data.control?.adminRole&&<span className="vc-status">{data.control.adminRole==='owner'?'Owner':'Admin'}</span>}<span className="text-slate-400">Last sync {stamp(Date.parse(data.generatedAt))}</span></div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[['Online visitors',m.onlineVisitors],['Active sessions',m.activeRooms],['Pending verification',data.verificationRequests.filter(r=>r.status==='pending').length],['Verified visitors',m.verifiedVisitors],['Waiting to match',m.queuedTotal],['Open reports',m.openReports]].map(([label,value])=><div className="vc-metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
      </div>
      <div className="vc-health">
        <div className="vc-ring" style={{'--cpu':(h?.cpuPercent??0)+'%'} as React.CSSProperties}><div className="vc-ring-inner"><Activity className="h-6 w-6 text-cyan-300"/><strong>{h?.cpuPercent==null?'—':h.cpuPercent+'%'}</strong><span>Host CPU</span></div></div>
        <div className="grid grid-cols-2 gap-2 text-xs w-full"><div className="vc-stat"><span>Host memory</span><strong>{h?h.memoryPercent+'%':'—'}</strong></div><div className="vc-stat"><span>Disk used</span><strong>{h?.diskPercent==null?'—':h.diskPercent+'%'}</strong></div><div className="vc-stat"><span>Service uptime</span><strong>{h?hours+'h '+minutes+'m':'—'}</strong></div><div className="vc-stat"><span>Node memory</span><strong>{h?h.rssMB+' MB':'—'}</strong></div></div>
      </div>
   </section>
   <section className="vc-panel">
     <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-bold text-[#e8b593]"><Power className="h-4 w-4"/> Emergency master controls</h3><span className="text-xs text-slate-400">Server-enforced</span></div>
     <div className="grid gap-2 grid-cols-2 md:grid-cols-4">
      {toggles.map(([label,key,active])=><button type="button" disabled={busy} key={key} onClick={()=>void change(key,active,label)} className={'vc-switch '+(active?'vc-switch-on':'')}><span>{label}</span><span className="vc-pill">{active?'Active':'Off'}</span></button>)}
      <button className="vc-switch" onClick={()=>onSelect('announcements')}><span>Emergency announcement</span><Bell className="h-4 w-4 text-[#d9ac8b]"/></button>
     </div>
     {c.maintenanceWindow&&<p className="mt-3 text-xs text-slate-300">Scheduled maintenance: {stamp(c.maintenanceWindow.startsAt)} to {stamp(c.maintenanceWindow.endsAt)}</p>}
   </section>
   <section className="vc-panel space-y-3">
     <div className="flex flex-wrap justify-between gap-3 items-center"><div><h3 className="text-sm font-semibold">VibeMate Pro · AI Companion</h3><p className="mt-1 text-xs text-slate-400">Offer an AI companion after 5 seconds without a human match. Human matching stays active.</p></div><span className="vc-status">{c.vibeMateProEnabled?'Enabled':'Disabled'}</span></div>
     <div className="grid grid-cols-2 md:grid-cols-3 gap-2"><div className="vc-stat"><span>Companion sessions</span><strong>{data.vibeMatePro?.activeSessions??0}</strong></div><div className="vc-stat"><span>Local model</span><strong>{data.vibeMatePro?.modelState??'unknown'}</strong></div><div className="vc-stat"><span>Model name</span><strong>{data.vibeMatePro?.model??'gemma3:4b'}</strong></div></div>
     <p className="text-xs text-slate-400">Quick everyday chat and games work without model inference. Complex replies use local AI only. AI sessions do not affect trust points or call eligibility.</p>
   </section>
   <section className="vc-panel space-y-3">
     <h3 className="flex items-center gap-2 text-sm font-semibold"><Server className="h-4 w-4 text-cyan-300"/> Server recovery</h3>
     <div className="grid gap-3 md:grid-cols-2">
       <div className="rounded-lg border border-[var(--color-line)] p-3 space-y-2"><strong className="text-sm">Restart server</strong><p className="text-xs text-slate-400">Restart the service and disconnect active sessions. Saved accounts and settings are retained.</p><button className={btn} disabled={busy||!data.control?.restartAvailable} onClick={()=>void restartService()}><RotateCcw className="inline mr-1 h-3.5 w-3.5"/> Restart server</button>{!data.control?.restartAvailable&&<p className="text-xs text-slate-400">Run via npm run dev or npm start to enable.</p>}</div>
       <div className="rounded-lg border border-[var(--color-line)] p-3 space-y-2"><strong className="text-sm">Reopen removed visitors</strong><p className="text-xs text-slate-400">Allow eligible deleted sessions to create a fresh unverified account. Safety-blocked sessions stay blocked.</p><button className={btn} disabled={busy} onClick={()=>void reopenRemoved()}>Allow re-registration</button></div>
     </div>
     {notice&&<p role="status" className="text-sm text-cyan-200">{notice}</p>}
   </section>
   {data.control?.adminRole==='owner'&&<AdminAccessManagement user={user}/>}
   <section className="vc-panel"><div className="mb-3 flex flex-wrap justify-between items-center gap-3"><h3 className="font-semibold text-sm">Master access</h3><button className={btn} disabled={busy} onClick={()=>void bulk()}>Accept all eligible verifications</button></div>
     <div className="mb-3 grid grid-cols-2 md:grid-cols-4 gap-2"><button type="button" disabled={busy} aria-pressed={!!c.vibeMateProEnabled} aria-label="VibeMate Pro AI" className={'vc-switch '+(c.vibeMateProEnabled?'vc-switch-on':'')} onClick={()=>void change('vibeMateProEnabled',!!c.vibeMateProEnabled,'VibeMate Pro')}><span>VibeMate Pro</span><span className="vc-pill">{c.vibeMateProEnabled?'On':'Off'}</span></button></div><div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2">{tiles.map(([id,title,description,Icon])=><button key={id} type="button" className={'vc-tile '+(selected===id?'vc-tile-active':'')} onClick={()=>onSelect(id)}><Icon className="h-5 w-5 text-cyan-300"/><div><strong>{title}</strong><span>{description}</span></div></button>)}</div>
   </section>
   <section className="vc-panel"><h3 className="font-semibold text-sm mb-3">Priority report queue</h3>{!data.reports.some(r=>reportPriority(r)>0)?<p className="text-xs text-slate-400">No open reports.</p>:data.reports.filter(r=>reportPriority(r)>0).sort((a,b)=>reportPriority(b)-reportPriority(a)||a.createdAt.localeCompare(b.createdAt)).slice(0,5).map(r=><button key={r.id} onClick={()=>onSelect('reports')} className="flex w-full items-center gap-3 border-b border-[var(--color-line)] py-2 text-left last:border-0"><span className="text-[10px] rounded border border-[var(--color-line)] px-2 py-1 text-[#efb58c]">{['','Normal','Elevated','Urgent'][reportPriority(r)]}</span><span className="text-xs break-words">{r.reason}</span><span className="ml-auto text-xs text-slate-400">{stamp(Date.parse(r.createdAt))}</span></button>)}</section>
 </div>;
}
export function ControlExtras({section,data,user,refresh,onConfig}:{section:string;data:AdminDashboardData;user:User;refresh:()=>void;onConfig:(p:Partial<PlatformConfig>)=>Promise<void>}){
 const [query,setQuery]=useState('');
 const [message,setMessage]=useState(''),[emergency,setEmergency]=useState(false),[start,setStart]=useState(''),[end,setEnd]=useState(''),[maintenanceStart,setMaintenanceStart]=useState(''),[maintenanceEnd,setMaintenanceEnd]=useState(''),[policy,setPolicy]=useState(data.config.supplementalPolicy||''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [resetRemovedIds,setResetRemovedIds]=useState<Set<string>>(()=>new Set());
 const control=data.control;
 const announcements=(control?.announcements||[]).filter(a=>!resetRemovedIds.has(a.id));
 async function act(path:string,method:string,body?:unknown){if(busy)return;setBusy(true);setNotice('');try{await api.controlAction(await user.getIdToken(),path,method,body);setNotice('Saved.');refresh();}catch(e){setNotice(e instanceof Error?e.message:'Action failed.');}finally{setBusy(false);}}
 async function resetAnnouncements(){
   if(busy||!window.confirm('Permanently clear all public announcements, including emergency and scheduled messages? Private chats, admin messages, warnings, advertisements and visitor accounts will not be changed.'))return;
   setBusy(true);setNotice('');
   try{
     const result=await api.controlAction<{ok:boolean;removed:number}>(await user.getIdToken(),'announcements/reset','POST',{confirm:'RESET_ALL_MESSAGES'});
     setResetRemovedIds(prev=>new Set([...prev,...announcements.map(a=>a.id)]));
     setMessage('');setEmergency(false);setStart('');setEnd('');
     setNotice('All announcements cleared. '+result.removed+' message(s) removed.');refresh();
   }catch(e){setNotice(e instanceof Error?e.message:'Unable to reset announcements.');}finally{setBusy(false);}
 }
 const audit=(control?.audit||[]).filter(x=>Object.values(x).join(' ').toLowerCase().includes(query.toLowerCase()));
 function exportLogs(){const blob=new Blob([JSON.stringify(audit,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vibematch-admin-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="vc-panel space-y-4">
 {notice&&<p role="status" className="text-sm text-cyan-200">{notice}</p>}
 {section==='badges'&&<BadgeManagement data={data} user={user} refresh={refresh}/>}
 {section==='announcements'&&<><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Announcements</h3><button type="button" className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50" disabled={busy} onClick={()=>void resetAnnouncements()}>Reset All Messages</button></div><p className="text-xs text-slate-400">Announcements remain active until their end time, even after a server restart. Reset clears all public announcements, including scheduled messages.</p><textarea className={field} maxLength={500} rows={3} placeholder="Announcement for all visitors" value={message} onChange={e=>setMessage(e.target.value)}/>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={emergency} onChange={e=>setEmergency(e.target.checked)}/> Emergency announcement</label>
 <div className="grid sm:grid-cols-2 gap-3"><label className="text-xs">Starts (blank = now)<input className={field} type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label><label className="text-xs">Ends (blank = 24 hours later)<input className={field} type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>
 <button className={btn} disabled={busy||message.trim().length<2} onClick={()=>{const startsAt=start?Date.parse(start):Date.now();void act('announcements','POST',{text:message,emergency,startsAt,endsAt:end?Date.parse(end):startsAt+86400000});}}>Publish / schedule</button>
 {!announcements.length&&<p className="text-xs text-slate-400">No saved announcements.</p>}
 {announcements.map(a=><article className="border-t border-[var(--color-line)] pt-3" key={a.id}><p className="text-sm break-words">{a.emergency?'Emergency: ':''}{a.text}</p><p className="text-xs text-slate-400">{stamp(a.startsAt)} – {stamp(a.endsAt)}</p><button className={btn+' mt-2'} disabled={busy} onClick={()=>void act('announcements/'+a.id,'DELETE')}>Remove</button></article>)}
 <h3 className="font-semibold border-t border-[var(--color-line)] pt-4">Maintenance scheduler</h3><div className="grid sm:grid-cols-2 gap-3"><label className="text-xs">Start<input className={field} type="datetime-local" value={maintenanceStart} onChange={e=>setMaintenanceStart(e.target.value)}/></label><label className="text-xs">End<input className={field} type="datetime-local" value={maintenanceEnd} onChange={e=>setMaintenanceEnd(e.target.value)}/></label></div>
 <div className="flex gap-2"><button className={btn} disabled={!maintenanceStart||!maintenanceEnd||Date.parse(maintenanceEnd)<=Date.parse(maintenanceStart)} onClick={()=>void onConfig({maintenanceWindow:{startsAt:Date.parse(maintenanceStart),endsAt:Date.parse(maintenanceEnd)}})}>Schedule maintenance</button><button className={btn} onClick={()=>void onConfig({maintenanceWindow:null})}>Cancel schedule</button></div></>}
 {section==='audit'&&<><h3 className="font-semibold">Admin activity logs</h3><p className="text-xs text-slate-400">Recent authenticated admin mutations; no message bodies, selfies or credentials. Last 1,000 events.</p><div className="flex gap-2"><input className={field} placeholder="Search actor, action, status" value={query} onChange={e=>setQuery(e.target.value)}/><button className={btn} onClick={exportLogs}>Export JSON</button></div><div className="overflow-auto max-h-96"><table className="w-full text-left text-xs"><thead><tr><th>Time</th><th>Action</th><th>Status</th><th>Actor</th></tr></thead><tbody>{audit.map((a,i)=><tr className="border-t border-[var(--color-line)]" key={i}><td className="p-2 whitespace-nowrap">{stamp(a.at)}</td><td className="p-2 break-all">{a.method} {a.path}</td><td className="p-2">{a.status}</td><td className="p-2 break-all">{a.actor}</td></tr>)}</tbody></table></div></>}
 {section==='rules'&&<><h3 className="font-semibold">Supplemental community policy</h3><p className="text-xs text-slate-400">Publish additional guidance in the entry Terms &amp; Policy. Core age, privacy, safety and consent requirements cannot be overridden.</p><textarea className={field} rows={5} maxLength={4000} value={policy} onChange={e=>setPolicy(e.target.value)}/><button className={btn} onClick={()=>{if(confirm('Publish this supplemental policy?'))void onConfig({supplementalPolicy:policy});}}>Publish policy</button></>}
 </section>;
}
