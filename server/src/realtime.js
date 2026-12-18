// Socket.io: live location, typing indicators and WebRTC call signaling.
// Rooms: user:<id> (personal), job:<id> (everyone tracking a shift), admin.
import { Server } from 'socket.io';
import { db, getUser, getJob, getBooking, save } from './db.js';
import { setIO, trackConnection, isConnected, emitTo, emitJob } from './core.js';
import { updateWorkerLocation } from './services/shifts.js';
import { postMessage } from './services/chat.js';

const displayName = (u) => (u.role === 'employer' ? u.business?.name || u.name : u.name);

// Calls are only allowed between people who share a booking (no cold calls, no
// number exposure - the platform is the switchboard, like masked calling).
function sharedBooking(a, bId) {
  return db.bookings.find(
    (b) => (b.workerId === a && b.employerId === bId) || (b.workerId === bId && b.employerId === a),
  );
}

function canWatch(user, job) {
  if (user.role === 'admin' || job.employerId === user.id) return true;
  return db.bookings.some((b) => b.jobId === job.id && b.workerId === user.id && ['confirmed', 'on_the_way', 'arrived', 'checked_in', 'completed'].includes(b.status));
}

export function initRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: true, credentials: true }, pingInterval: 20000 });
  setIO(io);

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const s = token && db.sessions[token];
    if (!s) return next(new Error('unauthorized'));
    socket.data.userId = s.userId;
    next();
  });

  io.on('connection', (socket) => {
    const user = getUser(socket.data.userId);
    if (!user) return socket.disconnect(true);
    socket.join(`user:${user.id}`);
    if (user.role === 'admin') socket.join('admin');
    trackConnection(user.id, 1);

    socket.on('job:watch', (jobId) => {
      const job = getJob(jobId);
      if (!job || !canWatch(user, job)) return;
      socket.join(`job:${jobId}`);
      // snapshot of everyone currently moving for this job
      for (const b of db.bookings) {
        if (b.jobId !== jobId || !b.lastLocation || !['on_the_way', 'arrived', 'checked_in'].includes(b.status)) continue;
        const w = getUser(b.workerId);
        socket.emit('location', { role: 'worker', userId: w.id, bookingId: b.id, name: w.name, ...b.lastLocation, eta: b.eta, distanceKm: b.distanceLeftKm, status: b.status });
      }
      if (job.employerLive && Date.now() - job.employerLive.at < 10 * 60000) {
        socket.emit('location', { role: 'employer', userId: job.employerId, jobId, name: displayName(getUser(job.employerId)), ...job.employerLive });
      }
    });

    socket.on('job:unwatch', (jobId) => socket.leave(`job:${jobId}`));

    socket.on('location:update', (p = {}) => {
      const lat = Number(p.lat);
      const lng = Number(p.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (user.role === 'worker') {
        const b = p.bookingId ? getBooking(p.bookingId) : null;
        const tracked = b && b.workerId === user.id && ['on_the_way', 'arrived', 'checked_in'].includes(b.status) ? b : null;
        const eta = Number.isFinite(Number(p.eta)) ? Math.max(0, Math.round(Number(p.eta))) : undefined;
        updateWorkerLocation(user, tracked, { lat, lng, heading: p.heading }, tracked ? eta : undefined);
      } else if (user.role === 'employer' && p.jobId) {
        const job = getJob(p.jobId);
        if (!job || job.employerId !== user.id) return;
        job.employerLive = { lat, lng, at: Date.now() };
        emitJob(job.id, 'location', { role: 'employer', userId: user.id, jobId: job.id, name: displayName(user), lat, lng, at: Date.now() });
      }
    });

    socket.on('location:stop', (p = {}) => {
      if (user.role !== 'employer' || !p.jobId) return;
      const job = getJob(p.jobId);
      if (!job || job.employerId !== user.id) return;
      job.employerLive = null;
      emitJob(job.id, 'location:stop', { role: 'employer', userId: user.id, jobId: job.id });
      save();
    });

    socket.on('chat:typing', ({ convoId } = {}) => {
      const b = getBooking(convoId);
      if (!b || (b.workerId !== user.id && b.employerId !== user.id)) return;
      const other = b.workerId === user.id ? b.employerId : b.workerId;
      emitTo(other, 'chat:typing', { convoId, userId: user.id });
    });

    // ---- WebRTC signaling
    socket.on('call:offer', ({ to, sdp, convoId, callId } = {}) => {
      const target = getUser(to);
      if (!target || !sharedBooking(user.id, to)) return socket.emit('call:unavailable', { callId, reason: 'not_allowed' });
      if (target.isBot || !isConnected(to)) {
        setTimeout(() => socket.emit('call:unavailable', { callId, reason: target.isBot ? 'simulated' : 'offline' }), 4500);
        if (convoId && getBooking(convoId)) postMessage(getBooking(convoId), null, `Missed voice call from ${displayName(user)}`, { type: 'call' });
        return;
      }
      emitTo(to, 'call:incoming', { callId, convoId, sdp, from: { id: user.id, name: displayName(user), role: user.role } });
    });
    socket.on('call:answer', ({ to, sdp, callId } = {}) => emitTo(to, 'call:answer', { from: user.id, sdp, callId }));
    socket.on('call:ice', ({ to, candidate, callId } = {}) => emitTo(to, 'call:ice', { from: user.id, candidate, callId }));
    socket.on('call:reject', ({ to, callId } = {}) => emitTo(to, 'call:rejected', { from: user.id, callId }));
    socket.on('call:end', ({ to, callId, convoId, duration } = {}) => {
      emitTo(to, 'call:end', { from: user.id, callId });
      const b = convoId && getBooking(convoId);
      if (b && (b.workerId === user.id || b.employerId === user.id)) {
        const secs = Math.max(0, Math.round(Number(duration) || 0));
        const text = secs ? `Voice call, ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'Voice call not answered';
        postMessage(b, null, text, { type: 'call' });
      }
    });

    socket.on('disconnect', () => trackConnection(user.id, -1));
  });

  return io;
}
