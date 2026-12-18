import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { create } from 'zustand';

let socket: Socket | null = null;

// bumps whenever a new socket is created so hooks re-subscribe
export const useSocketStore = create<{ version: number; connected: boolean }>(() => ({ version: 0, connected: false }));

export function connectSocket(token: string) {
  socket?.disconnect();
  // Start with plain HTTP requests and upgrade to a websocket when the host allows it,
  // so live updates also work behind proxies and free hosts that block websockets.
  socket = io({ auth: { token }, transports: ['polling', 'websocket'] });
  socket.on('connect', () => useSocketStore.setState({ connected: true }));
  socket.on('disconnect', () => useSocketStore.setState({ connected: false }));
  useSocketStore.setState((s) => ({ version: s.version + 1 }));
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  useSocketStore.setState((s) => ({ version: s.version + 1, connected: false }));
}

export const getSocket = () => socket;

export function emit(event: string, payload?: unknown) {
  socket?.emit(event, payload);
}

export function useSocketEvent<T = unknown>(event: string, handler: (payload: T) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  const version = useSocketStore((s) => s.version);
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const fn = (p: T) => ref.current(p);
    s.on(event, fn);
    return () => {
      s.off(event, fn);
    };
  }, [event, version]);
}

// Join the realtime room of a shift (and re-join after reconnects)
export function useWatchJob(jobId: string | undefined) {
  const version = useSocketStore((s) => s.version);
  useEffect(() => {
    const s = socket;
    if (!s || !jobId) return;
    const join = () => s.emit('job:watch', jobId);
    join();
    s.on('connect', join);
    return () => {
      s.off('connect', join);
      s.emit('job:unwatch', jobId);
    };
  }, [jobId, version]);
}
