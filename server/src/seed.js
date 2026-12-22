// Seed data: employers, workers and shifts across 16 Indian cities, plus
// three ready-made demo accounts (worker, employer, ops admin).
import crypto from 'node:crypto';
import { db, uid, save } from './db.js';
import { CITIES, CATEGORIES, PLANS, nearestCity, suggestPay } from './config.js';
import { randomNear, roadKm, pickTravelMode } from './geo.js';
import { statsOf } from './services/reliability.js';

const FIRST = ['Rahul', 'Aman', 'Priya', 'Sneha', 'Rohit', 'Vikas', 'Anjali', 'Pooja', 'Arjun', 'Karan', 'Neha', 'Ritika', 'Sahil', 'Deepak', 'Suresh', 'Imran', 'Faizan', 'Ayesha', 'Sana', 'Manish', 'Ravi', 'Kavya', 'Divya', 'Harsh', 'Nikhil', 'Tanvi', 'Meera', 'Yash', 'Abhishek', 'Shubham', 'Gaurav', 'Ankit', 'Simran', 'Jaspreet', 'Lakshmi', 'Arun', 'Karthik', 'Vignesh', 'Swati', 'Rakesh', 'Sourav', 'Ritu', 'Akash', 'Mohit', 'Aditya', 'Zoya', 'Farhan', 'Prakash', 'Bhavna', 'Nitin', 'Pankaj', 'Sakshi', 'Varun', 'Kunal', 'Asif', 'Deepika', 'Rohan', 'Tarun', 'Monika', 'Sunil'];
// Only for the made-up people in the demo. Real workers say it themselves, or leave it out.
const WOMEN = new Set(['Priya', 'Sneha', 'Anjali', 'Pooja', 'Neha', 'Ritika', 'Ayesha', 'Sana', 'Kavya', 'Divya', 'Tanvi', 'Meera', 'Simran', 'Lakshmi', 'Swati', 'Ritu', 'Zoya', 'Bhavna', 'Sakshi', 'Deepika', 'Monika']);
const demoGender = (name) => (WOMEN.has(name.split(' ')[0]) ? 'female' : 'male');

// Demo data made by an older version has no gender on its people and no task list on its shifts
const HALL_SETUP = { title: 'Banquet hall setup crew', tasks: ['Set up tables and chairs', 'Put on chair covers', 'Set up the buffet line'] };
export function fillDemoDetails() {
  const demo = new Set(db.users.filter((u) => u.isBot || u.isDemo).map((u) => u.id));
  for (const u of db.users) if (u.role === 'worker' && demo.has(u.id) && u.profile) u.profile.gender ??= demoGender(u.name);
  const tasks = Object.fromEntries([HALL_SETUP, ...Object.values(TEMPLATES).flat()].map((t) => [t.title, t.tasks]));
  for (const j of db.jobs) {
    if (demo.has(j.employerId)) j.tasks ??= tasks[j.title];
    if (/Details will be shared on arrival\.$/.test(j.description)) j.description = '';
  }
}
const LAST = ['Kumar', 'Sharma', 'Verma', 'Singh', 'Yadav', 'Gupta', 'Patel', 'Reddy', 'Nair', 'Iyer', 'Das', 'Khan', 'Ansari', 'Mishra', 'Tiwari', 'Chauhan', 'Joshi', 'Pandey', 'Shaikh', 'Ghosh', 'Banerjee', 'Rao', 'Pillai', 'Jain', 'Mehta', 'Rawat', 'Saxena', 'Kulkarni', 'Thakur', 'Paswan'];
const OWNERS = ['Rajesh Malhotra', 'Sunita Agarwal', 'Mahesh Gupta', 'Harpreet Singh', 'Anil Jain', 'Farooq Qureshi', 'Venkatesh Rao', 'Lata Deshmukh', 'Sanjay Bansal', 'Meenakshi Iyer', 'Dinesh Yadav', 'Prakash Shetty'];

