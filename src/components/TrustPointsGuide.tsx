import { CircleHelp, Clock3, MessageCircle, ShieldCheck, ThumbsUp, Video, X } from 'lucide-react';
import { useId, useRef } from 'react';

export function TrustPointsGuide({score}:{score:number}){
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const safeScore=Math.max(0,Math.min(100,score));
  return <>
    <button type="button" onClick={()=>dialog.current?.showModal()}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-brand-soft)] px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50">
      <CircleHelp className="h-3.5 w-3.5" aria-hidden="true"/> How to Earn Points?
    </button>
    <dialog ref={dialog} aria-labelledby={titleId}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-emerald-800/70 bg-[var(--color-surface)] p-5 text-[var(--color-ink)] shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-emerald-800/50 bg-[var(--color-brand-soft)] p-2.5"><ShieldCheck className="h-6 w-6 text-emerald-300" aria-hidden="true"/></div>
          <div><h2 id={titleId} className="font-display text-lg font-bold">VibeMatch Trust Score</h2><p className="mt-0.5 text-xs text-[var(--color-ink-secondary)]">Build trust through respectful conversations.</p></div>
        </div>
        <button type="button" autoFocus aria-label="Close trust points guide" onClick={()=>dialog.current?.close()} className="rounded-lg p-2 text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]"><X className="h-5 w-5"/></button>
      </div>
      <div className="mt-5 rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-canvas)] p-4">
        <div className="flex items-baseline justify-between"><span className="text-xs text-[var(--color-ink-secondary)]">Your trust score</span><strong className="text-2xl font-bold tabular-nums text-emerald-300">{safeScore}<span className="text-sm font-medium text-[var(--color-ink-muted)]"> / 100</span></strong></div>
        <div role="progressbar" aria-label="Your trust score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={safeScore} className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--color-surface-muted)]"><div className="h-full rounded-full bg-emerald-400" style={{width:safeScore+'%'}}/></div>
        <p className="mt-2 text-xs text-[var(--color-ink-muted)]">New approved members start at 50. Maximum 100.</p>
      </div>
      <h3 className="mt-5 text-sm font-semibold">How to earn points</h3>
      <div className="mt-2 divide-y divide-[var(--color-line)]">
        <div className="flex items-start gap-3 py-3">
          <Clock3 className="mt-1 h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true"/>
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">10 minutes of active conversation</p><p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-secondary)]">Reply to each other in a stranger chat or stay connected together in a call. Long idle gaps do not count. One reward per stranger match, or per separate friend call. Friend text chats are not timed.</p></div>
          <span className="rounded-md bg-[var(--color-brand-soft)] px-2 py-1 text-sm font-bold text-emerald-300">+10</span>
        </div>
        <div className="flex items-start gap-3 py-3">
          <ThumbsUp className="mt-1 h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true"/>
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">Positive feedback</p><p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-secondary)]">Receive a Yes review from your conversation partner after an eligible chat or call. Giving your own review does not increase your own score.</p></div>
          <span className="rounded-md bg-[var(--color-brand-soft)] px-2 py-1 text-sm font-bold text-emerald-300">+3</span>
        </div>
      </div>
      <div className="mt-2 rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-canvas)] p-3">
        <div className="flex items-start gap-2.5">
          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true"/>
          <div><p className="text-sm font-semibold">Call applications · 40 exchanges</p><p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-secondary)]">One accepted message from each partner completes one exchange. Audio requires both scores to be at least 40 and admin approval.</p></div>
        </div>
        <div className="mt-3 flex items-start gap-2.5 border-t border-[var(--color-line)] pt-3">
          <Video className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true"/>
          <div className="flex-1"><p className="text-sm font-semibold">Video eligibility · 80/100</p><p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-secondary)]">Both scores must reach 80. Admin approval, verification and platform call safety settings still apply.</p></div>
          <span className="shrink-0 rounded-md bg-[var(--color-brand-soft)] px-2 py-1 text-xs font-semibold text-emerald-300">{safeScore>=80?'Score met':80-safeScore+' to go'}</span>
        </div>
      </div>
      <p className="mt-4 rounded-lg border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] p-3 text-xs leading-relaxed text-[#ffaaa5]">Verified complaints and rule violations may result in admin trust deductions or restrictions. Points are not a guarantee that a stranger is safe.</p>
      <button type="button" onClick={()=>dialog.current?.close()} className="mt-4 w-full rounded-lg bg-[var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--color-brand-hover)]">Got it</button>
    </dialog>
  </>;
}
