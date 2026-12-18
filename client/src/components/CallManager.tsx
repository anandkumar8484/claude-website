import { useEffect } from 'react';
import clsx from 'clsx';
import { Mic, MicOff, Phone, PhoneOff, ShieldCheck } from 'lucide-react';
import { useCall, onIncoming, onAnswer, onIce, acceptCall, rejectCall, hangUp, remoteEnded, toggleMute, dismissCall } from '../lib/call';
import { useSocketEvent } from '../lib/socket';
import { startRing } from '../lib/sound';
import { useNow } from '../lib/geo';
import { clock } from '../lib/format';
import { Avatar } from './ui';

export function CallManager() {
  const s = useCall();
  const now = useNow(1000);

  useSocketEvent('call:incoming', onIncoming as never);
  useSocketEvent('call:answer', onAnswer as never);
  useSocketEvent('call:ice', onIce as never);
  useSocketEvent<{ callId: string }>('call:rejected', (p) => p.callId === useCall.getState().callId && remoteEnded('Call declined'));
  useSocketEvent<{ callId: string }>('call:end', (p) => p.callId === useCall.getState().callId && remoteEnded('Call ended'));
  useSocketEvent<{ callId: string; reason: string }>('call:unavailable', (p) => {
    if (p.callId !== useCall.getState().callId) return;
    const name = useCall.getState().peer?.name || 'They';
    remoteEnded(
      p.reason === 'simulated'
        ? `${name} is a simulated demo user and can't pick up. Send a chat message instead, or open a second tab as the other account to try a real call.`
        : p.reason === 'offline'
          ? `${name} is not in the app right now. They will see a missed call.`
          : 'You can only call people you share a shift with.',
    );
  });

  useEffect(() => {
    if (s.status === 'ringing') return startRing('incoming');
    if (s.status === 'calling') return startRing('outgoing');
  }, [s.status]);

  useEffect(() => {
    if (s.status !== 'ended') return;
    const t = setTimeout(dismissCall, s.message && s.message.length > 30 ? 6000 : 2500);
    return () => clearTimeout(t);
  }, [s.status, s.message]);

  if (s.status === 'idle' || !s.peer) return null;

  const label = {
    calling: 'Calling…',
    ringing: 'Incoming voice call',
    connecting: 'Connecting…',
    connected: s.startedAt ? clock((now - s.startedAt) / 1000) : 'Connected',
    ended: s.message || 'Call ended',
    idle: '',
  }[s.status];

  return (
    <div className="fixed inset-x-3 bottom-24 z-[1400] md:inset-x-auto md:bottom-6 md:right-6 md:w-[340px]" role="dialog" aria-label="Voice call">
      <div className="animate-pop rounded-3xl bg-neel-800 p-5 text-white shadow-lift">
        <div className="flex items-center gap-3">
          <div className={clsx('rounded-full', s.status === 'ringing' && 'animate-pulse')}>
            <Avatar name={s.peer.name} size={52} ring />
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-lg font-bold">{s.peer.name}</div>
            <div className={clsx('text-sm', s.status === 'ended' ? 'text-neel-100' : 'num text-haldi-300')}>{label}</div>
          </div>
        </div>
        {s.status !== 'ended' && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-neel-200">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            In-app call. Your phone number stays private.
          </p>
        )}
        <div className="mt-4 flex justify-center gap-4">
          {s.status === 'ringing' ? (
            <>
              <button onClick={rejectCall} className="grid h-14 w-14 place-items-center rounded-full bg-sindoor-500 hover:bg-sindoor-600" aria-label="Decline call">
                <PhoneOff className="h-6 w-6" />
              </button>
              <button onClick={acceptCall} className="grid h-14 w-14 place-items-center rounded-full bg-mehendi-500 hover:bg-mehendi-400" aria-label="Answer call">
                <Phone className="h-6 w-6" />
              </button>
            </>
          ) : s.status === 'ended' ? (
            <button onClick={dismissCall} className="rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20">
              Close
            </button>
          ) : (
            <>
              <button onClick={toggleMute} className={clsx('grid h-14 w-14 place-items-center rounded-full', s.muted ? 'bg-white text-neel-800' : 'bg-white/10 hover:bg-white/20')} aria-label={s.muted ? 'Unmute' : 'Mute'}>
                {s.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </button>
              <button onClick={() => hangUp()} className="grid h-14 w-14 place-items-center rounded-full bg-sindoor-500 hover:bg-sindoor-600" aria-label="End call">
                <PhoneOff className="h-6 w-6" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
