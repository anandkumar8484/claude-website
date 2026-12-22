// Sign-in with phone + OTP (like every Indian consumer app), then role-based
// onboarding. Workers: KYC, skills, travel radius, UPI. Employers: business
// details, location pin, GST. In production OTP goes via SMS/WhatsApp (MSG91,
// Gupshup) and KYC via DigiLocker / Aadhaar offline e-KYC.
import { Router } from 'express';
import crypto from 'node:crypto';
import { db, uid, save, getUser } from '../db.js';
import { CATEGORIES, CITIES, cityByName, nearestCity, RULES } from '../config.js';
import { HttpError, notify, logEvent } from '../core.js';
import { ah, auth, requireRole, num } from '../http.js';
import { selfUser, publicUser } from '../services/views.js';
import { statsOf, isSuspended } from '../services/reliability.js';
import { payFromPlatform } from '../services/wallet.js';
import { GENDERS } from '../services/spots.js';

const r = Router();
const fail = (s, m) => {
  throw new HttpError(s, m);
};
const DEMO_PHONES = ['9000000000', '9000000001', '9000000002'];

const normalizePhone = (p) => String(p || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');

function newSession(user) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: user.id, at: Date.now() };
  save();
  return token;
}

r.post(
  '/auth/otp',
  ah((req, res) => {
    const phone = normalizePhone(req.body.phone);
    if (!/^[6-9]\d{9}$/.test(phone)) fail(400, 'Enter a valid 10-digit mobile number.');
    const otp = DEMO_PHONES.includes(phone) ? '1234' : String(crypto.randomInt(1000, 9999));
    db.otps[phone] = { otp, at: Date.now(), tries: 0 };
    const existing = db.users.find((u) => u.phone === phone);
    res.json({ ok: true, demoOtp: otp, existingRole: existing?.role || null });
  }),
);

r.post(
  '/auth/verify',
  ah((req, res) => {
    const phone = normalizePhone(req.body.phone);
    const rec = db.otps[phone];
    if (!rec || Date.now() - rec.at > 10 * 60000) fail(400, 'This OTP has expired. Request a new one.');
    if (rec.tries >= 5) fail(429, 'Too many wrong attempts. Request a new OTP.');
    if (rec.otp !== String(req.body.otp || '').trim()) {
      rec.tries += 1;
      fail(400, 'Wrong OTP. Check the 4-digit code and try again.');
    }
    delete db.otps[phone];
    let user = db.users.find((u) => u.phone === phone);
    let isNew = false;
    if (!user) {
      const role = req.body.role;
      if (!['worker', 'employer'].includes(role)) fail(400, 'Choose whether you want work or want to hire.');
      user = { id: uid('usr'), role, phone, name: '', city: null, createdAt: Date.now(), onboarded: false, wallet: { balance: 0, escrow: 0 }, reviews: [] };
      statsOf(user);
      db.users.push(user);
      isNew = true;
      logEvent('signup', `New ${role} signed up`, { role });
    }
    res.json({ token: newSession(user), user: selfUser(user), isNew });
  }),
);

r.post(
  '/auth/demo',
  ah((req, res) => {
    const as = req.body.as;
    const user = db.users.find((u) => u.isDemo && u.role === as);
    if (!user) fail(404, 'Demo account not found. Run npm run seed to recreate demo data.');
    res.json({ token: newSession(user), user: selfUser(user) });
  }),
);

r.post('/auth/logout', auth, (req, res) => {
  const token = (req.headers.authorization || '').slice(7);
  delete db.sessions[token];
  save();
  res.json({ ok: true });
});

r.get('/me', auth, (req, res) => res.json({ user: selfUser(req.user) }));

function resolveHome(body) {
  const lat = num(body.home?.lat, NaN);
  const lng = num(body.home?.lng, NaN);
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  const c = cityByName(body.city);
  if (c) return { lat: c.lat, lng: c.lng };
  fail(400, 'Pick your city or drop a pin on the map.');
}

