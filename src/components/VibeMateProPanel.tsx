import {useEffect,useRef,useState} from 'react';
import {Send,LogOut,Loader2} from 'lucide-react';
import type {ProSnapshot} from '../../shared/vibemate-pro';
import {VibePlayPanel} from './VibePlayPanel';
export function VibeMateProPanel({state,connected,onSend,onEnd}:{state:ProSnapshot;connected:boolean;onSend:(text:string)=>boolean;onEnd:()=>void}){
 const [input,setInput]=useState(''),[error,setError]=useState(''),[sending,setSending]=useState(false),[introduced,setIntroduced]=useState(false);
 const last=useRef<HTMLDivElement>(null),timeout=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{last.current?.scrollIntoView({block:'nearest'});},[state.messages.length,state.busy]);
 useEffect(()=>{setSending(false);if(timeout.current)clearTimeout(timeout.current);},[state]);
 useEffect(()=>()=>{if(timeout.current)clearTimeout(timeout.current);},[]);
 function send(e:React.FormEvent){e.preventDefault();const value=input.trim();if(!value||state.busy||sending)return;setError('');if(onSend(value)){setInput('');setSending(true);timeout.current=setTimeout(()=>setSending(false),3000);}else setError('Connection interrupted. Try again.');}
 return <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
  <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-sm overflow-hidden">
   <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] p-4 sm:p-5">
    <div className="flex min-w-0 items-center gap-3"><img src="/assets/brand/vibemate-pro-logo.webp" alt="VibeMatch BD" width={50} height={50} className="size-12 shrink-0 rounded-2xl bg-black object-contain"/><div><h1 className="text-lg font-bold text-[var(--color-ink)]">VibeMate Pro™</h1><p className="text-xs text-[var(--color-ink-secondary)]">{state.persona==='neutral'?'Neutral':state.persona==='male'?'Male':'Female'}</p></div></div>
    <button type="button" onClick={onEnd} className="flex items-center gap-2 rounded-lg border border-[var(--color-line-strong)] px-3 py-2 text-sm font-semibold text-[var(--color-ink)]"><LogOut size={16}/> End chat</button>
   </header>
   <div className="border-b border-[var(--color-line)] bg-[var(--color-surface-muted)] px-4 py-2 text-xs text-[var(--color-ink-secondary)]">AI Experience · Beta Testing by Team VibeX52 {state.modelState==='offline'?'Local model offline · basic chat and games available.':''}</div>
   {!introduced ? <section aria-label="Meet VibeMate Pro" className="flex min-h-[330px] flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <img src="/assets/brand/vibemate-pro-logo.webp" alt="VibeMatch BD" width={144} height={144} className="size-36 rounded-3xl bg-black object-contain shadow-md"/>
      <h2 className="font-display text-2xl font-bold text-[var(--color-ink)] sm:text-3xl">Meet VibeMate Pro™</h2>
      <p className="max-w-md text-sm text-[var(--color-ink-secondary)]">Experience next-level AI testing by Team VibeX 52.</p>
      <p className="text-xs text-[var(--color-ink-muted)]">Chat and play while we keep looking for a human match.</p>
      <button type="button" disabled={!connected} onClick={()=>setIntroduced(true)} className="mt-2 rounded-xl bg-[var(--color-brand)] px-6 py-3 text-sm font-semibold text-white disabled:opacity-50">Start Chat</button>
    </section> : <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
    <section className="min-w-0 md:border-r border-[var(--color-line)]">
     <div role="log" aria-label="VibeMate Pro chat" className="flex h-[390px] max-h-[55dvh] min-h-[220px] flex-col gap-3 overflow-y-auto px-4 py-5">
      {state.messages.map(m=><div key={m.id} className={'max-w-[85%] break-words whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm '+(m.role==='user'?'self-end bg-[var(--color-brand-soft)] text-[var(--color-ink)]':'self-start bg-[var(--color-surface-muted)] text-[var(--color-ink)]')}><p className="mb-1 text-[10px] font-semibold text-[var(--color-ink-secondary)]">{m.role==='user'?'You':'VibeMate Pro'}</p>{m.content}</div>)}
      {(state.busy||sending)&&<p className="inline-flex items-center gap-2 text-xs text-[var(--color-ink-secondary)]"><Loader2 className="animate-spin" size={13}/> VibeMate Pro is replying…</p>}<div ref={last}/>
     </div>
     {(state.error||error)&&<p role="alert" className="px-4 pb-2 text-xs text-[var(--color-warn)]">{state.error||error}</p>}
     <form onSubmit={send} className="flex gap-2 border-t border-[var(--color-line)] p-3"><input aria-label="Message VibeMate Pro" autoComplete="off" value={input} onChange={e=>setInput(e.target.value)} maxLength={500} placeholder="Say something in Bangla or English…" className="min-w-0 flex-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-sm text-[var(--color-ink)]"/><button aria-label="Send message" disabled={!connected||!input.trim()||state.busy||sending} className="rounded-xl bg-[var(--color-brand)] px-3 py-2 text-white disabled:opacity-40"><Send size={18}/></button></form>
    </section>
    <aside className="min-w-0 p-4"><VibePlayPanel proSessionId={state.sessionId}/><p className="mt-3 text-xs text-[var(--color-ink-secondary)]">Ask Pro to play Tic Tac Toe, Rock Paper Scissors or Ludo.</p></aside>
   </div>}
  </div>
 </main>;
}