const AREAS = {
  Delhi: ['Karol Bagh', 'Rajouri Garden', 'Lajpat Nagar', 'Dwarka Sector 10', 'Rohini', 'Laxmi Nagar', 'Saket'],
  Mumbai: ['Andheri West', 'Dadar', 'Borivali', 'Thane West', 'Kurla', 'Malad'],
  Bengaluru: ['Koramangala', 'Jayanagar', 'Whitefield', 'Indiranagar', 'Marathahalli', 'BTM Layout'],
  Hyderabad: ['Ameerpet', 'Kukatpally', 'Banjara Hills', 'Secunderabad', 'Madhapur', 'Dilsukhnagar'],
  Chennai: ['T. Nagar', 'Anna Nagar', 'Velachery', 'Adyar', 'Tambaram'],
  Kolkata: ['Salt Lake', 'Park Street', 'Howrah', 'Behala', 'Garia'],
  Pune: ['Kothrud', 'Hadapsar', 'Hinjewadi', 'Shivajinagar', 'Wakad'],
  Ahmedabad: ['Navrangpura', 'Maninagar', 'Satellite', 'Vastrapur'],
  Jaipur: ['Malviya Nagar', 'Vaishali Nagar', 'Mansarovar', 'Raja Park'],
  Lucknow: ['Hazratganj', 'Gomti Nagar', 'Aliganj', 'Indira Nagar'],
  Patna: ['Boring Road', 'Kankarbagh', 'Rajendra Nagar', 'Bailey Road'],
  Indore: ['Vijay Nagar', 'Palasia', 'Rajwada', 'Bhawarkua'],
  Chandigarh: ['Sector 17', 'Sector 35', 'Sector 22', 'Manimajra'],
  Bhopal: ['MP Nagar', 'Arera Colony', 'New Market', 'Kolar Road'],
  Kochi: ['Edappally', 'Kakkanad', 'MG Road', 'Vyttila'],
  Varanasi: ['Lanka', 'Sigra', 'Godowlia', 'Bhelupur'],
};

export const BUSINESS_TYPES = [
  { type: 'Banquet hall', cats: ['catering', 'valet', 'cleaning', 'event'], weight: 3, names: ['Royal Palace Banquet', 'Shubh Vivah Banquet Hall', 'Grand Utsav Lawns', 'Sitara Party Hall', 'Kesar Banquets', 'Sapphire Banquet & Lawns', 'Rajmahal Celebrations'] },
  { type: 'Caterer', cats: ['catering'], weight: 2, names: ['Annapurna Caterers', 'Shree Balaji Caterers', 'Swad Rasoi Caterers', 'Maharaja Food Services'] },
  { type: 'Event company', cats: ['event', 'promo'], weight: 1, names: ['Rangoli Events & Decor', 'Dhoom Events', 'Phoolwala Decorators'] },
  { type: 'Retail shop', cats: ['retail'], weight: 2, names: ['Sai Fashion Point', 'Om Mobile Store', 'New Style Footwear', 'Krishna Kirana Store', 'Laxmi Saree Centre'] },
  { type: 'Wholesale shop', cats: ['wholesale', 'warehouse'], weight: 1, names: ['Gupta Wholesale Traders', 'Agarwal Dry Fruits Mandi', 'Jain Textiles Wholesale', 'Bansal Grain Store'] },
  { type: 'Salon', cats: ['salon'], weight: 1, names: ['Sharma Hair Studio', 'Style Studio Unisex Salon', 'Royal Gents Parlour', 'Glow Beauty Lounge'] },
  { type: 'Garage', cats: ['mechanic'], weight: 1, names: ['Singh Auto Works', 'Speed Bike Garage', 'Ram Motor Repairs', 'Khan Car Care'] },
  { type: 'Restaurant', cats: ['restaurant', 'delivery', 'cleaning'], weight: 2, names: ['Punjabi Dhaba Express', 'Biryani House', 'Kulhad Chai Corner', 'Udupi Tiffins', 'Momo Junction'] },
  { type: 'Warehouse', cats: ['warehouse', 'delivery'], weight: 1, names: ['Bharat Logistics Hub', 'Metro Packers & Movers', 'QuickDrop Couriers'] },
  { type: 'Coaching centre', cats: ['tutor', 'office', 'promo'], weight: 1, names: ['Bright Future Coaching', 'Ganit Classes', 'Digital Seva Kendra'] },
];

