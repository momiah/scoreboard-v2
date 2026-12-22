# Ladder court-fee payments

How a ladder match's **court fee** is collected, held, and settled. This is the
single source of truth for the payment model; the code that will implement it
lives in `functions/src/helpers/courtFee.ts` (`reconcileLadderCourtFee`, still a
documented stub) and is triggered from
`functions/src/onLadderMatchStatusChange.ts`.

Nothing here is charged yet — payments are not wired. This documents the agreed
design so the stub can be built without re-deriving it.

## Roles

- **Poster** (`match.createdBy`) — books and pays the venue up front, out of
  band. CourtChamps does not touch the venue booking.
- **Accepter** (`match.acceptedBy`) — pays their **share** of the court fee,
  plus the platform fee, through CourtChamps.

## The two fees

| Fee | Who pays | Amount | Refundable? |
|-----|----------|--------|-------------|
| Court-fee share | Accepter → escrow | The match's `courtFee` (their split of the venue cost) | Yes — refunded if the match isn't played |
| Platform fee | Accepter → CourtChamps | 10% of the court fee | **No — kept in every outcome** |

- Court fee is capped: **min £5, max £20**, or **0 for a free match** (enforced
  in `AddLadderMatchModal`, constants `MIN_COURT_FEE` / `MAX_COURT_FEE`).
- Nothing is charged when `courtFee === 0` — a free match skips settlement
  entirely.

## Charge-at-accept model

Money is taken **when the accepter accepts**, not near the match start. This is
the key decision:

1. **Accept** → an off-session PaymentIntent charges the accepter's court-fee
   share **plus** the 10% platform fee, settling into escrow (a held balance).
   - A match only transitions to `accepted` **once the charge succeeds**. If the
     card fails, the accept is rejected and the match stays open for someone
     else. There is never an accepted-but-unpaid match.
2. **Terminal** → `onLadderMatchStatusChange` fires once and calls
   `reconcileLadderCourtFee(match, outcome)`, which either **releases** the
   court-fee share to the poster or **refunds** it to the accepter. The 10%
   platform fee is retained in all cases.

### Why not authorise near the start?

An earlier design saved the card at accept and authorised ~1 day before the
match to dodge Stripe's ~7-day authorisation window. It was dropped because it
strands the poster: they book a court a week out, someone accepts, and the day
before the match the accepter's card fails — leaving the poster with a paid
court and no payment. Charging at accept means the money is already collected
before the poster is committed, and there is no 7-day window to manage, so the
booking horizon is a pure product choice with no payment-window constraint.
Posting closes a few days before the ladder's playoffs (`LADDER_POSTING_BUFFER_
DAYS` in `helpers/ladderDayTabs`, currently 5) so players have time to finish
every outstanding match and the playoff cloud function is never left waiting on
a last-minute match — this is a scheduling rule, unrelated to payments.

## Settlement per outcome

Driven by `LadderMatchOutcomeKind` in `courtFee.ts`. Only settles when
`courtFee > 0`.

| Outcome | Court-fee share | Platform fee | Notes |
|---------|-----------------|--------------|-------|
| `completed` | **Release to poster** | Kept | Court was used. |
| `walkover` — accepter no-showed (poster won) | **Release to poster** | Kept | Same as completed; accepter forfeits. |
| `walkover` — poster no-showed (accepter won) | **Refund to accepter** | Kept | Poster bears their own venue cost. |
| `cancelled` | **Refund to accepter** | Kept | Called off before any game. Revisit if a cancellation penalty is added. |
| `expired` | **Refund to accepter** | Kept | No activity for the expire window; court went unused. |

`walkover` is the only conditional case — settle by `match.walkoverWinner` (the
side that showed up).

## Economics — why the non-refundable 10% is safe

On a **refund**, Stripe returns the refunded amount but keeps the original
processing fee, so each refunded transaction costs CourtChamps roughly that fee
(~£0.20 fixed + a small percentage Stripe doesn't return). The retained 10%
covers it across the whole fee range:

| Court fee | 10% kept | Approx. Stripe cost on refund | Net |
|-----------|----------|-------------------------------|-----|
| £5 (min) | £0.50 | ~£0.20–£0.35 | Positive |
| £20 (max) | £2.00 | ~£0.20 + small % | Comfortably positive |

So a cancelled or expired match is never a loss — just a thinner margin than a
completed one. This holds **only** while the £5 floor stands; below ~£2 the
fixed Stripe fee starts eating the 10%. Do not lower `MIN_COURT_FEE` without
re-checking this.

## Implementation notes for the real settlement

- **Idempotency** — the trigger can re-fire on retries. Persist a marker (e.g.
  `feeSettledAt`) and no-op if already settled; never double-release or
  double-refund.
- **Failed payout** to the poster does not reverse the accepter's charge — the
  money stays in escrow and the payout is retried.
- **Small-fee floor** — if the £5 minimum is ever lowered, floor the platform
  fee at a minimum (e.g. `max(10%, £0.50)`) so the fixed Stripe fee is always
  covered. International / Amex cards and Connect payout fees cost more; size
  accordingly.

## Where users are told

The non-refundable platform fee must be disclosed. It currently appears in:

- **`AddLadderMatchModal`** — disclaimer under the court-fee input, shown only
  for paid matches: *"A 10% non refundable platform fee is deducted from this
  fee."*
- **`LadderTermsContent`** — the "Court fees" section states the
  charge-at-accept + refund-on-non-completion terms and that the 10% is
  non-refundable and retained to cover processing.

Keep both in sync with any change to this model.

# Ladder entry fees and prizes

How a paid ladder's entry fee is taken and its prize money paid, through
Stripe. Free ladders pay CP only and never touch Stripe. The code is in
`functions/src/payments/`.

## Stripe setup

- Secrets (Secret Manager): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (the
  platform endpoint) and `STRIPE_CONNECT_WEBHOOK_SECRET` (the endpoint that
  listens to connected accounts). A value that is not a real Stripe key leaves
  payments off: the callables refuse, and cash prizes stay due.
- Webhook endpoint: the `stripeWebhook` function, for
  `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`,
  `payment_intent.payment_failed`, `payment_intent.canceled` and (Connect)
  `account.updated`. Without `amount_capturable_updated`, an entry whose app
  closed before confirming stays held until the player opens the sheet again,
  or until Stripe drops the hold after 7 days.
- Connect: Express accounts, transfers only. Players add their bank details on
  a Stripe-hosted page; Stripe checks their identity.
- App: the publishable key goes in `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (the EAS
  build env). Without a `pk_test_` or `pk_live_` key the app never opens the
  payment sheet. `@stripe/stripe-react-native` is a native module, so the
  app's payment code ships in a store build, not an OTA. Apple Pay and Google
  Pay are off until a merchant ID is set in its config plugin.
