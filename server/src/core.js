// Cross-cutting plumbing: realtime fan-out, notifications and the ops event log.
// In production: Socket.io with the Redis adapter, FCM/APNs/WhatsApp for push,
// Kafka (or Redis Streams) for the event log.
import { db, uid, save } from './db.js';

let io = null;
const connections = new Map(); // userId -> open socket count

export function setIO(server) {
  io = server;
}

export function trackConnection(userId, delta) {
  const n = (connections.get(userId) || 0) + delta;
  if (n <= 0) connections.delete(userId);
  else connections.set(userId, n);
}

export const isConnected = (userId) => connections.has(userId);

export function emitTo(userId, event, payload) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitJob(jobId, event, payload) {
  io?.to(`job:${jobId}`).emit(event, payload);
}

export function emitAdmin(event, payload) {
  io?.to('admin').emit(event, payload);
}

export function notify(userId, { type = 'info', title, body = '', link = null, priority = 'normal' }) {
  const n = { id: uid('ntf'), userId, type, title, body, link, priority, at: Date.now(), read: false };
  db.notifications.push(n);
  emitTo(userId, 'notification', n);
  save();
  return n;
}

export function logEvent(type, text, meta = {}) {
  const e = { id: uid('evt'), type, text, at: Date.now(), ...meta };
  db.events.push(e);
  emitAdmin('admin:event', e);
  save();
  return e;
}

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra; // sent along with the message, for example how much money is missing
  }
}

export const fail = (status, message) => {
  throw new HttpError(status, message);
};