export const TEMPLATES = {
  catering: [
    { title: 'Catering staff for wedding reception', tasks: ['Serve food and water', 'Refill the buffet', 'Clear plates and tables'], desc: 'Serve starters and buffet, refill counters and clear tables for a 400-guest wedding reception. Training on the spot.', start: [18, 0], hours: 5.5, req: ['18+ years', 'Basic Hindi or English', 'Can stand for long hours'], perks: ['Dinner provided', '₹50 travel allowance'] },
    { title: 'Buffet counter helper for engagement party', tasks: ['Look after the chaat counter', 'Stack plates', 'Refill the buffet'], desc: 'Manage the live chaat counter, stack plates and keep the buffet stocked for 250 guests.', start: [19, 0], hours: 4.5, req: ['18+ years', 'Neat appearance'], perks: ['Dinner provided'] },
    { title: 'Waiter for corporate lunch', tasks: ['Serve food at the tables', 'Pour water', 'Clear plates and tables'], desc: 'Serve a seated corporate lunch for 120 guests. Polite communication matters.', start: [12, 0], hours: 4, req: ['18+ years', 'Basic English'], perks: ['Lunch provided'] },
  ],
  event: [
    { title: 'Stage and decor setup crew', tasks: ['Put up flowers and lights', 'Set up the stage', 'Carry and lift material'], desc: 'Help the decor team set up flowers, lights and stage for an evening sangeet. Lifting involved.', start: [9, 0], hours: 7, req: ['18+ years', 'Comfortable with lifting'], perks: ['Lunch provided', 'Tea breaks'] },
    { title: 'Event crew for college fest', tasks: ['Sit at the registration desk', 'Guide the crowd', 'Help backstage'], desc: 'Registration desk, crowd management and backstage help for a two-day college fest.', start: [10, 0], hours: 8, req: ['18+ years', 'Good communication'], perks: ['Lunch provided', 'Experience certificate'] },
  ],
  valet: [{ title: 'Valet parking for wedding night', tasks: ['Park guests’ cars', 'Bring cars back'], desc: 'Park and return guests’ cars at the main gate. Must hold a valid driving licence with 1 year of experience.', start: [18, 30], hours: 5, req: ['Valid driving licence', '1 year driving experience'], perks: ['Dinner provided'] }],
  cleaning: [{ title: 'Post-event cleanup crew', tasks: ['Clear the hall', 'Stack chairs and tables', 'Sweep and mop floors'], desc: 'Clear the hall, stack chairs and tables and clean the venue after a reception.', start: [22, 30], hours: 3, req: ['18+ years'], perks: ['Late-night cab drop for groups'] }],
  retail: [
    { title: 'Weekend shop assistant', tasks: ['Help customers', 'Fold and arrange stock', 'Look after the trial room'], desc: 'Help customers, fold and arrange stock and manage the trial room during the weekend rush.', start: [11, 0], hours: 8, req: ['Basic maths', 'Friendly with customers'], perks: ['Tea and snacks', '10% staff discount'] },
    { title: 'Billing helper for festive sale', tasks: ['Pack items at billing', 'Help at the billing counter'], desc: 'Pack items and help at the billing counter during the festive sale.', start: [12, 0], hours: 6, req: ['Basic maths'], perks: ['Lunch provided'] },
  ],
  wholesale: [
    { title: 'Loading and unloading helper', tasks: ['Unload sacks from the truck', 'Stack sacks in the godown'], desc: 'Unload sacks from the truck and stack them in the godown. Physical work.', start: [8, 0], hours: 5, req: ['Physically fit'], perks: ['Breakfast provided'] },
    { title: 'Stock counting helper', tasks: ['Count stock', 'Write down the numbers'], desc: 'Count and record stock for the yearly audit. Simple written records.', start: [10, 0], hours: 6, req: ['Can read and write numbers'], perks: ['Lunch provided'] },
  ],
  warehouse: [{ title: 'Packing staff for festive orders', tasks: ['Pack items in boxes', 'Stick labels', 'Sort parcels'], desc: 'Pack, label and sort online-store parcels. Standing work in a ventilated warehouse.', start: [14, 0], hours: 6, req: ['18+ years'], perks: ['Snacks', 'Extra pay for overtime'] }],
  salon: [{ title: 'Salon helper for Sunday rush', tasks: ['Wash hair', 'Sweep and clean', 'Look after the waiting list'], desc: 'Shampoo, sweep, manage the waiting list and assist the barbers on the busiest day.', start: [10, 0], hours: 8, req: ['Hygiene conscious'], perks: ['Free haircut'] }],
  mechanic: [{ title: 'Two-wheeler mechanic helper', tasks: ['Help with oil changes', 'Wash bikes and scooters', 'Hand tools to the mechanic'], desc: 'Assist with oil changes, washing and basic servicing of bikes and scooters. ITI students preferred.', start: [10, 0], hours: 7, req: ['Basic tool knowledge'], perks: ['Lunch provided', 'Learn on the job'] }],
  restaurant: [
    { title: 'Kitchen helper for dinner rush', tasks: ['Chop vegetables', 'Wash utensils', 'Help the chef'], desc: 'Chop vegetables, wash utensils and help the chef through peak dinner hours.', start: [18, 0], hours: 5, req: ['Hygiene conscious'], perks: ['Dinner provided'] },
    { title: 'Table service staff', tasks: ['Take orders', 'Serve food', 'Clear and wipe tables'], desc: 'Take orders, serve food and clear tables during the lunch rush.', start: [12, 0], hours: 5, req: ['Basic English or Hindi'], perks: ['Lunch provided', 'Keep your tips'] },
  ],
  delivery: [{ title: 'Parcel delivery runner', tasks: ['Pick up parcels', 'Deliver them within 5 km'], desc: 'Deliver parcels within 5 km. Bring your own cycle or bike; fuel allowance included.', start: [9, 0], hours: 4, req: ['Own cycle or bike', 'Smartphone with maps'], perks: ['₹80 fuel allowance'] }],
  tutor: [
    { title: 'Home tutor for Class 8 maths', tasks: ['Teach maths to one student', 'Help with homework'], desc: 'Teach maths for two hours to a Class 8 CBSE student. Graduates or final-year students preferred.', start: [17, 0], hours: 2, req: ['Strong in maths'], perks: ['Regular weekly sessions possible'] },
    { title: 'Spoken English trainer for kids', tasks: ['Practise speaking with children', 'Run small games'], desc: 'Run a fun spoken-English session for children aged 8 to 12.', start: [16, 0], hours: 2, req: ['Fluent English'], perks: ['Certificate'] },
  ],
  office: [{ title: 'Data entry operator', tasks: ['Type forms into Excel', 'Check entries for mistakes'], desc: 'Type customer forms into Excel. Must type 25+ words per minute.', start: [10, 0], hours: 5, req: ['Typing 25+ wpm', 'Basic Excel'], perks: ['Tea and snacks'] }],
  promo: [{ title: 'Flyer distribution near market', tasks: ['Hand out flyers', 'Talk to shoppers'], desc: 'Hand out flyers and talk to shoppers about a new coaching batch.', start: [9, 0], hours: 4, req: ['Friendly and confident'], perks: ['Brand t-shirt'] }],
};

