import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { PublicNav, PublicFooter } from './Landing';
import { inr } from '../lib/format';
import { useAuth } from '../store/auth';

interface Company {
  id: string;
  name: string;
  connects: string;
  fact: string;
  behind: string[];
  money: string[];
  lesson: string;
}

const COMPANIES: Company[] = [
  {
    id: 'zomato',
    name: 'Zomato (Eternal)',
    connects: 'Hungry customers, restaurants and delivery partners: a three-sided marketplace.',
    fact: 'Eternal’s operating revenue grew 67% to ₹20,243 crore in FY25. Food delivery alone brought in ₹8,080 crore.',
    behind: [
      'Discovery ranks restaurants by distance, rating, delivery time and paid placement.',
      'When an order is placed, the system predicts how long the kitchen will take and assigns a nearby delivery partner so they arrive as the food is ready.',
      'ETA models combine prep time, rider travel time and traffic, and keep updating the promise shown to the customer.',
      'Two orders on the same route can be batched onto one rider to raise earnings per hour.',
      'Delivery partners log in and out freely, earn per order plus distance, and chase daily and weekly incentive targets.',
      'Ratings, refunds and support decide who keeps getting orders.',
    ],
    money: [
      'Commission from restaurants on each order, the largest piece of the food business.',
      'A platform fee on every order: started at ₹2 in August 2023 and reported at ₹14.9 in big cities.',
      'Delivery fees, partly paid by the customer.',
      'Advertising: restaurants pay to rank higher.',
      'Subscription: Zomato Gold for free delivery and discounts.',
      'Hyperpure, the B2B supply arm selling ingredients to restaurants and stocking Blinkit stores.',
      'Blinkit quick commerce: revenue grew 126% to ₹5,206 crore in FY25.',
    ],
    lesson: 'Small per-transaction fees at huge volume, plus ads and B2B supply on top of the core marketplace.',
  },
  {
    id: 'swiggy',
    name: 'Swiggy',
    connects: 'Customers, restaurants, stores and delivery partners across food, Instamart, Dineout and Genie.',
    fact: 'Raised its platform fee from ₹12 to ₹14 in August 2025 across more than 2 million orders a day.',
    behind: [
      'Hyperlocal logistics: the same delivery fleet serves food, groceries (Instamart dark stores) and pick-and-drop.',
      'Orders are assigned to the best-placed partner by distance, current load and predicted kitchen readiness.',
      'Partners see peak hours and incentive targets, which pull supply to where demand will be.',
      'New restaurants were onboarded with a waived first-month commission to grow supply quickly.',
      'Swiggy One members order more often, which keeps the delivery fleet busy and lowers cost per order.',
    ],
    money: [
      'Restaurant commission, reported in the 16% to 30% range.',
      'Per-order platform fee, raised gradually with no drop in order volume.',
      'Swiggy One subscription revenue.',
      'Advertising across food and Instamart.',
      'Instamart product margins and fees (still loss-making while it scales).',
      'Dineout table bookings and supply-chain services.',
    ],
    lesson: 'One fleet, many verticals: reuse the same supply network to sell more services.',
  },
  {
    id: 'uber',
    name: 'Uber',
    connects: 'Riders and drivers (cars, autos, bikes), plus food and freight in other countries.',
    fact: 'In February 2025 Uber stopped taking a per-trip commission from auto drivers in India and switched them to a daily fee.',
    behind: [
      'A rider’s request is matched to the nearest available driver, ranked by pickup ETA rather than straight distance.',
      'The request is sent with a short timer; if the driver ignores it, the next-best driver gets it.',
      'Surge pricing raises fares where demand beats supply, which both rations rides and pulls drivers into busy zones.',
      'A PIN/OTP confirms the right rider is in the right car before the trip starts.',
      'Riders and drivers rate each other; low ratings and high cancellations cost a driver access.',
      'Cancellation fees after a grace period protect drivers who drove to a pickup.',
      'Uber Pro tiers give high-rated, high-acceptance drivers perks and priority.',
    ],
    money: [
      'Commission (take rate) on each trip: historically as high as 15% to 20% per ride for Indian cab drivers.',
      'Subscription “Driver Pass” and daily fees in India, replacing commission for autos.',
      'Surge pricing and booking fees on the rider side.',
      'Uber One rider subscription and advertising in other markets.',
    ],
    lesson: 'Dispatch speed and trust (PIN, ratings, cancellation fees) are the product. Pricing is the balancing lever.',
  },
  {
    id: 'rapido',
    name: 'Rapido',
    connects: 'Riders and “captains” on bikes, autos and cabs, now also food delivery.',
    fact: 'Captains pay a small daily access fee (reported at roughly ₹9 to ₹29 depending on city) and keep 100% of the fare.',
    behind: [
      'Captains go “on duty” and receive ride requests nearby with a countdown, exactly like an Uber driver.',
      'Bike taxis beat traffic, so ETAs are short and prices low: the core reason students and office-goers use it.',
      'OTP to start the ride, live tracking and ratings build trust with first-time riders.',
      'Zero commission and launch offers (no fees for the first 25,000 Delhi auto captains) won supply away from rivals quickly.',
    ],
    money: [
      'SaaS model: a fixed daily or weekly subscription from captains instead of a per-ride cut.',
      'More rides per captain do not cost the captain more, so the best captains stay loyal.',
      'Advertising and, since 2025, a low-commission food delivery business.',
    ],
    lesson: 'Charging the supply side a flat fee instead of a commission is a powerful way to win and keep workers.',
  },
];

