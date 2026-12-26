# Plan: ladder scoring, disputes and check-ins on the server

Status: **draft for approval.** Open questions answered 2026-12-25 (see "Decisions"). Nothing in this plan has been built. No app,
functions or rules code changes until the user approves it.

## Why

Firestore rules can check who is signed in. They cannot check that a score, a CP
total or a check-in is honest. Today the app works out ladder results on the
phone and writes them straight to Firestore, and the rules let any signed-in
player update ladder matches, participants and teams. A modified app, or any
Firestore client signed in with a normal account, can therefore write its own
CP, match results and check-ins. `docs/firestore-access-requirements.md` already
lists this under "Known gaps".

Before paid ladders launch (Stripe entry fees, cash prizes), every number that
decides standings, playoff seeding or a payout has to be written by Cloud
Functions only. Clients send **intents** ("I approve game 2", "I'm checking in
with this code"). The server reads the current state, checks who is asking, runs
the shared logic and writes the result.

**No change to the game flow players see.** Each server check repeats a rule the
app already applies, using the same shared helper. For example, games are
reported in order from game 1 and lock at the decider (`getReportableLadderGameId`,
used by `GameLobby` and `updateLadderGame` today), and games stay locked until
everyone has checked in. The server only adds the check on its side, so a modified
app can't skip it. The only UX additions are the ones the user chose: the
countdown under the rotating code, the "Can't check in? Reschedule" link and the
paid-ladder phone rule.

## Decisions (user, 2026-12-25)

These answer the open questions in section 6 and override anything below that
says otherwise.

| # | Question | Decision |
|---|---|---|
| 1 | Courts without coordinates | Can't happen: ladders only use verified courts, and a court is only verified with GPS coordinates. A ladder court with no coordinates is a data error: the server refuses check-in with `reason: "court_location_missing"`, and nothing special is designed for it |
| 2 | Typed fallback code | **Rotating code** taken from the displayer's server-signed token, shown under the QR and refreshed every ~2 minutes. The server accepts the current code and the one before it, so a code typed just as it changes still works. Older codes get "code expired, use the one showing now". A countdown under the code shows when it changes ("New code in 1:42") |
| 3 | Device id | Random id kept on the phone, shipped over the air now. The native vendor id (`expo-application`) replaces it in the next store build |
| 4 | Doubles partners on one phone | **Free ladders: partners may share. Paid ladders: one player per device.** A phone may never check in players on both sides, on any ladder. On a free ladder, partners on the same side may check in on one phone (sign out, sign in). On a paid ladder (`entryFee > 0`), a phone checks in only one player. Player rules wording is in "Rules text" below |
| 5 | League / tournament scoring | Separate follow-up plan once this one has landed |
| 6 | Website dispute actions | Yes, step 4. The admin still makes every decision. Only the scoring that follows the admin's click moves to `resolveLadderDispute`, which checks the admin is staff and logs who decided what |
| 7 | Match lifecycle (accept, cancel, reschedule, extension, playoff arranging) | After paid launch, in a phase-2 plan. Phase 1 restricts them with rules |
| 8 | App Check | **Enforce from day one** on every new callable (`enforceAppCheck: true`). No ladder has players yet, so nobody can be locked out. Dev builds and the Maestro simulator need a registered App Check debug token |
| 9 | No-show walkover winner | The server fills it in. A `reportLadderNoShow` callable creates the report with the walkover winner taken from the match (always the reporting player's side) and sets `noShowReported`. The admin reviews and approves or declines exactly as today |
| 10 | Wait before the rules step | 7 days with no old-style scoring writes. If no ladder has players at the time, there is nothing to wait for and the rules can follow the OTA straight away |
| 11 | Region | New callables in `europe-west1`, next to Firestore (`eur3`). The app calls them with `getFunctions(app, "europe-west1")`. Existing functions stay where they are |
| 12 | A player can't check in (dead phone, no GPS signal, broken camera) | **No workaround: the match isn't played, it's rescheduled.** No "Cannot check in?" button, and no scores sent to support. Check-in is the only proof that both players were at the court, so a way around it would let two players who agree with each other post matches they never played. Rescheduling already works here: the only checks are that no game has been reported and that the new time is in the future. Changes: the check-in screen gets a "Can't check in? Reschedule the match" link that opens the existing reschedule request, and `ladderRules.ts` ("Check-in & no-shows") gets the line "If you can't check in (QR or code), the match can't be played: ask your opponent to reschedule." Maestro: `checkin-cant-check-in-links-to-reschedule.yaml` |

### Rules text (player-facing, shared `src/legal/ladderRules.ts`, "Check-in & no-shows")

Added in the step-0 shared PR, after "Check in at the court for every match…":

- "Bring your own phone, charged, with the app signed in. On a paid ladder, every player checks in on their own phone. You cannot use your partner's or opponent's phone to check in on paid ladders. On a free ladder, partners may check in on one phone, but never on the same phone as an opponent."
- "If you can't check in (QR or code), the match can't be played: ask your opponent to reschedule."

## What is true today (checked in the code on 2026-12-22, `main` at `f7ae4ea`)

| Claim | Where | Verified |
|---|---|---|
| `ladderMatches`: public read; any signed-in user may update; only `playoffLeg` is protected (and create may not set leg 3) | `firestore.rules`, `match /ladderMatches/{matchId}` | Yes |
| `ladderParticipants` / `ladderTeams`: any signed-in user may update everything except `joinedAt` and the home-court keys | `firestore.rules` | Yes. **Also**: `create` does not check that stats start at zero |
| `disputes`: any signed-in user may read, create and update any dispute | `firestore.rules`, `match /disputes/{disputeId}` | Yes. Not listed in the access-requirements doc |
| App approves and scores with shared `planLadderGameApproval`, then writes the match, participants/teams and every player's `profileDetail` | `context/LadderContext.tsx` `approveLadderGame` | Yes |
| App reports a game by writing the whole `games` array | `LadderContext.tsx` `updateLadderGame`, called from `AddTournamentGameModal.tsx` with a game built by `helpers/Tournament/reportTournamentGame.ts` `buildTournamentGameResult` | Yes. The transition guard `helpers/assertGameTransition.ts` and the game builder are app-only today, so the server can't reuse them yet |
| Reporting doesn't check the match is checked in | `updateLadderGame` | Yes. Only the UI locks games until check-in |
| Disputes: app opens, adds evidence, cancels and approves the disputed score from the client. Cancel and approve run shared `planDisputeResolution` and write scores | `services/disputes.ts` | Yes |
| Website admin resolves disputes (`planDisputeResolution`) and settles no-show walkovers (`planLadderWalkover`) from the browser | `courtchamps-website` `src/services/disputes.ts`, `src/services/reports.ts` | Yes. Staff accounts bypass rules (`isStaff()`), so tighter rules don't block the website |
| `autoApproveLadderGames` runs the same `planLadderGameApproval` with Admin SDK | `functions/src/autoApproveLadderGames.ts` `approveDueGame` | Yes |
| `autoVoidLadderDisputes` resolves disputes on the server from the dispute doc's `originalGame` / `disputedGame` | `functions/src/autoVoidLadderDisputes.ts` | Yes. Because dispute docs are client-writable, a server job currently scores data that a client can edit |
| Familiarity score: `opponentMeetings` on participants/teams, `meetingNumber` on matches | shared `src/helpers/ladderFamiliarity.ts`, used by both planners | Yes |
| Location check for check-in runs on the phone: `LocationVerifierModal` compares distance on the phone and then calls `recordLadderArrival`, which writes `arrivals.{uid}` on the server | `components/Modals/MatchCheckinModal.tsx`, `functions/src/recordLadderArrival.ts` | Yes. Check-in itself (`checkIn`) never requires a server-recorded arrival. Courts with no coordinates skip the location check |
| Reference-code fallback compares the typed code with `getLadderMatchReference(matchId)` on the phone, then writes `checkIn` from the client | `MatchCheckinModal.tsx` `handleSubmitCode`, `LadderContext.tsx` `checkInLadderMatch` | Yes. The code is the last 6 characters of the match id, and match docs are publicly readable, so the code is not a secret |
| QR handshake: the QR carries `{ladderMatchId, reference, userId}` and the scanner writes check-ins for both players | `MatchCheckinModal.tsx`, `LadderContext.tsx` `checkInLadderMatchHandshake`, shared `ladderMatchCheckIn.ts` | Yes. The payload is built from public data, so it doesn't prove the two phones met |
| The app only shows check-in to participants | `screens/Home/Ladders/MatchDetails.tsx` `isParticipant` | Yes. The data layer doesn't enforce it |
| Which builds play ladder matches | `app.json` (`ios-3.1.1`), commit `15ca8b4` "the ladder release" | Ladder match play first shipped in the 3.1.1 runtimes (`ios-3.1.1`, `android-3.1.1`). 3.0.x and 3.1.0 never write ladder matches. The "Live clients" table in the access-requirements doc doesn't list 3.1.1 yet |
| App Check | `services/appCheck.ts`; only enforced by `signupAvailability.ts` | Yes |
| Persistent device id available to JS | `package.json` | `expo-application` and `expo-secure-store` are **not** installed. `@react-native-async-storage/async-storage` is. A native id would need a store build |
| Paid entries | `claude/ladders-entry-same-card-check` (on `claude/ladders-doubles-split-payments`) | Out of scope. Not redone here |

## 1. Inventory: client writes that set scores, CP, stats, status, check-ins or `profileDetail`

### App (3.1.1 runtimes)

| # | Write | Code | Docs touched | Moves to |
|---|---|---|---|---|
| A1 | Report a game score | `LadderContext.updateLadderGame` ← `AddTournamentGameModal` | match `games[i]`, `lastUpdated`, `gameReportedAt.{gameId}` | callable `reportLadderGame` |
| A2 | Approve a game (scores it, may complete the match) | `LadderContext.approveLadderGame` ← `GameApprovalModal`, `GameScreen` | match `games`, `matchStatus`, `completedAt`, `matchBonuses`, `meetingNumber`, `cpBreakdown`; every `ladderParticipants` / `ladderTeams` doc in the game; each player's `users.profileDetail` | callable `approveLadderGame` |
| A3 | Open a dispute | `services/disputes.createDispute` ← `GameDisputeScreen` | new `disputes/{id}` (holds `originalGame`, `disputedGame`), match `games[i].approvalStatus = "disputed"` | callable `openLadderDispute` |
| A4 | Add dispute evidence | `services/disputes.addDisputeEvidence` | dispute `stage`, `evidenceDueAt`, `events` | callable `addLadderDisputeEvidence` |
| A5 | Cancel own dispute (scores the original game) | `services/disputes.cancelDispute` | as A2 + dispute resolution fields | callable `resolveLadderDispute` (`action: "cancel"`) |
| A6 | Reporter's side accepts the disputed score (scores it) | `services/disputes.approveDisputedScore` | as A5 | callable `resolveLadderDispute` (`action: "accept"`) |
| A7 | Self check-in with the reference code | `LadderContext.checkInLadderMatch` ← `MatchCheckinModal` | match `checkIn` | callable `checkInLadderMatch` (`method: "code"`) |
| A8 | QR handshake check-in (both players) | `LadderContext.checkInLadderMatchHandshake` | match `checkIn` | callables `issueLadderCheckInToken` + `checkInLadderMatch` (`method: "qr"`) |
| A9 | Report a no-show (report with walkover winner, then flag the match) | `LadderContext.createNoShowClaim` → `writeReport` | new `reports/{id}` (incl. `walkover`), match `noShowReported` | callable `reportLadderNoShow` (decision 9) |
| A10 | Join a ladder (participant / team doc with stats) | `joinLadder`, `joinLadderAsTeam` (`buildLadderParticipant`, `createRootTeam`) | `ladderParticipants` / `ladderTeams` create | **stays a client write**; rules require starting stats (0 CP, 0 wins, no `opponentMeetings`) |
| A11 | Match lifecycle: post, accept, cancel, request/answer cancellation and reschedule, extension, playoff arrange / accept / decline | `createLadderMatch`, `acceptLadderMatch`, `cancelLadderMatch`, `request…` / `respondTo…`, `extendLadderMatch`, `arrangePlayoffMatch`, `offerPlayoffMatchHere`, `respondToPlayoffMatch` | match `matchStatus` (`posted` / `accepted` / `cancelled`), request fields, dates | **phase 1: stays client, rules allow-list the keys and status transitions** (never `completed`). Phase 2 (separate plan): callables |

`profileDetail` from leagues and tournaments (`helpers/approveCompetitionGame.ts`,
`BulkFixturesPublisher.tsx`) is outside this plan. Those flows stay client-written,
so the users rule that lets any signed-in player update `profileDetail` has to
stay for now (see risks).

### Website (staff, bypasses rules)

| # | Write | Code | Moves to |
|---|---|---|---|
| W1 | Uphold / reject / void a dispute (scores the game) | `src/services/disputes.ts` `resolveDispute` | Recommended: the same `resolveLadderDispute` callable with `action: "uphold" \| "reject" \| "void"`, authorised by `userRoles`. Not required for safety (staff are trusted), but it keeps one write path and gives an audit trail. Can land after the rules |
| W2 | Request more evidence | `requestMoreEvidence` | Same callable family (`action: "requestEvidence"`), or leave as a staff write |
| W3 | Approve / reject / revert a report, including the no-show walkover | `src/services/reports.ts` | Leave as a staff write. The walkover winner is now written by the server when the report is created (A9, decision 9) |

### Server already (keep)

`autoApproveLadderGames`, `autoVoidLadderDisputes`, `autoExpireLadderMatches`,
`onLadderMatchStatusChange`, `processLadderPhases`, `recordLadderArrival`,
`verifyLadderEligibility`.

## 2. The callables

All callables are `onCall` v2 functions in `functions/src/ladderMatchActions/`,
one file per callable. They follow the `recordLadderArrival` pattern: a pure
`run…({ db, userId, input, now })` function holds the logic and is unit-tested,
and a thin `onCall` wrapper handles auth and input. All of them:

- require `request.auth`; the acting user is always `request.auth.uid`, never a
  field in `data`. The approver's username is read from `users/{uid}` on the
  server, not taken from the client;
- run in one Firestore transaction that reads the match, the ladder and every
  doc the planner needs, then writes what the shared planner returns. This is
  the same read set and write set as `approveDueGame` today;
- return the result shapes the app uses today (`UpdateLadderGameOutcome`,
  `ApproveLadderGameOutcome`, `CheckInLadderMatchOutcome`,
  `CreateDisputeResult`, …) as `{ success, reason }` data, so the screens don't
  change. A refused check is returned as data with a `reason`. Bad input or a
  missing sign-in throws `HttpsError`;
- stamp what they write with `lastWriter: "server"` and `serverWriteAt` on the
  match. During the switch-over a log-only trigger uses these stamps to count
  scoring writes that still come from clients (see rollout);
- accept an optional `client: { runtimeVersion, updateId }` for logging only;
- enforce App Check (`enforceAppCheck: true`) from day one (decision 8). Dev
  builds already use the debug provider; register a debug token for the Maestro
  simulator;
- run in `europe-west1` (decision 11).

### Shared code first (courtchamps-shared PR, per CLAUDE.md)

The DRY rule means anything both the app and functions need lives once in
shared. These move or get added there before the functions work starts:

| Shared change | Why |
|---|---|
| Move `assertGameTransition` from `helpers/assertGameTransition.ts` | The report callable needs the same guard. Tournaments keep using it from shared |
| Move `buildTournamentGameResult` (the part that turns two scores into a reported `Game`) from `helpers/Tournament/reportTournamentGame.ts`, plus whatever score validation the modal does | The server must build the game from `{score1, score2}` itself and must not accept a client-built `Game`. The app keeps calling it for the preview and for tournaments |
| New `planLadderGameReport({ match, ladder, gameId, reporterId, scores, now })` | Pulls the checks from `updateLadderGame` (frozen, results closed, reportable game id, transition, **checked in**) into one pure planner, the way `planLadderGameApproval` works |
| New `planLadderDisputeOpen` / `planLadderDisputeEvidence` | Pulls the checks from `createDispute` / `addDisputeEvidence` so the callable and its tests share them |
| New check-in token helpers: `buildLadderCheckInToken` / `verifyLadderCheckInToken` (format, expiry), and a `LADDER_CHECKIN_TOKEN_TTL_SECONDS` constant | Used by the QR flow. The HMAC key stays in functions (Secret Manager); shared only defines the format |
| `LADDER_CHECKIN_ARRIVAL_MAX_AGE_MINUTES` constant | How recent an arrival must be for a code check-in |
| `getLadderCheckInCode(token)`: the 6-character rotating code derived from a token | The app shows it under the QR, and the server checks it (decision 2) |
| The two lines in "Rules text" below, added to `src/legal/ladderRules.ts` ("Check-in & no-shows") | Decisions 4 and 12 |
| No change to `planLadderGameApproval` / `planDisputeResolution` | Both callables reuse them unchanged |

### `reportLadderGame`

- **Input**: `{ ladderId, matchId, gameId, score1, score2 }`.
- **Who**: a player in the match (`participants`), on either side.
- **Checks** (all in `planLadderGameReport`): match `accepted`; match checked in
  (`isLadderMatchCheckedIn`), which is new on the server (the UI already locks
  games until check-in); not frozen; results not closed; `gameId` is the next
  reportable game (`getReportableLadderGameId`); legal transition
  (`assertGameTransition`); valid scores. The server builds the game with the
  shared builder. Any `approvalStatus`, `cpBreakdown`, `approvers` or `result`
  sent by the client is ignored.
- **Writes**: `games[i]`, `lastUpdated`, `gameReportedAt.{gameId}` = server time.
- **Idempotency**: if the game is already reported by the same user with the same
  scores, return `{ success: true }` (a retry after a dropped response). If it
  was reported differently, return `unavailable`, as today.
- **Notifications**: the "score reported" notification moves into the callable,
  after the transaction commits, so a refused report never notifies anyone.

### `approveLadderGame`

- **Input**: `{ ladderId, matchId, gameId }`.
- **Who**: an opponent of the reporter (`canApproveReportedGame`, already inside
  the planner). The reporter's partner is refused (`not_opponent`).
- **Logic**: the `approveDueGame` body with `actor: { kind: "user", userId,
  username }`. Pull the transaction body out of `autoApproveLadderGames.ts` into
  `functions/src/helpers/applyLadderGameApproval.ts` so the scheduled job and
  the callable share it. That is reuse, not a second implementation.
- **Writes**: whatever `planLadderGameApproval` returns. Users' `profileDetail` is
  only written when `fullyApproved`, as in the app today.
- **Idempotency**: if the caller is already in `approvers`, return
  `{ success: true, fullyApproved, matchCompleted }` from the current doc instead
  of `unavailable`. Two opponents approving at once is serialised by the
  transaction, and the planner's approval limit stops double scoring.

### `openLadderDispute`, `addLadderDisputeEvidence`, `resolveLadderDispute`

- `openLadderDispute { ladderId, matchId, gameId, score1, score2, evidence }`:
  the caller must pass `canApproveReportedGame`. The server copies
  `originalGame` from the match (never from the client) and builds
  `disputedGame` from the scores with the shared builder. It writes the dispute
  doc and the game's `disputed` status in one transaction, keeping today's
  duplicate guard (one active dispute per game). Evidence keeps today's rules
  (`getDisputeEvidenceBlocker`). The `videoId` must be a `gameVideos` doc for
  this game uploaded by the caller.
- `addLadderDisputeEvidence { disputeId, evidence }`: the caller must be in
  `participantIds`. Keeps the video limit (`canUploadDisputeVideo`).
- `resolveLadderDispute { disputeId, action }`: `cancel` (the opener only),
  `accept` (the reporter's side, not the opener). Website actions `uphold`,
  `reject`, `void`, `requestEvidence` need a `userRoles` staff role. It runs
  `planDisputeResolution` unchanged, in the same transaction shape as
  `resolveActiveDispute` and the website's `resolveDispute`.
- Idempotency: resolving a dispute that is already `resolved` with the same
  resolution returns success. A different resolution returns `resolved`, as
  today.
- Once dispute docs are server-only, `autoVoidLadderDisputes` only ever scores
  data that the server wrote.

### `reportLadderNoShow` (decision 9)

- **Input**: `{ ladderId, matchId }`.
- **Who**: a player in the match.
- **Checks**: today's `createNoShowClaim` checks (results not closed, grace
  period passed, check-in incomplete) plus a fresh server-recorded arrival for
  the caller and no arrival for the opponent, since the UI already needs both.
- **Writes**: the `reports/{id}` doc with `target` and `walkover` worked out from
  the match (the winner is always the caller's side), and `noShowReported: true`
  on the match. Keeps today's duplicate guard.
- The admin approves or declines on the website exactly as today.

### Check-in: `issueLadderCheckInToken` and `checkInLadderMatch`

Goals: check-in proves that the player is at the court, or met the opponent, as
checked by the server. Only match participants can check in. One phone can't
check in both sides.

- **Device id** (OTA-compatible): on first launch the app creates a random UUID
  and keeps it in AsyncStorage (`helpers/deviceId.ts`). Every check-in call
  sends it. The server stores an HMAC of it (key in Secret Manager), never the
  raw value, in a **server-only** doc
  `ladderMatchCheckIns/{ladderId}_{matchId}` → `{ devices: { [userId]: hash } }`.
  It does not go on the public match doc. Switching accounts on the same phone
  keeps the UUID, so the described case is caught. Reinstalling or clearing the
  app's data makes a new UUID: this deters, it does not prove. A native vendor
  id (`expo-application`) can replace the UUID in the next store build (decision 3).
- **Same-device guard** (decision 4): refuse with `reason: "same_device"` if the
  caller's device hash already checked in a player on the **other side**, on any
  ladder. On a paid ladder (`entryFee > 0`), also refuse if it checked in the
  caller's **partner**. Free ladders allow partners to share a phone.
- `issueLadderCheckInToken { ladderId, matchId }` → `{ token, expiresAt }`. The
  caller must be a participant in an accepted match. The token is an HMAC over
  `(matchId, userId, expiry)` with a short TTL (`LADDER_CHECKIN_TOKEN_TTL_SECONDS`,
  for example 120 s). The displayer's QR shows `{ ladderMatchId, userId, token }`
  and refreshes before expiry. This is pure JS (`react-native-qrcode-svg` is
  already in the 3.1.1 runtime), so it ships over the air.
- `checkInLadderMatch { ladderId, matchId, deviceId, method, token?, code? }`:
  - Common checks: the caller is a participant; match `accepted`; not frozen;
    the same-device guard. Already checked in → `{ success: true }`.
  - `method: "qr"`: the scanner sends the displayer's token. The server checks
    the HMAC and expiry, that the displayer is a participant on the **other**
    side, and the same-device guard for both. It then checks in both players
    (the handshake, as today, through shared `addLadderMatchCheckIn`).
  - `method: "code"` (fallback, checks in the caller only): the caller types the
    6-character rotating code shown under the other side's QR (decision 2). The
    server checks it against that player's current or previous token. It also
    needs a server-recorded `arrivals.{uid}` (from `recordLadderArrival`) younger
    than `LADDER_CHECKIN_ARRIVAL_MAX_AGE_MINUTES`.
  - A ladder court with no coordinates is refused with
    `court_location_missing` (decision 1). The app's "allow if no coordinates"
    branch in `LocationVerifierModal` is removed.
  - Writes `checkIn` on the match, and the device hash in `ladderMatchCheckIns`.
- `recordLadderArrival` stays as is. `arrivals` becomes server-only in the rules.
  Today a client can write it directly.

### How the 3.1.1 store builds keep working

- Ladder match play exists only in the `ios-3.1.1` / `android-3.1.1` runtimes.
  Both take OTA updates, and every change above is JS-only: callables through
  the existing `firebase/functions`, QR rendering, AsyncStorage. No new native
  module is needed.
- **Functions deploy first.** They are additive: nothing calls them until the
  OTA lands. The old direct writes keep working because the rules haven't
  changed.
- The OTA switches every call site to the callables at once. There is **no**
  client fallback to direct writes: functions are already live, and a fallback
  would keep the bypass open.
- OTAs apply on the next launch (`a265d5d`), so for a while some phones still run
  the old JS. Until the rules step, those phones keep working. After it, an old
  phone gets a permission error on report/approve/check-in. The app shows
  "Couldn't … please try again", and the next launch applies the update. To
  shorten this, the same OTA can add a small JS update gate: read
  `appConfig/clients.minLadderUpdateId` and, if the running update is older, ask
  the user to restart before ladder actions. That makes later rule changes
  easier too.
- 3.0.x / 3.1.0 builds don't play ladder matches, so the tighter ladder rules
  can't break them. Their league, tournament and profile writes are unchanged.

## 3. Firestore rules, field by field

### `ladders/{ladderId}/ladderMatches/{matchId}`

- `read`: unchanged (public; the double-booking check needs it).
- `create`: as today, plus: `games` must be the unreported shells
  (`createLadderMatchGames`), and none of these fields may be set: `checkIn`,
  `arrivals`, `matchBonuses`, `meetingNumber`, `completedAt`, `gameReportedAt`,
  `noShowReported`, `lastWriter`; `matchStatus == "posted"`; `createdBy == uid()`.
- `update` (non-staff): the change must stay within an **allow-list** of the
  phase-1 lifecycle keys: `matchStatus`, `acceptedBy`, `acceptedAt`,
  `participants` (accept adds the accepter), `teams` (doubles accept),
  `cancelledAt`, `cancelledReason`, `cancellationRequest`, `rescheduleRequest`,
  `matchDate`, `matchTime`, `extension`, `scheduleDeclines`, `playNow`,
  `lastUpdated`, and `checkIn` **only when deleted** (accepting a reschedule
  clears it). `checkIn` may also be copied for an accepted play-now offer
  (match 1's check-in), which the rule checks against match 1 with `get()`.
  `matchStatus` may only move `posted → accepted`, `posted → cancelled` or
  `accepted → cancelled`, never to `completed` or `expired`. `playoffLeg` stays
  unchanged. The caller must be in `participants` (before or after, for an
  accept). For a regular accept, the caller must be a ladder entrant, read
  through `ladderParticipants` / `ladderMembers`.
- So `games`, `cpBreakdown`, `completedAt`, `matchBonuses`, `meetingNumber`,
  `gameReportedAt`, `checkIn` (except as above), `arrivals`, `noShowReported` and
  `lastWriter` become **function-only**.

### `ladders/{ladderId}/ladderParticipants/{userId}` and `ladderTeams/{teamKey}`

- `create`: as today, plus starting stats only: `competitionXP` / `XP` 0,
  `numberOfWins` 0, `numberOfLosses` 0, `numberOfGamesPlayed` 0,
  `totalPointDifference` 0, `prevGameXP` 0, `currentStreak` empty or 0, no
  `opponentMeetings`. The exact field list comes from `buildLadderParticipant` /
  `createRootTeam` during the build, and the rules test asserts the builder's
  output passes.
- `update` (non-staff): **only** the four home-court keys, by the player (singles)
  or a team member (doubles), with today's checks. Every stat field becomes
  function-only.
- `delete`: unchanged (leaving / disbanding).

### `disputes/{disputeId}`

- `read`: players in `participantIds` (`resource.data.participantIds`) and staff.
  Today any signed-in user can read every dispute.
- `create`, `update`: **none** for players (callables only). Staff keep full
  access.

### `ladderMatchCheckIns/{id}` (new)

- No client access. It falls under "everything else is functions or staff".

### `users/{userId}`

- No change in this plan. The "any signed-in player may write `profileDetail`"
  row has to stay while leagues and tournaments are scored on the client. After
  this plan, ladder scoring no longer needs it. See risk R2 and decision 5 (follow-up plan).

### Rows to change in `docs/firestore-access-requirements.md`

Every row below still has to keep working, except those marked *remove*:

| Section | Row | Change |
|---|---|---|
| Live clients | (new rows) | Add iOS / Android 3.1.1 (`ios-3.1.1` / `android-3.1.1`, the ladder release) |
| Profiles | `users/{userId}` any signed-in player, `profileDetail` | Keep. Reword: "league and tournament game approval and bulk fixture publishing". Ladder approval no longer writes here from clients |
| Ladder joining | `ladderParticipants` / `ladderTeams` create | Keep. Add "stats at starting values" |
| Ladder home court | both rows | Keep. These become the **only** non-staff updates to participant/team docs |
| Ladder match posting | create, accept | Keep. Add the forbidden-fields list on create, and the status transitions on accept |
| Ladder match reporting | "A player in the match — update `games`, `cpBreakdown`, `matchStatus: completed`, …" | *Remove*. Replace with: "Function-only (`reportLadderGame`, `approveLadderGame`, `resolveLadderDispute`, `autoApproveLadderGames`, `autoVoidLadderDisputes`)" |
| Ladder match cancellation | all six rows | Keep (phase-1 allow-list) |
| Playoff matches | arrange / accept / decline rows | Keep. The "reporting, approving and disputing exactly as regular matches" row → function-only |
| (new) Ladder check-in | — | Add: "`checkIn`, `arrivals`: function-only (`checkInLadderMatch`, `recordLadderArrival`); `ladderMatchCheckIns`: no client access" |
| (new) Disputes | — | Add: "`disputes`: players in `participantIds` read; writes only through the dispute callables; staff full access" |
| Known gaps | "Any signed-in player can rewrite … ladder results" | Narrow to leagues, tournaments, clubs and global `profileDetail.XP` |
| Known gaps | "Ladder match and dispute fields … checked by the app only" | Narrow: dispute stages are fixed. Cancellation / reschedule / extension timing checks stay app-only until phase 2 |

## 4. Rollout order and rollback

Each step is its own PR. Every PR carries its own tests and Maestro coverage
(section 5).

| Step | What | Gate to the next step | Rollback |
|---|---|---|---|
| 0 | **Shared PR** (`courtchamps-shared`, branch `claude/ladders-server-side-scoring`): the moves and planners in section 2. The app re-imports `assertGameTransition` / `buildTournamentGameResult` from shared with no behaviour change | User merges, then Claude bakes the pin into the app and `functions/` lockfiles (CLAUDE.md workflow) | Revert the shared PR. The app/functions pins still point at the old commit until re-baked |
| 1 | **Functions PR**: the callables, `applyLadderGameApproval` extracted from `autoApproveLadderGames`, the HMAC secret, the log-only `onLadderMatchWritten` audit trigger that logs scoring changes without `lastWriter: "server"`. Deploy to production | Emulator tests green. Deployed. Smoke-tested with a staff test account on a test ladder | `firebase functions:delete` the new callables, or redeploy the previous build. Nothing calls them yet |
| 2 | **App PR + OTA** to `ios-3.1.1` and `android-3.1.1`: LadderContext / disputes service call the callables; device-id helper; rotating QR token; optional update gate. Maestro regression suite green against production functions | The audit trigger shows client-origin scoring writes at zero for 7 days, or straight away if no ladder has players (decision 10), and the error rate on the callables is normal | `eas update:republish` the previous update group on both runtimes. Functions stay deployed and harmless |
| 3 | **Rules PR**: section 3, with `firestore-tests` replaying every row that must keep working plus the refused writes. Deploy `firestore:rules` only | `firestore-tests` green. Watch permission-denied errors in the app's logs for 48 h | Redeploy the previous `firestore.rules` from git (`firebase deploy --only firestore:rules`): seconds, no app change |
| 4 | **Website PR** (optional): admin dispute actions through `resolveLadderDispute` | — | Revert the website deploy. Staff can still write directly |
| 5 | Remove the audit trigger and the dead client code paths. Update the access-requirements doc's "Known gaps" | — | — |

Paid ladders shouldn't open for entries until step 3 is live.

## 5. Tests

| Layer | What |
|---|---|
| Shared (`courtchamps-shared` Jest) | `planLadderGameReport` (each refusal, idempotent retry); the moved `assertGameTransition` / game builder (existing tests move with them); token build/verify (expiry, wrong match, wrong user); dispute open/evidence planners |
| Functions unit (`functions` Jest) | Each `run…` core with a fake db: auth (participant, opponent, reporter's partner, outsider, staff for website actions), input validation, outcome mapping |
| Functions emulator (`npm run test:emulator`, `*.emulator.test.ts`) | Per callable against the Firestore emulator: full write sets match what `planLadderGameApproval` / `planDisputeResolution` produce (participants, teams, users, `opponentMeetings`, `meetingNumber`, `cpBreakdown`); two approvals at once score once; a repeated call is idempotent; frozen / results-closed / not-checked-in refused; same-device refused across sides and allowed for partners; stale arrival refused for the code method; expired or forged QR token refused; `autoApproveLadderGames` still passes its existing emulator test after the extraction |
| Rules (`firestore-tests/rules.test.js`) | Allowed: every row kept in section 3 (posting, accept, cancel / reschedule / extension, playoff arrange / accept / decline, home court, joins with starting stats, team disband, staff anything, public reads). Refused for a signed-in player: writing `games`, `cpBreakdown`, `matchStatus: "completed"`, `checkIn`, `arrivals`, `meetingNumber`, `matchBonuses`; editing any stat on a participant/team; joining with non-zero stats; creating or updating a dispute; reading someone else's dispute; any access to `ladderMatchCheckIns` |
| App Jest | `LadderContext` and `services/disputes` call the right callable with the right payload and map each `reason` / `HttpsError` to today's outcome shapes; device-id helper creates the id once and reuses it; QR payload refreshes before the token expires |
| Maestro | See below |

### Maestro coverage (required in the same PR as each behaviour change)

Maestro runs on live data as a **staff** test account. Staff bypass rules, so
Maestro can't show a rules refusal: those live in `firestore-tests`. Maestro
covers what a player sees. Because the user's own actions now go through
callables, the flows need the step-1 functions deployed to production before the
step-2 PR can pass.

- **Regression (must stay green in the step-2 PR, unchanged)**: `add-game-*`,
  `approve-game-*` (singles, doubles, decider, via game screen, partner can't
  approve), `checkin-*`, `reject-*`, `dispute-*`, `ladder-no-show-opponent-arrived`,
  `ladder-freeze-dispute-screen-disclaimer`.
- **Seeds model production**: `mockOpponentCheckIn` must also write the
  opponent's hashed device into `ladderMatchCheckIns` (through a small staff-only
  `maestroSeedCheckInDevice` callable, since the HMAC key is server-side) and
  stamp `lastWriter: "server"`. `mockResolveDispute`, `mockRequestMoreEvidence`
  and the add/approve seeds write shapes identical to what the callables write.
  Each gets the matching cleanup in `cleanupLadderTestData` (including
  `ladderMatchCheckIns/{ladderId}_{matchId}`).
- **New flows** (step-2 PR), with seeds and harness buttons in
  `maestro/sections/` and one cleanup each:
  - `checkin-same-device-cannot-check-in-both-sides.yaml`: seed the opponent's
    check-in recorded with this device's id. The user's check-in is refused with
    the "same device" message.
  - `checkin-doubles-paid-partner-cannot-use-the-same-device.yaml`: paid
    ladder, partner's check-in seeded on this device, so the user is refused
    (decision 4).
  - `checkin-doubles-free-partner-can-share-a-device.yaml`: free ladder, same
    seed, so the user checks in (decision 4).
  - `checkin-code-expired-is-refused.yaml`: a seeded code two rotations old is
    refused with "code expired, use the one showing now", and the current one
    works (decision 2).
  - `checkin-no-show-report-names-the-reporter-as-winner.yaml`: after reporting a
    no-show, the harness reads the report and shows
    `maestro-expected-walkoverWinner` = the user's side (decision 9).
  - `checkin-code-needs-a-recent-arrival.yaml`: the code fallback with no
    arrival is refused with the "confirm your location" message. After the
    location step (simulator location near the court) it succeeds.
  - `checkin-qr-shows-a-fresh-code.yaml`: the displayer's QR refreshes before
    expiry (assert the refresh label/testID). The scanner side completes with a
    seeded valid token.
  - `add-game-report-goes-through-server.yaml` and
    `approve-game-result-written-by-server.yaml`: after reporting/approving,
    the harness reads the match and shows `maestro-expected-lastWriter = server`
    and the CP the shared planner expects (computed by the seed with the shared
    helper, never a literal).
  - `dispute-open-uses-server-copy-of-original-game.yaml`: the dispute screen
    shows the server's original score even if the seed tampers with the local
    copy.
- **`docs/testing/maestro.md`**: one line per new flow saying what's covered,
  plus a line that the existing report/approve/check-in/dispute flows now
  exercise the callables.

## 6. Risks, open questions and size

### Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Phones that haven't relaunched since the OTA fail on report/approve/check-in after the rules step | Gate the rules on the audit trigger (step 2 → 3); optional JS update gate; instant rules rollback |
| R2 | Global `profileDetail.XP` stays client-writable through the league/tournament path, so a player can still inflate their global rank (not ladder CP, standings or payouts) | Out of scope here. A follow-up plan moves league/tournament approval server-side (`autoApproveLeagueGames` / `autoApproveTournamentGames` exist already) |
| R3 | Callable latency and cold starts make approval feel slower than a local transaction | `minInstances: 1` on `approveLadderGame` and `checkInLadderMatch` during match hours, or accept it. Existing callables use the default region while Firestore is `eur3`. The new ones go in `europe-west1` (decision 11) |
| R4 | The device id is a deterrent: reinstalling or clearing the app's data resets it | Native vendor id in the next store build; the server also keeps the location and QR-token checks |
| R5 | iOS can't detect fake GPS (already a known gap), so the code-plus-arrival path is weaker on iOS | The QR handshake becomes the primary path; native mock detection in a later build |
| R6 | Lifecycle writes (cancel, reschedule, extension timing) stay client-checked in phase 1 | They don't write CP or results. Court-fee refunds are already reconciled on the server. Phase 2 moves them |
| R7 | Extracting `applyLadderGameApproval` from `autoApproveLadderGames` could change the job | Its existing unit and emulator tests must pass unchanged in the same PR |
| R8 | Transaction contention: doubles approvals read and write up to 4 participants, 2 teams and 4 users | Same footprint as today's client transaction, so no worse. The emulator concurrency test covers it |

### Open questions for the user

All answered on 2026-12-25: see "Decisions" at the top. The original wording is
kept below for reference.

1. **Courts without coordinates**: keep allowing a code check-in with no
   arrival, or require a QR handshake there?
2. **Reference code**: keep the match-id code (security then comes only from the
   arrival), or switch to a short rotating code derived from the displayer's
   token (players read it off the other phone)?
3. **Device id**: is the AsyncStorage UUID (OTA, now) acceptable until a native
   vendor id ships in the next store build?
4. **Doubles partners on one phone**: allow the same device to check in both
   players on the **same** side?
5. **League/tournament scoring**: write a follow-up plan to move those server-side
   too (this would let the users `profileDetail` rule close)?
6. **Website**: move admin dispute actions onto `resolveLadderDispute` (step 4),
   or leave them as staff writes?
7. **Phase 2**: move match lifecycle actions (post, accept, cancel, reschedule,
   extension, playoff arranging) to callables before paid launch, or after?
8. **App Check**: enforce on the new callables from day one, or after measuring
   the token success rate on 3.1.1?
9. **No-show reports**: the claimant writes the walkover winner into the report.
   Should report creation go through a callable that derives the walkover from
   the match, and set `noShowReported` on the server?
10. **Adoption threshold**: how many days with no client-origin scoring writes
    before the rules step?
11. **Region**: deploy the new callables to `europe-west1` (next to Firestore) and
    pass the region in `getFunctions`, or keep the default for consistency?

### Rough size per step

| Step | Size | Notes |
|---|---|---|
| 0 Shared PR | M | Two moves, three small planners, token helpers, tests |
| 1 Functions | L | Eight callables (report, approve, three dispute, QR token, check-in, no-show) in `europe-west1` with App Check, an extraction, a secret, an audit trigger, unit and emulator tests |
| 2 App + OTA | M–L | Call-site swaps keep the outcome shapes. QR token refresh, device id, Maestro seeds/flows |
| 3 Rules | M | Allow-lists and starting-stats checks; a large `rules.test.js` addition |
| 4 Website | S | Swap three service functions for one callable |
| 5 Cleanup | S | Remove the audit trigger and dead code, update docs |

## Hand-off requirement

Every PR from this plan ships with Maestro coverage in the same PR: the flows
under `.maestro/flows`, any seeds and harness buttons they need, each seed with
a matching cleanup, and a line in `docs/testing/maestro.md` saying what is
covered. A PR without it is not ready to merge. Repeat this in any hand-off or
new-session prompt.