// What workers write about businesses after a shift (sample data).
const EMPLOYER_REVIEWS = [
  [5, 'Paid the same evening. Dinner was given to all staff.'],
  [5, 'Manager explained the work clearly. Will go again.'],
  [4, 'Good place, a bit of a rush at the end but fair.'],
  [5, 'Respectful staff and the shift ended on time.'],
  [4, 'Work was as described. Water and tea were provided.'],
  [3, 'Shift ran 30 minutes over, but they paid extra for it.'],
  [5, 'Safe place to work, they arranged an auto for late night.'],
  [4, 'Busy day but the owner was polite and helpful.'],
];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const phone = () => `9${String(randInt(100000000, 999999999))}`;
const code4 = () => String(crypto.randomInt(1000, 9999));
const weighted = (items) => {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (const i of items) if ((r -= i.weight) <= 0) return i;
  return items[0];
};

// A wall-clock time in India, independent of the server's timezone
export function istAt(dayOffset, hour, minute = 0) {
  const ist = new Date(Date.now() + 5.5 * 3600000);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + dayOffset, hour, minute) - 5.5 * 3600000;
}

function areaFor(city) {
  return pick(AREAS[city] || ['Main Market']);
}

export function makeWorker({ name, city, point, isBot = true, isDemo = false, skills, student = true, stats = {}, profile = {} }) {
  const c = CITIES.find((x) => x.name === city) || nearestCity(point);
  const home = point || randomNear(c, 0.5, 12);
  name ||= `${pick(FIRST)} ${pick(LAST)}`;
  const u = {
    id: uid('usr'),
    role: 'worker',
    phone: phone(),
    name,
    city: c.name,
    createdAt: Date.now() - randInt(10, 400) * 86400000,
    onboarded: true,
    isBot,
    isDemo,
    home,
    location: { ...home, at: Date.now() },
    online: isBot ? Math.random() < 0.45 : false,
    profile: {
      age: randInt(18, 26),
      gender: demoGender(name),
      student,
      college: student ? pick([`${c.name} University`, `Govt. Degree College, ${c.name}`, `ITI ${c.name}`, `${c.name} Polytechnic`, `City Commerce College, ${c.name}`]) : null,
      skills: skills || [...new Set([pick(CATEGORIES).id, pick(['catering', 'catering', 'event', 'retail', 'restaurant']), pick(CATEGORIES).id])],
      languages: pick([['Hindi', 'English'], ['Hindi'], ['English', 'Tamil'], ['Hindi', 'Bengali'], ['English', 'Kannada'], ['Hindi', 'Marathi'], ['Telugu', 'English']]),
      radiusKm: pick([8, 10, 15, 20]),
      bio: '',
      upi: '',
      idType: 'Aadhaar (DigiLocker)',
      verification: 'verified',
      ...profile,
    },
    alerts: { enabled: true, categories: [], radiusKm: 15, minPay: 0 },
    wallet: { balance: 0, escrow: 0 },
    reviews: [],
  };
  const s = statsOf(u);
  const completed = stats.completed ?? randInt(0, 70);
  s.completed = completed;
  s.onTime = Math.round(completed * (0.8 + Math.random() * 0.2));
  s.rating = stats.rating ?? (completed ? { avg: +(3.9 + Math.random() * 1.1).toFixed(2), count: Math.round(completed * 0.8) } : { avg: 0, count: 0 });
  s.reliability = stats.reliability ?? randInt(68, 100);
  s.noShows = stats.noShows ?? (Math.random() < 0.15 ? 1 : 0);
  s.earned = completed * randInt(450, 650);
  u.wallet.balance = randInt(0, 1500);
  return u;
}

