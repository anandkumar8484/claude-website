import { useState } from 'react';
import { CheckCircle2, Clock, Copy, FlaskConical, MessageCircle, Share2, Users } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { toast } from '../store/ui';
import { inr, timeFmt, whenLabel } from '../lib/format';
import { listNames, workLine } from '../lib/work';
import { copyText } from '../lib/share';
import { Button, Segmented } from './ui';
import type { Booking } from '../lib/types';

/** Asked before booking, and only then. Never more friends than the shift has spots for. */
export function BringFriends({ max, value, onChange, compact }: { max: number; value: number; onChange: (n: number) => void; compact?: boolean }) {
  const options = Array.from({ length: max + 1 }, (_, i) => ({ value: String(i), label: i ? String(i) : 'None' }));
  return (
    <div className={compact ? 'flex items-center justify-between gap-3' : 'rounded-xl bg-mist px-3 py-3'}>
      <div className={compact ? 'min-w-0' : 'mb-2'}>
        <div className="flex items-center gap-1.5 text-sm font-bold">
          <Users className="h-4 w-4 shrink-0 text-neel-500" aria-hidden />
          Bringing friends?
        </div>
        <p className="text-xs text-slate-600">{compact ? 'Choose before you book' : 'Choose before you book. You cannot add friends later.'}</p>
      </div>
      <Segmented value={String(value)} onChange={(v) => onChange(Number(v))} options={options} className={compact ? 'shrink-0' : 'bg-white'} />
      {!compact && value > 0 && (
        <p className="mt-2 text-xs text-slate-600">
          {value > 1 ? `After booking, send this shift to your ${value} friends. Each books their own spot and gets their own pay.` : 'After booking, send this shift to your friend. They book their own spot and get their own pay.'}
        </p>
      )}
    </div>
  );
}

const friends = (n: number) => (n === 1 ? 'your friend' : `your ${n} friends`);

// After booking: who is coming along, and the link for the friends chosen while booking.
// Nobody can be added here, and once the worker sets off only the names are left.
export function InviteFriend({ b, onChange }: { b: Booking; onChange: (b: Booking) => void }) {
  const [busy, setBusy] = useState(false);
  const job = b.job!;
  const mates = b.group?.mates || [];

  // someone who came in through a friend's link
  if (b.group && !b.group.lead) {
    const waiting = mates.filter((m) => ['applied', 'standby'].includes(m.status));
    return (
      <section className="flex items-center gap-3 sheet rounded-2xl border border-line bg-white p-4">
        <Users className="h-5 w-5 shrink-0 text-mehendi-500" aria-hidden />
        <p className="text-sm">
          <span className="font-bold">You are coming with {listNames(mates.map((m) => m.name))}.</span> {waiting.length ? `The business has not said yes to ${listNames(waiting.map((m) => m.name))} yet.` : 'Everyone has their own spot and pay.'}
        </p>
      </section>
    );
  }

  const joined = mates.length;
  const open = ['applied', 'confirmed'].includes(b.status) && job.startAt > Date.now();
  const missing = open && b.invite ? Math.max(0, b.invite.friends - joined) : 0;
  const toCome = Math.min(missing, Math.max(0, (b.friendRoom ?? 0) - joined)); // spots can run out
  if (!joined && !missing) return null;

  const demoFriend = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/invite/demo`);
      onChange(r.booking);
    } catch (e) {
      toast({ title: 'Could not add the demo friend', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const link = b.invite ? `${window.location.origin}/w/jobs/${job.id}?friend=${b.invite.code}` : '';
  const message = [`Come with me to this shift: ${job.title}, ${b.employer?.name}`, whenLabel(job.startAt, job.endAt), `Work: ${workLine(job)}`, `Pay: ${inr(job.pay)} for each of us`, `Place: ${job.address}`, `Book your own spot here: ${link}`].join('\n').replace(/[\u00a0\u202f]/g, ' ');

  const copy = async () => {
    if (await copyText(message)) toast({ title: 'Copied', body: `Paste it in a message to ${friends(toCome)}.`, tone: 'green' });
    else toast({ title: 'Could not copy', body: `Send this link: ${link}`, tone: 'red' });
  };

  return (
    <section className="sheet rounded-2xl border border-line bg-white p-4">
      <h2 className="flex items-center gap-2 text-sm font-bold">
        <Users className="h-5 w-5 text-neel-500" aria-hidden />
        {joined ? 'Coming with you' : `Bringing ${friends(missing)}`}
      </h2>
      {joined > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {mates.map((m, i) => {
            const waiting = ['applied', 'standby'].includes(m.status);
            const Icon = waiting ? Clock : CheckCircle2;
            return (
              <li key={i} className="flex items-center gap-2">
                <Icon className={waiting ? 'h-4 w-4 shrink-0 text-haldi-600' : 'h-4 w-4 shrink-0 text-mehendi-500'} aria-hidden />
                <span>
                  <span className="font-semibold">{m.name}</span> {waiting ? 'is waiting for the business to say yes' : 'has booked'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {missing > toCome && (
        <p className="mt-2 text-sm text-slate-600">{toCome ? `Only ${toCome} ${toCome > 1 ? 'spots are' : 'spot is'} left for your friends now.` : `No spots are left for ${joined ? 'another friend' : friends(missing)}.`}</p>
      )}
      {toCome > 0 && b.invite && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <p className="text-sm text-slate-600">
            Send this shift to {friends(toCome)}.{' '}
            {b.invite.heldUntil > Date.now() ? (
              <span className="font-semibold text-ink">
                We keep {toCome === 1 ? 'a spot' : `${toCome} spots`} for them until {timeFmt(b.invite.heldUntil)}.
              </span>
            ) : (
              'No spot is being kept, so ask them to book soon.'
            )}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-mehendi-500 px-3 text-sm font-bold text-white hover:bg-mehendi-600">
              <MessageCircle className="h-4 w-4" aria-hidden />
              WhatsApp
            </a>
            {'share' in navigator ? (
              <Button variant="outline" className="min-h-11" onClick={() => navigator.share({ text: message }).catch(() => {})}>
                <Share2 className="h-4 w-4" aria-hidden />
                Other apps
              </Button>
            ) : (
              <Button variant="outline" className="min-h-11" onClick={copy}>
                <Copy className="h-4 w-4" aria-hidden />
                Copy
              </Button>
            )}
          </div>
          <button onClick={demoFriend} disabled={busy} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-neel-600 hover:underline">
            <FlaskConical className="h-4 w-4" aria-hidden />
            Try it: a demo friend books now
          </button>
        </div>
      )}
    </section>
  );
}
