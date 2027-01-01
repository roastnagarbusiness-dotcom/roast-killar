import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { User } from 'firebase/auth';
import {
  AllowedMimeType,
  BUILT_IN_BANNERS,
  DEFAULT_MATCH_RULES,
  DepositRequest,
  FIELD_LIMITS,
  LeaderboardEntry,
  LobbySlot,
  MediaAsset,
  MediaPurpose,
  PaymentSettings,
  PayoutMethod,
  PublicStats,
  REGEX_PATTERNS,
  Registration,
  RoomCredentials,
  TeamSide,
  Tournament,
  TournamentMode,
  TournamentStatus,
  UserProfile,
  WalletTransaction,
  WithdrawalRequest,
  getSlotAssignment,
} from '../types';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';
import { makeSafeId } from './formatters';

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const cleanName = (user.displayName || user.email?.split('@')[0] || 'Player')
      .trim()
      .slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
    const payload = {
      uid: user.uid,
      displayName: cleanName,
      email: (user.email || '').trim().slice(0, 180),
      ffUid: '',
      ffIgn: '',
      phoneNumber: '',
      savedUpiId: '',
      walletBalance: 0,
      totalWinnings: 0,
      matchesPlayed: 0,
      matchesWon: 0,
      role: 'player' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const statsRef = doc(db, 'stats', 'public');
    try {
      await runTransaction(db, async (tx) => {
        const statsSnap = await tx.get(statsRef);
        tx.set(ref, payload);
        if (!statsSnap.exists()) {
          tx.set(statsRef, {
            registeredUsers: 1,
            appDownloads: 0,
            updatedAt: serverTimestamp(),
          });
        } else {
          const cur = statsSnap.data() as Partial<PublicStats>;
          tx.update(statsRef, {
            registeredUsers: (Number(cur.registeredUsers) || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch {
      await setDoc(ref, payload);
    }
    const created = await getDoc(ref);
    return created.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function checkIsAdmin(): Promise<boolean> {
  try {
    await getDoc(doc(db, 'system', 'adminCheck'));
    return true;
  } catch {
    return false;
  }
}

export async function updatePlayerProfile(
  uid: string,
  updates: {
    displayName: string;
    ffUid: string;
    ffIgn: string;
    savedUpiId: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
      ffUid: updates.ffUid.trim().replace(/[^0-9]/g, '').slice(0, FIELD_LIMITS.FF_UID_MAX),
      ffIgn: updates.ffIgn.trim().slice(0, FIELD_LIMITS.FF_IGN_MAX),
      savedUpiId: updates.savedUpiId.trim().slice(0, FIELD_LIMITS.UPI_ID_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchTournaments(): Promise<Tournament[]> {
  const path = 'tournaments';
  try {
    const q = query(collection(db, path), orderBy('startTime', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Tournament, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeTournaments(
  onData: (rows: Tournament[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'tournaments'), orderBy('startTime', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Tournament, 'id'>) })));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function fetchPaymentSettings(): Promise<PaymentSettings> {
  const path = 'settings/payment';
  try {
    const snap = await getDoc(doc(db, 'settings', 'payment'));
    if (!snap.exists()) {
      return { upiId: '', payeeName: '', instructions: '', qrMediaId: '', updatedAt: null };
    }
    const raw = snap.data() as Partial<PaymentSettings>;
    return {
      upiId: typeof raw.upiId === 'string' ? raw.upiId : '',
      payeeName: typeof raw.payeeName === 'string' ? raw.payeeName : '',
      instructions: typeof raw.instructions === 'string' ? raw.instructions : '',
      qrMediaId: typeof raw.qrMediaId === 'string' ? raw.qrMediaId : '',
      updatedAt: raw.updatedAt ?? null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchMediaAsset(mediaId: string): Promise<MediaAsset | null> {
  if (!mediaId) return null;
  const path = `media/${mediaId}`;
  try {
    const snap = await getDoc(doc(db, 'media', mediaId));
    return snap.exists() ? (snap.data() as MediaAsset) : null;
  } catch {
    return null;
  }
}

export async function saveMediaAsset(
  ownerId: string,
  purpose: MediaPurpose,
  mimeType: AllowedMimeType,
  dataUrl: string
): Promise<string> {
  if (dataUrl.length > FIELD_LIMITS.MEDIA_DATA_URL_MAX) {
    throw new Error('Image exceeds maximum allowed size (under 200 KB recommended).');
  }
  const mediaId = makeSafeId(purpose.slice(0, 6));
  const path = `media/${mediaId}`;
  try {
    await setDoc(doc(db, 'media', mediaId), {
      ownerId,
      purpose,
      mimeType,
      dataUrl,
      createdAt: serverTimestamp(),
    });
    return mediaId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function savePaymentSettings(
  adminUid: string,
  input: {
    upiId: string;
    payeeName: string;
    instructions: string;
    existingQrMediaId: string;
    newQrDataUrl?: string;
    newQrMimeType?: AllowedMimeType;
    clearQr?: boolean;
  }
): Promise<PaymentSettings> {
  const path = 'settings/payment';
  if (!adminUid) {
    throw new Error('You must be signed in as Admin to save payment settings.');
  }
  try {
    let qrMediaId = input.clearQr ? '' : String(input.existingQrMediaId || '').slice(0, 128);
    const batch = writeBatch(db);

    if (input.newQrDataUrl && input.newQrMimeType) {
      if (input.newQrDataUrl.length > FIELD_LIMITS.MEDIA_DATA_URL_MAX) {
        throw new Error(
          `QR image is too large (${Math.round(input.newQrDataUrl.length / 1024)} KB). Please use an image under 200 KB.`
        );
      }
      qrMediaId = makeSafeId('payqr');
      batch.set(doc(db, 'media', qrMediaId), {
        ownerId: adminUid,
        purpose: 'payment_qr' as MediaPurpose,
        mimeType: input.newQrMimeType,
        dataUrl: input.newQrDataUrl,
        createdAt: serverTimestamp(),
      });
    }

    const cleanUpi = String(input.upiId || '').trim().slice(0, FIELD_LIMITS.UPI_ID_MAX);
    const cleanPayee = String(input.payeeName || '').trim().slice(0, FIELD_LIMITS.PAYEE_NAME_MAX);
    const cleanNote = String(input.instructions || '').trim().slice(0, FIELD_LIMITS.INSTRUCTIONS_MAX);

    batch.set(doc(db, 'settings', 'payment'), {
      upiId: cleanUpi,
      payeeName: cleanPayee,
      instructions: cleanNote,
      qrMediaId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      upiId: cleanUpi,
      payeeName: cleanPayee,
      instructions: cleanNote,
      qrMediaId,
      updatedAt: Timestamp.now(),
    };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('too large') || err.message.includes('signed in as Admin'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface CreateTournamentInput {
  title: string;
  mapName: string;
  mode: TournamentMode;
  thumbnailUrl: string;
  uploadedThumbnail?: { dataUrl: string; mimeType: AllowedMimeType } | null;
  startTimeDate: Date;
  entryFee: number;
  prizePool: number;
  perKillPrize: number;
  totalSlots: number;
  rules: string;
  roomId?: string;
  roomPassword?: string;
}

export async function createTournament(
  adminUid: string,
  input: CreateTournamentInput
): Promise<string> {
  const tid = makeSafeId('match');
  const path = `tournaments/${tid}`;
  try {
    let thumbnailMediaId = '';
    let thumbnailUrl = input.thumbnailUrl.trim().slice(0, 300);

    if (input.uploadedThumbnail) {
      thumbnailMediaId = await saveMediaAsset(
        adminUid,
        'tournament_thumbnail',
        input.uploadedThumbnail.mimeType,
        input.uploadedThumbnail.dataUrl
      );
      thumbnailUrl = '';
    }

    const hasCreds = Boolean(input.roomId?.trim() || input.roomPassword?.trim());
    const batch = writeBatch(db);
    batch.set(doc(db, 'tournaments', tid), {
      title: input.title.trim().slice(0, FIELD_LIMITS.TOURNAMENT_TITLE_MAX),
      mapName: input.mapName.trim().slice(0, FIELD_LIMITS.MAP_NAME_MAX),
      mode: input.mode,
      thumbnailUrl,
      thumbnailMediaId,
      startTime: Timestamp.fromDate(input.startTimeDate),
      entryFee: Math.max(0, Math.round(input.entryFee)),
      prizePool: Math.max(0, Math.round(input.prizePool)),
      perKillPrize: Math.max(0, Math.round(input.perKillPrize)),
      totalSlots: Math.min(FIELD_LIMITS.MAX_SLOTS, Math.max(FIELD_LIMITS.MIN_SLOTS, Math.round(input.totalSlots))),
      filledSlots: 0,
      rules: input.rules.trim().slice(0, FIELD_LIMITS.RULES_MAX) || DEFAULT_MATCH_RULES,
      roomReleased: hasCreds,
      status: 'upcoming' as TournamentStatus,
      winnerIgn: '',
      winnerPrize: 0,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (hasCreds) {
      batch.set(doc(db, 'tournaments', tid, 'roomCredentials', 'info'), {
        roomId: (input.roomId || '').trim().slice(0, FIELD_LIMITS.ROOM_ID_MAX),
        roomPassword: (input.roomPassword || '').trim().slice(0, FIELD_LIMITS.ROOM_PASS_MAX),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return tid;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTournamentStatus(
  tournamentId: string,
  status: TournamentStatus
): Promise<void> {
  const path = `tournaments/${tournamentId}`;
  try {
    await updateDoc(doc(db, 'tournaments', tournamentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTournament(tournamentId: string): Promise<void> {
  const path = `tournaments/${tournamentId}`;
  try {
    await deleteDoc(doc(db, 'tournaments', tournamentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveRoomCredentials(
  tournamentId: string,
  roomId: string,
  roomPassword: string
): Promise<void> {
  const path = `tournaments/${tournamentId}/roomCredentials/info`;
  try {
    const cleanId = roomId.trim().slice(0, FIELD_LIMITS.ROOM_ID_MAX);
    const cleanPass = roomPassword.trim().slice(0, FIELD_LIMITS.ROOM_PASS_MAX);
    const batch = writeBatch(db);
    batch.set(doc(db, 'tournaments', tournamentId, 'roomCredentials', 'info'), {
      roomId: cleanId,
      roomPassword: cleanPass,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tournaments', tournamentId), {
      roomReleased: Boolean(cleanId && cleanPass),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchRoomCredentials(
  tournamentId: string
): Promise<{ status: 'ok'; data: RoomCredentials } | { status: 'missing' } | { status: 'locked' }> {
  try {
    const snap = await getDoc(doc(db, 'tournaments', tournamentId, 'roomCredentials', 'info'));
    if (!snap.exists()) {
      return { status: 'missing' };
    }
    return { status: 'ok', data: snap.data() as RoomCredentials };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('permission') || msg.includes('insufficient')) {
      return { status: 'locked' };
    }
    return { status: 'missing' };
  }
}

export async function fetchPlayerRegistration(
  tournamentId: string,
  userId: string
): Promise<Registration | null> {
  try {
    const snap = await getDoc(doc(db, 'tournaments', tournamentId, 'registrations', userId));
    return snap.exists() ? (snap.data() as Registration) : null;
  } catch {
    return null;
  }
}

export async function fetchTournamentRegistrations(tournamentId: string): Promise<Registration[]> {
  const path = `tournaments/${tournamentId}/registrations`;
  try {
    const q = query(collection(db, path), orderBy('slotNumber', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Registration);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchTournamentLeaderboard(tournamentId: string): Promise<LeaderboardEntry[]> {
  const path = `tournaments/${tournamentId}/leaderboard`;
  try {
    const q = query(collection(db, path), orderBy('rank', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeaderboardEntry, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeLobbySlots(
  tournamentId: string,
  onData: (slots: LobbySlot[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'tournaments', tournamentId, 'lobbySlots'),
    orderBy('slotNumber', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LobbySlot, 'id'>) })));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function syncMissingLobbySlots(
  tournament: Tournament,
  registrations: Registration[]
): Promise<number> {
  const activeRegs = registrations.filter((r) => r.payoutStatus !== 'refunded');
  if (activeRegs.length === 0) return 0;

  const existingSnap = await getDocs(
    query(collection(db, 'tournaments', tournament.id, 'lobbySlots'), limit(100))
  );
  const taken = new Set<number>(
    existingSnap.docs.map((d) => Number((d.data() as Partial<LobbySlot>).slotNumber || d.id))
  );

  let synced = 0;
  const batch = writeBatch(db);
  for (const reg of activeRegs) {
    const slotNum = Math.round(Number(reg.slotNumber) || 0);
    if (slotNum < 1 || slotNum > tournament.totalSlots || taken.has(slotNum)) continue;
    const assign = getSlotAssignment(slotNum, tournament.mode, tournament.totalSlots);
    batch.set(doc(db, 'tournaments', tournament.id, 'lobbySlots', String(slotNum)), {
      tournamentId: tournament.id,
      slotNumber: slotNum,
      team: reg.team || assign.team,
      teamSlotNumber: reg.teamSlotNumber || assign.teamSlotNumber,
      ffIgn: reg.ffIgn.slice(0, FIELD_LIMITS.FF_IGN_MAX),
      ffUid: reg.ffUid.slice(0, FIELD_LIMITS.FF_UID_MAX),
      createdAt: reg.createdAt || serverTimestamp(),
    });
    taken.add(slotNum);
    synced += 1;
  }

  if (synced > 0) {
    await batch.commit();
  }
  return synced;
}

export async function joinTournamentAtomic(
  userProfile: UserProfile,
  tournamentId: string,
  ffUid: string,
  ffIgn: string,
  preferredSlotNumber?: number | null
): Promise<{ slotNumber: number; team: TeamSide; teamSlotNumber: number; label: string }> {
  const cleanUid = ffUid.trim();
  const cleanIgn = ffIgn.trim();
  if (!REGEX_PATTERNS.FF_UID.test(cleanUid) || cleanUid.length < FIELD_LIMITS.FF_UID_MIN) {
    throw new Error('Enter a valid numeric Free Fire UID (5–20 digits).');
  }
  if (cleanIgn.length < FIELD_LIMITS.FF_IGN_MIN) {
    throw new Error('Enter your In-Game Name (at least 2 characters).');
  }

  // If no preferred slot was explicitly chosen, read taken lobby slots first to pick the next open seat
  let candidateSlot =
    typeof preferredSlotNumber === 'number' && Number.isInteger(preferredSlotNumber) && preferredSlotNumber >= 1
      ? preferredSlotNumber
      : 0;

  if (candidateSlot === 0) {
    const takenSnap = await getDocs(
      query(collection(db, 'tournaments', tournamentId, 'lobbySlots'), limit(100))
    );
    const takenSet = new Set<number>(
      takenSnap.docs.map((d) => Number((d.data() as Partial<LobbySlot>).slotNumber || d.id))
    );
    const tSnapPre = await getDoc(doc(db, 'tournaments', tournamentId));
    if (!tSnapPre.exists()) throw new Error('This tournament no longer exists.');
    const tPre = tSnapPre.data() as Omit<Tournament, 'id'>;
    if (tPre.status !== 'upcoming') {
      throw new Error('Registration is closed for this tournament.');
    }
    if (tPre.filledSlots >= tPre.totalSlots) {
      throw new Error('All slots for this match are full.');
    }
    for (let s = 1; s <= tPre.totalSlots; s += 1) {
      if (!takenSet.has(s)) {
        candidateSlot = s;
        break;
      }
    }
    if (candidateSlot === 0) {
      throw new Error('All slots for this match are full.');
    }
  }

  const txId = makeSafeId('join');
  const tRef = doc(db, 'tournaments', tournamentId);
  const uRef = doc(db, 'users', userProfile.uid);
  const regRef = doc(db, 'tournaments', tournamentId, 'registrations', userProfile.uid);
  const slotRef = doc(db, 'tournaments', tournamentId, 'lobbySlots', String(candidateSlot));
  const ledgerRef = doc(db, 'walletTransactions', txId);

  try {
    return await runTransaction(db, async (tx) => {
      const [tSnap, uSnap, regSnap, slotSnap] = await Promise.all([
        tx.get(tRef),
        tx.get(uRef),
        tx.get(regRef),
        tx.get(slotRef),
      ]);

      if (!tSnap.exists()) throw new Error('This tournament no longer exists.');
      if (!uSnap.exists()) throw new Error('Player wallet profile not found.');
      if (regSnap.exists()) throw new Error('You have already joined this tournament.');

      const tData = tSnap.data() as Omit<Tournament, 'id'>;
      const uData = uSnap.data() as UserProfile;

      if (tData.status !== 'upcoming') {
        throw new Error('Registration is closed for this tournament.');
      }
      if (tData.filledSlots >= tData.totalSlots) {
        throw new Error('All slots for this match are full.');
      }
      if (candidateSlot < 1 || candidateSlot > tData.totalSlots) {
        throw new Error('Invalid slot selected. Please pick an open slot.');
      }
      if (slotSnap.exists()) {
        throw new Error('That slot was just taken! Please pick another open slot.');
      }
      if (uData.walletBalance < tData.entryFee) {
        throw new Error('Insufficient coins in your wallet. Please add coins first.');
      }

      const assignment = getSlotAssignment(candidateSlot, tData.mode, tData.totalSlots);
      const nextFilled = tData.filledSlots + 1;

      tx.set(ledgerRef, {
        userId: userProfile.uid,
        type: 'entry_fee',
        amount: tData.entryFee,
        direction: 'debit',
        label: `Match Entry: ${tData.title} (${assignment.label})`.slice(0, 140),
        tournamentId,
        refId: tournamentId,
        createdAt: serverTimestamp(),
      });

      tx.set(regRef, {
        tournamentId,
        userId: userProfile.uid,
        playerName: uData.displayName.slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
        ffUid: cleanUid.slice(0, FIELD_LIMITS.FF_UID_MAX),
        ffIgn: cleanIgn.slice(0, FIELD_LIMITS.FF_IGN_MAX),
        slotNumber: candidateSlot,
        team: assignment.team,
        teamSlotNumber: assignment.teamSlotNumber,
        entryPaid: tData.entryFee,
        kills: 0,
        rank: 0,
        rankPrize: 0,
        totalPrize: 0,
        payoutStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(slotRef, {
        tournamentId,
        slotNumber: candidateSlot,
        team: assignment.team,
        teamSlotNumber: assignment.teamSlotNumber,
        ffIgn: cleanIgn.slice(0, FIELD_LIMITS.FF_IGN_MAX),
        ffUid: cleanUid.slice(0, FIELD_LIMITS.FF_UID_MAX),
        createdAt: serverTimestamp(),
      });

      tx.update(tRef, {
        filledSlots: nextFilled,
        updatedAt: serverTimestamp(),
      });

      tx.update(uRef, {
        walletBalance: uData.walletBalance - tData.entryFee,
        matchesPlayed: uData.matchesPlayed + 1,
        lastTxId: txId,
        updatedAt: serverTimestamp(),
      });

      return {
        slotNumber: candidateSlot,
        team: assignment.team,
        teamSlotNumber: assignment.teamSlotNumber,
        label: assignment.label,
      };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Insufficient') ||
        err.message.includes('already joined') ||
        err.message.includes('full') ||
        err.message.includes('closed') ||
        err.message.includes('just taken') ||
        err.message.includes('Invalid slot') ||
        err.message.includes('no longer exists'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `tournaments/${tournamentId}/registrations/${userProfile.uid}`);
  }
}

export interface DepositSubmitResult {
  depositId: string;
  amount: number;
  paymentApp: string;
  utr: string;
  screenshotMediaId: string;
  status: 'pending';
}

export async function submitDepositRequest(
  userProfile: UserProfile,
  amount: number,
  paymentApp = 'PhonePe',
  screenshotDataUrl?: string,
  screenshotMimeType?: AllowedMimeType
): Promise<DepositSubmitResult> {
  const cleanAmount = Math.round(amount);
  const cleanApp = paymentApp.trim().slice(0, 40) || 'UPI App';

  if (cleanAmount < FIELD_LIMITS.DEPOSIT_MIN || cleanAmount > FIELD_LIMITS.DEPOSIT_MAX) {
    throw new Error(
      `Deposit amount must be between ₹${FIELD_LIMITS.DEPOSIT_MIN} and ₹${FIELD_LIMITS.DEPOSIT_MAX}.`
    );
  }
  if (!screenshotDataUrl || !screenshotMimeType || !screenshotDataUrl.startsWith('data:image/')) {
    throw new Error('Please upload your real payment screenshot before submitting.');
  }

  const mediaId = makeSafeId('proof');
  const depositId = makeSafeId('dep');
  const uRef = doc(db, 'users', userProfile.uid);
  const mediaRef = doc(db, 'media', mediaId);
  const depRef = doc(db, 'deposits', depositId);

  try {
    return await runTransaction(db, async (tx) => {
      const uSnap = await tx.get(uRef);
      if (!uSnap.exists()) {
        throw new Error('Player wallet profile not found. Please sign out and sign in again.');
      }
      const uData = uSnap.data() as UserProfile;
      const safeName = (uData.displayName || userProfile.displayName || 'Player')
        .trim()
        .slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
      const safeEmail = (uData.email || userProfile.email || auth.currentUser?.email || '')
        .trim()
        .slice(0, 180);
      const safeFfUid = (uData.ffUid || userProfile.ffUid || '')
        .trim()
        .slice(0, FIELD_LIMITS.FF_UID_MAX);

      tx.set(mediaRef, {
        ownerId: userProfile.uid,
        purpose: 'deposit_screenshot',
        mimeType: screenshotMimeType,
        dataUrl: screenshotDataUrl.slice(0, FIELD_LIMITS.MEDIA_DATA_URL_MAX),
        createdAt: serverTimestamp(),
      });

      tx.set(depRef, {
        userId: userProfile.uid,
        playerName: safeName,
        playerEmail: safeEmail,
        playerFfUid: safeFfUid,
        payerUpiId: '',
        paymentApp: cleanApp,
        amount: cleanAmount,
        utr: '',
        screenshotMediaId: mediaId,
        status: 'pending',
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        depositId,
        amount: cleanAmount,
        paymentApp: cleanApp,
        utr: '',
        screenshotMediaId: mediaId,
        status: 'pending',
      };
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('wallet profile not found')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `deposits/${depositId}`);
  }
}

export interface CollectDepositResult {
  amount: number;
  newBalance: number;
  paymentApp: string;
}

export async function collectDepositCoinsAtomic(
  depositId: string,
  userId: string
): Promise<CollectDepositResult> {
  const depRef = doc(db, 'deposits', depositId);
  const uRef = doc(db, 'users', userId);
  const txId = makeSafeId('cr');
  const txRef = doc(db, 'walletTransactions', txId);

  try {
    return await runTransaction(db, async (tx) => {
      const [depSnap, uSnap] = await Promise.all([tx.get(depRef), tx.get(uRef)]);
      if (!depSnap.exists()) {
        throw new Error('Deposit record not found.');
      }
      if (!uSnap.exists()) {
        throw new Error('Player wallet not found. Please sign out and sign in again.');
      }
      const dData = depSnap.data() as DepositRequest;
      const uData = uSnap.data() as UserProfile;
      if (dData.userId !== userId) {
        throw new Error('You can only collect coins from your own deposit.');
      }
      if (!dData.screenshotMediaId) {
        throw new Error('Payment screenshot proof is required before collecting coins.');
      }
      if (dData.status === 'approved') {
        throw new Error('Coins for this deposit have already been credited to your wallet.');
      }
      if (dData.status !== 'pending') {
        throw new Error('This deposit request is no longer active.');
      }
      const cleanAmount = Math.round(Number(dData.amount) || 0);
      const nextBalance = (Number(uData.walletBalance) || 0) + cleanAmount;
      const paymentApp = dData.paymentApp || 'UPI App';

      tx.update(depRef, {
        status: 'approved',
        adminNote: 'Accepted by player (screenshot proof attached)',
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        userId,
        type: 'deposit',
        amount: cleanAmount,
        direction: 'credit',
        label: `Deposit Collected · +${cleanAmount} Coins via ${paymentApp}`.slice(0, 140),
        tournamentId: '',
        refId: depositId,
        createdAt: serverTimestamp(),
      });

      tx.update(uRef, {
        walletBalance: nextBalance,
        lastTxId: txId,
        updatedAt: serverTimestamp(),
      });

      return {
        amount: cleanAmount,
        newBalance: nextBalance,
        paymentApp,
      };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already been credited') ||
        err.message.includes('no longer active') ||
        err.message.includes('only collect') ||
        err.message.includes('screenshot proof') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `deposits/${depositId}`);
  }
}

export interface WithdrawalPayoutInput {
  payoutMethod: PayoutMethod;
  upiId?: string;
  bankHolderName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankMobileNumber?: string;
}

export function isWithdrawalEligible(profile: Pick<UserProfile, 'totalWinnings' | 'matchesWon'>): boolean {
  return (Number(profile.totalWinnings) || 0) > 0 || (Number(profile.matchesWon) || 0) >= 1;
}

export async function submitWithdrawalRequest(
  userProfile: UserProfile,
  amount: number,
  payout: WithdrawalPayoutInput
): Promise<string> {
  const cleanAmount = Math.round(amount);
  const method: PayoutMethod = payout.payoutMethod === 'bank' ? 'bank' : 'upi';
  const cleanUpi = (payout.upiId || '').trim().slice(0, FIELD_LIMITS.UPI_ID_MAX);
  const cleanHolder = (payout.bankHolderName || '').trim().slice(0, FIELD_LIMITS.BANK_HOLDER_MAX);
  const cleanAccount = (payout.bankAccountNumber || '')
    .trim()
    .replace(/[^0-9A-Za-z]/g, '')
    .slice(0, FIELD_LIMITS.BANK_ACCOUNT_MAX);
  const cleanIfsc = (payout.bankIfsc || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, FIELD_LIMITS.BANK_IFSC_MAX);
  const cleanMobile = (payout.bankMobileNumber || '')
    .trim()
    .replace(/[^0-9]/g, '')
    .slice(0, 15);

  if (!isWithdrawalEligible(userProfile)) {
    throw new Error(
      'Withdrawals unlock after winning at least 1 match (or receiving winning coins from Admin).'
    );
  }
  if (cleanAmount < FIELD_LIMITS.WITHDRAW_MIN || cleanAmount > FIELD_LIMITS.WITHDRAW_MAX) {
    throw new Error(
      `Minimum withdrawal amount is ₹${FIELD_LIMITS.WITHDRAW_MIN} (${FIELD_LIMITS.WITHDRAW_MIN} Coins).`
    );
  }
  if (method === 'upi') {
    if (cleanUpi.length < FIELD_LIMITS.UPI_ID_MIN || !cleanUpi.includes('@')) {
      throw new Error('Please enter a valid UPI ID (e.g., name@fam or name@upi).');
    }
  } else {
    if (cleanHolder.length < 2) {
      throw new Error('Please enter the bank account holder name.');
    }
    if (cleanAccount.length < 6) {
      throw new Error('Please enter a valid bank account number.');
    }
    if (cleanIfsc.length < 4) {
      throw new Error('Please enter a valid IFSC code.');
    }
    if (cleanMobile.length < 10) {
      throw new Error('Please enter a valid 10-digit mobile number.');
    }
  }

  const withdrawalId = makeSafeId('wd');
  const holdTxId = makeSafeId('hold');
  const uRef = doc(db, 'users', userProfile.uid);
  const wRef = doc(db, 'withdrawals', withdrawalId);
  const txRef = doc(db, 'walletTransactions', holdTxId);

  const labelSuffix =
    method === 'bank'
      ? `Bank ****${cleanAccount.slice(-4)} / ${cleanIfsc}`
      : cleanUpi;

  try {
    await runTransaction(db, async (tx) => {
      const uSnap = await tx.get(uRef);
      if (!uSnap.exists()) throw new Error('User profile not found.');
      const uData = uSnap.data() as UserProfile;
      if (!isWithdrawalEligible(uData)) {
        throw new Error(
          'Withdrawals unlock after winning at least 1 match (or receiving winning coins from Admin).'
        );
      }
      if (uData.walletBalance < cleanAmount) {
        throw new Error('Insufficient coin balance for this withdrawal.');
      }

      tx.set(txRef, {
        userId: userProfile.uid,
        type: 'withdrawal_hold',
        amount: cleanAmount,
        direction: 'debit',
        label: `Withdrawal Request (${labelSuffix})`.slice(0, 140),
        tournamentId: '',
        refId: withdrawalId,
        createdAt: serverTimestamp(),
      });

      tx.set(wRef, {
        userId: userProfile.uid,
        playerName: uData.displayName.slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
        playerEmail: uData.email.slice(0, 180),
        playerFfUid: (uData.ffUid || '').slice(0, FIELD_LIMITS.FF_UID_MAX),
        amount: cleanAmount,
        payoutMethod: method,
        upiId: method === 'upi' ? cleanUpi : '',
        bankHolderName: method === 'bank' ? cleanHolder : '',
        bankAccountNumber: method === 'bank' ? cleanAccount : '',
        bankIfsc: method === 'bank' ? cleanIfsc : '',
        bankMobileNumber: method === 'bank' ? cleanMobile : '',
        status: 'pending',
        adminNote: '',
        holdTxId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(uRef, {
        walletBalance: uData.walletBalance - cleanAmount,
        matchesPlayed: uData.matchesPlayed,
        lastTxId: holdTxId,
        updatedAt: serverTimestamp(),
      });
    });
    return withdrawalId;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Insufficient') || err.message.includes('Withdrawals unlock'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `withdrawals/${withdrawalId}`);
  }
}

export async function approveDepositAtomic(deposit: DepositRequest, note = ''): Promise<void> {
  const depRef = doc(db, 'deposits', deposit.id);
  const uRef = doc(db, 'users', deposit.userId);
  const txId = makeSafeId('cr');
  const txRef = doc(db, 'walletTransactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [depSnap, uSnap] = await Promise.all([tx.get(depRef), tx.get(uRef)]);
      if (!depSnap.exists()) throw new Error('Deposit request not found.');
      if (!uSnap.exists()) throw new Error('Player wallet not found.');
      const dData = depSnap.data() as DepositRequest;
      const uData = uSnap.data() as UserProfile;
      if (dData.status !== 'pending') {
        throw new Error('This deposit request has already been processed.');
      }

      tx.update(depRef, {
        status: 'approved',
        adminNote: note.trim().slice(0, FIELD_LIMITS.ADMIN_NOTE_MAX),
        updatedAt: serverTimestamp(),
      });

      tx.update(uRef, {
        walletBalance: uData.walletBalance + dData.amount,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        userId: dData.userId,
        type: 'deposit',
        amount: dData.amount,
        direction: 'credit',
        label: (
          dData.utr
            ? `Deposit Accepted · +${dData.amount} Coins · UTR ${dData.utr}`
            : `Deposit Accepted · +${dData.amount} Coins${
                dData.paymentApp ? ` via ${dData.paymentApp}` : ''
              }`
        ).slice(0, 140),
        tournamentId: '',
        refId: deposit.id,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `deposits/${deposit.id}`);
  }
}

export async function rejectDepositAtomic(deposit: DepositRequest, note = ''): Promise<void> {
  const depRef = doc(db, 'deposits', deposit.id);
  try {
    await updateDoc(depRef, {
      status: 'rejected',
      adminNote: note.trim().slice(0, FIELD_LIMITS.ADMIN_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deposits/${deposit.id}`);
  }
}

export async function approveWithdrawalAtomic(withdrawal: WithdrawalRequest, note = ''): Promise<void> {
  const wRef = doc(db, 'withdrawals', withdrawal.id);
  try {
    await updateDoc(wRef, {
      status: 'approved',
      adminNote: note.trim().slice(0, FIELD_LIMITS.ADMIN_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${withdrawal.id}`);
  }
}

export async function rejectWithdrawalAtomic(withdrawal: WithdrawalRequest, note = ''): Promise<void> {
  const wRef = doc(db, 'withdrawals', withdrawal.id);
  const uRef = doc(db, 'users', withdrawal.userId);
  const txId = makeSafeId('rfnd');
  const txRef = doc(db, 'walletTransactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [wSnap, uSnap] = await Promise.all([tx.get(wRef), tx.get(uRef)]);
      if (!wSnap.exists()) throw new Error('Withdrawal request not found.');
      if (!uSnap.exists()) throw new Error('Player wallet not found.');
      const wData = wSnap.data() as WithdrawalRequest;
      const uData = uSnap.data() as UserProfile;
      if (wData.status !== 'pending') {
        throw new Error('This withdrawal request has already been processed.');
      }

      tx.update(wRef, {
        status: 'rejected',
        adminNote: note.trim().slice(0, FIELD_LIMITS.ADMIN_NOTE_MAX),
        updatedAt: serverTimestamp(),
      });

      tx.update(uRef, {
        walletBalance: uData.walletBalance + wData.amount,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        userId: wData.userId,
        type: 'withdrawal_refund',
        amount: wData.amount,
        direction: 'credit',
        label: `Withdrawal Refunded (${note.trim() || 'Rejected'})`.slice(0, 140),
        tournamentId: '',
        refId: withdrawal.id,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${withdrawal.id}`);
  }
}

export interface ResultDistributionRow {
  registration: Registration;
  kills: number;
  rank: number;
  rankPrize: number;
}

export async function distributeMatchResultsAtomic(
  tournament: Tournament,
  rows: ResultDistributionRow[]
): Promise<void> {
  const tRef = doc(db, 'tournaments', tournament.id);
  try {
    await runTransaction(db, async (tx) => {
      const userRefs = rows.map((r) => doc(db, 'users', r.registration.userId));
      const userSnaps = await Promise.all(userRefs.map((ref) => tx.get(ref)));

      let topIgn = '';
      let topPrize = -1;
      let bestRank = 9999;

      rows.forEach((row, idx) => {
        const cleanKills = Math.max(0, Math.round(row.kills));
        const cleanRank = Math.max(0, Math.round(row.rank));
        const cleanRankPrize = Math.max(0, Math.round(row.rankPrize));
        const totalPrize = cleanKills * tournament.perKillPrize + cleanRankPrize;
        const payoutStatus = totalPrize > 0 ? 'paid' : 'no_prize';

        if (
          (cleanRank > 0 && cleanRank < bestRank) ||
          (cleanRank === bestRank && totalPrize > topPrize) ||
          (bestRank === 9999 && totalPrize > topPrize)
        ) {
          if (cleanRank > 0) bestRank = cleanRank;
          topPrize = totalPrize;
          topIgn = row.registration.ffIgn;
        }

        const regRef = doc(db, 'tournaments', tournament.id, 'registrations', row.registration.userId);
        tx.update(regRef, {
          kills: cleanKills,
          rank: cleanRank,
          rankPrize: cleanRankPrize,
          totalPrize,
          payoutStatus,
          updatedAt: serverTimestamp(),
        });

        const lbRef = doc(db, 'tournaments', tournament.id, 'leaderboard', row.registration.userId);
        tx.set(lbRef, {
          tournamentId: tournament.id,
          ffIgn: row.registration.ffIgn.slice(0, FIELD_LIMITS.FF_IGN_MAX),
          kills: cleanKills,
          rank: cleanRank > 0 ? cleanRank : idx + 1,
          prizeWon: totalPrize,
          createdAt: serverTimestamp(),
        });

        if (totalPrize > 0 && userSnaps[idx].exists()) {
          const uData = userSnaps[idx].data() as UserProfile;
          const uRef = userRefs[idx];
          tx.update(uRef, {
            walletBalance: uData.walletBalance + totalPrize,
            totalWinnings: uData.totalWinnings + totalPrize,
            matchesWon: (uData.matchesWon || 0) + 1,
            updatedAt: serverTimestamp(),
          });

          const txId = makeSafeId('win');
          tx.set(doc(db, 'walletTransactions', txId), {
            userId: row.registration.userId,
            type: 'prize_win',
            amount: totalPrize,
            direction: 'credit',
            label: `Prize: ${tournament.title} (${cleanKills} Kills)`.slice(0, 140),
            tournamentId: tournament.id,
            refId: tournament.id,
            createdAt: serverTimestamp(),
          });
        }
      });

      tx.update(tRef, {
        status: 'completed',
        winnerIgn: topIgn.slice(0, FIELD_LIMITS.FF_IGN_MAX),
        winnerPrize: Math.max(0, topPrize),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tournaments/${tournament.id}`);
  }
}

export async function fetchWalletTransactions(uid: string): Promise<WalletTransaction[]> {
  const path = 'walletTransactions';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTransaction, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchUserDeposits(uid: string): Promise<DepositRequest[]> {
  const path = 'deposits';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DepositRequest, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchUserWithdrawals(uid: string): Promise<WithdrawalRequest[]> {
  const path = 'withdrawals';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllDeposits(): Promise<DepositRequest[]> {
  const path = 'deposits';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DepositRequest, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllWithdrawals(): Promise<WithdrawalRequest[]> {
  const path = 'withdrawals';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeAllDeposits(
  onData: (rows: DepositRequest[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'deposits'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DepositRequest, 'id'>) })));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAllWithdrawals(
  onData: (rows: WithdrawalRequest[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) })));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribePendingDepositCount(onCount: (count: number) => void): Unsubscribe {
  const q = query(
    collection(db, 'deposits'),
    where('status', '==', 'pending'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => onCount(snap.size),
    () => onCount(0)
  );
}

export function subscribeTournamentRegistrations(
  tournamentId: string,
  onData: (rows: Registration[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'tournaments', tournamentId, 'registrations'),
    orderBy('slotNumber', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Registration));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as UserProfile)
      .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'users'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as UserProfile)
        .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
      onData(rows);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribePublicStats(onData: (stats: PublicStats) => void): Unsubscribe {
  const ref = doc(db, 'stats', 'public');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({ registeredUsers: 0, appDownloads: 0, updatedAt: null });
        return;
      }
      const d = snap.data() as Partial<PublicStats>;
      onData({
        registeredUsers: Math.max(0, Number(d.registeredUsers) || 0),
        appDownloads: Math.max(0, Number(d.appDownloads) || 0),
        updatedAt: d.updatedAt ?? null,
      });
    },
    () => {
      onData({ registeredUsers: 0, appDownloads: 0, updatedAt: null });
    }
  );
}

export async function incrementAppDownloads(): Promise<void> {
  const ref = doc(db, 'stats', 'public');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          registeredUsers: 0,
          appDownloads: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        const d = snap.data() as Partial<PublicStats>;
        tx.update(ref, {
          appDownloads: (Number(d.appDownloads) || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch {
    // Non-blocking best-effort metric increment
  }
}

export async function syncPublicRegisteredUsers(count: number): Promise<void> {
  const safeCount = Math.max(0, Math.round(count));
  const ref = doc(db, 'stats', 'public');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          registeredUsers: safeCount,
          appDownloads: 0,
          updatedAt: serverTimestamp(),
        });
      } else {
        const d = snap.data() as Partial<PublicStats>;
        const curReg = Number(d.registeredUsers) || 0;
        if (safeCount > curReg) {
          tx.update(ref, {
            registeredUsers: safeCount,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch {
    // Non-blocking admin reconciliation
  }
}

export async function upsertActiveSession(sessionId: string, online: boolean): Promise<void> {
  if (!sessionId || !REGEX_PATTERNS.ID_SAFE.test(sessionId)) return;
  try {
    await setDoc(doc(db, 'activeSessions', sessionId), {
      online,
      lastSeen: serverTimestamp(),
    });
  } catch {
    // Non-blocking presence update
  }
}

export function subscribeActiveUsersCount(onCount: (count: number) => void): Unsubscribe {
  const cutoff = Timestamp.fromMillis(Date.now() - 4 * 60 * 1000);
  const q = query(
    collection(db, 'activeSessions'),
    where('lastSeen', '>=', cutoff),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const activeCutoffMs = Date.now() - 3 * 60 * 1000;
      let count = 0;
      snap.docs.forEach((d) => {
        const data = d.data() as { online?: boolean; lastSeen?: Timestamp };
        const seenMs = data.lastSeen?.toMillis?.() ?? Date.now();
        if (data.online === true && seenMs >= activeCutoffMs) {
          count += 1;
        }
      });
      onCount(count);
    },
    () => onCount(0)
  );
}

export async function sendCoinsToUserAtomic(
  userId: string,
  amount: number,
  note = ''
): Promise<{ newBalance: number; matchesWon: number }> {
  const cleanAmount = Math.round(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 100000) {
    throw new Error('Enter a valid coin amount between 1 and 1,00,000.');
  }
  const uRef = doc(db, 'users', userId);
  const txId = makeSafeId('win');
  const txRef = doc(db, 'walletTransactions', txId);

  try {
    return await runTransaction(db, async (tx) => {
      const uSnap = await tx.get(uRef);
      if (!uSnap.exists()) throw new Error('Player wallet not found.');
      const uData = uSnap.data() as UserProfile;
      const newBalance = (uData.walletBalance || 0) + cleanAmount;
      const newWins = (uData.matchesWon || 0) + 1;

      tx.update(uRef, {
        walletBalance: newBalance,
        totalWinnings: (uData.totalWinnings || 0) + cleanAmount,
        matchesWon: newWins,
        updatedAt: serverTimestamp(),
      });

      const cleanNote = note.trim();
      tx.set(txRef, {
        userId,
        type: 'prize_win',
        amount: cleanAmount,
        direction: 'credit',
        label: (cleanNote ? `Winner Bonus: ${cleanNote}` : 'Coins Sent by Admin').slice(0, 140),
        tournamentId: '',
        refId: txId,
        createdAt: serverTimestamp(),
      });

      return { newBalance, matchesWon: newWins };
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('not found')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}`);
  }
}

export async function setPlayerMatchWinner(
  userId: string,
  isWinner: boolean
): Promise<number> {
  const uRef = doc(db, 'users', userId);
  try {
    return await runTransaction(db, async (tx) => {
      const uSnap = await tx.get(uRef);
      if (!uSnap.exists()) throw new Error('Player profile not found.');
      const uData = uSnap.data() as UserProfile;
      const nextWins = isWinner ? Math.max(1, Number(uData.matchesWon) || 0) : 0;
      tx.update(uRef, {
        matchesWon: nextWins,
        updatedAt: serverTimestamp(),
      });
      return nextWins;
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('not found')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function refundPlayerEntryAtomic(
  tournament: Tournament,
  registration: Registration
): Promise<void> {
  const tRef = doc(db, 'tournaments', tournament.id);
  const regRef = doc(db, 'tournaments', tournament.id, 'registrations', registration.userId);
  const slotRef = doc(
    db,
    'tournaments',
    tournament.id,
    'lobbySlots',
    String(Math.round(Number(registration.slotNumber) || 0))
  );
  const uRef = doc(db, 'users', registration.userId);
  const txId = makeSafeId('mrfnd');
  const txRef = doc(db, 'walletTransactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [tSnap, regSnap, uSnap, slotSnap] = await Promise.all([
        tx.get(tRef),
        tx.get(regRef),
        tx.get(uRef),
        tx.get(slotRef),
      ]);
      if (!regSnap.exists()) throw new Error('Player registration not found.');
      const regData = regSnap.data() as Registration;
      if (regData.payoutStatus === 'refunded') {
        throw new Error('This player has already been refunded.');
      }
      if (!uSnap.exists()) throw new Error('Player wallet not found.');

      const refundAmount = Math.max(0, Number(regData.entryPaid) || 0);
      const uData = uSnap.data() as UserProfile;

      tx.update(regRef, {
        payoutStatus: 'refunded',
        updatedAt: serverTimestamp(),
      });

      if (slotSnap.exists()) {
        tx.delete(slotRef);
      }

      if (tSnap.exists()) {
        const tData = tSnap.data() as Omit<Tournament, 'id'>;
        tx.update(tRef, {
          filledSlots: Math.max(0, (tData.filledSlots || 0) - 1),
          updatedAt: serverTimestamp(),
        });
      }

      if (refundAmount > 0) {
        tx.update(uRef, {
          walletBalance: (uData.walletBalance || 0) + refundAmount,
          updatedAt: serverTimestamp(),
        });

        tx.set(txRef, {
          userId: registration.userId,
          type: 'entry_refund',
          amount: refundAmount,
          direction: 'credit',
          label: `Match Refund: ${tournament.title}`.slice(0, 140),
          tournamentId: tournament.id,
          refId: tournament.id,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already been refunded') || err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `tournaments/${tournament.id}/registrations/${registration.userId}`
    );
  }
}

export async function kickPlayerFromTournamentAtomic(
  tournament: Tournament,
  registration: Registration,
  refundEntryFee: boolean
): Promise<number> {
  const tRef = doc(db, 'tournaments', tournament.id);
  const regRef = doc(db, 'tournaments', tournament.id, 'registrations', registration.userId);
  const slotRef = doc(
    db,
    'tournaments',
    tournament.id,
    'lobbySlots',
    String(Math.round(Number(registration.slotNumber) || 0))
  );
  const isRealUser = !registration.userId.startsWith('manual_');
  const uRef = doc(db, 'users', registration.userId);
  const txId = makeSafeId('kick');
  const txRef = doc(db, 'walletTransactions', txId);

  try {
    return await runTransaction(db, async (tx) => {
      const [tSnap, regSnap, slotSnap, uSnap] = await Promise.all([
        tx.get(tRef),
        tx.get(regRef),
        tx.get(slotRef),
        refundEntryFee && isRealUser ? tx.get(uRef) : Promise.resolve(null),
      ]);

      let refundAmount = 0;
      let wasActive = false;

      if (regSnap.exists()) {
        const regData = regSnap.data() as Registration;
        wasActive = regData.payoutStatus !== 'refunded';
        if (refundEntryFee && isRealUser && wasActive && uSnap && uSnap.exists()) {
          refundAmount = Math.max(0, Number(regData.entryPaid) || 0);
          if (refundAmount > 0) {
            const uData = uSnap.data() as UserProfile;
            tx.update(uRef, {
              walletBalance: (Number(uData.walletBalance) || 0) + refundAmount,
              updatedAt: serverTimestamp(),
            });
            tx.set(txRef, {
              userId: registration.userId,
              type: 'entry_refund',
              amount: refundAmount,
              direction: 'credit',
              label: `Kicked & Refunded: ${tournament.title}`.slice(0, 140),
              tournamentId: tournament.id,
              refId: tournament.id,
              createdAt: serverTimestamp(),
            });
          }
        }
        tx.delete(regRef);
      }

      if (slotSnap.exists()) {
        tx.delete(slotRef);
      }

      if (tSnap.exists() && (wasActive || slotSnap.exists())) {
        const tData = tSnap.data() as Omit<Tournament, 'id'>;
        tx.update(tRef, {
          filledSlots: Math.max(0, (Number(tData.filledSlots) || 0) - 1),
          updatedAt: serverTimestamp(),
        });
      }

      return refundAmount;
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `tournaments/${tournament.id}/registrations/${registration.userId}`
    );
  }
}

export interface AdminAddPlayerInput {
  userId?: string;
  playerName: string;
  ffUid: string;
  ffIgn: string;
  preferredSlot?: number | null;
}

export async function adminAddPlayerToTournamentAtomic(
  tournament: Tournament,
  input: AdminAddPlayerInput
): Promise<{ slotNumber: number; slotLabel: string; userId: string }> {
  const cleanFfUid = input.ffUid.replace(/[^0-9]/g, '').trim();
  const cleanFfIgn = input.ffIgn.trim().slice(0, FIELD_LIMITS.FF_IGN_MAX);
  const cleanName = (input.playerName.trim() || cleanFfIgn).slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);

  if (cleanFfUid.length < FIELD_LIMITS.FF_UID_MIN || cleanFfUid.length > FIELD_LIMITS.FF_UID_MAX) {
    throw new Error(
      `Free Fire UID must be ${FIELD_LIMITS.FF_UID_MIN}–${FIELD_LIMITS.FF_UID_MAX} digits.`
    );
  }
  if (cleanFfIgn.length < FIELD_LIMITS.FF_IGN_MIN) {
    throw new Error(`Free Fire Nickname must be at least ${FIELD_LIMITS.FF_IGN_MIN} characters.`);
  }

  const regUserId = input.userId?.trim() || `manual_${cleanFfUid}`;
  const existingSlotsSnap = await getDocs(
    collection(db, 'tournaments', tournament.id, 'lobbySlots')
  );
  const occupied = new Set<number>();
  existingSlotsSnap.forEach((d) => {
    const s = Number((d.data() as Partial<LobbySlot>).slotNumber || d.id);
    if (Number.isFinite(s) && s >= 1) occupied.add(s);
  });

  const totalSlots = Math.max(2, Number(tournament.totalSlots) || 2);
  let chosenSlot = 0;
  if (input.preferredSlot && input.preferredSlot >= 1 && input.preferredSlot <= totalSlots) {
    if (occupied.has(input.preferredSlot)) {
      throw new Error(`Slot #${input.preferredSlot} is already occupied. Pick an open slot.`);
    }
    chosenSlot = Math.round(input.preferredSlot);
  } else {
    for (let i = 1; i <= totalSlots; i++) {
      if (!occupied.has(i)) {
        chosenSlot = i;
        break;
      }
    }
  }
  if (!chosenSlot) {
    throw new Error('MATCH / TEAM FULL — no open slots remaining in this tournament.');
  }

  const assignment = getSlotAssignment(chosenSlot, tournament.mode, totalSlots);
  const tRef = doc(db, 'tournaments', tournament.id);
  const regRef = doc(db, 'tournaments', tournament.id, 'registrations', regUserId);
  const slotRef = doc(db, 'tournaments', tournament.id, 'lobbySlots', String(chosenSlot));

  try {
    await runTransaction(db, async (tx) => {
      const [tSnap, regSnap, slotSnap] = await Promise.all([
        tx.get(tRef),
        tx.get(regRef),
        tx.get(slotRef),
      ]);
      if (!tSnap.exists()) throw new Error('Tournament not found.');
      if (regSnap.exists()) {
        throw new Error('This player is already joined in this match.');
      }
      if (slotSnap.exists()) {
        throw new Error(`Slot #${chosenSlot} was just taken. Please pick another open slot.`);
      }
      const tData = tSnap.data() as Omit<Tournament, 'id'>;
      if ((Number(tData.filledSlots) || 0) >= totalSlots) {
        throw new Error('MATCH / TEAM FULL — all slots are already filled.');
      }

      tx.set(regRef, {
        tournamentId: tournament.id,
        userId: regUserId,
        playerName: cleanName,
        ffUid: cleanFfUid,
        ffIgn: cleanFfIgn,
        slotNumber: chosenSlot,
        team: assignment.team,
        teamSlotNumber: assignment.teamSlotNumber,
        entryPaid: 0,
        kills: 0,
        rank: 0,
        rankPrize: 0,
        totalPrize: 0,
        payoutStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(slotRef, {
        tournamentId: tournament.id,
        slotNumber: chosenSlot,
        team: assignment.team,
        teamSlotNumber: assignment.teamSlotNumber,
        ffIgn: cleanFfIgn,
        ffUid: cleanFfUid,
        createdAt: serverTimestamp(),
      });

      tx.update(tRef, {
        filledSlots: Math.min(totalSlots, (Number(tData.filledSlots) || 0) + 1),
        updatedAt: serverTimestamp(),
      });
    });

    return {
      slotNumber: chosenSlot,
      slotLabel: assignment.label,
      userId: regUserId,
    };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already joined') ||
        err.message.includes('FULL') ||
        err.message.includes('already occupied') ||
        err.message.includes('just taken') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `tournaments/${tournament.id}/registrations/${regUserId}`
    );
  }
}

export async function seedStarterTournaments(adminUid: string): Promise<void> {
  const now = Date.now();
  const starters: Array<{
    title: string;
    mapName: string;
    mode: TournamentMode;
    bannerIdx: number;
    offsetHours: number;
    entryFee: number;
    prizePool: number;
    perKillPrize: number;
    totalSlots: number;
  }> = [
    {
      title: 'Lone Wolf Headshot Duel — 1v1',
      mapName: 'Iron Cage',
      mode: 'Lone Wolf (1v1)',
      bannerIdx: 1,
      offsetHours: 2,
      entryFee: 20,
      prizePool: 35,
      perKillPrize: 0,
      totalSlots: 2,
    },
    {
      title: 'Clash Squad Showdown — 1v1 Custom',
      mapName: 'Bermuda (CS)',
      mode: 'Custom 1v1',
      bannerIdx: 2,
      offsetHours: 4,
      entryFee: 30,
      prizePool: 50,
      perKillPrize: 0,
      totalSlots: 2,
    },
    {
      title: 'Warehouse Clash Squad — 4v4',
      mapName: 'Bermuda (CS)',
      mode: 'Clash Squad (4v4)',
      bannerIdx: 1,
      offsetHours: 6,
      entryFee: 50,
      prizePool: 360,
      perKillPrize: 0,
      totalSlots: 8,
    },
    {
      title: 'Bermuda Full Map — Battle Royale',
      mapName: 'Bermuda',
      mode: 'Bermuda Full Map',
      bannerIdx: 0,
      offsetHours: 20,
      entryFee: 30,
      prizePool: 1200,
      perKillPrize: 15,
      totalSlots: 45,
    },
  ];

  const batch = writeBatch(db);
  for (const s of starters) {
    const tid = makeSafeId('match');
    batch.set(doc(db, 'tournaments', tid), {
      title: s.title,
      mapName: s.mapName,
      mode: s.mode,
      thumbnailUrl: BUILT_IN_BANNERS[s.bannerIdx].url,
      thumbnailMediaId: '',
      startTime: Timestamp.fromDate(new Date(now + s.offsetHours * 3600 * 1000)),
      entryFee: s.entryFee,
      prizePool: s.prizePool,
      perKillPrize: s.perKillPrize,
      totalSlots: s.totalSlots,
      filledSlots: 0,
      rules: DEFAULT_MATCH_RULES,
      roomReleased: false,
      status: 'upcoming' as TournamentStatus,
      winnerIgn: '',
      winnerPrize: 0,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'tournaments');
  }
}

export async function uploadAndSaveAppLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (PNG, JPG, WebP, SVG, or GIF).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Logo image must be smaller than 5 MB.');
  }

  let downloadUrl = '';
  try {
    const logoStorageRef = storageRef(storage, 'branding/app-logo');
    await uploadBytes(logoStorageRef, file, {
      contentType: file.type,
      cacheControl: 'public,max-age=300',
    });
    const rawUrl = await getDownloadURL(logoStorageRef);
    const sep = rawUrl.includes('?') ? '&' : '?';
    downloadUrl = `${rawUrl}${sep}v=${Date.now()}`;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (
      code === 'storage/unauthorized' ||
      code === 'storage/bucket-not-found' ||
      code === 'storage/retry-limit-exceeded'
    ) {
      throw new Error(
        `Firebase Storage upload blocked (${code}). Enable Firebase Storage and apply the provided storage.rules in Firebase Console, then try again.`
      );
    }
    throw new Error(`Could not upload logo to Firebase Storage: ${msg}`);
  }

  try {
    await setDoc(doc(db, 'settings', 'appConfig'), {
      logoUrl: downloadUrl,
      updatedAt: serverTimestamp(),
    });
    return downloadUrl;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/appConfig');
  }
}

export async function resetAppLogo(): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'appConfig'), {
      logoUrl: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/appConfig');
  }
}

