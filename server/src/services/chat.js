// In-app chat. One conversation per booking (job + worker + employer),
// so people talk without ever exchanging phone numbers.
import { db, uid, save, getUser, getBooking } from '../db.js';
import { emitTo } from '../core.js';
import { botChatReply } from './bots.js';

export const partiesOf = (b) => [b.workerId, b.employerId];

export function postMessage(b, from, text, { type = 'text' } = {}) {
  const m = {
    id: uid('msg'),
    convoId: b.id,
    from: from ? from.id : 'system',
    text: String(text).slice(0, 1000),
    type,
    at: Date.now(),
    readBy: from ? [from.id] : [],
  };
  db.messages.push(m);
  for (const p of partiesOf(b)) emitTo(p, 'chat:message', m);
  if (from && type === 'text') {
    const otherId = partiesOf(b).find((p) => p !== from.id);
    const other = getUser(otherId);
    if (other?.isBot) botChatReply(b, other, text);
  }
  save();
  return m;
}

export const systemMessage = (b, text) => postMessage(b, null, text, { type: 'system' });

export function messagesFor(convoId) {
  return db.messages.filter((m) => m.convoId === convoId);
}

export function markRead(convoId, userId) {
  for (const m of db.messages) {
    if (m.convoId === convoId && !m.readBy.includes(userId)) m.readBy.push(userId);
  }
  save();
}

export function conversationsFor(user) {
  const mine = db.bookings.filter((b) => b.workerId === user.id || b.employerId === user.id);
  const byConvo = new Map();
  for (const m of db.messages) {
    if (!byConvo.has(m.convoId)) byConvo.set(m.convoId, { last: null, unread: 0 });
    const c = byConvo.get(m.convoId);
    c.last = m;
    if (!m.readBy.includes(user.id) && m.from !== user.id) c.unread++;
  }
  return mine
    .filter((b) => byConvo.has(b.id))
    .map((b) => {
      const c = byConvo.get(b.id);
      const otherId = b.workerId === user.id ? b.employerId : b.workerId;
      const other = getUser(otherId);
      const job = db.jobs.find((j) => j.id === b.jobId);
      return {
        id: b.id,
        bookingStatus: b.status,
        jobId: b.jobId,
        jobTitle: job?.title,
        startAt: job?.startAt,
        other: other
          ? { id: other.id, name: other.role === 'employer' ? other.business?.name || other.name : other.name, role: other.role, isBot: !!other.isBot }
          : null,
        last: c.last,
        unread: c.unread,
      };
    })
    .sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0));
}

export function canAccessConvo(user, convoId) {
  const b = getBooking(convoId);
  if (!b) return null;
  if (user.role === 'admin' || b.workerId === user.id || b.employerId === user.id) return b;
  return null;
}