export function makeEmployer({ name, type, city, point, isBot = true, isDemo = false, contact, plan = 'free', balance = 50000 }) {
  const c = CITIES.find((x) => x.name === city) || nearestCity(point);
  const bt = BUSINESS_TYPES.find((b) => b.type === type) || weighted(BUSINESS_TYPES);
  const loc = point || randomNear(c, 0.5, 10);
  const area = areaFor(c.name);
  const u = {
    id: uid('usr'),
    role: 'employer',
    phone: phone(),
    name: contact || pick(OWNERS),
    city: c.name,
    createdAt: Date.now() - randInt(30, 500) * 86400000,
    onboarded: true,
    isBot,
    isDemo,
    home: loc,
    location: { ...loc, at: Date.now() },
    business: {
      name: name || pick(bt.names),
      type: bt.type,
      categories: bt.cats,
      address: `${area}, ${c.name}`,
      gstin: '',
      verification: 'verified',
      plan,
    },
    wallet: { balance, escrow: 0 },
    reviews: [],
  };
  const s = statsOf(u);
  s.rating = { avg: +(4 + Math.random()).toFixed(2), count: randInt(5, 120) };
  s.completed = randInt(10, 300);
  const texts = [...EMPLOYER_REVIEWS].sort(() => Math.random() - 0.5).slice(0, randInt(2, 3));
  u.reviews = texts.map(([stars, text], i) => ({ stars, text, tags: [], byName: `${pick(FIRST)} ${pick(LAST)[0]}.`, jobTitle: '', at: Date.now() - (i * 6 + randInt(1, 5)) * 86400000 }));
  return u;
}

export function makeJob(employer, { category, dayOffset = randInt(0, 6), template, pay, slots, standbySlots = 0, startAt, instantBook = true, urgent = false, status = 'open' } = {}) {
  const cat = category || pick(employer.business.categories);
  const t = template || pick(TEMPLATES[cat]);
  const start = startAt ?? istAt(dayOffset, t.start[0], t.start[1]);
  const end = start + t.hours * 3600000;
  const sugg = suggestPay({ category: cat, city: employer.city, hours: t.hours, startAt: start });
  const job = {
    id: uid('job'),
    employerId: employer.id,
    title: t.title,
    category: cat,
    tasks: t.tasks,
    description: t.desc,
    city: employer.city,
    address: `${employer.business.name}, ${employer.business.address}`,
    location: { ...employer.home },
    startAt: start,
    endAt: end,
    pay: pay ?? Math.round((sugg.recommended * (0.9 + Math.random() * 0.3)) / 10) * 10,
    slots: slots ?? (cat === 'catering' ? randInt(3, 10) : randInt(1, 3)),
    standbySlots,
    requirements: t.req,
    perks: t.perks,
    dressCode: CATEGORIES.find((c) => c.id === cat)?.dressCode || '',
    urgent,
    boosted: Math.random() < 0.08,
    instantBook,
    status,
    checkinCode: code4(),
    createdAt: Date.now() - randInt(1, 48) * 3600000,
    earlyAccessUntil: 0,
  };
  return job;
}

