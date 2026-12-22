# Architecture

## The prototype

```
client (React + Vite)                     server (Node + Express + Socket.io)
  pages/worker/*   pages/employer/*         routes/  auth, jobs, bookings, chat, wallet, admin
  pages/Chat, Admin, Landing, Research      services/
  lib/api.ts  ── REST /api/* ──────────►      shifts.js      booking state machine
  lib/socket.ts ◄── Socket.io ──────────►     dispatch.js    ring-expanding urgent search
  lib/call.ts  ◄── WebRTC (peer to peer) ──►  reliability.js tiers, fines, strikes, match score
  MapView (Leaflet) ── tiles: OSM            wallet.js      escrow, fees, payouts, ledger
  lib/geo.ts ── routes: OSRM                 chat.js        conversations per booking
                                             bots.js        simulated workers and businesses
                                             scheduler.js   15 s tick: reminders, no-shows, expiry
                                           db.js  in-memory store, saved to data/db.json
```

### Booking state machine

```
applied ──► confirmed ──► on_the_way ──► arrived ──► checked_in ──► completed
   │            │              │            │
   ├► standby ──┘              │            │        (any of these, by the worker)
   ├► rejected                 └────────────┴──────► cancelled  (fine by notice period)
   └► withdrawn                                    ► no_show    (30 min after start)
```

- **Confirm** holds the wage and the service fee in the business's escrow, and is refused if the wallet is short, so the wallet never goes below zero. **Complete** releases the wage to the worker and takes the fee from what was held.
- **Arrived** is only accepted within 400 m of the venue. **Check-in** needs the business's 4-digit code, so a shift cannot start without both people agreeing.
- A **business that cancels** in the last 6 hours pays the worker from the wage held: ₹100, 25% of the wage once they are on the way, 50% once they have arrived. The amount shown to the business is sent back with the request, and the server asks again if it has gone up.
- **Cancel** or **no-show** within 48 hours of the start triggers `startDispatch`. A cancellation before that, or an undone booking, only calls `moveUpStandby`; if nobody is on standby the spot is open again.

### Urgent dispatch

`dispatch.js` works like a ride-hailing match:

1. Promote a standby worker if one exists.
2. Otherwise find online workers inside ring 1 (3 km), rank them by match score (distance, rating, reliability, tier, skills), and offer the top 8 a 25-second accept window.
3. Every 12 seconds, or as soon as everyone in a round has declined, widen to 5, 7, then 10 km and raise the bonus (15%, 25%, 35%, 50% of pay).
4. The first accept wins. Others see "taken". When all rings are exhausted, the business gets sorry credit.

### Real-time channels

| Room | Events |
| --- | --- |
| `user:<id>` | notification, booking:update, job:update, dispatch:offer, dispatch:update, wallet:update, chat:message, chat:typing, call:* |
| `job:<id>` | location (workers and the business), location:stop, job:update |
| `admin` | admin:event, admin:location, dispatch:update |

Calls are allowed only between two people who share a booking. The server relays the WebRTC offer, answer and ICE candidates; audio flows peer to peer.

## Production design

What changes to run this for millions of users in many cities:

| Concern | Prototype | Production |
| --- | --- | --- |
| Data | JSON file | PostgreSQL with PostGIS for geo queries, read replicas |
| Nearby workers | scan in memory | Redis GEO (`GEOSEARCH`) per city, updated from location pings |
| Real-time | single Socket.io node | Socket.io cluster with the Redis adapter, sticky sessions behind a load balancer |
| Background work | `setInterval` | a queue (BullMQ or SQS) for dispatch rounds, reminders, no-show checks, payouts |
| Events | in-process calls | Kafka for booking events feeding notifications, analytics and fraud checks |
| Push | in-app and browser | FCM for Android, WhatsApp Business and SMS for critical alerts |
| Calling | WebRTC peer to peer | masked numbers (Exotel or Twilio) so phones work without the app |
| Payments | simulated ledger | Razorpay or Cashfree for UPI collection, an escrow (nodal) account, RazorpayX payouts |
| KYC | simulated | DigiLocker or Aadhaar offline e-KYC, PAN for payouts above limits, face match on check-in |
| Maps | public OSRM and OpenStreetMap tiles | self-hosted OSRM or Valhalla on Indian OSM data, or Ola Maps or Google Maps Platform |
| Auth | demo OTP | SMS OTP with rate limits, device binding, JWT access and refresh tokens |

### Scaling dispatch

Partition by city. Each city's dispatcher owns its Redis GEO set and a queue. A shift posted in Pune never touches Delhi's workers, so cities scale independently and an outage stays local.

### Trust and safety

- Fraud checks: GPS spoofing (impossible speeds, mock-location flags), check-in codes reused across devices, the same device on many accounts.
- Women's safety: verified businesses only for late-night shifts, a drop-home perk flag, SOS that shares the live trip with an emergency contact and the safety team.
- Under-18s are blocked at onboarding, as Indian labour law requires.

### Compliance

- The Code on Social Security 2020 asks aggregators to pay 1 to 2% of turnover (capped at 5% of payouts to workers) into a social security fund. Budget for it in the take rate.
- State gig-worker laws (Rajasthan 2023, Karnataka 2025, Telangana draft) add welfare-board fees and transparency rules: show workers how their match score and penalties work, and keep a grievance process.
- DPDP Act 2023: collect only the location you need, show it only to the other side of an active booking, delete trip trails after the dispute window, and get clear consent for live tracking.
