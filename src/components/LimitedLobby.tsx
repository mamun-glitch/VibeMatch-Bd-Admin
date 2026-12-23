import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,LockKeyhole,MessageCircle,ShieldCheck} from 'lucide-react';
import {LOBBY_PHRASES,type LobbyMessage,type LobbyPhraseId} from '../../shared/limited-lobby';
import {api,ApiError} from '../lib/api';

export function LimitedLobby({onBack,acceptedEntry=false}:{onBack:()=>void;acceptedEntry?:boolean}){
  const [messages,setMessages]=useState<LobbyMessage[]>([]);
  const [accepted,setAccepted]=useState(acceptedEntry);
  const [language,setLanguage]=useState<'en'|'bn'>('en');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [error,setError]=useState('');
  const [cooldown,setCooldown]=useState(0);
  const alive=useRef(true);
  const sending=useRef(false);
  const halt=useRef(false);
  const controller=useRef<AbortController|null>(null);
  const scrollRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const abort=new AbortController();controller.current=abort;alive.current=true;halt.current=false;
    let reading=false;
    const refresh=async()=>{
      if(reading||sending.current||halt.current)return;
      reading=true;
      try{
        const result=await api.getLimitedLobby(abort.signal);
        if(!abort.signal.aborted&&!sending.current){setMessages(result.messages);setStatus('ready');}
      }catch(e){
        if(!abort.signal.aborted){
          if(e instanceof ApiError&&[401,403,410].includes(e.status)){halt.current=true;setMessages([]);setStatus('unavailable');}
          else setStatus('unavailable');
        }
      }finally{reading=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),3000);
    return()=>{alive.current=false;abort.abort();window.clearInterval(timer);};
  },[]);
  useEffect(()=>{const t=window.setInterval(()=>setCooldown(Math.max(0,Math.ceil((until.current-Date.now())/1000))),500);return()=>window.clearInterval(t);},[]);
  const until=useRef(0);
  useEffect(()=>{const el=scrollRef.current;if(el)el.scrollTop=el.scrollHeight;},[messages]);
  async function send(phraseId:LobbyPhraseId){
    if(!accepted||sending.current||status!=='ready'||Date.now()<until.current)return;
    sending.current=true;setBusy(true);setError('');
    try{
      const result=await api.sendLobbyPhrase(phraseId,controller.current?.signal);
      if(alive.current){setMessages(result.messages);until.current=Date.now()+8000;setCooldown(8);}
    }catch(e){
      if(alive.current){
        setError(e instanceof Error?e.message:'Could not send the message.');
        if(e instanceof ApiError&&[401,403,410].includes(e.status)){halt.current=true;setMessages([]);setStatus('unavailable');}
        if(e instanceof ApiError&&e.status===429){until.current=Date.now()+Math.max(8000,e.retryAfterMs||0);setCooldown(Math.ceil((until.current-Date.now())/1000));}
      }
    }finally{sending.current=false;if(alive.current)setBusy(false);}
  }
  const label=(id:LobbyPhraseId)=>{const phrase=LOBBY_PHRASES.find(p=>p.id===id);return phrase?(language==='bn'?phrase.bn:phrase.text):'';};
  return <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-[var(--color-ink-secondary)]"><ArrowLeft className="h-4 w-4"/> Verification status</button>
      <div className="flex items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-brand)]"><ShieldCheck className="h-4 w-4"/> Limited Access</div>
    </div>
    <div className="mb-5">
      <h1 className="font-display text-2xl font-bold text-[var(--color-ink)] sm:text-3xl">Community lobby</h1>
      <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">Join the public conversation using prepared messages while your verification is pending. No additional personal details are shared here.</p>
    </div>
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <section className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--color-line)] p-4">
          <div className="flex items-center gap-2 font-semibold"><MessageCircle className="h-5 w-5 text-[var(--color-brand)]"/> Public group chat</div>
          <select aria-label="Message language" value={language} onChange={e=>setLanguage(e.target.value as 'en'|'bn')} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-2 py-1.5 text-sm"><option value="en">English</option><option value="bn">বাংলা</option></select>
        </header>
        <div ref={scrollRef} role="log" aria-label="Lobby messages" className="h-72 space-y-3 overflow-y-auto bg-[var(--color-canvas)] p-4 sm:h-80">
          {status==='loading'?<p className="py-10 text-center text-sm text-[var(--color-ink-secondary)]">Connecting to the lobby…</p>:status==='unavailable'?<p className="py-10 text-center text-sm text-[var(--color-ink-secondary)]">Limited Access is temporarily unavailable. Return to verification or try again shortly.</p>:messages.length===0?<div className="flex h-full flex-col items-center justify-center gap-2 text-center text-[var(--color-ink-secondary)]"><MessageCircle className="h-9 w-9 opacity-40"/><p className="text-sm">No messages yet. Say hello to start the conversation.</p></div>:messages.map(m=><div key={m.id} className={'flex '+(m.mine?'justify-end':'justify-start')}><div className={'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm '+(m.mine?'bg-[var(--color-brand-soft)]':'border border-[var(--color-line)] bg-[var(--color-surface)]')}><p className="mb-1 text-[10px] font-medium text-[var(--color-ink-muted)]">{m.mine?'You':'Guest'}</p>{label(m.phraseId)}</div></div>)}
        </div>
        <div className="border-t border-[var(--color-line)] p-4">
          {!acceptedEntry&&<label className="mb-3 flex items-start gap-2 text-xs text-[var(--color-ink-secondary)]"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} className="mt-0.5 accent-[var(--color-brand)]"/> I understand that these messages are visible to the lobby and to authorized administrators.</label>}
          <p className="mb-2 text-xs font-medium">{cooldown>0?'Next message in '+cooldown+'s':'Choose a message'}</p>
          <div className="flex flex-wrap gap-2">
            {LOBBY_PHRASES.map(p=><button type="button" key={p.id} onClick={()=>void send(p.id)} disabled={!accepted||busy||cooldown>0||status!=='ready'} className="rounded-full border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-left text-xs font-medium hover:border-[var(--color-brand)] disabled:opacity-50">{language==='bn'?p.bn:p.text}</button>)}
          </div>
          {error&&<p role="alert" className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}
        </div>
      </section>
      <aside className="space-y-4">
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
          <h2 className="flex items-center gap-2 font-semibold"><LockKeyhole className="h-4 w-4 text-[var(--color-brand)]"/> Verified features</h2>
          <ul className="mt-4 space-y-3 text-sm text-[var(--color-ink-secondary)]">{['Private stranger matching','Friend requests and private messages','Voice calls','Video calls'].map(item=><li key={item} className="flex items-center gap-2"><LockKeyhole className="h-3.5 w-3.5 shrink-0"/>{item}</li>)}</ul>
          <p className="mt-4 text-xs leading-relaxed text-[var(--color-ink-secondary)]">Adult eligibility and safety approval are required. Call availability also depends on the platform’s existing trust and call rules.</p>
          <button onClick={onBack} className="mt-4 w-full rounded-lg bg-[var(--color-brand)] px-3 py-2.5 text-sm font-semibold text-white">Check verification</button>
        </section>
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
          <p className="mb-2 font-semibold text-[var(--color-ink)]">How this lobby works</p>
          <p>Only prepared messages are allowed. Visitors cannot send links, photos, custom text or direct messages. Messages disappear after five minutes. No identity or profile is shown to other guests.</p>
        </section>
      </aside>
    </div>
  </main>;
}
