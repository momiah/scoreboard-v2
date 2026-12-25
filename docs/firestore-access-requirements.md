# Firestore access requirements

Client writes that Firestore security rules must keep allowing. Read this before
any security-rules work, and add a row whenever a feature adds a new client
write. Cloud Functions use the Admin SDK and bypass rules, so only app and
website (client SDK) writes belong here.

The repo rule files do not reflect what is deployed: `scoreboard-v2/firestore.rules`
denies everything and `courtchamps-website/firestore.rules` only covers
`userRoles`, yet the writes below work in production. Check the deployed rules
in the Firebase console before changing anything.

## Courts and court submissions

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `courts/{courtId}` | Any signed-in player (app) | create | Full court shape with `verified: false`, `submittedBy` = own uid. League/tournament courts have no `submission`; ladder courts add `submittedVia: "ladder"` and `submission` (`status: "pending"`, `submittedBy` = own uid, `ladderId`, `ladderName`, `submittedByUsername`, `submittedAt`, `reviewedBy: null`, `reviewedAt: null`). |
| `courts/{courtId}` | Admin (website) | create, update, delete | Any field. Approving a submission sets `verified`, `verifiedBy`, `verifiedAt`, `updatedBy`, `updatedAt`, `location` and `submission.status` / `reviewedBy` / `reviewedAt`. |
| `ladders/{ladderId}` | Admin (website) | update | `courtIds` (arrayUnion) when approving a court submission, in the same batch as the court update. |
| `users/{userId}/notifications/{id}` | Admin (website) | create | System notifications to any player: court approved / not accepted (`type: "ladder"`, `data.ladderId`, `data.courtId`, `data.tab: "Matchmaking"`) and dispute updates (`type: "ladder-dispute"`). |

Players must not be able to: verify a court, edit another player's court, or
add a court to a ladder's `courtIds` (only approval does that).

## Ladder home court

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `ladders/{ladderId}/ladderParticipants/{userId}` | That player (singles) | update | Only `homeCourt`, `homeCourtChanges`, `homeCourtUpdatedAt`, `homeCourtUpdatedBy`. `homeCourtUpdatedBy` = own uid. |
| `ladders/{ladderId}/ladderTeams/{teamKey}` | Either team member (doubles) — uid in `playerIds` | update | Same four fields as above. |

Rules the app enforces in a transaction that rules should also enforce:
`homeCourt.courtId` must be a verified court in the ladder's `courtIds`;
`homeCourtChanges` may only go 0 → 1 (one change per ladder) and never
decrease. The ladder playoffs Cloud Function reads `homeCourt` for round-1
pairing, so a player must not be able to set an arbitrary location.

## Ladder joining

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `ladders/{ladderId}/ladderParticipants/{userId}` | That player (singles) | create | Participant built by `buildLadderParticipant` plus `joinedAt` = server timestamp (a playoff tiebreak, so it must not be editable afterwards). Written in a transaction with the ladder `participantCount` increment; allowed only while the ladder is `registrationOpen`, inside the registration window and under `maxPlayers`. |
| `ladders/{ladderId}/ladderTeams/{teamKey}` | A team member (doubles) | create | Team built by `createRootTeam` plus `joinedAt` (server timestamp), same rules. The `teams/{teamId}` doc must be `active` with two players. |
| `ladders/{ladderId}/ladderMembers/{userId}` | A team member (doubles) | create | Claim written in the same transaction as the `ladderTeams` create: `{ userId, teamKey, joinedAt }` (server timestamp), one per player. Must not exist for that player under another `teamKey` — this is what stops two teams sharing a player when they join at the same instant. |
| `ladders/{ladderId}/ladderMembers/{userId}` | A team member (doubles) | delete | Only in the batch that disbands the team (removes the `ladderTeams` doc and these claims together). |
| `ladders/{ladderId}/ladderParticipants/{userId}` and `ladders/{ladderId}/ladderTeams/{teamKey}` | Joining player | create (free ladders) | When the ladder's `entryFee` is 0 or unset, also require `exists(/ladderEligibility/{ladderId}_{request.auth.uid})`. Paid ladders have no location check. |
| `ladderEligibility/{ladderId}_{userId}` | Nobody (app) | create, update | Written only by the `verifyLadderEligibility` callable (Admin SDK) after a fresh, unmocked device reading puts the player within the ladder's `eligibilityRadiusMiles` (default `LADDER_ELIGIBILITY_RADIUS_MILES`) of one of its courts. Holds the distance, never coordinates. |
| same | That player (app) | delete | Own doc only. Used by the Maestro cleanup; deleting it only takes away the player's own permission to join. |
| `ladders/{ladderId}` | Admin (website ladder form) | create, update | `eligibilityRadiusMiles`: optional positive number, free ladders only. |
| `ladders/{ladderId}` | Admin (website ladder form) | create, update | `startAtEntrants`: optional whole number, free ladders only, at least `LADDER_MIN_ENTRANTS_TO_START` and at most `maxPlayers`. The season then starts when that many have joined; processLadderPhases (Admin SDK) writes `seasonStartedAt` and the season dates. |
| `ladders/{ladderId}` and `ladderPreRegistrations/{preRegistrationId}` | Admin (website ladder and pre-registration forms) | create, update | `payoutStructure`: required, `"progressive"` or `"linear"` (`PAYOUT_STRUCTURE`). |
| `ladders/{ladderId}` | A joining player or team member | update | `participantCount` +1, only in the same transaction as the participant/team create above. |
| `teams/{teamId}` | A team member | update | `ladderIds` (arrayUnion) after joining a ladder. |