- `hooks/useLadderEntryPayment` is the one client path to the payment sheet:
  `payLadderEntry` (create, present the sheet, confirm) and `refundLadderEntry`.
- Profile Settings → Prize Bank Details (`hooks/usePrizeBankAccount`) opens
  `createPrizeBankLink` in the browser and calls `refreshPrizeBankAccount` when
  the user comes back to the app; `account.updated` keeps it current too.

## Entry fee

1. The app calls `createLadderEntryPayment`. It checks the ladder is paid and
   open, the player (or doubles team) isn't on it, and nobody is blocked by
   account strikes, then opens a PaymentIntent for the player's entry fee plus
   the 10% platform fee on it (`getLadderEntryShare`) and records
   `ladders/{ladderId}/entryPayments/{userId}` as `pending`. Every player has
   their own payment; its `entrantKey` is the place it pays for (the userId in
   singles, the teamKey in doubles).
2. The app shows Stripe's payment sheet, then calls `confirmLadderEntryPayment`
   (the webhook records the same result if the app never gets that far). The
   PaymentIntent is `capture_method: "manual"`, so the sheet only holds the
   money. Settling the hold (`recordLadderEntryPaymentIntent`) checks the
   card first: one card pays for one entry in each ladder.
   - The card's Stripe fingerprint is claimed in
     `ladders/{ladderId}/entryCards/{fingerprint}` (functions only).
   - If the card already paid for another entrant whose payment still stands
     (`paid`, or `pending` on the same PaymentIntent), the hold is cancelled
     with `cancellation_reason: "duplicate"`. Nothing is charged, the payment
     is `failed`, and `confirmLadderEntryPayment` returns
     `reason: LADDER_ENTRY_FAILURE_REASON.CARD_ALREADY_USED`. The app asks for
     a different card.
   - Otherwise the hold is captured and the payment is `paid`. Doubles partners
     may pay both shares of their own team with one card. A refunded or failed
     entry frees its card.
   - A payment with no card (no fingerprint) is captured.
   - Apple Pay and Google Pay fingerprint the device's card number, so the same
     card in the wallets of two different phones counts as two cards. Two
     accounts on one phone are caught.
3. With the payment `paid`, the app's existing join runs; the security rules
   allow it on a paid ladder only when every player's payment is `paid`, so
   there is never a joined-but-unpaid player. `onLadderParticipantJoined` /
   `onLadderTeamJoined` stamp `joinedAt` on every share of the place.

### Doubles: each partner pays their own share

