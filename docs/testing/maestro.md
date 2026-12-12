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
| Ladder playoff prizes and finishing places | `ladder-playoffs-guide-pages` (the How to Play Prize Distribution page lists 1st, 2nd, 3rd, 4th, then Joint 5th and each later round as Joint Nth, with no round names; the free playoff ladder pays linearly, so its table ends at Joint 9th, and the paid one progressively, ending at Joint 5th; the Winning the Final page says cash prizes are for paid ladders), `ladder-playoffs-journey-{final,third}-{win,loss}` and `ladder-playoffs-doubles-journey-final-win` ("You finished 1st" … "4th" notifications and their prizes), `ladder-playoffs-journey-{qf,r16,decider}-loss` (knock-out prizes: a free-ladder Round of 16 loser wins CP, a paid one nothing), `ladder-playoffs-journey-arrange`, `ladder-playoffs-prize-banner` and `ladder-summary-prize-pool` (tie payouts and pools). Every amount and label comes from the shared prize helpers through `maestro-expected-po{,-paid,-doubles}-prizes` (`maestro/seeds/playoffPrizeExpected.js`); `ladder-playoffs-held-prize-notice` (after the test user loses their Quarter-Final, a held prize shows on Summary as "Your prize for finishing joint 5th (…) is under review", never "8th") | `maestro-seed-journey*`, `maestro-seed-playoff-match*`, `maestro-mock-po{,-paid}-held-prize-qf` (`maestro/seeds/mockLadderHeldPrize.js`); ladders get `payoutStructure` from `maestroPlayoffPayoutStructure` in `maestro/seeds/seedLadderPlayoffs.js`; `maestro-cleanup-ladder-test-data`, which also deletes `prizePayouts` |
| Ladder season start: matches closed until the season starts, the pre-season notice and countdown on Summary, the moved-back start, the season-started and cancelled-before-start notifications, How to Play and Rules copy. Fill-up ladders (free, `startAtEntrants`): the start target, progress (joined / target), players still to go and the invite button on Summary, the season timeline waiting on the target, the ladder listed under Community on the Ladders screen with its progress on the ticket, Matchmaking closed until it fills, the season-started notification once it fills, and the fill-up How to Play and Rules copy (`ladder-season-fill-up-*`). processLadderPhases starting a fill-up ladder at its target, never moving it back or cancelling it, and counting its dates from the start is covered by `functions/src/processLadderPhases.test.ts`. | `ladder-season-*` | `maestro-seed-season-start-{pre-season,extended,started,cancelled,fill-up,fill-up-started}` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedLadderSeasonStart.js`), removed by `maestro-cleanup-ladder-test-data` |
| Ladder double booking | `double-booking-accept-blocked-by-a-match-on-another-ladder` (accepting a singles match is refused while the player has a doubles match on another ladder inside the clash window), `double-booking-accept-allowed-when-the-other-match-is-later` (a match a full window later does not block). Posting, playoff arranging and rescheduling run the same check; the rule itself is unit-tested in `helpers/ladderMatchClash.test.js` and `context/LadderContext.test.tsx`. | `maestro-seed-double-booking-clash` / `-clear` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedDoubleBookingFlow.js`, window from `LADDER_MATCH_CLASH_WINDOW_MINUTES`); `maestro-cleanup-ladder-test-data` |
| Ladder terms | `ladder-info-rules-and-terms-screens`: the ladder menu opens Rules and Terms, and the Terms show section 10, Chargebacks & payment disputes, followed by 11. Court fees | `maestro-seed-cancel-accepted`; `maestro-cleanup-ladder-test-data` |
| Competitions tab: ladders | `competitions-ladder-opens-schedule-on-match-awaiting-approval` (a joined ladder is listed with its matches completed and "1 game awaiting approval"; tapping it opens Schedule scrolled to and glowing on that match, and opening the match scrolls to the game to approve), `competitions-ladder-opens-schedule-on-next-match` (with nothing to approve it shows "Next match …" and opens Schedule on the earliest accepted match). Both check the match lobby header shows no court fee pill. Target picking, standings and the list row are unit-tested in `helpers/ladderCompetitionEntry.test.ts` and `__tests__/auth/CompetitionScreenGate.test.tsx`. | `maestro-seed-competitions-ladder-{awaiting,playable}` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedCompetitionsLadder.js`: the completed match is approved through the shared `planLadderGameApproval`); `maestro-cleanup-ladder-test-data` |
| Ladder Schedule order | `ladder-schedule-all-orders-upcoming-then-past`: on the All tab the next match is at the top, later matches follow in date order, and past matches sit below them. The full order (today first, then later days, then past days most recent first, same-day matches by start time) is unit-tested in `helpers/ladderScheduleMatches.test.js`. | `maestro-seed-competitions-ladder-playable` (`maestro/seeds/seedCompetitionsLadder.js`); `maestro-cleanup-ladder-test-data` |
| Live ladder How to Play | `ladder-info-how-to-play-opens-join`: the Matchmaking page starts with "What's a ladder?" like the pre-registration guide, keeps its title on one line (it shrinks to fit) and shows all three cards; the Winning the Final page has Invite players and a "Keep up with the ladder" follow card with the Instagram and TikTok links, visible without scrolling, and never the pre-registration "Don't miss the launch" text; the last button is Join Now and opens the join modal. `ladder-info-how-to-play-participant` covers the participant button | `maestro-seed-join-singles-open`; `maestro-cleanup-ladder-test-data` |
| Pre-registration launching while open | `prereg-launch-guide-join-now`: a player on the last How to Play page when the pre-registration launches gets Join Now (never "Got it"), which opens the live ladder; `prereg-launch-signup-join-now`: a player on the sign-up page sees "{name} is now live." with Join Now instead of "isn't open for pre-registration" | `maestro-seed-prereg-launch` (`maestro/seeds/seedPreRegistrationLaunch.js`: an open pre-registration for Maestro Join Singles, launched into it 90 s later); `maestro-cleanup-ladder-test-data` |
| Ladder, match and playoff tie videos | `ladder-videos-match-and-ladder-tabs` (a match's Videos tab shows only that match's game videos, game 1 first, never another match's; the ladder's Videos tab shows every match's videos, newest first), `ladder-videos-empty-states` ("No videos have been uploaded for this match yet." and "… for this ladder yet."), `ladder-playoff-tie-videos-tab` (the tie screen's Videos tab shows the videos of its matches' games), `ladder-video-notification-opens-the-game` and `ladder-video-notification-sent-before-match-ids-opens-the-game` (an "uploaded a video for your game" notification opens the ladder game with its score to approve and its video, whether or not the notification carries the match id). The match and tie tabs' game ids (match 1 before match 2, called-off matches left out), and playoff matches getting Game Lobby and Videos tabs, are unit-tested in `screens/Home/Ladders/MatchDetails.test.tsx` and `PlayoffMatchDetails.test.tsx`; the seeds' production shape in `maestro/seeds/seedLadderVideos.test.js` and `seedLadderPlayoffVideos.test.js`. | `maestro-seed-ladder-videos` / `-none` / `-before-match-ids` and `maestro-seed-ladder-playoff-videos` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedLadderVideos.js`; the playoff one builds on `seedLadderPlayoffMatches` at `leg1Complete`); `maestro-cleanup-ladder-test-data` |
| Chats tab | `chats-tab-*` | `maestro-seed-chats-*` in `maestro/sections/ladders.tsx` (`seedChatsTab` uses the ladder cancellation seed) |
| Profile views | `profile-view-signed-out-no-permission-error`: opening a top player's profile from Home while signed out shows no "Error updating profile view count" or permissions error (a signed-out viewer isn't counted), and signed back in it opens without the error too. | `maestro-sign-out` in `maestro/sections/core.tsx`; no seed |
| Core harness | `core-harness-unlock-and-sign-out` | `maestro/sections/core.tsx` (`maestro-sign-out`), `maestro-cleanup-test-data` |
| Android status bar | `core-android-status-bar-inset` (Home, Competitions, Chats, Profile, Login and sign-up Back/Skip headers sit below the status bar) | `maestro-sign-out` |
| Free-ladder location check (join) | `join-ladder-singles-out-of-area-blocked-then-near-joins` (refused in Manchester with the radius from `maestro-expected-joinRadiusMiles`, then joins at the court); `ladder-join-payment-stub` (paid ladders show no rule); every free-ladder join flow runs `utilities/ladders/near-eligibility-court.yaml` | `maestro-seed-join-singles-*` etc. list `maestro-eligibility-court` (`maestro/seeds/ladderEligibilityFixtures.js`); `maestro-cleanup-ladder-test-data` deletes the court and the test user's `ladderEligibility` docs. Android emulators are put at the court by `run-suite.sh`. |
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
