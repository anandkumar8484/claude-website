import { useState } from 'react';
import { Copy, FlaskConical, MessageCircle, Share2, Users } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { toast } from '../store/ui';
import { inr, timeFmt, whenLabel } from '../lib/format';
import { workLine } from '../lib/work';
import { copyText } from '../lib/share';
import { Button, Segmented } from './ui';
import type { Booking } from '../lib/types';

export const PAIR_OPTIONS: { value: 'alone' | 'pair'; label: string }[] = [
  { value: 'alone', label: 'Alone' },
  { value: 'pair', label: 'With a friend' },
];

// Coming alone or as a pair. The friend gets a link to the same shift and books for
// themselves, so each has their own ID check, code and pay.
export function InviteFriend({ b, onChange }: { b: Booking; onChange: (b: Booking) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const job = b.job!;

  if (b.pair) {
    const waiting = ['applied', 'standby'].includes(b.pair.status);
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4">
        <Users className="h-5 w-5 shrink-0 text-mehendi-500" aria-hidden />
        <p className="text-sm">
          <span className="font-bold">You are coming with {b.pair.name}.</span> {waiting ? 'The business has not said yes to them yet.' : 'They have their own spot, code and pay.'}
        </p>
      </section>
    );
  }
  if (!b.canInvite && !b.invite) return null;

  const send = async (path: string, key: string) => {
    setBusy(key);
    try {
      const r = await api.post<{ booking: Booking }>(`/bookings/${b.id}/${path}`);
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
    if (await copyText(message)) toast({ title: 'Copied', body: 'Paste it in a message to your friend.', tone: 'green' });
    else toast({ title: 'Could not copy', body: `Send your friend this link: ${link}`, tone: 'red' });
  };

  return (
    <section className="rounded-2xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Users className="h-5 w-5 text-neel-500" aria-hidden />
          Are you coming alone?
        </h2>
        <Segmented value={b.invite ? 'pair' : 'alone'} onChange={(v) => !busy && (v === 'pair') !== !!b.invite && send(v === 'pair' ? 'invite' : 'alone', v)} options={PAIR_OPTIONS} />
      </div>
      {b.invite && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <p className="text-sm text-slate-600">
            Send this shift to your friend. {b.invite.heldUntil > Date.now() ? <span className="font-semibold text-ink">We keep a spot for them until {timeFmt(b.invite.heldUntil)}.</span> : 'No spot is being kept, so ask them to book soon.'}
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
