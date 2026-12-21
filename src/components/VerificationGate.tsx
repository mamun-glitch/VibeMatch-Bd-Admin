import { AuditConsent } from './AuditConsent';
import { VERIFICATION_PRIVACY_NOTICE } from './VerificationPrivacyNotice';
import { GENDER_OPTIONS, genderLabel } from '../../shared/types';
import { AlertCircle, Camera, Clock3, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CountryInfo, Gender, VisitorPublicProfile, VerificationStatus } from '../../shared/types';
import { api } from '../lib/api';

interface VerificationGateProps {
  country: CountryInfo | null;
  onVerified: (profile: VisitorPublicProfile) => void;
  onCancel: () => void;
}

export function VerificationGate({ onVerified, onCancel }: VerificationGateProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraAllowedRef = useRef(false);

  const [gender, setGender] = useState<Gender | null>(null);
  const [consent, setConsent] = useState(false);
  const [auditAccepted, setAuditAccepted] = useState(false);
  cameraAllowedRef.current=auditAccepted;
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<VerificationStatus | 'loading'>('loading');
  const [reviewReason, setReviewReason] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  const refreshStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const { profile } = await api.getVerificationStatus();
      setStatus(profile.verificationStatus);
      setAuditAccepted(Boolean(profile.textReviewConsentAccepted));
      setReviewReason(profile.verificationReason);
      if (profile.verified && profile.verificationStatus==='approved') onVerifiedRef.current(profile);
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

  const handleSubmit = async () => {
    if (!auditAccepted || !gender || !consent || !capturedImage) return;
    setSubmitting(true);
    setError(null);
    try {
      const resp = await api.verifySelfie(gender, capturedImage);
      setStatus(resp.profile.verificationStatus);
      setReviewReason(resp.profile.verificationReason);
      setCapturedImage(null);
      if (resp.profile.verified && resp.profile.verificationStatus==='approved') onVerifiedRef.current(resp.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const canVerify = Boolean(auditAccepted && gender && consent && capturedImage && !submitting && status !== 'pending' && status !== 'loading');

  if (status === 'pending' || status === 'loading' || status === 'approved') {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
          {status === 'loading' ? <Loader2 className="h-8 w-8 animate-spin" /> : <Clock3 className="h-8 w-8" />}
        </div>
        <h1 className="font-display text-3xl font-bold text-[var(--color-ink)]">
          {status === 'loading' ? 'Checking verification status' : status === 'approved' ? 'Verification approved' : 'Waiting for admin approval'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
          {status === 'pending' ? 'Your selfie has been submitted privately. Your administrator will review the submission and may assign a new nickname. Chat is paused until approval for this submission. Keep this page open or return later in the same browser. Pending requests expire after seven days.' : 'Please wait. We are checking your account.'}
        </p>
        <button type="button" disabled={checkingStatus} onClick={() => void refreshStatus()} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${checkingStatus ? 'animate-spin' : ''}`} /> Check status
        </button>
        <button type="button" onClick={onCancel} className="mt-4 text-sm font-medium text-[var(--color-ink-secondary)]">Back to home</button>
      </main>
    );
  }

  if(!auditAccepted)return <AuditConsent onAccepted={p=>setAuditAccepted(Boolean(p.textReviewConsentAccepted))} onDecline={onCancel}/>;

  return (
    <div className="mx-auto max-w-4xl px-6 py-10 lg:py-16">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[var(--color-brand)]">Pre-entry verification</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
            Verify your eligibility before joining
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
            Submit a selfie and confirm adult eligibility. Wait for an administrator to approve your verification before starting any chat or matching.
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
        {/* Left column: declarations & policy */}
        <div className="flex flex-col justify-between gap-6 lg:col-span-5">
          <div className="space-y-6">
            <div>
              <p className="text-xs font-medium text-[var(--color-ink-muted)]">1. Declare your gender</p>
              <div className="mt-2.5 grid grid-cols-2 gap-3">
                {GENDER_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setGender(option)}
                    className={`rounded-lg border px-4 py-3 text-sm font-medium capitalize transition-colors ${
                      gender === option
                        ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] text-[var(--color-brand)]'
                        : 'border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink)] hover:border-[var(--color-line-strong)]'
                    }`}
                  >
                    {genderLabel(option)}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--color-line)] pt-5">
              <label className="flex items-start gap-3 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[var(--color-line-strong)] accent-[var(--color-brand)]"
                />
                <span>
                  I confirm that I am <strong className="font-semibold text-[var(--color-ink)]">18 years or older</strong>, identify with the global Bangladeshi community, and agree never to share contact details, links, or abusive content. I agree that authorized administrators may review my selfie and, if approved, retain it privately until my visitor account is deleted. I understand that I receive a random public nickname, which an administrator may change, and that pending review is not verified status.
                </span>
              </label>
            </div>
          </div>

          <div className="rounded-lg bg-[var(--color-surface-muted)] p-4 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
            <div className="flex items-center gap-2 font-medium text-[var(--color-ink)]">
              <ShieldCheck className="h-4 w-4 text-[var(--color-brand)]" />
              <span>Private verification selfie</span>
            </div>
            <p className="mt-1.5">
              {VERIFICATION_PRIVACY_NOTICE}
            </p>
          </div>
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
                    <p className="mt-3 text-sm font-medium">Live camera selfie required</p>
                    <p className="mt-1 max-w-xs text-xs text-white/70">
                      Face the camera in clear lighting. Your camera opens only with your permission and stops after capture. No screen photos, masks, avatars, or uploaded files.
                    </p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="mt-5 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-[#111816] hover:bg-white/90 transition-colors"
                    >
                      Enable Camera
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
              <div><p className="font-semibold">New selfie required</p><p className="mt-1 text-xs">{reviewReason || 'Please submit a new clear selfie for review.'}</p></div>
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
                  <span>Retake</span>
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
                      <span>Submitting for review…</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Submit for Admin Review</span>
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
                <span>Open Camera to Verify</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
