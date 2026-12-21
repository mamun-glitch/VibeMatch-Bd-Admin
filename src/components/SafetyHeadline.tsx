import { useState } from 'react';
import { Pause, Play, ShieldAlert } from 'lucide-react';

const warning="You are chatting with a stranger. Do not trust anyone easily. Never share personal details, phone numbers, passwords or financial information. Do not arrange in-person meetings through this platform. VibeMatch BD cannot guarantee anyone’s identity or safety. Report or block suspicious behaviour.";

export function SafetyHeadline(){
  const [paused,setPaused]=useState(false);
  return <aside aria-label="Safety reminder" className="vibe-safety-headline sticky top-[72px] z-30 flex items-center gap-3 border-b border-amber-500/25 bg-[#292013] px-4 py-2 text-amber-100">
    <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true"/>
    <span className="sr-only">{warning}</span>
    <div className={'vibe-safety-viewport min-w-0 flex-1'+(paused?' vibe-safety-paused':'')} aria-hidden="true">
      <div className="vibe-safety-track text-xs font-medium sm:text-sm">
        <span className="vibe-safety-copy">{warning}</span><span className="vibe-safety-copy">{warning}</span>
      </div>
    </div>
    <button type="button" onClick={()=>setPaused(v=>!v)} className="vibe-safety-toggle shrink-0 rounded border border-amber-400/30 px-2 py-1" aria-label={paused?'Resume safety headline':'Pause safety headline'} title={paused?'Resume':'Pause'}>{paused?<Play className="h-3.5 w-3.5"/>:<Pause className="h-3.5 w-3.5"/>}</button>
  </aside>;
}
