import { Router } from 'express';
import { db, save, getUser, getJob } from '../db.js';
import { HttpError } from '../core.js';
import { ah, auth } from '../http.js';
import { conversationsFor, canAccessConvo, messagesFor, postMessage, systemMessage, markRead } from '../services/chat.js';
import { employerMini, publicUser } from '../services/views.js';

const r = Router();
const PHONE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g; // Indian mobile numbers
const fail = (s, m) => {
  throw new HttpError(s, m);
};

r.get('/chats', auth, (req, res) => res.json({ conversations: conversationsFor(req.user) }));

r.get(
  '/chats/:id',
  auth,
  ah((req, res) => {
    const b = canAccessConvo(req.user, req.params.id);
    if (!b) fail(404, 'Conversation not found.');
    const job = getJob(b.jobId);
    const otherId = b.workerId === req.user.id ? b.employerId : b.workerId;
    const other = getUser(otherId);
    res.json({
      convo: {
        id: b.id,
        bookingStatus: b.status,
        jobId: b.jobId,
        jobTitle: job?.title,
        startAt: job?.startAt,
        address: job?.address,
        other: other.role === 'employer' ? { ...employerMini(other), role: 'employer' } : { ...publicUser(other), role: 'worker' },
      },
      messages: messagesFor(b.id),
    });
  }),
);

r.post(
  '/chats/:id/messages',
  auth,
  ah((req, res) => {
    const b = canAccessConvo(req.user, req.params.id);
    if (!b) fail(404, 'Conversation not found.');
    const text = String(req.body.text || '').trim();
    if (!text) fail(400, 'Type a message first.');
    // Numbers stay private, and a deal made outside the app has no replacement or pay protection
    const safe = text.replace(PHONE, '[number hidden]');
    const message = postMessage(b, req.user, safe);
    if (safe !== text) systemMessage(b, 'Phone numbers are hidden. Use Call in the app instead. Replacement cover and same-night pay only work for shifts booked here.');
    res.json({ message });
  }),
);

r.post(
  '/chats/:id/read',
  auth,
  ah((req, res) => {
    const b = canAccessConvo(req.user, req.params.id);
    if (!b) fail(404, 'Conversation not found.');
    markRead(b.id, req.user.id);
    res.json({ ok: true });
  }),
);

r.get('/notifications', auth, (req, res) => {
  const mine = db.notifications.filter((n) => n.userId === req.user.id);
  res.json({ notifications: mine.slice(-80).reverse(), unread: mine.filter((n) => !n.read).length });
});

r.post('/notifications/read-all', auth, (req, res) => {
  for (const n of db.notifications) if (n.userId === req.user.id) n.read = true;
  save();
  res.json({ ok: true });
});

r.post('/notifications/:id/read', auth, (req, res) => {
  const n = db.notifications.find((x) => x.id === req.params.id && x.userId === req.user.id);
  if (n) n.read = true;
  save();
  res.json({ ok: true });
});

export default r;
