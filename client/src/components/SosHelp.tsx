import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, MessageSquareText, Phone } from 'lucide-react';
import { toast } from '../store/ui';
import { timeFmt, validMobile } from '../lib/format';
import type { LatLng } from '../lib/types';

interface Fix extends LatLng {
  accuracy: number;
  at: number;
}

const mapLink = (p: LatLng) => `https://maps.google.com/?q=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
// iPhones expect "&" before the message text and Android expects "?". An iPad calls itself a Mac.
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// The normal clipboard is blocked on pages without https, so fall back to the older way.
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.appendChild(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    return done;
  }
}

const near = (m: number) => (m >= 1000 ? `${Math.round(m / 1000)} km` : `${Math.max(5, Math.round(m))} m`);

// The emergency part of the SOS window. The page cannot send an SMS by itself, so it
// opens the phone's own SMS app with the message ready, and the worker presses Send.
export function SosHelp({ name, contact, venue }: { name: string; contact?: string; venue: LatLng & { business: string; address: string; city: string } }) {
  // Only a real reading taken now is used here, never the demo or home position on the map.
  const [fix, setFix] = useState<Fix | null>(null);
  const [problem, setProblem] = useState<'denied' | 'unavailable' | null>(null);

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setProblem('unavailable');
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setProblem(null);
        setFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp });
      },
      (e) => setProblem(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const to = contact && validMobile(contact) ? contact : null;
  // the address often has the business name and city in it already
  const place = [venue.business, venue.address, venue.city].filter((s, i, all) => s && (i === 1 || !all[1].includes(s))).join(', ');
  const message = [
    `SOS from ${name}. I need help.`,
    fix ? `I am here (${timeFmt(fix.at)}, within ${near(fix.accuracy)}): ${mapLink(fix)}` : 'My phone could not find my exact location.',
    `My shift is at ${place}: ${mapLink(venue)}`,
  ]
    .join('\n')
    .replace(/[\u00a0\u202f]/g, ' ');
  // With no number, the SMS app asks who to send to.
  const href = `sms:${to ? `+91${to}` : ''}${isApple() ? '&' : '?'}body=${encodeURIComponent(message)}`;

  const copy = async () => {
    if (await copyText(message)) toast({ title: 'Message copied', body: 'Paste it in WhatsApp or any other app.', tone: 'green' });
    else toast({ title: 'Could not copy', body: 'Press and hold the message to copy it.', tone: 'red' });
  };

  return (
    <>
      <a href="tel:112" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-sindoor-500 font-bold text-white hover:bg-sindoor-600">
        <Phone className="h-5 w-5" aria-hidden />
        Call 112 (emergency)
      </a>

      <section className="rounded-2xl border border-line p-3">
        <a href={href} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-neel-600 px-3 py-2 text-center font-bold text-white hover:bg-neel-700">
          <MessageSquareText className="h-5 w-5 shrink-0" aria-hidden />
          {to ? `Text my location to ${to.slice(0, 5)} ${to.slice(5)}` : 'Text my location to someone'}
        </a>
        <p className="mt-2 text-sm font-semibold">Your SMS app opens with this message. Press Send there.</p>
        <p className="mt-2 select-text whitespace-pre-line break-words rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{message}</p>
        <p className="mt-2 text-sm text-slate-600" role="status">
          {fix
            ? `Location found, within ${near(fix.accuracy)}.`
            : problem === 'denied'
              ? 'Location is off for this site, so the message gives only the venue. Turn location on to add where you are.'
              : problem
                ? 'Your phone could not find you yet, so the message gives only the venue. You can send it now.'
                : 'Finding where you are. You can send now with only the venue.'}
        </p>
        {!to && (
          <p className="mt-2 text-sm text-slate-600">
            {contact ? 'Your saved emergency number is not a full mobile number.' : 'You have no emergency contact saved.'} Pick a person in your SMS app, or{' '}
            <Link to="/w/profile" className="font-semibold text-neel-600 hover:underline">
              save a number for next time
            </Link>
            .
          </p>
        )}
        <button type="button" onClick={copy} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-neel-600 hover:underline">
          <Copy className="h-4 w-4" aria-hidden />
          Copy the message
        </button>
      </section>
    </>
  );
}