r.put(
  '/me/onboarding',
  auth,
  ah((req, res) => {
    const u = req.user;
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (name.length < 2) fail(400, 'Enter your full name.');
    const home = resolveHome(b);
    u.name = name.slice(0, 60);
    u.home = home;
    u.location = { ...home, at: Date.now() };
    u.city = cityByName(b.city)?.name || nearestCity(home).name;

    if (u.role === 'worker') {
      const age = num(b.age, 0);
      if (age < RULES.minAge) fail(400, `You must be ${RULES.minAge} or older to take shifts. This keeps everyone legally safe.`);
      const skills = (b.skills || []).filter((s) => CATEGORIES.some((c) => c.id === s));
      if (!skills.length) fail(400, 'Pick at least one kind of work.');
      u.profile = {
        age,
        gender: GENDERS.includes(b.gender) ? b.gender : null,
        student: !!b.student,
        college: b.student ? String(b.college || '').slice(0, 80) : null,
        skills,
        languages: (b.languages || []).slice(0, 6),
        radiusKm: Math.min(50, Math.max(2, num(b.radiusKm, 10))),
        bio: String(b.bio || '').slice(0, 280),
        upi: String(b.upi || '').slice(0, 60),
        idType: b.idType || 'Aadhaar (DigiLocker)',
        verification: 'pending',
        autoPayout: true,
        emergencyContact: String(b.emergencyContact || '').slice(0, 20),
      };
      u.alerts = { enabled: true, categories: skills, radiusKm: u.profile.radiusKm, minPay: 0 };
      u.online = false;
      setTimeout(() => {
        u.profile.verification = 'verified';
        notify(u.id, { type: 'account', title: 'ID verified', body: 'You can now book shifts in one tap. Businesses see the verified badge next to your name.', link: '/w' });
        save();
      }, 6000);
      notify(u.id, { type: 'account', title: `Welcome to ShiftSathi, ${name.split(' ')[0]}`, body: 'Your ID check takes a moment. After that, any shift with a Book button is yours in one tap.', link: '/w' });
    } else if (u.role === 'employer') {
      const businessName = String(b.businessName || '').trim();
      if (businessName.length < 2) fail(400, 'Enter your business name.');
      u.business = {
        name: businessName.slice(0, 80),
        type: String(b.businessType || 'Shop').slice(0, 40),
        categories: (b.categories || []).filter((s) => CATEGORIES.some((c) => c.id === s)),
        address: String(b.address || '').slice(0, 140) || `${u.city}`,
        gstin: String(b.gstin || '').toUpperCase().slice(0, 15),
        verification: 'pending',
        plan: 'free',
      };
      setTimeout(() => {
        u.business.verification = 'verified';
        notify(u.id, { type: 'account', title: 'Business verified', body: 'Workers now see a verified badge on your shifts.', link: '/e' });
        save();
      }, 6000);
      payFromPlatform(u, 'promo', 1000, { note: 'Welcome credit for your first shifts' });
      notify(u.id, { type: 'account', title: '₹1,000 welcome credit added', body: 'Use it towards wages for your first shifts. Post a shift to get started.', link: '/e/post' });
    }
    u.onboarded = true;
    logEvent('onboarded', `${u.role === 'employer' ? u.business.name : u.name} joined as ${u.role} in ${u.city}`, { role: u.role });
    save();
    res.json({ user: selfUser(u) });
  }),
);

r.patch(
  '/me',
  auth,
  ah((req, res) => {
    const u = req.user;
    const b = req.body || {};
    if (b.name) u.name = String(b.name).slice(0, 60);
    if (u.role === 'worker' && b.profile) {
      const p = b.profile;
      u.profile = { ...u.profile };
      if (GENDERS.includes(p.gender)) u.profile.gender = p.gender;
      if (p.skills) u.profile.skills = p.skills.filter((s) => CATEGORIES.some((c) => c.id === s));
      if (p.languages) u.profile.languages = p.languages.slice(0, 6);
      if (p.radiusKm) u.profile.radiusKm = Math.min(50, Math.max(2, num(p.radiusKm, 10)));
      if (p.bio !== undefined) u.profile.bio = String(p.bio).slice(0, 280);
      if (p.upi !== undefined) u.profile.upi = String(p.upi).slice(0, 60);
      if (p.autoPayout !== undefined) u.profile.autoPayout = !!p.autoPayout;
      if (p.emergencyContact !== undefined) u.profile.emergencyContact = String(p.emergencyContact).replace(/\D/g, '').slice(0, 10);
      if (p.college !== undefined) u.profile.college = String(p.college).slice(0, 80);
    }
    if (u.role === 'worker' && b.alerts) {
      u.alerts = {
        enabled: !!b.alerts.enabled,
        categories: (b.alerts.categories || []).filter((s) => CATEGORIES.some((c) => c.id === s)),
        radiusKm: Math.min(50, Math.max(1, num(b.alerts.radiusKm, 15))),
        minPay: Math.max(0, num(b.alerts.minPay, 0)),
      };
    }
    if (u.role === 'employer' && b.business) {
      u.business = { ...u.business };
      if (b.business.address) u.business.address = String(b.business.address).slice(0, 140);
      if (b.business.gstin !== undefined) u.business.gstin = String(b.business.gstin).toUpperCase().slice(0, 15);
      if (b.business.name) u.business.name = String(b.business.name).slice(0, 80);
    }
    if (b.home && Number.isFinite(num(b.home.lat, NaN))) {
      u.home = { lat: num(b.home.lat), lng: num(b.home.lng) };
      u.city = nearestCity(u.home).name;
    }
    save();
    res.json({ user: selfUser(u) });
  }),
);

// "Go online" - exactly like a captain going on duty. Only online workers
// receive urgent dispatch offers.
r.post(
  '/me/online',
  auth,
  requireRole('worker'),
  ah((req, res) => {
    const u = req.user;
    const online = !!req.body.online;
    if (online && isSuspended(u)) fail(403, 'Your account is paused, so you cannot go online yet.');
    if (online && !u.onboarded) fail(400, 'Finish your profile first.');
    u.online = online;
    const lat = num(req.body.lat, NaN);
    if (Number.isFinite(lat)) u.location = { lat, lng: num(req.body.lng), at: Date.now() };
    logEvent(online ? 'online' : 'offline', `${u.name} went ${online ? 'online' : 'offline'} in ${u.city}`);
    save();
    res.json({ user: selfUser(u) });
  }),
);

r.post(
  '/me/location',
  auth,
  ah((req, res) => {
    const lat = num(req.body.lat, NaN);
    const lng = num(req.body.lng, NaN);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) fail(400, 'Invalid location.');
    req.user.location = { lat, lng, at: Date.now() };
    save();
    res.json({ ok: true, city: nearestCity({ lat, lng }).name });
  }),
);

r.get(
  '/users/:id',
  auth,
  ah((req, res) => {
    const u = getUser(req.params.id);
    if (!u || u.role === 'admin') fail(404, 'Profile not found.');
    res.json({ user: publicUser(u, { withReviews: true }) });
  }),
);

export default r;
export { CITIES };
