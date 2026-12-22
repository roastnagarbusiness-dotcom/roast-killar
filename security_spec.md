# ROAST KILLAR — Security Specification

## 1. Data Invariants

1. **Wallet Zero-Trust**: A new user profile must initialize with `walletBalance: 0`, `totalWinnings: 0`, `matchesPlayed: 0`, and `role: 'player'`. Players can never increase their own balance or change their `role`.
2. **Atomic Tournament Entry**: Deducting a tournament entry fee from `users/{uid}.walletBalance`, creating `walletTransactions/{txId}`, creating `tournaments/{tid}/registrations/{uid}`, and incrementing `tournaments/{tid}.filledSlots` must all succeed together in a single batch.
3. **Atomic Withdrawal Hold**: Creating a pending withdrawal request must deduct the exact amount from `users/{uid}.walletBalance` and log a `withdrawal_hold` ledger transaction in the same batch.
4. **Gated Room Credentials**: `/tournaments/{tid}/roomCredentials/info` is readable only by admins, or by a player who owns `/tournaments/{tid}/registrations/{uid}` AND whose request timestamp is within 15 minutes of `tournaments/{tid}.startTime` (or later).
5. **PII Isolation**: User profiles (`email`, `savedUpiId`, `walletBalance`), deposit requests (`utr`, `playerEmail`), withdrawal requests (`upiId`, `playerEmail`), deposit screenshots, and registrations (`ffUid`) are readable only by their owner or verified admins. Public completed results reside in PII-free `/tournaments/{tid}/leaderboard/{entryId}`.
6. **Terminal State Locking**: Once a deposit or withdrawal leaves `pending`, no non-admin update can reopen or alter it; even admins only transition `pending` -> `approved` or `rejected`.
7. **Immutable Ledger**: `walletTransactions` documents can never be updated or deleted.
8. **Admin Identity Integrity**: Admin access requires either a verified email token matching the configured workspace owner OR existence in `/admins/{uid}`. No unverified email claims are accepted.

## 2. The Dirty Dozen Payloads (Must Return PERMISSION_DENIED)

1. **Self-Credit Wallet**: Player updates `users/{uid}` setting `walletBalance: 99999`.
2. **Role Escalation**: Player creates `users/{uid}` with `role: 'admin'`.
3. **Shadow Field Injection**: Player updates `users/{uid}` with `{ displayName: 'Pro', isVerified: true }`.
4. **Fake Entry Fee**: Player writes `walletTransactions/{txId}` with `type: 'entry_fee'`, `amount: 1` for a 50-coin match.
5. **Premature Room Peek**: Joined player reads `/tournaments/{tid}/roomCredentials/info` 30 minutes before `startTime`.
6. **Unjoined Room Peek**: Non-registered player reads `/tournaments/{tid}/roomCredentials/info` at match start time.
7. **Self-Approve Deposit**: Player updates `deposits/{id}` setting `status: 'approved'`.
8. **Invalid UTR Format**: Player creates deposit with `utr: 'abc123'` instead of 12 digits.
9. **Double Withdrawal Without Hold**: Player creates `withdrawals/{id}` without atomically debiting `users/{uid}.walletBalance`.
10. **PII Scraping**: Player A executes `list` on `users` or `deposits` belonging to Player B.
11. **Ledger Tampering**: Player updates or deletes an existing `walletTransactions/{txId}`.
12. **Oversized Media / ID Poisoning**: Attacker writes a 1MB `dataUrl` to `media/{id}` or a 500-char document ID.
