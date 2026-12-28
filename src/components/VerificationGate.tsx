import {DeclaredAreaFields} from './DeclaredAreaFields';
import {COUNTRY_CODES,validDeclaration,type LocationDeclaration} from '../../shared/declared-area';
import {useExperience} from '../lib/experience';
import { LimitedLobby } from './LimitedLobby';

import { VERIFICATION_PRIVACY_NOTICE } from './VerificationPrivacyNotice';
import { GENDER_OPTIONS, genderLabel } from '../../shared/types';
import { AlertCircle, Camera, Clock3, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CountryInfo, Gender, VisitorPublicProfile, VerificationStatus } from '../../shared/types';
import { api } from '../lib/api';
import { TurnstileWidget } from './TurnstileWidget';

interface VerificationGateProps {
  country: CountryInfo | null;
  onVerified: (profile: VisitorPublicProfile) => void;
  onCancel: () => void;
}

export function VerificationGate({ country,onVerified, onCancel }: VerificationGateProps) {
  const {t}=useExperience();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraAllowedRef = useRef(false);

  const [location,setLocation]=useState<LocationDeclaration>({countryCode:country&&COUNTRY_CODES.has(country.code)?country.code:'',district:'',area:''});
  const [gender, setGender] = useState<Gender | null>(null);
  const [consent, setConsent] = useState(false);
  const [localScreenConsent,setLocalScreenConsent]=useState(false);
  const [auditAccepted, setAuditAccepted] = useState(false);
  cameraAllowedRef.current=auditAccepted&&consent;
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<VerificationStatus | 'loading'>('loading');
  const [reviewReason, setReviewReason] = useState<string | null>(null);
  const [automaticAvailable,setAutomaticAvailable]=useState(false);
  const [lobbyAvailable,setLobbyAvailable]=useState(false);
  const [lobbyOpen,setLobbyOpen]=useState(false);
  const [startingAutomatic,setStartingAutomatic]=useState(false);
  const [policy,setPolicy]=useState("");
  const [turnstileSiteKey,setTurnstileSiteKey]=useState('');
  const [turnstileOpen,setTurnstileOpen]=useState(false);
  useEffect(()=>{void api.platformNotices().then(p=>setPolicy(p.supplementalPolicy)).catch(()=>{});},[]);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const initialFormLoaded=useRef(false);
  const [lobbyConsent,setLobbyConsent]=useState(false);
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  const refreshStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const { profile, automaticVerificationAvailable, limitedLobbyAvailable, turnstileSiteKey } = await api.getVerificationStatus();
      setAutomaticAvailable(Boolean(automaticVerificationAvailable));
      setLobbyAvailable(Boolean(limitedLobbyAvailable));
      setTurnstileSiteKey(turnstileSiteKey||'');
      setStatus(profile.verificationStatus);
      setAuditAccepted(Boolean(profile.textReviewConsentAccepted));
      setLobbyConsent(!!profile.entryAcceptance);
      if(!initialFormLoaded.current){initialFormLoaded.current=true;if(profile.entryAcceptance&&profile.textReviewConsentAccepted){setGender(profile.entryAcceptance.gender);setLocalScreenConsent(profile.entryAcceptance.localScreenConsent);setConsent(true);}}
      setReviewReason(profile.verificationReason);
      if (profile.provisionalChatAllowed || (profile.verified && profile.verificationStatus==='approved')) onVerifiedRef.current(profile);
    } catch {
      // A temporary network/session error does not unlock the chat gate.
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 5000);
    return () => window.clearInterval(timer);
  }, [refreshStatus]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    if(!cameraAllowedRef.current)return;
    setCameraError(null);
    setError(null);
    setCapturedImage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      if(!cameraAllowedRef.current){stream.getTracks().forEach(t=>t.stop());return;}
      streamRef.current?.getTracks().forEach(t=>t.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera access is required for live selfie verification (${err.message}).`
          : 'Camera access was denied. Please enable camera permissions and try again.'
      );
      setCameraActive(false);
    }
  }, []);

  useEffect(() => {
    return () => {cameraAllowedRef.current=false;stopCamera();};
  }, [stopCamera]);

  useEffect(()=>{if(!auditAccepted){stopCamera();setCapturedImage(null);}},[auditAccepted,stopCamera]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    const canvas = document.createElement('canvas');
    const targetW = 640;
    const targetH = Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * targetW);
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Mirror horizontally to match preview
    ctx.translate(targetW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedImage(dataUrl);
    stopCamera();
  };

  const handleSubmit = () => {
    if (!auditAccepted || !gender || !consent || !capturedImage) return;
    if(!turnstileSiteKey){setError('Human verification is unavailable. Please retry later.');return;}
    setTurnstileOpen(true);
  };

  const submitWithTurnstile = useCallback(async (turnstileToken:string) => {
    if (!auditAccepted || !gender || !consent || !capturedImage) return;
    setTurnstileOpen(false);
    setSubmitting(true);
    setError(null);
    try {
      const resp = await api.verifySelfie(gender, capturedImage,turnstileToken,localScreenConsent);
      setStatus(resp.profile.verificationStatus);
      setLobbyAvailable(Boolean(resp.limitedLobbyAvailable));
      setReviewReason(resp.profile.verificationReason);
      setCapturedImage(null);
      if (resp.profile.provisionalChatAllowed || (resp.profile.verified && resp.profile.verificationStatus==='approved')) onVerifiedRef.current(resp.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  },[auditAccepted,capturedImage,consent,gender,localScreenConsent]);

  const canVerify = Boolean(auditAccepted && gender && consent && capturedImage && !submitting && status !== 'pending' && status !== 'loading');

  if(lobbyOpen&&lobbyAvailable&&status==='pending')return <LimitedLobby acceptedEntry={lobbyConsent} onBack={()=>setLobbyOpen(false)}/>;

  if (status === 'pending' || status === 'loading' || status === 'approved') {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
          {status === 'loading' ? <Loader2 className="h-8 w-8 animate-spin" /> : <Clock3 className="h-8 w-8" />}
        </div>
        <h1 className="font-display text-3xl font-bold text-[var(--color-ink)]">
          {t(status === 'loading' ? 'Checking verification status' : status === 'approved' ? 'Verification approved' : 'Verification in progress')}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
          {t(status === 'pending' ? 'Your selfie has been submitted privately. Your request is under review. You can return later in this browser. Private matching and other verified features remain locked until approval. Pending requests expire after seven days.' : 'Please wait. We are checking your account.')}
        </p>
        {status==='pending'&&lobbyAvailable&&<div className="mt-5 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-left">
          <h2 className="font-semibold">{t('Chat while you wait')}</h2>
          <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">Join the public community lobby with prepared messages. Private chat and calls unlock only after eligibility approval and the applicable safety checks.</p>
          <button type="button" onClick={()=>setLobbyOpen(true)} className="mt-3 w-full rounded-lg bg-[var(--color-brand)] px-4 py-3 text-sm font-semibold text-white">{t('Join Limited Access')}</button>
        </div>}
        {status==='pending'&&automaticAvailable&&<div className="mt-5 rounded-xl border border-[var(--color-line)] p-4">
          <p className="text-sm">Continue with the configured age and live-person verifier. By continuing you agree to share your submitted selfie with that verifier to match it to a new live check. No administrator is needed if all checks pass.</p>
          <button type="button" disabled={startingAutomatic} className="mt-3 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50" onClick={async()=>{
            setStartingAutomatic(true);setError(null);
            // Open synchronously so browser popup blockers do not interrupt the handoff.
            const tab=window.open('about:blank','_blank');
            if(!tab){setError('Allow pop-ups for this site and try again.');setStartingAutomatic(false);return;}
            tab.opener=null;
            try{const {url}=await api.startAutomaticVerification();tab.location.href=url;}
            catch(err){tab.close();setError(err instanceof Error?err.message:'Automatic verification unavailable.');}
            finally{setStartingAutomatic(false);}
          }}>Continue automatic verification</button>
          <p className="mt-2 text-xs text-[var(--color-ink-secondary)]">Complete the check in the new tab. This page updates automatically.</p>
        </div>}
        {error&&<p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">{error}</p>}
        <button type="button" disabled={checkingStatus} onClick={() => void refreshStatus()} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${checkingStatus ? 'animate-spin' : ''}`} /> Check status
        </button>
        <button type="button" onClick={onCancel} className="mt-4 text-sm font-medium text-[var(--color-ink-secondary)]">{t('Back to home')}</button>
      </main>
    );
  }

  if(!consent||!auditAccepted)return <main className="mx-auto my-8 max-w-2xl space-y-5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
    <ShieldCheck className="h-9 w-9 text-[var(--color-brand)]"/>
    <h1 className="font-display text-2xl font-bold">{t('Welcome to VibeMatch BD')}</h1>
    <p className="text-sm">{t('I am 18+ and I confirm my eligibility to enter VibeMatch BD.')}</p>
    <p className="text-sm">{t('Declare your gender (self-reported)')}</p>
    <div className="flex flex-wrap gap-2">{GENDER_OPTIONS.map(g=><button key={g} onClick={()=>setGender(g)} className={'rounded-lg border px-4 py-2 text-sm '+(gender===g?'border-[var(--color-brand)] bg-[var(--color-brand-soft)]':'border-[var(--color-line)]')}>{t(genderLabel(g))}</button>)}</div>
    <DeclaredAreaFields value={location} onChange={setLocation} disabled={submitting}/>
    <details open className="rounded-xl border border-[var(--color-line)] p-4 text-sm leading-relaxed">
      <summary className="cursor-pointer font-semibold">{t('Terms & Policy')}</summary>
      <div className="mt-3 space-y-3 text-[var(--color-ink-secondary)]">
        <p>{t("I confirm I am aged 18 or older and identify with the global Bangladeshi community. Do not share contact information, passwords, personal or financial details, external links, abusive content or arrange in-person meetings. Report or block suspicious behavior. The Limited Access lobby only allows prepared public messages; no direct messaging, custom text, photos or links. Messages are visible to the lobby and authorized administrators. The platform cannot guarantee anyone's identity or safety.")}</p>
        <p>{t("I agree that authorized administrators may review my verification selfie and, if approved, retain it privately until my account is deleted.")} {t(VERIFICATION_PRIVACY_NOTICE)} {t("Pending requests expire after seven days. My default public name is VibeMate, which an administrator may change.")}</p>
        <p>{t("Authorized administrators may review new stranger text messages when a safety review is required. A visible notice appears during review, which lasts up to 10 minutes and can be stopped at any time. Review reasons and audits are recorded; earlier messages are not included. Call audio/video is not monitored or recorded. To check notification delivery, the app reports IDs and timestamps when its own alerts, announcements or ads are received and visible; this does not capture your screen or device content. Recent delivery receipts expire after 24 hours of inactivity. Camera permission is required for a new selfie. I can withdraw audit consent, which pauses stranger matching.")}</p>
        <p>{t("Authorized administrators may see a recent approximate city or region from network location data, where available. It is not a precise address or GPS location, is not shared with chat partners, and expires from the running service within 24 hours.")}</p>
        <p>{t("By accepting, I agree to submit my self-reported country, city/district and neighbourhood to authorized administrators. This is not GPS or verified location. It is stored privately until updated, consent is withdrawn, or my account is deleted. I can update it in Privacy Settings.")}</p>
        {policy&&<p className="whitespace-pre-wrap"><strong>{t("Community policy update:")}</strong> {policy}</p>}
      </div>
    </details>
    <label className="flex items-start gap-3 rounded-lg border border-[var(--color-line)] p-3 text-sm"><input type="checkbox" checked={localScreenConsent} onChange={e=>setLocalScreenConsent(e.target.checked)}/> {t('Allow optional local AI quality screening of my selfie. This does not confirm age or identity.')}</label>
    {error&&<p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
    <button type="button" disabled={!gender||!validDeclaration(location)||submitting} className="w-full rounded-lg bg-[var(--color-brand)] px-4 py-3 font-semibold text-white disabled:opacity-40" onClick={async()=>{setSubmitting(true);setError(null);try{if(!gender||!validDeclaration(location))return;const r=await api.setTextReviewConsent(true,{gender,localScreenConsent,adultConfirmed:true,retentionConfirmed:true,location});if(r.profile.textReviewConsentAccepted){setConsent(true);setAuditAccepted(true);setLobbyConsent(true);}}catch(e){setError(e instanceof Error?e.message:'Could not save acceptance.');}finally{setSubmitting(false);}}}>{t(submitting?'Saving…':'I Accept & Continue')}</button>
    <button type="button" onClick={onCancel} className="text-sm">{t('Back to home')}</button>
  </main>;

  return (
    <div className="mx-auto max-w-4xl px-6 py-10 lg:py-16">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[var(--color-brand)]">{t('Pre-entry verification')}</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
            {t("Verify your eligibility before joining")}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
            {t("Submit a selfie and confirm adult eligibility. A successful human and selfie check grants immediate provisional text chat access; administrator review continues separately.")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCancel();
          }}
          className="text-sm font-medium text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
        >
          Back to home
        </button>
      </div>

      <div className="grid gap-8 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <ShieldCheck className="h-8 w-8 text-[var(--color-brand)]"/><h2 className="text-lg font-semibold">Terms &amp; Policy accepted</h2>
          <p className="text-sm">Gender: {genderLabel(gender)} · Optional AI screening: {localScreenConsent?'Allowed':'Not allowed'}</p>
          <p className="text-sm text-[var(--color-ink-secondary)]">{t(VERIFICATION_PRIVACY_NOTICE)}</p>
          <button onClick={()=>{stopCamera();setCapturedImage(null);setConsent(false);}} className="text-sm underline">{t('Change declaration / consent')}</button>
        </div>
        {/* Right column: live camera capture */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--color-line)] bg-[#111816]">
            {capturedImage ? (
              <img
                src={capturedImage}
                alt="Captured live selfie preview"
                className="h-full w-full object-cover"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover -scale-x-100 ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
                />
                {!cameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
                    <Camera className="h-8 w-8 opacity-75" />
                    <p className="mt-3 text-sm font-medium">{t('Live camera selfie required')}</p>
                    <p className="mt-1 max-w-xs text-xs text-white/70">
                      {t("Face the camera in clear lighting. Your camera opens only with your permission and stops after capture. No screen photos, masks, avatars, or uploaded files.")}
                    </p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="mt-5 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-[#111816] hover:bg-white/90 transition-colors"
                    >
                      {t('Enable Camera')}
                    </button>
                  </div>
                )}
                {cameraActive && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-[72%] w-[48%] rounded-[50%] border border-white/60 shadow-[0_0_0_999px_rgba(0,0,0,0.32)]" />
                  </div>
                )}
              </>
            )}
          </div>

          {cameraError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] p-3.5 text-sm text-[var(--color-danger)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] p-3.5 text-sm text-[var(--color-danger)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {(status === 'rejected' || status === 'reupload_required') && (
            <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] p-3.5 text-sm text-[var(--color-danger)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div><p className="font-semibold">{t('Selfie Resubmission Required')}</p><p className="mt-1 text-xs">{reviewReason || 'Your selfie could not be verified. Please capture a new selfie in good lighting and ensure your face is clearly visible. Your account has not been banned.'}</p></div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {cameraActive ? (
              <button
                type="button"
                onClick={handleCapture}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--color-brand-hover)] transition-colors"
              >
                <Camera className="h-4 w-4" />
                <span>Capture Live Selfie</span>
              </button>
            ) : capturedImage ? (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>{t('Retake')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={!canVerify}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--color-brand-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t("Submitting for review…")}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>{t(status==='rejected'||status==='reupload_required'?'Retake & Submit Selfie':'Submit Selfie')}</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--color-brand-hover)] transition-colors"
              >
                <Camera className="h-4 w-4" />
                <span>{t('Open Camera to Verify')}</span>
              </button>
            )}
          </div>
          {turnstileOpen&&turnstileSiteKey&&<div className="rounded-lg border border-[var(--color-line)] p-3">
            <p className="mb-3 text-sm font-medium">Human verification</p>
            <TurnstileWidget siteKey={turnstileSiteKey} onToken={token=>void submitWithTurnstile(token)} onError={message=>{setTurnstileOpen(false);setError(message);}}/>
          </div>}
        </div>
      </div>
    </div>
  );
}