const PLAYBOOK = [
  ['Separate onboarding for each side, with KYC', 'All four', 'Worker sign-up checks age 18+, ID, skills and UPI. Businesses add GST, address pin and type.'],
  ['On-duty / off-duty switch', 'Uber, Rapido, delivery partners', '“Available now” switch. Only online workers receive urgent shift offers.'],
  ['Nearest-first dispatch with a timer', 'Uber, Rapido', 'Urgent shifts go to the best-ranked online workers nearby with a 25-second countdown. First to accept wins.'],
  ['Expanding search radius', 'Uber, Rapido, Swiggy', 'Searches 3 km, then 5, 7 and 10 km if nobody accepts.'],
  ['Surge / dynamic pricing', 'Uber, Rapido, Zomato and Swiggy late-night fees', 'Suggested pay rises for metros, weekends, wedding season and late nights. The urgent bonus grows each search ring.'],
  ['OTP at pickup', 'Uber, Rapido', 'Workers enter the venue’s 4-digit code to start the shift. Arrival is marked by itself within 400 m.'],
  ['Live tracking and ETA', 'All four', 'Live location from “I’m leaving now” to arrival, road route and ETA for the employer, and a warning if someone looks late.'],
  ['Two-way ratings', 'All four', 'Businesses rate workers and workers rate businesses. Ratings feed ranking.'],
  ['Cancellation fees', 'Uber, Rapido, Ola', 'A clear fine ladder for late worker cancellations, and pay for the worker when a business cancels late: ₹100, 25% of the wage if they are on the way, 50% if they have arrived.'],
  ['Partner tiers and incentives', 'Uber Pro, delivery partner incentives', 'Bronze to Platinum. Gold and Platinum get early access and priority dispatch. One-tap booking is open to every worker with a checked ID and a good record.'],
  ['Subscriptions', 'Zomato Gold, Swiggy One, Rapido captain passes', 'Starter, Pro and Business plans for employers lower the service fee.'],
  ['Platform fee per transaction', 'Zomato, Swiggy', 'A 5% to 12% service fee on wages, paid by the business. Workers pay nothing.'],
  ['Ads and paid ranking', 'Zomato, Swiggy', '₹99 “Featured” boost puts a shift on top and alerts more workers.'],
  ['Masked calling', 'Zomato, Swiggy, Uber', 'In-app chat and voice calls. Phone numbers are never shown.'],
  ['Batching', 'Zomato, Swiggy', 'One post hires a whole crew, with standby workers for backup.'],
  ['Safety tools', 'Uber, Rapido', 'SOS button during a shift: call 112, or text your location to an emergency contact.'],
];

