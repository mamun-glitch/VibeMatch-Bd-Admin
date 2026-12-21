import { CheckCircle2, Clock3 } from 'lucide-react';
import type { DurationRewardProgress } from '../../shared/types';

function formatTime(seconds:number){
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}

function TimeProgress({label,seconds,target}:{label:string;seconds:number;target:number}){
  return <div className="space-y-1.5">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <span className="text-[var(--color-ink-secondary)]">{label}</span>
      <span className="font-mono font-semibold tabular-nums text-emerald-300">{formatTime(seconds)} / {formatTime(target)}</span>
    </div>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={seconds} className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
      <div className="h-full rounded-full bg-emerald-400 transition-[width]" style={{width:Math.min(100,seconds/target*100)+'%'}}/>
    </div>
  </div>;
}

export function LiveRewardProgress({progress,score}:{progress:DurationRewardProgress;score:number}){
  const {targetSeconds,textSeconds,callSeconds,status,awardedPoints}=progress;
  const nextPoints=Math.max(0,Math.min(10,100-score));
  return <div className="space-y-2.5 rounded-xl border border-emerald-800/60 bg-[var(--color-brand-soft)]/50 px-3 py-2.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
        {status==='earned'?<CheckCircle2 className="h-4 w-4"/>:<Clock3 className="h-4 w-4"/>}
        Live Reward Progress
      </div>
      {status==='tracking'&&<span className="rounded-md bg-[var(--color-brand-soft)] px-2 py-1 font-semibold text-emerald-300">{nextPoints===0?'Score at maximum':'Next reward: +'+nextPoints+' points'}</span>}
      {status==='earned'&&<span className="rounded-md bg-[var(--color-brand-soft)] px-2 py-1 font-semibold text-emerald-300">+{awardedPoints} points awarded</span>}
    </div>
    {status==='earned'?<p className="text-[var(--color-ink-secondary)]">{awardedPoints===0?'10-minute reward completed at the 100-point score cap.':'10-minute reward completed. Your trust score has been updated.'} This reward cannot be earned again in the same {textSeconds!==null?'match':'call'}.</p>:
     status==='unavailable'?<p className="text-[var(--color-warn)]">Duration threshold reached, but no reward was granted. Check your eligibility or contact admin.</p>:
     status==='idle'?<p className="text-[var(--color-ink-secondary)]">10 minutes of connected call time can earn trust points with friends. Friend text chats are not timed.</p>:<>
       {textSeconds!==null&&<TimeProgress label="Active text conversation" seconds={textSeconds} target={targetSeconds}/>}
       {callSeconds!==null&&<TimeProgress label="Connected call time" seconds={callSeconds} target={targetSeconds}/>}
       <p className="text-[var(--color-ink-secondary)]">{textSeconds!==null?'Reply to each other regularly; long idle gaps do not count.':'Both members must stay connected.'}{callSeconds!==null&&textSeconds!==null?' Reach 10 minutes in either bar for one reward.':''} Progress updates from the server.</p>
     </>}
  </div>;
}
