import { Timestamp } from 'firebase/firestore';

export type TournamentMode = 'Solo' | 'Duo' | 'Squad' | 'Clash Squad 4v4' | 'Lone Wolf';
export type TournamentStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type PayoutStatus = 'pending' | 'paid' | 'no_prize' | 'refunded';
export type PayoutMethod = 'upi' | 'bank';
export type TransactionType =
  | 'deposit'
  | 'entry_fee'
  | 'entry_refund'
  | 'prize_win'
  | 'withdrawal_hold'
  | 'withdrawal_refund';
export type MediaPurpose = 'payment_qr' | 'tournament_thumbnail' | 'deposit_screenshot';
export type AllowedMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  ffUid?: string;
  ffIgn?: string;
  savedUpiId?: string;
  walletBalance: number;
  totalWinnings: number;
  matchesPlayed: number;
  role: 'player';
  lastTxId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentSettings {
  upiId: string;
  payeeName: string;
  instructions: string;
  qrMediaId: string;
  updatedAt: Timestamp | null;
}

export interface MediaAsset {
  ownerId: string;
  purpose: MediaPurpose;
  mimeType: AllowedMimeType;
  dataUrl: string;
  createdAt: Timestamp;
}

export interface Tournament {
  id: string;
  title: string;
  mapName: string;
  mode: TournamentMode;
  thumbnailUrl: string;
  thumbnailMediaId: string;
  startTime: Timestamp;
  entryFee: number;
  prizePool: number;
  perKillPrize: number;
  totalSlots: number;
  filledSlots: number;
  rules: string;
  roomReleased: boolean;
  status: TournamentStatus;
  winnerIgn: string;
  winnerPrize: number;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RoomCredentials {
  roomId: string;
  roomPassword: string;
  updatedAt: Timestamp;
}

export interface Registration {
  tournamentId: string;
  userId: string;
  playerName: string;
  ffUid: string;
  ffIgn: string;
  slotNumber: number;
  entryPaid: number;
  kills: number;
  rank: number;
  rankPrize: number;
  totalPrize: number;
  payoutStatus: PayoutStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LeaderboardEntry {
  id: string;
  tournamentId: string;
  ffIgn: string;
  kills: number;
  rank: number;
  prizeWon: number;
  createdAt: Timestamp;
}

export interface DepositRequest {
  id: string;
  userId: string;
  playerName: string;
  playerEmail: string;
  amount: number;
  utr: string;
  screenshotMediaId: string;
  status: RequestStatus;
  adminNote: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  playerName: string;
  playerEmail: string;
  amount: number;
  payoutMethod?: PayoutMethod;
  upiId: string;
  bankHolderName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  status: RequestStatus;
  adminNote: string;
  holdTxId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  direction: 'credit' | 'debit';
  label: string;
  tournamentId: string;
  refId: string;
  createdAt: Timestamp;
}

export const FIELD_LIMITS = {
  DISPLAY_NAME_MAX: 80,
  PHONE_MAX: 20,
  FF_UID_MIN: 5,
  FF_UID_MAX: 20,
  FF_IGN_MIN: 2,
  FF_IGN_MAX: 40,
  UPI_ID_MIN: 5,
  UPI_ID_MAX: 100,
  BANK_HOLDER_MAX: 80,
  BANK_ACCOUNT_MAX: 32,
  BANK_IFSC_MAX: 16,
  PAYEE_NAME_MAX: 80,
  INSTRUCTIONS_MAX: 500,
  TOURNAMENT_TITLE_MIN: 3,
  TOURNAMENT_TITLE_MAX: 100,
  MAP_NAME_MAX: 40,
  RULES_MAX: 3000,
  ROOM_ID_MAX: 64,
  ROOM_PASS_MAX: 64,
  ADMIN_NOTE_MAX: 240,
  DEPOSIT_MIN: 20,
  DEPOSIT_MAX: 100,
  WITHDRAW_MIN: 10,
  WITHDRAW_MAX: 50000,
  MEDIA_DATA_URL_MAX: 320000,
  MAX_SLOTS: 100,
  MIN_SLOTS: 2,
} as const;

export const DEFAULT_FAMPAY_UPI = 'veeresh31@fam';
export const FAMPAY_QUICK_AMOUNTS = [20, 40, 80, 100] as const;

export const REGEX_PATTERNS = {
  FF_UID: /^[0-9]+$/,
  UTR_12: /^[0-9]{12}$/,
  ID_SAFE: /^[a-zA-Z0-9_\-]+$/,
} as const;

export const HERO_BANNER_URL = '/src/assets/images/hero_arena_banner_1797962382635.jpg';

export const BUILT_IN_BANNERS: Array<{ id: string; label: string; mapName: string; url: string }> = [
  {
    id: 'bermuda',
    label: 'Bermuda Dusk',
    mapName: 'Bermuda',
    url: '/src/assets/images/tournament_bermuda_1797962380801.jpg',
  },
  {
    id: 'clash_squad',
    label: 'Clash Squad Warehouse',
    mapName: 'Bermuda (CS)',
    url: '/src/assets/images/tournament_clash_squad_1797962382849.jpg',
  },
  {
    id: 'purgatory',
    label: 'Purgatory Bridge',
    mapName: 'Purgatory',
    url: '/src/assets/images/tournament_purgatory_1797962382934.jpg',
  },
  {
    id: 'kalahari',
    label: 'Kalahari Canyon',
    mapName: 'Kalahari',
    url: '/src/assets/images/tournament_kalahari_1797962385738.jpg',
  },
];

export const DEFAULT_MATCH_RULES = `1. No hacks, scripts, config files, panels, or third-party injectors allowed.
2. No teaming up with enemy players or squads.
3. Emulators are strictly prohibited unless specified in the match title.
4. Players must join the custom room at least 5 minutes before match start.
5. Room ID & Password unlock exclusively for joined players 15 minutes before start time.
6. Admin decisions regarding match disputes and prize payouts are final.`;

export const ROOM_UNLOCK_WINDOW_MS = 15 * 60 * 1000;