export default function Research() {
  const plans = useAuth((s) => s.meta?.plans);
  const [events, setEvents] = useState(10);
  const [staff, setStaff] = useState(8);
  const [wage, setWage] = useState(650);
  const [plan, setPlan] = useState<'free' | 'pro' | 'business'>('pro');

  const calc = useMemo(() => {
    const p = plans?.[plan];
    const shifts = events * staff;
    const wages = shifts * wage;
    const fee = Math.round(wages * (p?.feePct ?? 0.08));
    const sub = p?.price ?? 0;
    const gateway = Math.round((wages + fee + sub) * 0.02);
    return { shifts, wages, fee, sub, revenue: fee + sub, gateway, perStudent: wage * 8 };
  }, [events, staff, wage, plan, plans]);

  return (
    <div className="bg-mist">
      <div className="bg-neel-800 pb-14 text-white">
        <PublicNav dark />
        <div className="mx-auto max-w-[1200px] px-4 pt-8 md:px-8 md:pt-14">
          <h1 className="max-w-4xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">How Zomato, Swiggy, Uber and Rapido run their marketplaces</h1>
          <p className="mt-5 max-w-2xl text-lg text-neel-100">
            Each of them is a two-sided (or three-sided) marketplace: they do not cook, drive or own the bikes. They match demand with supply, set the price, build trust and move the money. Here is how each piece works, and what a part-time jobs platform should borrow.
          </p>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 md:px-8 lg:grid-cols-[220px_1fr]">
        <nav className="hidden lg:block" aria-label="On this page">
          <div className="sticky top-6 space-y-1 text-sm">
            {[
              ['model', 'The marketplace model'],
              ...COMPANIES.map((c) => [c.id, c.name]),
              ['playbook', 'The shared playbook'],
              ['business', 'ShiftSathi’s business model'],
              ['law', 'Rules to plan for'],
              ['gtm', 'How to launch'],
              ['sources', 'Sources'],
            ].map(([id, label]) => (
              <a key={id} href={`#${id}`} className="block rounded-lg px-3 py-1.5 font-medium text-slate-600 hover:bg-white hover:text-ink">
                {label}
              </a>
            ))}
          </div>
        </nav>

        <article className="min-w-0 space-y-16">
          <section id="model" className="scroll-mt-6">
            <h2 className="text-3xl font-extrabold">The marketplace model</h2>
            <p className="mt-3 max-w-[68ch] text-[17px] leading-relaxed text-slate-700">
              Every platform here solves the same four problems. Get both sides to join, match them fast, make each trust the other, and take a small cut of the money as it moves. The company that solves these fastest in a neighbourhood wins that neighbourhood, because more supply means faster matches, which brings more demand, which brings more supply.
            </p>
            <div className="mt-8 grid items-stretch gap-3 max-md:gap-0 md:grid-cols-[1fr_1.4fr_1fr]">
              <div className="sheet rounded-2xl bg-white p-5">
                <div className="font-display text-lg font-bold">Demand side</div>
                <p className="mt-1 text-sm text-slate-600">Customers, riders, or for us: banquet halls, shops, garages that need staff.</p>
              </div>
              <div className="sheet rounded-2xl bg-neel-600 p-5 text-white">
                <div className="font-display text-lg font-bold">The platform</div>
                <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-neel-100">
                  <li>Matching and dispatch</li>
                  <li>Pricing and surge</li>
                  <li>Ratings and penalties</li>
                  <li>Live tracking and ETA</li>
                  <li>Payments and escrow</li>
                  <li>Chat, calls, support</li>
                </ul>
              </div>
              <div className="sheet rounded-2xl bg-white p-5">
                <div className="font-display text-lg font-bold">Supply side</div>
                <p className="mt-1 text-sm text-slate-600">Drivers, captains, delivery partners, or for us: students and part-time workers.</p>
              </div>
            </div>
          </section>

          {COMPANIES.map((c) => (
            <section key={c.id} id={c.id} className="scroll-mt-6">
              <h2 className="text-3xl font-extrabold">{c.name}</h2>
              <p className="mt-2 text-lg text-slate-700">{c.connects}</p>
              <p className="sheet mt-4 rounded-2xl border-l-4 border-haldi-400 bg-white px-5 py-4 font-medium">{c.fact}</p>
              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <div>
                  <h3 className="text-lg font-bold">How it works behind the app</h3>
                  <ol className="mt-3 space-y-2.5">
                    {c.behind.map((b, i) => (
                      <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-slate-700">
                        <span className="num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-neel-50 text-xs font-bold text-neel-600">{i + 1}</span>
                        {b}
                      </li>
                    ))}
                  </ol>
                </div>
                <div>
                  <h3 className="text-lg font-bold">How it makes money</h3>
                  <ul className="mt-3 space-y-2.5">
                    {c.money.map((m, i) => (
                      <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-slate-700">
                        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-mehendi-500" aria-hidden />
                        {m}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <p className="mt-5 text-[15px] text-slate-700">
                <span className="font-bold text-ink">Lesson for ShiftSathi: </span>
                {c.lesson}
              </p>
            </section>
          ))}

          <section id="playbook" className="scroll-mt-6">
            <h2 className="text-3xl font-extrabold">The shared playbook, and how ShiftSathi uses it</h2>
            <p className="mt-3 max-w-[68ch] text-[17px] text-slate-700">Every mechanism below is built into this prototype. Try them from the demo accounts.</p>
            <div className="mt-6 overflow-x-auto sheet-flush rounded-2xl border border-line bg-white">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-line text-slate-500">
                  <tr>
                    <th className="px-4 md:px-5 py-3 font-semibold">Mechanism</th>
                    <th className="px-4 py-3 font-semibold">Who uses it</th>
                    <th className="px-4 md:px-5 py-3 font-semibold">In ShiftSathi</th>
                  </tr>
                </thead>
                <tbody>
                  {PLAYBOOK.map(([m, who, us]) => (
                    <tr key={m} className="border-b border-line align-top last:border-0">
                      <td className="px-4 md:px-5 py-3 font-semibold">{m}</td>
                      <td className="px-4 py-3 text-slate-600">{who}</td>
                      <td className="px-4 md:px-5 py-3 text-slate-700">{us}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="business" className="scroll-mt-6">
            <h2 className="text-3xl font-extrabold">ShiftSathi’s business model</h2>
            <p className="mt-3 max-w-[68ch] text-[17px] leading-relaxed text-slate-700">
              Today, students who do catering usually get work through a contractor who keeps a cut. Posted catering helper jobs often pay ₹300 to ₹400 for a long day. ShiftSathi takes the Rapido lesson: the worker keeps 100% of the wage, and the business pays a transparent fee for a reliable, tracked, insured shift.
            </p>
            <div className="mt-6 grid gap-4 max-md:gap-0 md:grid-cols-2">
              {[
                ['Service fee on wages', '12% on Starter, 8% on Pro, 5% on Business. Charged to the business when the shift closes.'],
                ['Employer subscriptions', 'Pro ₹499 and Business ₹1,999 a month, for more posts, lower fees and free urgent fills.'],
                ['Urgent replacement fee', '₹79 on Starter, ₹29 on Pro, free on Business. Waived when a worker caused the problem.'],
                ['Featured boost', '₹99 to put a shift on top of the feed and alert more workers.'],
                ['Instant withdrawal fee', 'Shift pay lands in the wallet. Sending it to UPI costs ₹5 to get it at once, or nothing the next day. Always free for Platinum.'],
                ['Next: services on top', 'Background checks, uniforms and kits for caterers, micro-insurance per shift, training certificates and bulk contracts with banquet chains.'],
              ].map(([t, b]) => (
                <div key={t} className="sheet rounded-2xl bg-white p-5">
                  <div className="font-bold">{t}</div>
                  <p className="mt-1 text-[15px] text-slate-600">{b}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 sheet rounded-3xl border border-line bg-white p-6">
              <h3 className="text-xl font-bold">Unit economics for one banquet hall in wedding season</h3>
              <div className="mt-5 grid gap-5 md:grid-cols-4">
                <Slider label="Events this month" value={events} min={1} max={30} onChange={setEvents} />
                <Slider label="Staff per event" value={staff} min={1} max={30} onChange={setStaff} />
                <Slider label="Pay per shift" value={wage} min={300} max={1200} step={50} onChange={setWage} money />
                <div>
                  <span className="label">Plan</span>
                  <select className="field" value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
                    {plans && Object.values(plans).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              </div>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Out label="Shifts filled" value={calc.shifts.toLocaleString('en-IN')} />
                <Out label="Wages to students (100%)" value={inr(calc.wages)} tone="green" />
                <Out label="ShiftSathi revenue" value={inr(calc.revenue)} hint={`${inr(calc.fee)} fees + ${inr(calc.sub)} plan`} tone="neel" />
                <Out label="Payment gateway cost (~2%)" value={inr(calc.gateway)} hint="Paid by the platform" />
              </dl>
              <p className="mt-5 text-sm text-slate-600">A student doing 8 shifts a month at this pay earns {inr(calc.perStudent)}, with no contractor cut.</p>
            </div>

            <p className="mt-6 max-w-[68ch] text-[17px] leading-relaxed text-slate-700">
              The market is large and growing. NITI Aayog’s 2022 report on the gig economy estimated 77 lakh gig workers in India in 2020–21 and projected 2.35 crore by 2029–30. Most of that growth is in exactly this kind of short, local, flexible work.
            </p>
          </section>

          <section id="law" className="scroll-mt-6">
            <h2 className="text-3xl font-extrabold">Rules to plan for</h2>
            <ul className="mt-4 max-w-[72ch] space-y-3 text-[16px] leading-relaxed text-slate-700">
              <li>
                <span className="font-bold text-ink">Code on Social Security, 2020.</span> Covers gig and platform workers. Aggregators contribute 1% to 2% of annual turnover to a social security fund, capped at 5% of what they pay workers. The government says the labour codes are now in force; the final central rules for gig workers were still being notified in early 2026.
              </li>
              <li>
                <span className="font-bold text-ink">State gig worker laws.</span> Rajasthan’s 2023 Act charges a welfare fee on platform transactions. Karnataka brought an ordinance in May 2025 and a Bill in August 2025 with a per-transaction fee. Telangana has a draft bill. Budget 1% to 2% of wages for these.
              </li>
              <li>
                <span className="font-bold text-ink">Minimum wages and age.</span> Suggested pay should never go below the state’s minimum wage, and every worker must be 18 or older, which ShiftSathi checks at sign-up.
              </li>
              <li>
                <span className="font-bold text-ink">Data protection.</span> Live location is personal data under the Digital Personal Data Protection Act, 2023. Share it only during a shift and only with that shift’s employer.
              </li>
            </ul>
          </section>

          <section id="gtm" className="scroll-mt-6">
            <h2 className="text-3xl font-extrabold">How to launch</h2>
            <ol className="mt-4 max-w-[72ch] space-y-3 text-[16px] leading-relaxed text-slate-700">
              {[
                ['Win one neighbourhood first.', 'Dispatch only works when workers are 10 minutes away. Pick one banquet belt and the colleges around it before going city-wide, the way Uber and Rapido launched city by city.'],
                ['Start in wedding season.', 'November to February and April to May is when banquet halls need the most staff and pay the most.'],
                ['Recruit supply through campuses.', 'College ambassadors, hostel WhatsApp groups and ITI and polytechnic placement cells. Pay a referral bonus after the friend’s first completed shift.'],
                ['Sell to businesses door to door.', 'Zomato built its restaurant base with field sales. A ₹1,000 welcome credit gets a hall to post its first shift.'],
                ['Speak the user’s language.', 'Hindi and regional languages, WhatsApp alerts, and voice notes for people who do not like typing.'],
              ].map(([t, b], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-haldi-100 text-xs font-bold text-haldi-600">{i + 1}</span>
                  <span>
                    <span className="font-bold text-ink">{t} </span>
                    {b}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section id="sources" className="scroll-mt-6">
            <h2 className="text-2xl font-extrabold">Sources</h2>
            <ul className="mt-4 space-y-2 text-sm">
              {[
                ['Inc42: Inside Zomato’s monetisation stack', 'https://inc42.com/features/zomato-business-model-commissions-platform-fees-and-ad-revenue/'],
                ['Business Standard: Eternal Q4 FY25 results', 'https://www.business-standard.com/companies/quarterly-results/eternal-q4-results-pat-tanks-77-to-rs-rs-39-cr-revenue-from-ops-up-63-125050100597_1.html'],
                ['Inc42: Swiggy’s money map', 'https://inc42.com/features/swiggys-money-map-the-verticals-built-around-food-delivery-core/'],
                ['Angel One: Swiggy raises platform fee to ₹14', 'https://www.angelone.in/news/market-updates/swiggy-increases-platform-fee-to-14-to-boost-earnings-during-festive-rush'],
                ['YourStory: Rapido’s SaaS model for auto drivers', 'https://yourstory.com/2024/02/rapido-saas-model-auto-drivers-lifetime-zero-commission'],
                ['Autocar Pro: Rapido zero commission for Delhi auto captains', 'https://www.autocarpro.in/news/rapido-announces-zero-commission-and-no-login-fees-for-first-25000-delhi-auto-captains-118303'],
                ['TechCrunch: Uber switches Indian auto drivers to fees', 'https://techcrunch.com/2025/02/19/uber-ditches-commissions-in-favor-of-fees-for-auto-rickshaw-drivers-in-india'],
                ['Business Standard: Uber adopts zero-commission model for autos', 'https://business-standard.com/companies/news/uber-adopts-zero-commission-model-for-autorickshaw-drivers-in-india-125021801049_1.html'],
                ['PRS India: Karnataka gig workers Bill, 2025', 'https://prsindia.org/bills/state-legislative-briefs/the-karnataka-platform-based-gig-workers-social-security-and-welfare-bill-2025'],
                ['Mondaq: Central and state social security laws for gig workers', 'https://www.mondaq.com/india/constitutional-administrative-law/1759312/social-security-for-gig-workers-in-india-do-central-and-state-laws-signal-higher-costs-for-online-platforms'],
                ['Indeed India: part-time catering job listings', 'https://in.indeed.com/Part-Time-Catering-jobs'],
              ].map(([t, href]) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-neel-600 hover:underline">
                    {t}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </a>
                </li>
              ))}
              <li className="text-slate-600">NITI Aayog, “India’s Booming Gig and Platform Economy” (June 2022).</li>
            </ul>
            <p className="mt-4 text-sm text-slate-500">Figures are as reported by these sources; check company filings before using them for investment or legal decisions.</p>
            <Link to="/login" className="mt-8 inline-flex h-12 items-center rounded-xl bg-neel-600 px-6 font-bold text-white hover:bg-neel-700">
              Try the prototype
            </Link>
          </section>
        </article>
      </div>
      <PublicFooter />
    </div>
  );
}

function Slider({ label, value, min, max, step = 1, onChange, money }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; money?: boolean }) {
  return (
    <label className="block">
      <span className="label flex justify-between">
        {label}
        <span className="num text-ink">{money ? inr(value) : value}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-neel-600" />
    </label>
  );
}

function Out({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'green' | 'neel' }) {
  return (
    <div className="rounded-2xl bg-mist p-4">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className={`num mt-1 font-display text-2xl font-extrabold ${tone === 'green' ? 'text-mehendi-600' : tone === 'neel' ? 'text-neel-600' : ''}`}>{value}</dd>
      {hint && <dd className="text-xs text-slate-500">{hint}</dd>}
    </div>
  );
}