// Direct booking creation for seeding (no notifications or chat noise)
function seedBooking(job, worker, status, extra = {}) {
  const employer = db.users.find((u) => u.id === job.employerId);
  const b = {
    id: uid('bkg'),
    jobId: job.id,
    workerId: worker.id,
    employerId: job.employerId,
    status,
    note: '',
    score: randInt(55, 92),
    distanceKm: 0,
    bonus: 0,
    escrow: 0,
    createdAt: job.createdAt + randInt(5, 120) * 60000,
    ...extra,
  };
  if (['confirmed'].includes(status)) {
    b.escrow = job.pay;
    b.confirmedAt = b.createdAt + 600000;
    if (worker.isBot) b.travelMode = pickTravelMode(roadKm(worker.location || worker.home, job.location));
    b.feeHeld = Math.round(job.pay * PLANS[employer.business?.plan || 'free'].feePct);
    employer.wallet.balance -= job.pay + b.feeHeld;
    employer.wallet.escrow += job.pay + b.feeHeld;
  }
  db.bookings.push(b);
  return b;
}

function isFree(worker, job) {
  return !db.bookings.some((b) => {
    if (b.workerId !== worker.id || !['confirmed', 'applied'].includes(b.status)) return false;
    const j = db.jobs.find((x) => x.id === b.jobId);
    return j && j.startAt < job.endAt && j.endAt > job.startAt;
  });
}

function seedCity(city) {
  const employers = [];
  for (let i = 0; i < 7; i++) {
    const e = makeEmployer({ city: city.name });
    employers.push(e);
    db.users.push(e);
  }
  const workers = [];
  for (let i = 0; i < 16; i++) {
    const w = makeWorker({ city: city.name });
    workers.push(w);
    db.users.push(w);
  }
  for (const e of employers) {
    const n = randInt(1, 3);
    for (let k = 0; k < n; k++) {
      const job = makeJob(e, { dayOffset: randInt(0, 6) });
      if (job.startAt < Date.now() + 2 * 3600000) job.startAt += 86400000, (job.endAt += 86400000);
      db.jobs.push(job);
      const pool = workers.filter((w) => isFree(w, job)).sort(() => Math.random() - 0.5);
      const confirmed = Math.min(pool.length, randInt(0, Math.max(0, job.slots - 1)));
      for (let c = 0; c < confirmed; c++) seedBooking(job, pool.pop(), 'confirmed');
      const applied = Math.min(pool.length, randInt(0, 3));
      for (let a = 0; a < applied; a++) seedBooking(job, pool.pop(), 'applied');
      if (confirmed >= job.slots) job.status = 'filled';
    }
  }
}

// Keep the marketplace alive: top up future shifts from bot employers
export function topUpJobs(min = 140) {
  const open = db.jobs.filter((j) => j.status === 'open' && j.startAt > Date.now()).length;
  if (open >= min) return 0;
  const bots = db.users.filter((u) => u.isBot && u.role === 'employer');
  let added = 0;
  for (let i = open; i < min; i++) {
    const e = pick(bots);
    const job = makeJob(e, { dayOffset: randInt(1, 6) });
    db.jobs.push(job);
    added++;
  }
  return added;
}

// Generate shifts around any point in India (for users outside the 16 seeded cities)
export function seedNearby(point, count = 8) {
  const city = nearestCity(point);
  const created = [];
  for (let i = 0; i < count; i++) {
    const loc = randomNear(point, 0.6, 7);
    const e = makeEmployer({ city: city.name, point: loc });
    e.city = city.name;
    db.users.push(e);
    const job = makeJob(e, { dayOffset: randInt(0, 4) });
    if (job.startAt < Date.now() + 2 * 3600000) job.startAt += 86400000, (job.endAt += 86400000);
    db.jobs.push(job);
    created.push(job);
  }
  for (let i = 0; i < 8; i++) db.users.push(makeWorker({ city: city.name, point: randomNear(point, 0.8, 8) }));
  save();
  return created;
}

