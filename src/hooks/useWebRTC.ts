import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

export interface UseWebRTCOptions {
  active: boolean;
  mode: 'voice' | 'video';
  initiator: boolean;
  roomId?: string;
  friendshipId?: string;
  peerId?: string;
  sendSignal: (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => void;
}

export function useWebRTC(opts: UseWebRTCOptions) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const sendSignalRef = useRef(opts.sendSignal);

  useEffect(() => {
    sendSignalRef.current = opts.sendSignal;
  }, [opts.sendSignal]);

  const [callState, setCallState] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [safetyBlur, setSafetyBlur] = useState(false);
  const [safetyNote, setSafetyNote] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);

  const flushCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  const cleanup = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    pendingOfferRef.current = null;
    pendingCandidatesRef.current = [];
    setMuted(false);
    setCameraOff(false);
    setSafetyBlur(false);
    setSafetyNote(null);
    setDurationSec(0);
    setCallState('idle');
    setError(null);
  }, []);

  // Call duration timer
  useEffect(() => {
    if (callState !== 'connected') return;
    const t = setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [callState]);

  // Only report connection state, never microphone or video content.
  useEffect(()=>{
    if(!opts.active||callState!=='connected')return;
    const heartbeat=()=>{
      if(pcRef.current?.connectionState==='connected')void api.reportCallActivity(opts.roomId?{roomId:opts.roomId}:{friendshipId:opts.friendshipId}).catch(()=>{});
    };
    heartbeat();const timer=window.setInterval(heartbeat,10000);
    return()=>window.clearInterval(timer);
  },[opts.active,opts.roomId,opts.friendshipId,callState]);

  // Initialize peer connection & media stream
  useEffect(() => {
    if (!opts.active) {
      cleanup();
      return;
    }

    let cancelled = false;
    setCallState('connecting');
    setError(null);

    const start = async () => {
      try {
        const relay = await api.getIceConfig(opts.roomId, opts.friendshipId);
        if (cancelled) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: opts.mode === 'video' ? { facingMode: 'user', width: { ideal: 640, max: 640 }, height: { ideal: 360, max: 360 }, frameRate: { ideal: 15, max: 15 } } : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (opts.mode === 'video') {
          stream.getVideoTracks().forEach(track => track.enabled=false);
          setCameraOff(true); setSafetyBlur(true);
        }
        if (opts.mode === 'video' && localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          void localVideoRef.current.play().catch(() => undefined);
        }

        const pc = new RTCPeerConnection({ iceServers: relay.iceServers, iceTransportPolicy: 'relay' });
        pcRef.current = pc;

        stream.getTracks().forEach((track) => {
          const sender = pc.addTrack(track, stream);
          const params = sender.getParameters();
          if (!params.encodings?.length) params.encodings = [{}];
          params.encodings[0].maxBitrate = track.kind === 'video' ? 500000 : 32000;
          void sender.setParameters(params).catch(() => {});
        });

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            sendSignalRef.current('rtc:ice-candidate', e.candidate.toJSON());
          }
        };

        pc.ontrack = (e) => {
          const [remoteStream] = e.streams;
          if (!remoteStream) return;
          if (opts.mode === 'video' && remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream;
            void remoteVideoRef.current.play().catch(() => undefined);
          }
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = remoteStream;
            void remoteAudioRef.current.play().catch(() => undefined);
          }
          setCallState('connected');
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'connected') setCallState('connected');
          else if (pc.connectionState === 'failed') { cleanup(); setCallState('error'); setError('Connection interrupted. End the call and try again.'); }
        };

        // If an offer already arrived while we were waiting for camera/mic permission, answer it now
        if (pendingOfferRef.current) {
          const offer = pendingOfferRef.current;
          pendingOfferRef.current = null;
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          await flushCandidates(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignalRef.current('rtc:answer', answer);
        } else if (opts.initiator) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignalRef.current('rtc:offer', offer);
        }
      } catch (err) {
        if (!cancelled) {
          cleanup();
          setCallState('error');
          setError(
            err instanceof Error
              ? `Could not start a private relay call: ${err.message}`
              : 'Could not access microphone or camera.'
          );
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.active, opts.mode, opts.initiator, opts.roomId, opts.friendshipId]);

  const handleSignal = useCallback(
    async (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => {
      const pc = pcRef.current;
      if (!pc) {
        // Buffer signals arriving while local camera/mic permission prompt is open
        if (type === 'rtc:offer') {
          pendingOfferRef.current = payload as RTCSessionDescriptionInit;
        } else if (type === 'rtc:ice-candidate') {
          pendingCandidatesRef.current.push(payload as RTCIceCandidateInit);
        }
        return;
      }
      try {
        if (type === 'rtc:offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
          await flushCandidates(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignalRef.current('rtc:answer', answer);
        } else if (type === 'rtc:answer') {
          if (!pc.currentRemoteDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
            await flushCandidates(pc);
          }
        } else if (type === 'rtc:ice-candidate') {
          const candidate = payload as RTCIceCandidateInit;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            pendingCandidatesRef.current.push(candidate);
          }
        }
      } catch (err) {
        console.error('WebRTC signaling error:', err);
      }
    },
    [flushCandidates]
  );

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  }, [muted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !cameraOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  }, [cameraOff]);

  return {
    localVideoRef,
    remoteVideoRef,
    remoteAudioRef,
    callState,
    error,
    muted,
    cameraOff,
    safetyBlur,
    setSafetyBlur,
    safetyNote,
    durationSec,
    toggleMute,
    toggleCamera,
    handleSignal,
    cleanup,
  };
}
