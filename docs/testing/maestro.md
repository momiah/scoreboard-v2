# Maestro E2E Testing

Maestro drives the real dev-client app on the iOS simulator (not Expo Go —
the app relies on custom native modules for video, blur, and the date
picker).

Every feature or behaviour change ships with its Maestro coverage in the same
PR: its flows, any seeds and harness section buttons with matching cleanup,
and a line in the table below. A PR without them isn't ready to merge.

## Flows

| Feature | Flows | Seeds / harness section |
|---|---|---|
| Ladders (reject-game, add/approve game, cancellation, check-in, home court, court submission, join, team, report player, freeze, info, playoffs, PROLevel) | `reject-*`, `add-game-*`, `approve-game-*`, `cancel-*`, `checkin-*`, `court-*`, `home-court-*`, `join-ladder-*`, `team-*`, `report-player-*`, `dispute-*`, `disqualified-*`, `ladder-*`, `match-chat-room-*`, `profile-prolevel-*`; test plans in `docs/testing/*-test-plan.md` | `maestro/sections/ladders.tsx`, `maestro/seeds/*`, `maestro-cleanup-ladder-test-data` |
| Ladder playoff prizes and finishing places | `ladder-playoffs-guide-pages` (the How to Play Prize Distribution page lists 1st, 2nd, 3rd, 4th, then Joint 5th and each later round as Joint Nth, with no round names; the free playoff ladder pays linearly, so its table ends at Joint 9th, and the paid one progressively, ending at Joint 5th), `ladder-playoffs-journey-{final,third}-{win,loss}` and `ladder-playoffs-doubles-journey-final-win` ("You finished 1st" … "4th" notifications and their prizes), `ladder-playoffs-journey-{qf,r16,decider}-loss` (knock-out prizes: a free-ladder Round of 16 loser wins CP, a paid one nothing), `ladder-playoffs-journey-arrange`, `ladder-playoffs-prize-banner` and `ladder-summary-prize-pool` (tie payouts and pools). Every amount and label comes from the shared prize helpers through `maestro-expected-po{,-paid,-doubles}-prizes` (`maestro/seeds/playoffPrizeExpected.js`); `ladder-playoffs-held-prize-notice` (after the test user loses their Quarter-Final, a held prize shows on Summary as "Your prize for finishing joint 5th (…) is under review", never "8th") | `maestro-seed-journey*`, `maestro-seed-playoff-match*`, `maestro-mock-po{,-paid}-held-prize-qf` (`maestro/seeds/mockLadderHeldPrize.js`); ladders get `payoutStructure` from `maestroPlayoffPayoutStructure` in `maestro/seeds/seedLadderPlayoffs.js`; `maestro-cleanup-ladder-test-data`, which also deletes `prizePayouts` |
| Ladder season start: matches closed until the season starts, the pre-season notice and countdown on Summary, the moved-back start, the season-started and cancelled-before-start notifications, How to Play and Rules copy | `ladder-season-*` | `maestro-seed-season-start-{pre-season,extended,started,cancelled}` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedLadderSeasonStart.js`), removed by `maestro-cleanup-ladder-test-data` |
| Ladder double booking | `double-booking-accept-blocked-by-a-match-on-another-ladder` (accepting a singles match is refused while the player has a doubles match on another ladder inside the clash window), `double-booking-accept-allowed-when-the-other-match-is-later` (a match a full window later does not block). Posting, playoff arranging and rescheduling run the same check; the rule itself is unit-tested in `helpers/ladderMatchClash.test.js` and `context/LadderContext.test.tsx`. | `maestro-seed-double-booking-clash` / `-clear` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedDoubleBookingFlow.js`, window from `LADDER_MATCH_CLASH_WINDOW_MINUTES`); `maestro-cleanup-ladder-test-data` |
| Ladder terms | `ladder-info-rules-and-terms-screens`: the ladder menu opens Rules and Terms, and the Terms show section 10, Chargebacks & payment disputes, followed by 11. Court fees | `maestro-seed-cancel-accepted`; `maestro-cleanup-ladder-test-data` |
| Chats tab | `chats-tab-*` | `maestro-seed-chats-*` in `maestro/sections/ladders.tsx` (`seedChatsTab` uses the ladder cancellation seed) |
| Core harness | `core-harness-unlock-and-sign-out` | `maestro/sections/core.tsx` (`maestro-sign-out`), `maestro-cleanup-test-data` |
| Free-ladder location check (join) | `join-ladder-singles-out-of-area-blocked-then-near-joins` (refused in Manchester with the radius from `maestro-expected-joinRadiusMiles`, then joins at the court); `ladder-join-paid-singles-without-stripe-keys` (paid ladders show no rule); every free-ladder join flow runs `utilities/ladders/near-eligibility-court.yaml` | `maestro-seed-join-singles-*` etc. list `maestro-eligibility-court` (`maestro/seeds/ladderEligibilityFixtures.js`); `maestro-cleanup-ladder-test-data` deletes the court and the test user's `ladderEligibility` docs. Android emulators are put at the court by `run-suite.sh`. |
| Paid doubles: each partner pays their own share | `join-ladder-doubles-paid-share-price` (choosing a team on a £20-per-team ladder shows "You pay £11", the user's half plus their £1 platform fee, and the button reads Pay £11); `join-ladder-doubles-paid-pay-share-remind-then-cancel` (tagged `needs-stripe-keys`, excluded until Stripe test keys exist: pays the half with the test card through `utilities/payments/pay-with-test-card.yaml`, then the Team Entry screen shows the user Paid and the partner Waiting, Remind partner sends a reminder and then stays dimmed, saying when the next reminder is allowed (an hour later), the ladder page shows the waiting banner with no place yet, and Cancel and refund cancels the entry). The partner's side (the pay-your-share notification opening Team Entry, Pay, Decline) has no Maestro flow: it needs a partner payment that only Cloud Functions can write. The server rules (half shares, the partner notification, decline and cancel refunds, the sweep waiting until registration closes or the ladder fills, both shares stamped on join, leaving refunds each share) are covered by `functions/src/payments/ladderPayments.emulator.test.ts`, and the app logic by `hooks/useLadderTeamEntry.test.tsx` and `helpers/ladderNotificationRoute.test.ts`. | `maestro-seed-join-doubles-paid` (`maestro/seeds/seedLadderJoinFlow.js`, `JOIN_VARIANT.PAID`); `maestro-cleanup-ladder-test-data`. Client cleanup can't delete `entryPayments`: the flow's cancel refunds the share, and the records stay under the deleted test ladder. |
| Matchmaking join button | `matchmaking-join-button-singles-opens-join` (a player not on the ladder sees "Join the ladder to post" on Matchmaking, enabled, and tapping it opens the join sheet); `matchmaking-join-button-doubles-opens-team-select` (the same on a doubles ladder opens Select Team). Signed out, the button opens sign in, and with registration closed it stays disabled: both covered in `screens/Home/Ladders/tabs/Matchmaking.test.tsx`. | `maestro-seed-join-singles-open`, `maestro-seed-join-doubles-open`; `maestro-cleanup-ladder-test-data` |
| Add-your-bank-details notification | `prize-bank-details-notification-opens-bank-details` (the notification `sendLadderPrizeCash` sends to a winner with no bank account opens Prize Bank Details, not the ladder; routed by `getLadderNotificationRoute`, also covered in `helpers/ladderNotificationRoute.test.ts`) | `maestro-mock-prize-bank-details-notification` (`maestro/seeds/mockPrizeBankDetailsNotification.js`, with `deletePrizeBankDetailsNotification`); the notification sits on the Maestro Join Doubles ladder, so `maestro-cleanup-ladder-test-data` deletes it |
| Paid singles entry | `ladder-join-paid-singles-without-stripe-keys` (the join modal shows £22 as £20 entry plus £2 platform fee and the refund rules; a build without a Stripe publishable key says payments aren't available and takes no place), `ladder-join-paid-singles-pay-then-leave` (tagged `needs-stripe-keys`, excluded until Stripe test keys exist: pays with the test card through `utilities/payments/pay-with-test-card.yaml`, takes the place straight away, then leaves from the ladder menu and is told the entry fee is being refunded). The payment hook is covered by `hooks/useLadderEntryPayment.test.tsx` (sheet cancelled, card declined, still processing, already paid, no key, refund) and the server rules by `functions/src/payments/ladderPayments.emulator.test.ts`. | `maestro-seed-join-singles-paid` (`maestro/seeds/seedLadderJoinFlow.js`, `JOIN_VARIANT.PAID`); `maestro-cleanup-ladder-test-data`. Client cleanup can't delete `entryPayments`: leaving refunds the entry, and the record stays under the deleted test ladder. |
| Prize bank details | `profile-prize-bank-details` (Profile Settings → Prize Bank Details shows "No bank details yet" with Add bank details; without Stripe keys or the payment functions deployed, tapping it shows an error rather than opening Stripe; Back returns to the menu). The status (none, being checked, ready), opening Stripe's page and the refusal are covered by `hooks/usePrizeBankAccount.test.tsx`. Adding a real bank account on Stripe's hosted page can't be driven by Maestro. | None: the flow reads the signed-in user's own `paymentAccounts` doc and writes nothing. |
| Free-ladder inactivity removal | `ladder-inactivity-warning-notification` (the 3-day warning opens Matchmaking while the user is still in), `ladder-inactivity-removed-notification` (the removal notice, 14 days before registration closes, opens a Summary that shows Removed for inactivity instead of Join or Participant). The scheduled job itself (removal 14 days before close, warnings 7/3/1 days before that once the season has started, the 14-day grace for late joiners, removal of singles and doubles with their location checks, cancelled open matches, paid ladders untouched) and the join callable refusing removed players is covered by `functions/src/ladderInactivity.emulator.test.ts`. | `maestro-seed-inactivity-warning` / `-removed` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedLadderInactivity.js`, copy from the shared `getLadderInactivityWarning` / `getLadderInactivityRemoval` / `LADDER_INACTIVITY_REMOVED_LABEL`); `maestro-cleanup-ladder-test-data` |

## Install

```bash
curl -Ls "https://get.maestro.mobile.dev" | bash
export PATH="$PATH":"$HOME/.maestro/bin"   # add to ~/.zshrc if not already there
maestro --version
```

## Build the dev client

Maestro needs a real build to launch, not the Expo Go sandbox:

```bash
npx expo run:ios
```

This installs a dev-client build on the booted simulator. Note the bundle
id it builds under — the flows' `config.yaml` needs it as `appId`.

## Run flows

```bash
maestro test .maestro/flows/<file>.yaml   # one flow
maestro test .maestro/flows               # whole suite
```

See [.maestro/README.md](../../.maestro/README.md) for how login and seed
data are wired into these flows.

## CI (not set up yet)

These flows can run headless on Maestro Cloud or a macOS CI runner. Either
way the dev-client build (`npx expo run:ios`) is a prerequisite step before
`maestro test` can launch the app — there's no CI wiring for this yet.