## Ladder match posting

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `ladders/{ladderId}/ladderMatches/{matchId}` | A ladder entrant (the poster, or either partner of a doubles team) | create | Built by `buildLadderMatchDocument`, `matchStatus: "posted"`, `createdBy` = the writer. Only once the season has started (`isLadderSeasonStarted`: the ladder has `seasonStartedAt`, or its status is past `registrationOpen`) and before the posting deadline. |
| same | A ladder entrant who is not in the match | update | Accept: `matchStatus: "accepted"` and the accepter added (`buildAcceptedLadderMatch`). Same season-started condition. |

## Ladder match reporting

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `ladders/{ladderId}/ladderMatches/{matchId}` | A player in the match | update | Game report/decline/dispute/approve: `games` (a scored game carries `cpBreakdown`, each side's CP from the shared scoring), `lastUpdated`, and `gameReportedAt.{gameId}` = server timestamp (the clock the auto-approval job ages a game from). The approval that decides the match also writes `matchStatus: "completed"`, `completedAt` and `matchBonuses` (the distance and each side's bounty the match was played for, from the shared `planLadderGameApproval` / `planDisputeResolution`). Blocked only once playoffs have started (ladder status playoffs, completed or cancelled); play continues after registration closes. |

## Ladder match cancellation

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `ladders/{ladderId}/ladderMatches/{matchId}` | A player in the match (poster or partner) | update | **Posted** match only (nobody accepted): `matchStatus: "cancelled"`, `cancelledAt`, `cancelledReason`, `lastUpdated`. |
| same | A player in the match | update | **Accepted** match with no reported game: set `cancellationRequest` (`requestedBy` = own uid, `requestedAt`), only when no request is pending. Must not touch `lastUpdated` (it restarts the expiry clock). |
| same | A player on the **opposing side** to `cancellationRequest.requestedBy` (not the requester or their partner) | update | Accept: `matchStatus: "cancelled"`, `cancelledAt`, `cancelledReason: "Cancelled by agreement"`, `cancellationRequest: null`. Decline: `cancellationRequest: null`. |
| same | A player in the match | update | **Accepted** match with no reported game: set `rescheduleRequest` (`requestedBy` = own uid, `requestedAt`, `matchDate`, `matchTime`), only when none is pending. The new start must be in the future and before the posting deadline (regular) or the playoff tie's `deadlineAt`. |
| same | A player on the **opposing side** to `rescheduleRequest.requestedBy` | update | Accept: `matchDate` and `matchTime` from the request, delete `checkIn`, `rescheduleRequest: null`. Decline: `rescheduleRequest: null`. |
| same | A player in the match | update | **Accepted** match with at least one reported game and no `extension`: set `extension` (`requestedBy` = own uid, `requestedAt`, `expiresAt` = 7 days later, or the playoff tie's `deadlineAt` if sooner). Once only. |

Court-fee refunds on cancellation are settled server-side by
`onLadderMatchStatusChange` → `reconcileLadderCourtFee`, never by the client.

## Playoff matches

The lower-ranked side (by ladder rank) hosts match 1 and arranges it first; the
higher-ranked side hosts match 2 and the decider and can arrange match 2 once
match 1 exists. There is no coin toss.

| Path | Writer | Operation | Fields / conditions |
|---|---|---|---|
| `ladders/{ladderId}/ladderMatches/{tieId}-leg{1\|2}` | A player on the side hosting that match; the opposing side for match 1 once the host is `LADDER_PLAYOFF_HOST_ARRANGE_HOURS` (48) hours overdue (`isLadderPlayoffHostArrangeOverdue`); or either side for "play the second match here now" (only once match 1 is `completed`, as match 2). On a doubles side either partner may write, and the other partner is notified | create, or replace a match that was cancelled | Built by `buildLadderPlayoffLegMatch`: `playoffTieId`, `playoffLeg`, both sides as `participants`, `courtFee: 0`, `matchStatus: "posted"`, the tie's `bestOf`, `createdBy` = the writer, `scheduleDeclines` carried over from the cancelled match it replaces, `playNow: true` for a play-now offer. Only while the tie is `scheduled`; only when no live match exists for that id (transaction); the start must be before the tie's `deadlineAt`; match 2 only once match 1 exists. |
| same | Either partner on the side opposite `createdBy` | update | Accept: `matchStatus: "accepted"`, `acceptedBy`, `acceptedAt`, `lastUpdated`, and for an accepted play-now offer match 1's `checkIn` copied over. |
| same | Either partner on the side opposite `createdBy` | update | Decline (only while `canDeclineLadderPlayoffMatch`: once per match for a timed match, always for a play-now offer): `matchStatus: "cancelled"`, `cancelledAt`, `cancelledReason`, `scheduleDeclines` + 1 (not for a play-now offer). |
| same | Players in the match | update | Reporting, approving and disputing exactly as regular matches (`isLadderMatchPlayFrozen` lets matches with a `playoffTieId` through while the ladder is in `playoffs`); cancel, reschedule and extension as regular accepted matches. |
| `ladders/{ladderId}/playoffTies/{tieId}/chat/{messageId}` | A player on either side of the tie | create | A message: `text`, `createdAt`, `user` = own uid. Spectators must not read or write it. |
| `users/{userId}/chats/{ladderId}-{tieId}` | A player on the tie writing to the other player's entry | create / update | `type: "chat"`, `isRead: false`, `messageCount`, `lastMessage`, `competitionName`, `competitionType: "ladder"`, `ladderId`, `tieId`. |

The decider (`playoffLeg: 3`), tie results, bracket advancement, reminders, the
24-hour auto-accept of an unanswered posted match (`autoAccepted: true`), the
walkover or void of a tie at its deadline (the only side with activity advances; `walkoverReason`), the settlement of a tie once a player is disqualified, the host-overdue notice (`hostOverdueNoticeSentAt`) and the
ladder's Completed status are written only by Cloud Functions
(`onLadderMatchStatusChange`, `processLadderPhases`). Clients must not write
`playoffTies`.

## Ladder phases and playoffs

Written only by the `processLadderPhases` Cloud Function (Admin SDK). Clients
must not be able to:

- set a ladder's `status`, `cancelledAt`, `cancelledReason`,
  `playoffsGeneratedAt`, `playoffBracketSize` or `playoffEntrantCount`;
- create, edit or delete anything under `ladders/{ladderId}/playoffTies`
  (read-only for clients; the Playoffs tab listens to it);
- edit the ranking inputs the bracket is built from (`competitionXP` / `XP`,
  `numberOfWins`, `totalPointDifference`, `joinedAt`, `homeCourt`) outside the
  existing game-scoring and home-court flows.

`processLadderPhases` also writes `users/{uid}/notifications` (cancellation
to every entrant, promotion to every qualifier) via the Admin SDK.

Payout must never depend on client-written data.

## Prize payouts and PROLevel

Ladder prize payouts are written only by Cloud Functions
(`onLadderMatchStatusChange` when the last deciding tie settles, and
`processLadderPhases` as the retry), in one transaction with the ladder's
Completed status. Clients must not be able to:

- set a ladder's `prizesDistributed`, `prizeDistributionDate`,
  `playoffsCompletedAt`, `unclaimedPrizePot` or `retainedPrizeMoney`;
- create or delete anything under `ladders/{ladderId}/prizePayouts`, or change
  any field there other than `review` as below (`paid`, `status`, `reason`,
  `review.appliedAt` are written by `onLadderPrizePayoutReviewed`);
- write a user's `profileDetail.XP` outside the existing game-scoring flows;
- write a user's `profileDetail.ladderStats`, `profileDetail.leagueStats`,
  `profileDetail.tournamentStats` or `profileDetail.cashWon` at all. `cashWon`
  (lifetime cash won, which drives PROLevel) is function-only: the app and the
  website only read it.

The one client write that touches these fields is sign-up
(`screens/Authentication/Signup.js`), which creates `users/{uid}` from
`profileDetailSchema` with `ladderStats` all 0 and `cashWon: 0`. Rules must
allow those starting values on create and nothing else.

| Client | Write | Who | Fields |
|---|---|---|---|
| Website admin, Prize Payouts page | update `ladders/{ladderId}/prizePayouts/{payoutId}` | Admins only (`userRoles`) | `review` only (`decision`, `amount`, `reason`, `decidedBy`, `decidedAt`), and only while `status` is `held` and `review` is unset |

Players read their own `prizePayouts` records (the app's ladder Summary shows a
prize under review); admins read all of them.

## Paid ladder payments

Entry payments and payment accounts are written only by Cloud Functions
(`createLadderEntryPayment`, `confirmLadderEntryPayment`, `refundLadderEntry`,
`withdrawLadderTeamEntryPayment`, `remindLadderTeamPartnerToPay`, `stripeWebhook`,
`getLadderTeamEntry` (read only: the app reads a doubles team's payment state through it, not from Firestore), `onLadderParticipantJoined`, `onLadderTeamJoined`,
`onLadderParticipantLeft`, `onLadderTeamLeft`, `settleLadderPayments`, `createPrizeBankLink`, `refreshPrizeBankAccount`).
Prize payouts' cash fields (`cashStatus`, `cashSent`, `transferIds`) and
`profileDetail.cashWon` are written only by `onLadderPrizePayoutWritten` and
`settleLadderPayments`. Clients never write any of them.

| Path | Who reads | Rule the joins depend on |
|---|---|---|
| `ladders/{ladderId}/entryPayments/{userId}` (one per paying player; a doubles partner can read the other's share) | A player named in its `playerIds` | On a paid ladder (`entryFee > 0`), the `ladderParticipants/{userId}` create needs `entryPayments/{userId}` with `status == "paid"`. The `ladderTeams/{teamKey}` create needs `entryPayments/{playerId}` with `status == "paid"` and `teamKey == teamKey` for **both** players: each partner pays their own share. No client writes. |
| `paymentAccounts/{userId}` | That player | No client writes. |
| `ladders/{ladderId}` `entryRefundsDue`, `entryRefundsSettledAt` | Anyone who reads the ladder | Set by `processLadderPhases` when it cancels a paid ladder, cleared by `settleLadderPayments`. An admin cancelling a paid ladder from the website must also set `entryRefundsDue: true`. |

## Account strikes

A player's account strikes are derived from their upheld `reports` (any
ladder, last 12 months); nothing new is stored for them. Joining a ladder reads
the player's own reports (`reports` where `target.userIds` contains them) and
their `users/{uid}` profile, so rules must let a signed-in player read reports
that name them.

| Client | Write | Who | Fields |
|---|---|---|---|
| Website admin, Reports page | update `users/{uid}` | Admins only (`userRoles`) | `ladderBlockLiftedAt` only (lifts the ladder block: strikes upheld before it stop counting) |
| Website admin, Reports page | approve a report on a ladder whose standings are final (including finished ladders) | Admins only | same writes as any approval (`reports`, `ladders/{ladderId}/reportCounts`, `users/{uid}.conduct`), but never a walkover |
