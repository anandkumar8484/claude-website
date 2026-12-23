# ShiftSathi

A part-time shift marketplace for India. Students and job seekers find paid shifts near them (catering, banquet halls, shops, wholesale, salons, mechanics, events and more), and businesses fill shifts fast and reliably.

It uses the same operating model as Zomato, Swiggy, Uber and Rapido: workers go online like delivery partners and captains, urgent shifts are dispatched in widening rings with a countdown offer, trips are tracked live with ETAs, and a trust score with tiers, fines and strikes keeps no-shows rare.

## Run it

Needs Node 20 or newer.

```powershell
npm install
npm run dev
```

Open http://localhost:5173. The API runs on port 4000.

To run a single production server instead:

```powershell
npm run build
npm start
```

Then open http://localhost:4000.

To recreate the demo data, run `npm run seed`. The admin control room also has a reset button.

### Demo accounts

All use OTP `1234`. Any other 10-digit number also works: a demo OTP is shown on screen.

| Role | Phone | What to try |
| --- | --- | --- |
| Worker | 9000000001 | Find shifts, apply, go online, then **Demo controls** to get an urgent offer or a shift starting in 45 minutes, simulate the ride, check in with the code |
| Business | 9000000002 | Review applicants, track workers on the live map, then **Demo controls** to make a worker cancel last minute and watch the replacement search |
| Admin | 9000000000 | Control room: live map, events, revenue, tiers |

Open the worker and the business in two browser windows to chat and call each other in real time. Each tab keeps its own sign-in.

## Share it online

**For a few hours, from this PC** (free, no account): run the app with `npm start`, then in a second terminal:

```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:4000
```

It prints a `https://<random-words>.trycloudflare.com` link anyone can open. The link works only while both terminals keep running, and changes every time you start the tunnel.

**Always on, free address** (`https://<name>.onrender.com`):

1. Put the project on GitHub: in VS Code, open Source Control, click **Publish to GitHub**, and pick a public or private repository.
2. Sign in at [render.com](https://render.com) with GitHub, choose **New > Blueprint**, select the repository and click **Apply**. `render.yaml` sets everything up: the build, the start command and the free plan.
3. After the first build (a few minutes) the site is live at `https://shiftsathi.onrender.com`, or a similar name if that one is taken.

On Render's free plan the site sleeps after 15 minutes without visitors and takes about a minute to wake up. Its disk is not kept, so the demo data starts fresh after each sleep or deploy, and accounts people create are lost. Anyone with the link can use the demo accounts, including **Reset demo data**.

## What is in it

**For workers:** phone OTP sign-up, 2-step onboarding (age 18+, skills, location, ID check, optional UPI, the three key rules), a feed sorted by match, distance, pay or start time, list and map views, job alerts, early access for Gold+ workers, one-tap booking for anyone with a checked ID and 70+ reliability (free to undo for 10 minutes), a travel planner (walk, bike taxi, auto, bus or metro with fare, time and "leave by"), live trip with GPS or a simulated ride, arrival marked automatically within 400 m, a 4-digit check-in code that starts the shift, a working timer, escrowed pay that lands in the wallet when the shift closes, withdrawals to UPI, one-tap ratings, tiers, SOS and coming as a group (up to 3 friends, chosen before booking and never after, who then book with one link).

**For businesses:** onboarding with a map pin, a post-a-shift form where the business fills in the work, date, time, number of workers, who can come (men, women or both) and the pay, and is told what is still missing, with a dynamic pay suggestion (city, weekend, wedding season, late night) and a fill-speed forecast, standby workers, instant book, featured boost, urgent search, applicant ranking by match score, confirm, standby or decline, live map of workers on the way with ETAs, at-risk warnings, no-show reporting, confirm the best matches in one tap, pay the whole team in one tap, post a past shift again with its workers asked first, ratings, plans, and a wallet that never goes below zero: the wage and the service fee are set aside together when a worker books, and when money is short a message says how much to add by UPI, card or net banking.

**The safety net when a worker drops out:**

1. A standby worker is promoted first, however early the worker cancels.
2. Otherwise, if the shift starts within 48 hours, an urgent search starts by itself at no extra fee. Online workers within 3 km get a 25-second offer, then 5, 7 and 10 km, with a bonus that rises each round (15% to 50% of pay). Earlier than 48 hours, the spot simply opens again for everyone.
3. The cancelling worker's fine funds that bonus.
4. If nobody accepts, the business gets sorry credit (₹100, or ₹250 on the Business plan's fill guarantee).

**Penalties and rewards:**

| Cancellation | Fine | Reliability | Strike |
| --- | --- | --- | --- |
| 24 hours or more before | none | none | no |
| 6 to 24 hours | none | −5 | no |
| 2 to 6 hours | ₹40 | −10 | no |
| Under 2 hours | ₹80 | −15 | yes |
| No-show | ₹150 | −25 | yes |

When a business cancels in the last 6 hours, it pays the worker ₹100, or 25% of the wage if they are on the way, or 50% if they have reached the venue (never less than ₹100). It comes out of the wage already set aside, and the business sees the exact amount first.

3 strikes in 30 days pause the account for 7 days. One emergency each month is forgiven. Shifts completed on time add reliability, and tiers (Bronze, Silver, Gold, Platinum) unlock early access and priority in urgent dispatch.

## Tech

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Zustand, React Leaflet with OpenStreetMap tiles, Socket.io client, WebRTC for voice calls.
- **Backend:** Node.js, Express, Socket.io. Data is kept in memory and saved to `server/data/db.json`.
- **Routing:** the public OSRM server for real road routes, with a straight-line fallback.

The prototype has simulated workers and businesses in 16 cities, so every flow works on its own. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it is built and how it would scale, and [docs/RESEARCH.md](docs/RESEARCH.md) for the research on how the big platforms work and make money. The same research is in the app at `/research`.

## Notes

- No real money moves. Top-ups, escrow and payouts are simulated.
- Map tiles come from the OpenStreetMap tile server and routes from the public OSRM server. Both receive the coordinates you view or route between, and both are meant for light use only. A production build should self-host tiles and OSRM, or use a paid maps API.
- Calls use WebRTC with Google's public STUN server. They work between two real browsers. Simulated users cannot answer.
