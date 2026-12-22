export type Role = 'worker' | 'employer' | 'admin';
export interface LatLng {
  lat: number;
  lng: number;
}
export interface Rating {
  avg: number;
  count: number;
}
export interface Review {
  stars: number;
  text?: string;
  tags?: string[];
  byName: string;
  jobTitle?: string;
  at: number;
}
export type Gender = 'male' | 'female' | 'other';
export type TierId = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export interface PublicUser {
  id: string;
  role: Role;
  name: string;
  city: string;
  isBot: boolean;
  joinedAt: number;
  rating: Rating;
  tier?: TierId;
  reliability?: number;
  completed?: number;
  noShows?: number;
  onTimeRate?: number | null;
  student?: boolean;
  college?: string | null;
  skills?: string[];
  languages?: string[];
  age?: number | null;
  verified?: boolean;
  bio?: string;
  businessName?: string;
  businessType?: string;
  address?: string;
  hired?: number;
  cancellations?: number;
  plan?: string;
  reviews?: Review[];
}

export interface Penalty {
  at: number;
  kind: string;
  fine: number;
  reliability: number;
  strike: boolean;
  note?: string;
}

export interface Wallet {
  balance: number;
  escrow: number;
}

export interface Me extends PublicUser {
  phone: string;
  onboarded: boolean;
  home?: LatLng;
  location?: LatLng & { at?: number };
  online: boolean;
  wallet: Wallet;
  profile?: {
    age: number;
    student: boolean;
    college?: string | null;
    skills: string[];
    languages: string[];
    radiusKm: number;
    bio: string;
    upi: string;
    idType: string;
    verification: string;
    emergencyContact?: string;
    gender?: Gender | null;
  } | null;
  business?: {
    name: string;
    type: string;
    categories: string[];
    address: string;
    gstin: string;
    verification: string;
    plan: string;
  } | null;
  alerts?: { enabled: boolean; categories: string[]; radiusKm: number; minPay: number } | null;
  isDemo: boolean;
  trust?: {
    strikes: number;
    strikeLimit: number;
    suspended: boolean;
    suspendedUntil: number | null;
    penalties: Penalty[];
    lateArrivals: number;
    cancellations: number;
    earned: number;
    progress: { current: TierId; next: TierId | null; needs: string[] };
  };
  planInfo?: Plan;
}

export interface EmployerMini {
  id: string;
  name: string;
  contactName: string;
  type: string;
  rating: Rating;
  verified: boolean;
  isBot: boolean;
}

export type JobStatus = 'open' | 'filled' | 'completed' | 'cancelled' | 'expired';

export interface Job {
  id: string;
  employerId: string;
  title: string;
  category: string;
  /** What the worker will do, in short lines */
  tasks: string[];
  description: string;
  city: string;
  address: string;
  location: LatLng;
  startAt: number;
  endAt: number;
  pay: number;
  slots: number;
  standbySlots: number;
  requirements: string[];
  perks: string[];
  dressCode: string;
  urgent: boolean;
  boosted: boolean;
  instantBook: boolean;
  status: JobStatus;
  createdAt: number;
  earlyAccessUntil: number;
  hours: number;
  employer: EmployerMini | null;
  confirmed: number;
  applied: number;
  standby: number;
  /** Open spots. A worker sees only the ones they can take. */
  slotsLeft: number;
  /** How many men and women the business asked for, null when anyone can come */
  split: { male: number; female: number } | null;
  splitLeft: { male: number; female: number } | null;
  /** Workers can bring a friend to this shift */
  friends: boolean;
  /** For the business: spots kept for a while for a worker's friends */
  holds?: { name: string; spots: number; until: number }[];
  /** For a worker who opened a friend's link */
  friendInvite?: { name: string; heldUntil: number; full: 'group' | 'spots' | null };
  /** False when the business asked only for others */
  fits?: boolean;
  needsGender?: boolean;
  /** How many friends this worker could bring, from the spots left */
  friendRoom?: number;
  checkinCode?: string;
  dispatchId?: string;
  distanceKm?: number;
  etaMin?: number;
  myBooking?: { id: string; status: BookingStatus; bonus: number; travelMode?: string | null } | null;
  locked?: boolean;
  /** One tap confirms the spot, no approval needed */
  bookable?: boolean;
  /** The worker already has a shift at this time */
  clash?: boolean;
  /** This business asked the worker back personally */
  invited?: boolean;
  employerLive?: (LatLng & { at: number }) | null;
}

export type BookingStatus =
  | 'applied'
  | 'standby'
  | 'confirmed'
  | 'on_the_way'
  | 'arrived'
  | 'checked_in'
  | 'completed'
  | 'rejected'
  | 'withdrawn'
  | 'cancelled'
  | 'no_show';

export interface RouteInfo {
  points: LatLng[];
  distanceKm: number;
  durationMin: number;
  source?: string;
}

