import { db, getUser } from './db.js';
import { HttpError } from './core.js';

// Wrap async route handlers so thrown HttpErrors become JSON responses
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function authOptional(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  const s = token && db.sessions[token];
  if (s) req.user = getUser(s.userId);
  next();
}

export function auth(req, res, next) {
  authOptional(req, res, () => {
    if (!req.user) return next(new HttpError(401, 'Please sign in again.'));
    next();
  });
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this.'));
    next();
  };

export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'Something went wrong', ...err.extra });
}

export const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