function seedDemoAccounts() {
  // -- Worker: Rahul, a Delhi University student
  const workerHome = { lat: 28.628, lng: 77.219 };
  const worker = makeWorker({
    name: 'Rahul Verma',
    city: 'Delhi',
    point: workerHome,
    isBot: false,
    isDemo: true,
    skills: ['catering', 'event', 'retail'],
    stats: { completed: 14, rating: { avg: 4.6, count: 12 }, reliability: 86, noShows: 0 },
    profile: { age: 20, college: 'Delhi University (B.Com 2nd year)', languages: ['Hindi', 'English'], radiusKm: 15, upi: 'rahul.v@upi', bio: 'Evening and weekend shifts. Done 14 wedding caterings.' },
  });
  worker.phone = '9000000001';
  worker.online = false;
  worker.wallet.balance = 0;
  statsOf(worker).onTime = 13;
  statsOf(worker).earned = 8450;
  worker.reviews = [
    { stars: 5, text: 'Very polite with guests and quick at the buffet.', tags: ['Polite', 'On time'], byName: 'Annapurna Caterers', jobTitle: 'Catering staff for wedding reception', at: Date.now() - 5 * 86400000 },
    { stars: 4, text: 'Good work, came 10 minutes late.', tags: ['Hardworking'], byName: 'Rangoli Events & Decor', jobTitle: 'Stage and decor setup crew', at: Date.now() - 12 * 86400000 },
    { stars: 5, text: 'Handled the rush very well. Will call again.', tags: ['Hardworking', 'Polite'], byName: 'Sai Fashion Point', jobTitle: 'Weekend shop assistant', at: Date.now() - 20 * 86400000 },
  ];
  db.users.push(worker);

  // -- Employer: a banquet hall in Rajouri Garden
  const employer = makeEmployer({
    name: 'Royal Palace Banquet',
    type: 'Banquet hall',
    city: 'Delhi',
    point: { lat: 28.6415, lng: 77.1209 },
    isBot: false,
    isDemo: true,
    contact: 'Rajesh Malhotra',
    plan: 'pro',
    balance: 25000,
  });
  employer.phone = '9000000002';
  employer.business.address = 'Rajouri Garden, Delhi';
  employer.business.gstin = '07ABCDE1234F1Z5';
  statsOf(employer).rating = { avg: 4.5, count: 38 };
  db.users.push(employer);

  // -- Ops admin
  db.users.push({
    id: uid('usr'),
    role: 'admin',
    phone: '9000000000',
    name: 'Ops Control Room',
    city: 'Delhi',
    createdAt: Date.now(),
    onboarded: true,
    isDemo: true,
    home: { lat: 28.6139, lng: 77.209 },
    wallet: { balance: 0, escrow: 0 },
  });

  // bot workers around Delhi so the demo employer has supply
  const delhiBots = db.users.filter((u) => u.isBot && u.role === 'worker' && u.city === 'Delhi');
  for (const b of delhiBots.slice(0, 8)) {
    b.home = randomNear(employer.home, 1, 8);
    b.location = { ...b.home, at: Date.now() };
    b.online = true;
    b.profile.skills = [...new Set(['catering', ...b.profile.skills])];
  }

  // Employer's shifts
  const t = (cat, i) => TEMPLATES[cat][i];
  const tomorrow = makeJob(employer, { category: 'catering', template: t('catering', 0), dayOffset: 1, pay: 650, slots: 6, standbySlots: 1 });
  tomorrow.createdAt = Date.now() - 20 * 3600000;
  db.jobs.push(tomorrow);
  delhiBots.slice(0, 3).forEach((w) => seedBooking(tomorrow, w, 'confirmed'));
  delhiBots.slice(3, 7).forEach((w) => seedBooking(tomorrow, w, 'applied', { note: pick(['Done 20+ weddings, have uniform.', 'Student, free in the evening.', '', 'Live 3 km away.']) }));

  const valet = makeJob(employer, { category: 'valet', template: t('valet', 0), dayOffset: 3, pay: 600, slots: 3 });
  db.jobs.push(valet);
  seedBooking(valet, delhiBots[7], 'applied');

  const soonStart = Math.ceil((Date.now() + 150 * 60000) / (15 * 60000)) * 15 * 60000;
  const setup = makeJob(employer, { category: 'event', template: t('event', 0), startAt: soonStart, pay: 520, slots: 2 });
  Object.assign(setup, HALL_SETUP);
  setup.description = 'Arrange 60 round tables, chair covers and the buffet line before tonight’s reception.';
  db.jobs.push(setup);
  delhiBots.slice(4, 6).forEach((w) => seedBooking(setup, w, 'confirmed'));

  // Named bot employers in Delhi that the demo worker has history with
  const botEmp = (name, type, area, point) => {
    const e = makeEmployer({ name, type, city: 'Delhi', point });
    e.business.address = `${area}, Delhi`;
    db.users.push(e);
    return e;
  };
  const shubh = botEmp('Shubh Vivah Banquet Hall', 'Banquet hall', 'Karol Bagh', { lat: 28.6519, lng: 77.1909 });
  const sai = botEmp('Sai Fashion Point', 'Retail shop', 'Lajpat Nagar', { lat: 28.5677, lng: 77.2433 });
  const annapurna = botEmp('Annapurna Caterers', 'Caterer', 'Laxmi Nagar', { lat: 28.6304, lng: 77.2777 });
  const rangoli = botEmp('Rangoli Events & Decor', 'Event company', 'Saket', { lat: 28.5245, lng: 77.2066 });

  const myShift = makeJob(shubh, { category: 'catering', template: t('catering', 1), dayOffset: 1, pay: 700, slots: 5 });
  myShift.startAt = istAt(1, 17, 30);
  myShift.endAt = myShift.startAt + 5.5 * 3600000;
  db.jobs.push(myShift);
  seedBooking(myShift, worker, 'confirmed', { distanceKm: 3.8 });
  delhiBots.slice(8, 10).forEach((w) => seedBooking(myShift, w, 'confirmed'));

  const applied = makeJob(sai, { category: 'retail', template: t('retail', 0), dayOffset: 2, pay: 560, slots: 2 });
  db.jobs.push(applied);
  seedBooking(applied, worker, 'applied');

  // Past completed shifts for history and earnings
  const past = [
    { emp: annapurna, cat: 'catering', tpl: 0, days: -5, pay: 650, stars: 5 },
    { emp: sai, cat: 'retail', tpl: 1, days: -9, pay: 520, stars: 5 },
    { emp: rangoli, cat: 'event', tpl: 0, days: -12, pay: 600, stars: 4 },
  ];
  for (const p of past) {
    const j = makeJob(p.emp, { category: p.cat, template: TEMPLATES[p.cat][p.tpl], pay: p.pay, dayOffset: p.days, status: 'completed' });
    db.jobs.push(j);
    const b = seedBooking(j, worker, 'completed', { paid: p.pay, completedAt: j.endAt, checkInAt: j.startAt - 5 * 60000, ratedByEmployer: { stars: p.stars, at: j.endAt + 3600000 } });
    b.ratedByWorker = { stars: 5, at: j.endAt + 3600000 };
    worker.wallet.balance += p.pay;
    db.transactions.push({ id: uid('txn'), userId: worker.id, type: 'earning', amount: p.pay, at: j.endAt + 600000, jobId: j.id, note: `Shift earnings: ${j.title}` });
  }
  db.transactions.push({ id: uid('txn'), userId: worker.id, type: 'withdrawal', amount: -600, at: Date.now() - 8 * 86400000, note: 'Next-day UPI payout' });
  worker.wallet.balance -= 600;
  db.transactions.push({ id: uid('txn'), userId: employer.id, type: 'topup', amount: 25000, at: Date.now() - 3 * 86400000, note: 'Wallet top-up via UPI' });
  db.transactions.push({ id: uid('txn'), userId: employer.id, type: 'subscription', amount: -499, at: Date.now() - 3 * 86400000, note: 'Pro plan, monthly' });
  db.transactions.push({ id: uid('txn'), userId: 'platform', type: 'subscription', amount: 499, at: Date.now() - 3 * 86400000, from: employer.id });
}

// Background platform revenue from past activity so the ops dashboard has history
function seedPlatformHistory() {
  const rows = [
    ['fee', 48210],
    ['subscription', 15470],
    ['boost', 4950],
    ['urgent_fee', 2140],
    ['penalty', 3620],
    ['payout_fee', 1210],
    ['bonus', -4380],
    ['sorry_credit', -900],
  ];
  for (const [type, amount] of rows) {
    db.transactions.push({ id: uid('txn'), userId: 'platform', type, amount, at: Date.now() - 7 * 86400000, note: 'Last week' });
  }
}

export function seedAll() {
  for (const city of CITIES) seedCity(city);
  seedDemoAccounts();
  seedPlatformHistory();
  db.seededAt = Date.now();
  db.events.push({ id: uid('evt'), type: 'seed', text: `Marketplace seeded: ${db.users.length} users, ${db.jobs.length} shifts in ${CITIES.length} cities`, at: Date.now() });
  save();
}
