import { useState } from 'react';
import { CheckCircle2, Clock, Copy, FlaskConical, MessageCircle, Share2, Users } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useAuth } from '../store/auth';
import { toast } from '../store/ui';
import { inr, timeFmt, whenLabel } from '../lib/format';
import { listNames, workLine } from '../lib/work';
import { copyText } from '../lib/share';
import { Button, Segmented } from './ui';
import type { Booking } from '../lib/types';

/** None, 1, 2, 3: never more friends than the shift has spots for */
export const friendOptions = (max: number, min = 0) => Array.from({ length: max - min + 1 }, (_, i) => ({ value: String(min + i), label: min + i ? String(min + i) : 'None' }));

const friends = (n: number) => (n === 1 ? 'your friend' : `your ${n} friends`);

// Coming alone or as a group. Friends get one link to the same shift and each books for
// themselves, so everyone has their own ID check and pay.
export function InviteFriend({ b, onChange }: { b: Booking; onChange: (b: Booking) => void }) {
  const max = useAuth((s) => s.meta)!.rules.friends.max;
  const [busy, setBusy] = useState<string | null>(null);
  const job = b.job!;
  const mates = b.group?.mates || [];

  // someone who came in through a friend's link
  if (b.group && !b.group.lead) {
    const waiting = mates.filter((m) => ['applied', 'standby'].includes(m.status));
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4">
        <Users className="h-5 w-5 shrink-0 text-mehendi-500" aria-hidden />
        <p className="text-sm">
          <span className="font-bold">You are coming with {listNames(mates.map((m) => m.name))}.</span> {waiting.length ? `The business has not said yes to ${listNames(waiting.map((m) => m.name))} yet.` : 'Everyone has their own spot and pay.'}
        </p>
      </section>
    );
  }

  const joined = mates.length;
  const room = b.friendRoom ?? 0;
  if (!joined && !room) {
    // the business allows friends, but every spot is taken
    if (!job.friends || !['applied', 'confirmed', 'on_the_way'].includes(b.status) || job.startAt <= Date.now()) return null;
    return (
      <p className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 text-sm text-slate-600">
        <Users className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
        No spots are left on this shift, so you cannot bring a friend.
      </p>
    );
  }
  const most = Math.max(room, joined);
  const want = b.invite ? Math.max(joined, Math.min(most, b.invite.friends)) : joined;
  const toCome = want - joined;

  const send = async (path: string, key: string, body?: object) => {
    setBusy(key);
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/${path}`, body);
      onChange(r.booking);
    } catch (e) {
      toast({ title: 'Could not change that', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };

  const link = b.invite ? `${window.location.origin}/w/jobs/${job.id}?friend=${b.invite.code}` : '';
  const message = [`Come with me to this shift: ${job.title}, ${b.employer?.name}`, whenLabel(job.startAt, job.endAt), `Work: ${workLine(job)}`, `Pay: ${inr(job.pay)} for each of us`, `Place: ${job.address}`, `Book your own spot here: ${link}`].join('\n').replace(/[\u00a0\u202f]/g, ' ');

  const copy = async () => {
    if (await copyText(message)) toast({ title: 'Copied', body: `Paste it in a message to ${friends(toCome)}.`, tone: 'green' });
    else toast({ title: 'Could not copy', body: `Send this link: ${link}`, tone: 'red' });
  };

  return (
    <section className="rounded-2xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Users className="h-5 w-5 text-neel-500" aria-hidden />
          {most > joined ? 'How many friends are coming?' : 'Coming with you'}
        </h2>
        {most > joined && <Segmented value={String(want)} onChange={(v) => !busy && v !== String(want) && send('invite', 'count', { friends: Number(v) })} options={friendOptions(most, joined)} />}
      </div>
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
      {!toCome && joined > 0 && room <= joined && <p className="mt-2 text-sm text-slate-600">{joined >= max ? 'That is the most friends one worker can bring.' : 'No spots are left for another friend.'}</p>}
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
          <button onClick={() => send('invite/demo', 'demo')} disabled={!!busy} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-neel-600 hover:underline">
            <FlaskConical className="h-4 w-4" aria-hidden />
            Try it: a demo friend books now
          </button>
        </div>
      )}
    </section>
  );
}
