import {useEffect,useState} from 'react';
import type {User} from 'firebase/auth';
import {ShieldCheck,UserRoundPlus,RefreshCw,Lock,Trash2} from 'lucide-react';
import type {AdminAccessState} from '../../shared/control';
import {api} from '../lib/api';

const button='inline-flex items-center gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold hover:border-cyan-500/50 disabled:opacity-40';
const validGmail=(v:string)=>/^[^\s@]+@(?:gmail\.com|googlemail\.com)$/i.test(v.trim());

export function AdminAccessManagement({user}:{user:User}){
  const [state,setState]=useState<AdminAccessState|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    setState(null);setPassword('');setError('');setMessage('');setBusy(true);
    void user.getIdToken().then(token=>api.controlAction<AdminAccessState>(token,'access','GET')).then(result=>{if(live)setState(result);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Could not load administrators.');}).finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[user.uid]);
  async function request(path:string,method:string,body?:unknown,success?:string){
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    if(method==='POST')setPassword('');
    try{
      const result=await api.controlAction<AdminAccessState>(await user.getIdToken(),path,method,body);
      setState(result);
      if(success)setMessage(success);
      if(path==='access'&&method==='POST')setEmail('');
    }catch(e){setError(e instanceof Error?e.message:'Administrator access update failed.');}
    finally{setBusy(false);}
  }
  const grant=()=>{
    const address=email.trim().toLowerCase();
    if(!validGmail(address)||busy||!state?.passwordConfigured||password.length<15)return;
    if(!window.confirm('Grant operational administrator access to '+address+'? They can manage users, verification, reports, settings and server controls, and may access private moderation information. Only grant access to someone you trust.'))return;
    void request('access','POST',{email:address,confirm:'GRANT',password},address+' can now sign in with Google.');
  };
  return <section className="vc-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-cyan-300"/> Admin access management</h3>
        <p className="mt-1 text-xs text-slate-400">Owner only · additional administrators sign in with their own Gmail.</p>
      </div>
      <button type="button" className={button} onClick={()=>void request('access','GET')} disabled={busy}><RefreshCw className="h-3.5 w-3.5"/> Refresh</button>
    </div>
    {state&&!state.passwordConfigured&&<div className="rounded-lg border border-amber-400/30 bg-amber-950/20 p-3 space-y-2"><p className="text-sm font-semibold text-amber-200">Owner Security Password is not configured</p><p className="text-xs text-slate-300">Set it in your server terminal, then click Refresh. Adding or removing admins is blocked until setup is complete.</p><code className="text-xs text-amber-200">npm.cmd run setup:admin-password</code></div>}
    {state?.passwordConfigured&&<label className="block text-xs font-medium">Owner Security Password <Lock className="inline h-3.5 w-3.5 text-cyan-300"/>
      <input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="off" placeholder="Enter your security password (required for each change)" maxLength={128} className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2.5 text-sm"/>
      <span className="mt-1 block text-xs text-slate-400">Enter this password before adding or removing an administrator. It is cleared after each request.</span>
    </label>}
    <form onSubmit={e=>{e.preventDefault();grant();}} className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-xs font-medium">New administrator Gmail
        <input type="email" required autoComplete="off" placeholder="name@gmail.com" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2.5 text-sm" maxLength={254}/>
      </label>
      <button type="submit" className={button} disabled={busy||!state?.passwordConfigured||password.length<15||!validGmail(email)}><UserRoundPlus className="h-4 w-4 text-cyan-300"/> Add admin</button>
    </form>
    {message&&<p role="status" className="text-sm text-cyan-200">{message}</p>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    {!state&&busy&&<p className="text-xs text-slate-400">Loading administrator accounts…</p>}
    {state&&<><div className="divide-y divide-[var(--color-line)] rounded-lg border border-[var(--color-line)]">
      {state.accounts.map(account=><div key={account.email} className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="min-w-0"><p className="break-all text-sm font-semibold">{account.email}</p><p className="mt-1 text-xs text-slate-400">{account.role==='owner'?'Owner · protected':account.source==='configured'?'Admin · configured in server environment':'Admin · granted '+new Date(account.grantedAt??0).toLocaleDateString()}</p></div>
        {account.source==='configured'?<span className="flex items-center gap-1 text-xs text-slate-400"><Lock className="h-3.5 w-3.5"/> Protected</span>:<button type="button" className={button+' text-red-300'} disabled={busy||!state.passwordConfigured||password.length<15} onClick={()=>{if(window.confirm('Revoke administrator access for '+account.email+'? Their next admin API request will be denied.'))void request('access/revoke','POST',{email:account.email,confirm:'REVOKE',password},'Access revoked for '+account.email+'.');}}><Trash2 className="h-3.5 w-3.5"/> Remove access</button>}
      </div>)}
    </div>
    <p className="text-xs text-slate-400">Managed administrators have the existing operational permissions but cannot grant or revoke admin access. Every access change requires the separate owner security password. Changes take effect without restarting the server.</p>
    {state.history.length>0&&<details className="rounded-lg border border-[var(--color-line)] p-3"><summary className="cursor-pointer text-xs font-semibold">Recent access changes ({state.history.length})</summary><div className="mt-3 max-h-56 overflow-y-auto space-y-2">{state.history.map((event,i)=><p key={event.at+'-'+i} className="break-words text-xs text-slate-300">{new Date(event.at).toLocaleString()} · {event.action==='grant'?'Granted':'Revoked'} · {event.email} · by {event.by}</p>)}</div></details>}
    </>}
  </section>;
}
