import { GENDER_OPTIONS, SELFIE_REJECTION_REASONS, genderLabel, type Gender, type SelfieRejectionReason } from '../../shared/types';
import { Camera, CheckCircle2, Clock3, Loader2, MessageSquare, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ManualVerificationRequest } from '../../shared/types';
import { api } from '../lib/api';
import { isValidDisplayName, normalizeDisplayName } from '../../shared/display-name';

export function VerificationReview({ requests, user, onReviewed, onMessage }: { requests: ManualVerificationRequest[]; user: User; onReviewed: () => void; onMessage:(id:string)=>void }) {
  const [selection, setSelected] = useState<ManualVerificationRequest | null>(null);
  // A live snapshot may change from pending to approved while inspection is open.
  const selected = selection && requests.find(r=>r.visitorId===selection.visitorId && r.requestId===selection.requestId && (r.status==='pending'||r.status==='approved')) || null;
  const selectedId=selected?.visitorId;
  const selectedRequestId=selected?.requestId;
  const canReview=selected?.status==='pending';
  const [photo, setPhoto] = useState<string | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [rejectionReason,setRejectionReason]=useState<SelfieRejectionReason>('Blurry Image');
  const [gender,setGender]=useState<Gender>('prefer_not_to_say');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = requests.filter(r => r.status === 'pending');
  const past = requests.filter(r => r.status !== 'pending');

  useEffect(() => {
    if (selection && !selected) {
      setSelected(null); setPhoto(null);
    }
  }, [selection, selected]);

  useEffect(() => {
    if (!selectedId || !selectedRequestId) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setPhoto(null);
    setLoadingPhoto(true);
    setAgeChecked(false);
    setReason('');
    setRejectionReason('Blurry Image');
    setDisplayName('');
    setGender(selection?.gender||'prefer_not_to_say');
    setError('');
    void (async () => {
      try {
        const token = await user.getIdToken();
        objectUrl = await api.fetchVisitorPhotoBlob(token, selectedId, selectedRequestId);
        if (cancelled) { if (objectUrl) URL.revokeObjectURL(objectUrl); return; }
        setPhoto(objectUrl);
        if (!objectUrl) setError('Selfie unavailable. Refresh the queue; do not approve without reviewing the current submission.');
      } catch { if (!cancelled) setError('Unable to load the private selfie.'); }
      finally { if (!cancelled) setLoadingPhoto(false); }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [selectedId, selectedRequestId, user]);

  const decide = async (action: 'approve' | 'reject') => {
    if (!selected || !canReview || busy || (action === 'approve' && (!photo || !ageChecked || (displayName.trim()&&!isValidDisplayName(displayName)))) || (action === 'reject' && reason.trim().length < 3)) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.reviewVerification(await user.getIdToken(), selected.visitorId, {
        requestId: selected.requestId, action, ageAssuranceConfirmed: ageChecked, reason: reason.trim(),
        ...(action === 'approve' ? {displayName:displayName.trim()?normalizeDisplayName(displayName):undefined,gender} : {rejectionReason}),
      });
      setNotice(`${action === 'approve' ? result.profile.displayHandle : selected.displayHandle}: ${action === 'approve' ? 'approved with public nickname' : 'rejected'}.`);
      setSelected(null);
      setPhoto(null);
      onReviewed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision could not be saved.');
      onReviewed();
    } finally { setBusy(false); }
  };

  const requestReverification=async()=>{
    if(!selected||busy||reason.trim().length<3)return;
    setBusy(true);setError('');
    try{
      await api.requestNewSelfie(await user.getIdToken(),selected.visitorId,reason.trim(),true,selected.requestId);
      setNotice('New selfie requested. The visitor’s chat and call access is paused until a fresh approval.');
      setSelected(null);setPhoto(null);
      onReviewed();
    }catch(err){setError(err instanceof Error?err.message:'Could not request a new selfie.');onReviewed();}
    finally{setBusy(false);}
  };
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-display text-2xl font-bold text-[var(--color-ink)]">Verification requests</h2>
          <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">AI processes eligible submissions without waiting for an administrator. Inspect pending or completed requests whenever necessary.</p></div>
        <span className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand-soft)] px-3 py-2 text-sm font-semibold text-[var(--color-brand)]"><Clock3 className="h-4 w-4" /> {pending.length} pending</span>
      </div>
      {notice && <div role="status" className="rounded-lg bg-[var(--color-brand-soft)] p-3 text-sm text-[var(--color-brand)]">{notice}</div>}
      <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="border-b border-[var(--color-line)] p-4 font-semibold text-[var(--color-ink)]">Pending requests</div>
        {pending.length === 0 ? <p className="p-6 text-sm text-[var(--color-ink-muted)]">No pending verification requests.</p> : pending.map(r => (
          <div key={r.requestId} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] p-4 last:border-b-0">
            <div><p className="font-semibold text-[var(--color-ink)]">{r.displayHandle}</p><p className="text-xs text-[var(--color-ink-secondary)]">{r.country.flag} {r.country.name} · declared {genderLabel(r.declaredGender||r.gender)} · {new Date(r.submittedAt).toLocaleString()}</p><p className="mt-1 text-xs">AI selfie check: {r.selfieScreen||'manual review'} · Independent assurance: {r.assuranceConfirmed?'confirmed':'not confirmed'}</p></div>
            <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>onMessage(r.visitorId)} className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-line)] px-3 py-2 text-sm"><MessageSquare className="h-4 w-4"/> Message</button><button type="button" onClick={() => setSelected(r)} className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand-soft)] px-4 py-2 text-sm font-medium text-[var(--color-brand)]"><Camera className="h-4 w-4" /> Review selfie</button></div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="border-b border-[var(--color-line)] p-4 font-semibold text-[var(--color-ink)]">Recent decisions</div>
        {past.length === 0 ? <p className="p-6 text-sm text-[var(--color-ink-muted)]">No reviewed requests yet.</p> : past.slice(0,100).map(r => (
          <div key={r.requestId} className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-line)] p-4 last:border-b-0">
            <div><p className="font-semibold text-[var(--color-ink)]">{r.displayHandle}</p><p className="text-xs text-[var(--color-ink-secondary)]">{r.rejectionReason?`${r.rejectionReason}: `:''}{r.reviewReason} {r.reviewedAt ? ' · ' + new Date(r.reviewedAt).toLocaleString() : ''}</p></div>
            <div className="flex items-center gap-3"><span className={`text-sm font-medium capitalize ${r.status === 'approved' ? 'text-[var(--color-brand)]' : 'text-[var(--color-warn)]'}`}>{r.status==='reupload_required'?'New selfie requested':r.status==='approved'?(r.reviewMethod==='automatic'?'AI approved':'Admin approved'):r.status}</span>{r.status==='approved'&&r.hasPhoto&&<button type="button" onClick={()=>setSelected(r)} className="inline-flex items-center gap-1 rounded border border-[var(--color-line)] px-2 py-1 text-xs"><Camera className="h-4 w-4"/> Inspect selfie</button>}<button type="button" onClick={()=>onMessage(r.visitorId)} className="rounded border border-[var(--color-line)] px-2 py-1 text-xs">Message</button></div>
          </div>
        ))}
      </div>
      {selected && <div role="dialog" aria-modal="true" aria-label="Review selfie" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-xl">
          <div className="flex items-start justify-between border-b border-[var(--color-line)] p-5">
            <div><h3 className="font-display text-lg font-bold text-[var(--color-ink)]">{canReview?'Review':'Inspect'} {selected.displayHandle}</h3><p className="mt-1 text-xs text-[var(--color-ink-muted)]">Self-declared gender: {genderLabel(selected.declaredGender||selected.gender)} · {selected.country.name}</p></div>
            <button type="button" disabled={busy} onClick={() => setSelected(null)} aria-label="Close review" className="rounded-lg p-2 hover:bg-[var(--color-surface-muted)]"><X className="h-5 w-5" /></button>
          </div>
          <div className="flex min-h-36 items-center justify-center bg-[var(--color-canvas)] p-4">
            {loadingPhoto ? <Loader2 className="h-7 w-7 animate-spin text-[var(--color-brand)]" /> : photo ? <img src={photo} alt="Private submitted verification selfie" className="max-h-[34vh] max-w-full rounded-lg object-contain" /> : <p className="text-sm text-[var(--color-ink-muted)]">Photo unavailable</p>}
          </div>
          <div className="space-y-4 p-5">
            <button type="button" onClick={()=>onMessage(selected.visitorId)} className="inline-flex items-center gap-2 text-xs font-medium text-[var(--color-brand)]"><MessageSquare className="h-4 w-4"/> Message visitor / request new selfie</button>
            <p className="text-xs leading-relaxed text-[var(--color-ink-secondary)]">A selfie cannot reliably prove age, identity or gender. Review the image and complete an appropriate independent adult eligibility check before approval. Do not approve if uncertain. Approved selfies with the new retention consent remain available to authorized administrators until account deletion. Rejected, expired and legacy submissions without retention consent are deleted.</p>
            {!canReview&&<div role="status" className="rounded-lg bg-[var(--color-brand-soft)] p-3 text-sm text-[var(--color-brand)]">{selected.reviewMethod==='automatic'?'Automatically approved':'Approved by admin'}. Inspection does not interrupt the visitor. Request a new selfie only if there is a safety concern.</div>}
            {canReview&&<>
            <label className="flex items-start gap-2 text-sm font-medium text-[var(--color-ink)]"><input type="checkbox" checked={ageChecked} onChange={e => setAgeChecked(e.target.checked)} className="mt-1 accent-[var(--color-brand)]" /> I have reviewed this submission and completed the appropriate 18+ eligibility check.</label>
            <label className="block text-sm font-semibold text-[var(--color-ink)]">
              Assign public nickname <span className="text-[var(--color-ink-muted)]">(optional)</span>
              <input type="text" value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={64} placeholder="e.g. River, Nila, নীলা" autoComplete="off" className="mt-2 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-3 text-sm" />
              <span className="mt-1 block text-xs font-normal text-[var(--color-ink-muted)]">Leave blank to keep VibeMate. 2–32 characters; Bangla or English. Use a nickname, not a real identity or official role.</span>
              {displayName.trim() && !isValidDisplayName(displayName) && <span className="mt-1 block text-xs text-[var(--color-danger)]">Enter a valid nickname without contact details or reserved role names.</span>}
            </label>
            <label className="block text-sm font-semibold">Public gender
              <select value={gender} onChange={e=>setGender(e.target.value as Gender)} className="mt-2 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3">{GENDER_OPTIONS.map(g=><option key={g} value={g}>{genderLabel(g)}</option>)}</select>
              <span className="mt-1 block text-xs font-normal text-[var(--color-ink-muted)]">Confirm privately with the visitor before changing gender. If uncertain, use Prefer not to say; appearance is not proof.</span>
            </label>
            </>}
            {canReview&&<label className="block text-xs font-semibold text-[var(--color-ink)]">Rejection reason
              <select value={rejectionReason} onChange={e=>setRejectionReason(e.target.value as SelfieRejectionReason)} className="mt-2 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3 text-sm">{SELFIE_REJECTION_REASONS.map(reason=><option key={reason} value={reason}>{reason}</option>)}</select>
            </label>}
            <label className="block text-xs font-semibold text-[var(--color-ink)]">{canReview?'Decision note (required to reject or request a new selfie)':'Reason for requesting a new selfie (optional unless you take action)'}<textarea maxLength={500} value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="Explain what the visitor should do next; avoid personal details." className="mt-2 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3 text-sm" /></label>
            {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
            {canReview&&<div className="flex gap-2">
              <button type="button" disabled={busy || !photo || !ageChecked || Boolean(displayName.trim()&&!isValidDisplayName(displayName))} onClick={() => void decide('approve')} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--color-brand)] px-3 py-3 text-sm font-semibold text-white disabled:opacity-40"><CheckCircle2 className="h-4 w-4" /> Approve</button>
              <button type="button" disabled={busy || reason.trim().length < 3} onClick={() => void decide('reject')} className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--color-danger)]/40 bg-[var(--color-danger-soft)] px-3 py-3 text-sm font-semibold text-[var(--color-danger)] disabled:opacity-40"><XCircle className="h-4 w-4" /> Reject</button>
            </div>}
            <button type="button" disabled={busy||reason.trim().length<3} onClick={()=>void requestReverification()} className="w-full rounded-lg border border-[var(--color-danger)]/40 px-3 py-3 text-sm font-semibold text-[var(--color-danger)] disabled:opacity-40">Require new selfie &amp; pause access</button>
          </div>
        </div>
      </div>}
    </section>
  );
}
