// A tiny document store: everything lives in memory and is flushed to
// data/db.json. The access patterns (find by id, filter by owner, geo radius)
// map 1:1 onto Postgres + PostGIS + Redis in production - see docs/ARCHITECTURE.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '../data');
const FILE = path.join(DATA_DIR, 'db.json');

const empty = () => ({
  version: 1,
  seededAt: null,
  users: [],
  jobs: [],
  bookings: [],
  messages: [],
  notifications: [],
  transactions: [],
  events: [],
  dispatches: [],
  sessions: {},
  otps: {},
});

export const db = empty();

export function loadDb() {
  if (!fs.existsSync(FILE)) return false;
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    Object.assign(db, empty(), data);
    return true;
  } catch (e) {
    console.warn('[db] could not read db.json, starting fresh:', e.message);
    return false;
  }
}

export function resetDb() {
  Object.assign(db, empty());
  if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
}

let timer = null;
export function save() {
  if (timer) return;
  timer = setTimeout(flush, 600);
}

export function flush() {
  clearTimeout(timer);
  timer = null;
  // keep the file small: trim append-only collections
  if (db.events.length > 400) db.events.splice(0, db.events.length - 400);
  if (db.notifications.length > 6000) db.notifications.splice(0, db.notifications.length - 6000);
  if (db.messages.length > 20000) db.messages.splice(0, db.messages.length - 20000);
  db.dispatches = db.dispatches.filter((d) => d.status === 'searching' || Date.now() - d.startedAt < 86400000);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, FILE);
}

export const uid = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
export const findById = (coll, id) => db[coll].find((x) => x.id === id);
export const getUser = (id) => db.users.find((u) => u.id === id);
export const getJob = (id) => db.jobs.find((j) => j.id === id);
export const getBooking = (id) => db.bookings.find((b) => b.id === id);
export const bookingsForJob = (jobId) => db.bookings.filter((b) => b.jobId === jobId);