export interface Booking {
  id: string;
  jobId: string;
  workerId: string;
  employerId: string;
  status: BookingStatus;
  note: string;
  score: number;
  distanceKm: number;
  bonus: number;
  escrow: number;
  createdAt: number;
  confirmedAt?: number;
  startedAt?: number;
  arrivedAt?: number;
  checkInAt?: number;
  completedAt?: number;
  cancelledAt?: number;
  cancelledBy?: 'worker' | 'employer';
  cancelReason?: string;
  /** What the business paid the worker for cancelling late */
  cancelPaid?: number;
  /** For the business: what this worker is paid if it cancels now */
  ifCancelled?: number;
  eta?: number;
  distanceLeftKm?: number;
  lastLocation?: LatLng & { at: number };
  late?: boolean;
  lateMinutes?: number;
  atRisk?: boolean;
  isReplacement?: boolean;
  ratedByEmployer?: { stars: number; text?: string; at?: number } | null;
  ratedByWorker?: { stars: number; text?: string; at?: number } | null;
  paid?: number;
  /** Older shifts only: sent to UPI when the shift closed. Pay now stays in the wallet. */
  payout?: number;
  /** A one-tap booking can be undone free until this time, 0 if it cannot */
  undoUntil?: number;
  checkInBy?: 'code_gps' | 'code' | 'employer';
  travelMode?: string;
  fee?: number;
  source?: string;
  route?: RouteInfo | null;
  /** For the business: man, woman or other */
  gender?: Gender | null;
  /** The friends this worker is coming with. The lead shared the link. */
  group?: { id: string; lead: boolean; mates: { name: string; status: BookingStatus; lead: boolean }[] } | null;
  /** How many friends this worker can bring in all, counting those who booked */
  friendRoom?: number;
  /** The worker's own link for friends, and how many they said are coming */
  invite?: { code: string; friends: number; heldUntil: number };
  job?: Job;
  worker?: PublicUser;
  employer?: EmployerMini;
}

export interface DispatchState {
  id: string;
  jobId: string;
  status: 'searching' | 'matched' | 'failed' | 'cancelled' | 'paused';
  /** paused: how much money is missing in the wallet */
  short?: number;
  reason: string;
  ring: number;
  rings: number[];
  radiusKm: number;
  bonus: number;
  needed: number;
  matched: { workerId: string; name: string; bookingId: string; at: number; distanceKm: number }[];
  notified: number;
  declined: number;
  pending: number;
  offers: { workerId: string; name: string; status: string; distanceKm: number; lat?: number; lng?: number }[];
  log: { at: number; text: string }[];
  startedAt: number;
  endedAt: number | null;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  priority: 'normal' | 'high';
  at: number;
  read: boolean;
}

export interface Message {
  id: string;
  convoId: string;
  from: string;
  text: string;
  type: 'text' | 'system' | 'call';
  at: number;
  readBy: string[];
}

export interface Conversation {
  id: string;
  bookingStatus: BookingStatus;
  jobId: string;
  jobTitle: string;
  startAt: number;
  other: { id: string; name: string; role: Role; isBot: boolean } | null;
  last: Message | null;
  unread: number;
}

export interface Category {
  id: string;
  name: string;
  short: string;
  baseHourly: number;
  dressCode: string;
  tasks: string[];
}
export interface City {
  name: string;
  lat: number;
  lng: number;
  tier: number;
}
export interface Plan {
  id: string;
  name: string;
  price: number;
  feePct: number;
  monthlyPosts: number;
  urgentFee: number;
  guarantee: boolean;
  perks: string[];
}
export interface Tier {
  id: TierId;
  minShifts: number;
  minRating: number;
  minReliability: number;
  perks: string[];
}
export interface CancelRule {
  id: string;
  minHours: number | null;
  fine: number;
  reliability: number;
  strike: boolean;
  label: string;
}
export interface Meta {
  categories: Category[];
  cities: City[];
  plans: Record<string, Plan>;
  tiers: Tier[];
  rules: {
    cancellation: CancelRule[];
    noShow: { fine: number; reliability: number; strike: boolean };
    strikesToSuspend: number;
    strikeWindowDays: number;
    suspensionDays: number;
    geofenceMeters: number;
    noShowGraceMinutes: number;
    boostFee: number;
    instantPayoutFee: number;
    employerCancel: { noticeHours: number; compensation: number; onTheWay: number; arrived: number };
    dispatch: { rings: number[]; ringSeconds: number; offerSeconds: number; batch: number; surge: number[] };
    earlyAccessMinutes: number;
    minAge: number;
    sorryCredit: { standard: number; guarantee: number };
    instantBook: { minReliability: number };
    undoMinutes: number;
    topUp: { min: number; max: number; upiMax: number };
    friends: { minSlots: number; max: number; holdMinutes: number; noHoldMinutes: number };
    checkInOpensHours: number;
    autoCompleteHours: number;
    arrivedOnlyHours: number;
  };
}

export interface Txn {
  id: string;
  userId: string;
  type: string;
  amount: number;
  at: number;
  note?: string;
  shown?: number;
  jobId?: string;
}

export interface Offer {
  dispatchId: string;
  expiresAt: number;
  bonus: number;
  distanceKm: number;
  etaMin: number | null;
  job: { id: string; title: string; category: string; tasks: string[]; description: string; pay: number; startAt: number; endAt: number; address: string; city: string; location: LatLng; employerName: string };
}

export interface LivePos {
  role: 'worker' | 'employer';
  userId: string;
  bookingId?: string;
  jobId?: string;
  name: string;
  lat: number;
  lng: number;
  eta?: number;
  distanceKm?: number;
  status?: BookingStatus;
  at: number;
}
