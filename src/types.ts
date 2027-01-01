import { Timestamp } from 'firebase/firestore';

export type TournamentMode =
  | 'Lone Wolf (1v1)'
  | 'Custom 1v1'
  | 'Custom 2v2'
  | 'Custom 3v3'
  | 'Clash Squad (4v4)'
  | 'Bermuda Full Map'
  | 'Solo'
  | 'Duo'
  | 'Squad'
  | 'Clash Squad 4v4'
  | 'Lone Wolf';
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
  matchesWon?: number;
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

export const DEFAULT_APP_LOGO_URL = '/assets/aistudio/Roast_Killar__Red_Crown_Battleground_c56ee663.png';

export interface AppConfig {
  logoUrl: string;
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

export type TeamSide = 'A' | 'B' | 'BR';

export interface Registration {
  tournamentId: string;
  userId: string;
  playerName: string;
  ffUid: string;
  ffIgn: string;
  slotNumber: number;
  team?: TeamSide;
  teamSlotNumber?: number;
  entryPaid: number;
  kills: number;
  rank: number;
  rankPrize: number;
  totalPrize: number;
  payoutStatus: PayoutStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LobbySlot {
  id: string;
  tournamentId: string;
  slotNumber: number;
  team: TeamSide;
  teamSlotNumber: number;
  ffIgn: string;
  ffUid: string;
  createdAt: Timestamp | null;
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

export type DepositAppOption = 'PhonePe' | 'Google Pay' | 'FamPay';

export interface DepositRequest {
  id: string;
  userId: string;
  playerName: string;
  playerEmail: string;
  playerFfUid?: string;
  payerUpiId?: string;
  paymentApp?: string;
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
  playerFfUid?: string;
  amount: number;
  payoutMethod?: PayoutMethod;
  upiId: string;
  bankHolderName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankMobileNumber?: string;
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

export interface PublicStats {
  registeredUsers: number;
  appDownloads: number;
  updatedAt: Timestamp | null;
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
  DEPOSIT_MIN: 10,
  DEPOSIT_MAX: 50000,
  WITHDRAW_MIN: 50,
  WITHDRAW_MAX: 50000,
  MEDIA_DATA_URL_MAX: 320000,
  MAX_SLOTS: 100,
  MIN_SLOTS: 2,
} as const;

export const DEFAULT_FAMPAY_UPI = 'veeresh31@fam';
export const FAMPAY_QUICK_AMOUNTS = [20, 35, 40, 80, 100] as const;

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

export interface BattlegroundModeConfig {
  id: TournamentMode;
  label: string;
  shortLabel: string;
  slotsLabel: string;
  defaultSlots: number;
  allowedSlots: number[];
  defaultMap: string;
  bannerUrl: string;
}

export const BATTLEGROUND_MODES: BattlegroundModeConfig[] = [
  {
    id: 'Lone Wolf (1v1)',
    label: 'Lone Wolf (1v1)',
    shortLabel: 'Lone Wolf 1v1',
    slotsLabel: '2 players max',
    defaultSlots: 2,
    allowedSlots: [2],
    defaultMap: 'Iron Cage',
    bannerUrl: BUILT_IN_BANNERS[1].url,
  },
  {
    id: 'Custom 1v1',
    label: 'Custom 1v1 (Clash Squad)',
    shortLabel: 'CS 1v1',
    slotsLabel: '2 players max',
    defaultSlots: 2,
    allowedSlots: [2],
    defaultMap: 'Bermuda (CS)',
    bannerUrl: BUILT_IN_BANNERS[2].url,
  },
  {
    id: 'Custom 2v2',
    label: 'Custom 2v2 (Clash Squad)',
    shortLabel: 'CS 2v2',
    slotsLabel: '4 players max',
    defaultSlots: 4,
    allowedSlots: [4],
    defaultMap: 'Bermuda (CS)',
    bannerUrl: BUILT_IN_BANNERS[3].url,
  },
  {
    id: 'Custom 3v3',
    label: 'Custom 3v3 (Clash Squad)',
    shortLabel: 'CS 3v3',
    slotsLabel: '6 players max',
    defaultSlots: 6,
    allowedSlots: [6],
    defaultMap: 'Purgatory (CS)',
    bannerUrl: BUILT_IN_BANNERS[2].url,
  },
  {
    id: 'Clash Squad (4v4)',
    label: 'Clash Squad (4v4)',
    shortLabel: 'CS 4v4',
    slotsLabel: '8 players max',
    defaultSlots: 8,
    allowedSlots: [8],
    defaultMap: 'Bermuda (CS)',
    bannerUrl: BUILT_IN_BANNERS[1].url,
  },
  {
    id: 'Bermuda Full Map',
    label: 'Bermuda Full Map (Battle Royale)',
    shortLabel: 'Bermuda 45',
    slotsLabel: '45–48 players max',
    defaultSlots: 45,
    allowedSlots: [45, 48],
    defaultMap: 'Bermuda',
    bannerUrl: BUILT_IN_BANNERS[0].url,
  },
];

export function getModeConfig(mode: TournamentMode): BattlegroundModeConfig | undefined {
  return BATTLEGROUND_MODES.find((m) => m.id === mode);
}

export function getModeDisplayLabel(mode: TournamentMode): string {
  return getModeConfig(mode)?.label ?? mode;
}

export function isTeamVersusMode(mode: TournamentMode, totalSlots: number): boolean {
  if (mode === 'Bermuda Full Map' || totalSlots > 8) return false;
  return totalSlots >= 2 && totalSlots <= 8 && totalSlots % 2 === 0;
}

export function getSlotAssignment(
  slotNumber: number,
  mode: TournamentMode,
  totalSlots: number
): { team: TeamSide; teamSlotNumber: number; label: string } {
  const safeSlot = Math.max(1, Math.round(slotNumber));
  if (isTeamVersusMode(mode, totalSlots)) {
    const teamSize = Math.floor(totalSlots / 2);
    if (safeSlot <= teamSize) {
      return {
        team: 'A',
        teamSlotNumber: safeSlot,
        label: `Team A • Slot ${safeSlot}`,
      };
    }
    const bSlot = safeSlot - teamSize;
    return {
      team: 'B',
      teamSlotNumber: bSlot,
      label: `Team B • Slot ${bSlot}`,
    };
  }
  return {
    team: 'BR',
    teamSlotNumber: safeSlot,
    label: `Slot #${safeSlot}`,
  };
}

export const DEFAULT_MATCH_RULES = `1. No hacks, scripts, config files, panels, or third-party injectors allowed.
2. No teaming up with enemy players or squads.
3. Emulators are strictly prohibited unless specified in the match title.
4. Players must join the custom room at least 5 minutes before match start.
5. Room ID & Password unlock exclusively for joined players 5 minutes before start time (or once published by Admin).
6. Admin decisions regarding match disputes and prize payouts are final.`;

export const ROOM_UNLOCK_WINDOW_MS = 5 * 60 * 1000;
