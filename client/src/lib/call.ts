// In-app voice calls over WebRTC, signaled through Socket.io.
// Nobody sees anyone's phone number: like masked calling on Swiggy/Uber.
import { create } from 'zustand';
import { getSocket } from './socket';

type Status = 'idle' | 'calling' | 'ringing' | 'connecting' | 'connected' | 'ended';
export interface Peer {
  id: string;
  name: string;
  role?: string;
}
interface CallState {
  status: Status;
  peer: Peer | null;
  convoId: string | null;
  callId: string | null;
  muted: boolean;
  startedAt: number | null;
  message: string | null;
  incomingSdp: RTCSessionDescriptionInit | null;
  outgoing: boolean;
}

const initial: CallState = { status: 'idle', peer: null, convoId: null, callId: null, muted: false, startedAt: null, message: null, incomingSdp: null, outgoing: false };
export const useCall = create<CallState>(() => initial);

let pc: RTCPeerConnection | null = null;
let local: MediaStream | null = null;
let pendingIce: RTCIceCandidateInit[] = [];
let ringTimer: ReturnType<typeof setTimeout> | undefined;
export const remoteAudio: HTMLAudioElement | null = typeof Audio !== 'undefined' ? new Audio() : null;
if (remoteAudio) remoteAudio.autoplay = true;

const busy = () => !['idle', 'ended'].includes(useCall.getState().status);

function newPC(peerId: string, callId: string) {
  const p = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  p.onicecandidate = (e) => {
    if (e.candidate) getSocket()?.emit('call:ice', { to: peerId, candidate: e.candidate.toJSON(), callId });
  };
  p.ontrack = (e) => {
    if (remoteAudio) {
      remoteAudio.srcObject = e.streams[0];
      remoteAudio.play().catch(() => {});
    }
  };
  p.onconnectionstatechange = () => {
    if (p.connectionState === 'connected') useCall.setState({ status: 'connected', startedAt: Date.now() });
    if (p.connectionState === 'failed') hangUp('The call dropped. Check your connection.');
  };
  return p;
}

async function getMic() {
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
}

function cleanup() {
  clearTimeout(ringTimer);
  pc?.close();
  pc = null;
  local?.getTracks().forEach((t) => t.stop());
  local = null;
  pendingIce = [];
  if (remoteAudio) remoteAudio.srcObject = null;
}

export async function startCall(peer: Peer, convoId: string | null) {
  if (busy()) return;
  const callId = Math.random().toString(36).slice(2);
  useCall.setState({ ...initial, status: 'calling', peer, convoId, callId, outgoing: true });
  if (!navigator.mediaDevices?.getUserMedia) {
    useCall.setState({ status: 'ended', message: 'Calling needs a secure (https or localhost) page.' });
    return;
  }
  try {
    local = await getMic();
  } catch {
    useCall.setState({ status: 'ended', message: 'Allow microphone access in your browser to make calls.' });
    return;
  }
  pc = newPC(peer.id, callId);
  local.getTracks().forEach((t) => pc!.addTrack(t, local!));
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  getSocket()?.emit('call:offer', { to: peer.id, sdp: { type: offer.type, sdp: offer.sdp }, convoId, callId });
  ringTimer = setTimeout(() => {
    if (useCall.getState().status === 'calling') hangUp('No answer');
  }, 35000);
}

export function onIncoming(p: { from: Peer; sdp: RTCSessionDescriptionInit; convoId: string; callId: string }) {
  if (busy()) {
    getSocket()?.emit('call:reject', { to: p.from.id, callId: p.callId });
    return;
  }
  useCall.setState({ ...initial, status: 'ringing', peer: p.from, convoId: p.convoId, callId: p.callId, incomingSdp: p.sdp, outgoing: false });
}

export async function acceptCall() {
  const s = useCall.getState();
  if (!s.peer || !s.incomingSdp || !s.callId) return;
  useCall.setState({ status: 'connecting' });
  try {
    local = await getMic();
  } catch {
    rejectCall();
    useCall.setState({ message: 'Allow microphone access to answer calls.' });
    return;
  }
  pc = newPC(s.peer.id, s.callId);
  local.getTracks().forEach((t) => pc!.addTrack(t, local!));
  await pc.setRemoteDescription(s.incomingSdp);
  const ans = await pc.createAnswer();
  await pc.setLocalDescription(ans);
  getSocket()?.emit('call:answer', { to: s.peer.id, sdp: { type: ans.type, sdp: ans.sdp }, callId: s.callId });
  flushIce();
}

export async function onAnswer(p: { sdp: RTCSessionDescriptionInit; callId: string }) {
  if (!pc || p.callId !== useCall.getState().callId) return;
  clearTimeout(ringTimer);
  useCall.setState({ status: 'connecting' });
  await pc.setRemoteDescription(p.sdp);
  flushIce();
}

export async function onIce(p: { candidate: RTCIceCandidateInit; callId: string }) {
  if (p.callId !== useCall.getState().callId) return;
  if (pc?.remoteDescription) {
    try {
      await pc.addIceCandidate(p.candidate);
    } catch {
      /* stale candidate */
    }
  } else pendingIce.push(p.candidate);
}

async function flushIce() {
  const list = pendingIce;
  pendingIce = [];
  for (const c of list) {
    try {
      await pc?.addIceCandidate(c);
    } catch {
      /* ignore */
    }
  }
}

export function rejectCall() {
  const s = useCall.getState();
  if (s.peer) getSocket()?.emit('call:reject', { to: s.peer.id, callId: s.callId });
  cleanup();
  useCall.setState({ status: 'ended', message: 'Call declined' });
}

export function hangUp(message = 'Call ended') {
  const s = useCall.getState();
  if (s.peer && busy()) {
    const duration = s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0;
    getSocket()?.emit('call:end', { to: s.peer.id, callId: s.callId, convoId: s.convoId, duration });
  }
  cleanup();
  useCall.setState({ status: 'ended', message });
}

export function remoteEnded(message: string) {
  cleanup();
  useCall.setState({ status: 'ended', message });
}

export function toggleMute() {
  const m = !useCall.getState().muted;
  local?.getAudioTracks().forEach((t) => (t.enabled = !m));
  useCall.setState({ muted: m });
}

export const dismissCall = () => useCall.setState(initial);