`ladder.entryFee` is per team. Each player pays half, plus 10% of their half
(£20 per team is £11 each). If the fee doesn't split into whole pence, the first
player in sorted `playerIds` pays the extra penny. Each partner pays with
their own Stripe customer, so neither has to trust the other with money.

1. Player A picks the team and pays their share. The team has no place yet
   (`getLadderTeamEntryStatus` is `awaitingPartner`).
2. Once A's share is paid, the partner gets an in-app and push notification
   (`data.action: "teamEntryPayment"`, with `teamKey` and `teamId`) that opens
   the team entry screen.
3. The partner pays their share before registration closes, and the team's
   join runs. A can remind the partner (`remindLadderTeamPartnerToPay`, at
   most once an hour).
4. Before the partner pays, A can cancel, or the partner can decline
   (`withdrawLadderTeamEntryPayment`). Either way A is refunded in full.

The app's Team Entry screen and the ladder banner read the team's state from
`getLadderTeamEntry`. The partner's notification opens Team Entry.

The whole entry fee goes into the prize pool; the platform fee is retained by
Court Champs.

## Refunds

| Case | Refund | How |
|---|---|---|
| Ladder cancelled by the platform | Everything | `processLadderPhases` sets `entryRefundsDue`; `settleLadderPayments` refunds each paid entry, then clears it |
| Paid but never got a place (e.g. the ladder filled first) | Everything | The app calls `refundLadderEntry`; `settleLadderPayments` also refunds any such payment 30 minutes after the place's last share was paid |
| Doubles: A cancels, or the partner declines, before the partner pays | Everything, to A | `withdrawLadderTeamEntryPayment` |
| Doubles: the partner never paid before registration closed or the ladder filled | Everything, to A | `settleLadderPayments`, which leaves a half-paid share alone while the partner can still pay |
| Left before their first match (leaving is only open during registration) | Entry fee; platform fee kept. In doubles, each partner gets their own share. | The app calls `refundLadderEntry` after leaving, and refunds every share of the place. `onLadderParticipantLeft` / `onLadderTeamLeft` do the same when the entrant's doc is deleted during registration, in case the app's call never arrives |

Each refund is keyed on the PaymentIntent, so it can only happen once.

## Prize payout

Runs once, when the last deciding playoff tie settles
(`onLadderMatchStatusChange`), with `processLadderPhases` as the retry.
`completeAndPayLadder` does it in one transaction with the ladder's Completed
status and the `prizesDistributed` claim, so a retry never pays twice.

1. `planLadderPlayoffPrizes` (courtchamps-shared) works out every side's prize:
   the place prize, plus an equal share of the **Unclaimed Prize Pot**, split
   between both players of a doubles side.
2. One `ladders/{ladderId}/prizePayouts/{tieId}-{userId}` record per player:
   `paid` (CP and stats now), `held` (disqualified: an admin reviews it) or
   `kept` (deleted account: retained by Court Champs).
3. Unclaimed money with nobody left in the money to share it is retained by
   Court Champs (`retainedPrizeMoney` on the ladder).

The functions above never call Stripe. Cash goes out separately:

- `onLadderPrizePayoutWritten` fires when a payout's `paid.cash` is more than
  its `cashSent` and transfers the difference to the player's connected
  account (`sendLadderPrizeCash`). The transfer and the `cashWon` increment
  (PROLevel) are recorded together, and a transfer is looked up before one is
  made, so a retry never pays twice.
- No bank details yet: `cashStatus: "awaitingAccount"` and a notification
  asking the player to add them. When Stripe verifies the account
  (`account.updated`, or `refreshPrizeBankAccount` when the player comes back
  from Stripe), everything waiting is sent.
- A failed transfer is `cashStatus: "failed"` and `settleLadderPayments`
  retries it hourly.
- `cashWon` is kept in GBP (`PRO_LEVEL_CURRENCY`); cash won in another
  currency is not counted towards PROLevel yet.

## Review of a held prize

An admin sets `review` on the record from the website's Prize Payouts page:
pay in full, pay part, or withhold, with a reason. `onLadderPrizePayoutReviewed`
carries it out once (CP now; the released cash raises `paid.cash`, which
`onLadderPrizePayoutWritten` sends) and tells the player the outcome and
reason. Whatever is not paid is retained by Court Champs.

## Not built yet

- Chargebacks (`charge.dispute.created`): suspending the player as the terms
  describe.
- Court-fee payments (`reconcileLadderCourtFee`, above).

## Where users are told

`LadderTermsContent` sections 3 (entry fees), 4 (prizes and payouts), 7
(disqualification) and 9 (refunds). Keep them in sync with any change here.
