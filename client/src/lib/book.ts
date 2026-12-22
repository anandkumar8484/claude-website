import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errMsg } from './api';
import { toast } from '../store/ui';
import type { BookingStatus, Job } from './types';

/** What one tap on this shift does for this worker */
export function bookLabel(job: Job) {
  if (job.bookable) return 'Book';
  return job.slotsLeft > 0 ? 'Apply' : 'Waitlist';
}

// One-tap booking, shared by the shift cards and the shift page. A confirmed
// booking opens the shift, which says so and offers the undo; anything else stays put and says what happens next.
export function useBook(onApplied?: (jobId: string, b: { id: string; status: BookingStatus }) => void) {
  const nav = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);

  const book = async (job: Job, extra: { note?: string; withFriend?: boolean; friendCode?: string } = {}) => {
    setBusy(job.id);
    try {
      const { booking } = await api.post<{ booking: { id: string; status: BookingStatus } }>(`/jobs/${job.id}/apply`, extra);
      if (booking.status === 'confirmed') {
        nav(`/w/shifts/${booking.id}`);
      } else {
        toast({ title: job.slotsLeft > 0 ? 'Applied' : 'You are on the waitlist', body: 'You get an alert the moment the business says yes.', tone: 'green' });
        onApplied?.(job.id, booking);
      }
    } catch (e) {
      toast({ title: 'Could not book this shift', body: errMsg(e), tone: 'red' });
    } finally {
      setBusy(null);
    }
  };
  return { book, busy };
}
