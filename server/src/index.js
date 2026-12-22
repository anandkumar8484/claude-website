import express from 'express';
import cors from 'cors';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, loadDb, resetDb, flush } from './db.js';
import { fillDemoDetails, seedAll, topUpJobs } from './seed.js';
import { errorHandler } from './http.js';
import { initRealtime } from './realtime.js';
import { startScheduler } from './scheduler.js';
import { resumeDispatches } from './services/dispatch.js';
import { resumeBotJourneys } from './services/bots.js';
import { startDemoActivity, startDemoActivityIfQuiet } from './services/activity.js';
import authRoutes from './routes/auth.js';
import jobRoutes from './routes/jobs.js';
import bookingRoutes from './routes/bookings.js';
import chatRoutes from './routes/chat.js';
import walletRoutes from './routes/wallet.js';
import adminRoutes from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const PORT = Number(process.env.PORT) || 4000;

if (args.includes('--reset')) resetDb();
let freshSeed = false;
if (!loadDb()) {
  console.log('[seed] creating demo marketplace...');
  seedAll();
  flush();
  freshSeed = true;
} else {
  const added = topUpJobs();
  if (added) console.log(`[seed] topped up ${added} future shifts`);
}
fillDemoDetails();
if (args.includes('--seed-only')) {
  flush();
  console.log(`[seed] done: ${db.users.length} users, ${db.jobs.length} shifts`);
  process.exit(0);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '200kb' }));
app.get('/api/health', (_req, res) => res.json({ ok: true, at: Date.now() }));
for (const r of [authRoutes, jobRoutes, bookingRoutes, chatRoutes, walletRoutes, adminRoutes]) app.use('/api', r);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app in production (npm run build && npm start)
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use(errorHandler);

const server = http.createServer(app);
initRealtime(server);
startScheduler();
for (const u of db.users) {
  if (u.onboarded && u.profile?.verification === 'pending') u.profile.verification = 'verified';
  if (u.onboarded && u.business?.verification === 'pending') u.business.verification = 'verified';
}
resumeDispatches();
resumeBotJourneys();
if (!args.includes('--seed-only')) {
  if (freshSeed) startDemoActivity();
  else startDemoActivityIfQuiet();
}

server.listen(PORT, () => {
  console.log(`ShiftSathi API on http://localhost:${PORT}  (${db.users.length} users, ${db.jobs.length} shifts)`);
});

const shutdown = () => {
  try {
    flush();
  } finally {
    process.exit(0);
  }
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
