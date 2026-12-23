import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ReportRecord, ReportStatus } from '../../shared/types';
import { api } from '../lib/api';
import { ReportActionCard } from './ReportActionCard';

const closed=(r:ReportRecord)=>r.status==='resolved'||r.status==='dismissed';
const button='rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs font-semibold disabled:opacity-40';
export function ReportsWorkspace({user,refreshKey,onChanged,onMessage}:{user:User;refreshKey:string;onChanged:()=>void;onMessage:(id:string)=>void}){
  const [archived,setArchived]=useState(false);
  const [page,setPage]=useState(1);
  const [search,setSearch]=useState('');
  const [list,setList]=useState<ReportRecord[]>([]);
  const [total,setTotal]=useState(0);
  const [size,setSize]=useState(20);
  const [selected,setSelected]=useState<string[]>([]);
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const refresh=()=>{setRevision(n=>n+1);onChanged();};
  useEffect(()=>{
    let valid=true;
    const timer=setTimeout(async()=>{try{
      const token=await user.getIdToken();const result=await api.listReports(token,archived,page,search);
      if(!valid)return;
      setList(result.reports);setTotal(result.total);setSize(result.pageSize);
      setSelected(old=>old.filter(id=>result.reports.some(r=>r.id===id&&(archived||closed(r)))));
      if(page>Math.max(1,Math.ceil(result.total/result.pageSize)))setPage(Math.max(1,Math.ceil(result.total/result.pageSize)));
      setLoading(false);
    }catch(e){if(valid){setNotice(e instanceof Error?e.message:'Unable to load reports.');setLoading(false);}}},150);
    return()=>{valid=false;clearTimeout(timer);};
  },[user,archived,page,search,revision,refreshKey]);
  const available=list.filter(r=>archived||closed(r)).map(r=>r.id);
  const checked=available.length>0&&available.every(id=>selected.includes(id));
  function changeView(value:boolean){setArchived(value);setPage(1);setSelected([]);setList([]);setLoading(true);setNotice('');}
  async function archive(){
    if(!selected.length||busy||loading)return;
    const count=selected.length;
    if(!window.confirm((archived?'Restore ':'Archive ')+count+' selected case(s)? Case history will be retained.'))return;
    setBusy(true);setNotice('');
    try{await api.archiveReports(await user.getIdToken(),selected,!archived);setNotice(count+(archived?' restored.':' archived.'));setSelected([]);refresh();}
    catch(e){setNotice(e instanceof Error?e.message:'Unable to update archive.');}
    finally{setBusy(false);}
  }
  async function resetReports(){
    if(busy)return;
    if(!window.confirm('Permanently delete ALL reports, including open, resolved, dismissed and archived cases? This cannot be undone. Existing bans, warnings, trust changes and safety audit logs will remain.'))return;
    setBusy(true);setNotice('');
    try{
      const result=await api.resetReports(await user.getIdToken());
      setSelected([]);setList([]);setTotal(0);setSearch('');setPage(1);setArchived(false);setLoading(true);
      setNotice(result.removed+' report'+(result.removed===1?'':'s')+' permanently deleted.');
      refresh();
    }catch(e){setNotice(e instanceof Error?e.message:'Unable to reset reports.');}
    finally{setBusy(false);}
  }
  async function updateStatus(id:string,status:ReportStatus,note:string){
    try{await api.updateReport(await user.getIdToken(),id,status,note);setNotice('Report marked '+status+'.');refresh();}
    catch(e){setNotice(e instanceof Error?e.message:'Unable to update report.');}
  }
  return <div className="space-y-3">
    <div className="space-y-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2">{[false,true].map(a=><button key={String(a)} onClick={()=>changeView(a)} className={button+(archived===a?' bg-[var(--color-brand)] text-white':'')}>{a?'Archived cases':'Active reports'}</button>)}</div><div className="flex flex-wrap items-center gap-3"><span className="text-xs text-[var(--color-ink-muted)]">{total} cases</span><button type="button" disabled={busy} onClick={()=>void resetReports()} className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50">Reset All Reports</button></div></div>
      <input value={search} onChange={e=>{setSearch(e.target.value);setSelected([]);setPage(1);setLoading(true);}} maxLength={120} placeholder="Search visitor name, ID or report reason" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-sm"/>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={checked} disabled={!available.length||busy||loading} onChange={e=>setSelected(e.target.checked?available:[])}/> {archived?'Select all on page':'Select resolved/dismissed on page'}</label>
        <button disabled={busy||loading||!selected.length} onClick={()=>void archive()} className={button}>{archived?'Restore selected':'Archive selected'} ({selected.length})</button>
      </div><p className="text-xs text-[var(--color-ink-muted)]">Archive clears completed cases from the active list without deleting them. Open and reviewing cases cannot be archived. Reopen an archived case to review it again. Reset All Reports permanently deletes every case, including archived reports, without lifting restrictions.</p>
      {notice&&<p role="status" className="text-sm">{notice}</p>}
    </div>
    {loading?<p className="p-5 text-sm">Loading reports…</p>:!list.length?<p className="rounded-xl border border-[var(--color-line)] p-8 text-center text-sm text-[var(--color-ink-muted)]">No matching cases.</p>:list.map(r=><div key={r.id} className="space-y-1"><label className="flex items-center gap-2 px-2 text-xs text-[var(--color-ink-muted)]"><input type="checkbox" disabled={busy||(!archived&&!closed(r))} checked={selected.includes(r.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id))}/> {archived||closed(r)?'Select case':'Resolve or dismiss before archiving'}</label><ReportActionCard report={r} visitor={r.reportedAccount} reporter={r.reporterAccount} user={user} onChanged={refresh} onStatus={(s,n)=>void updateStatus(r.id,s,n)} onMessage={()=>onMessage(r.reportedId)}/></div>)}
    <div className="flex items-center justify-between gap-3"><button className={button} disabled={page<=1||loading} onClick={()=>{setPage(p=>p-1);setSelected([]);setLoading(true);}}>Previous</button><span className="text-xs">Page {page} of {Math.max(1,Math.ceil(total/size))}</span><button className={button} disabled={page*size>=total||loading} onClick={()=>{setPage(p=>p+1);setSelected([]);setLoading(true);}}>Next</button></div>
  </div>;
}
