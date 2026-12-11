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
| Ladder match bonuses (long distance and bounty) | `match-bonus-pills-and-profile-medals`: an opponent whose home court is past the top distance step and who is on the longest bounty run of match wins shows a radar pill with the top multiplier ("×3 CP · 26 mi") and a bounty pill ("+140 CP") on their posted Matchmaking card, next to the No court fee pill, and the same pills on the accepted match's Schedule card; a completed match the test user won 2-0 keeps its recorded pills ("+50 CP" for ending a 3-match run) next to Completed and W; the profile's Match Medals are a 3 + 3 grid: the 3, 5 and 7 win streaks over Assassin, Ranger (the long-distance medal) and Bounty. `ladder-how-to-play-achievement-medals`: the How to Play Achievement Medals page lists all six medals, with Ranger (long distance) and Bounty as ranges from the shared tables and the multiplier top-up note, on one screen. Values come from `LONG_DISTANCE_XP_MULTIPLIERS` / `BOUNTY_XP` through `MAESTRO_LONG_DISTANCE_TOP_MULTIPLIER` / `MAESTRO_BOUNTY_TOP_XP` / `MAESTRO_BOUNTY_SMALLEST_XP`. The scoring itself (every game won multiplied, the bounty paid once on the deciding game, `matchBonuses` recorded on the match, nothing for playoff matches) is unit-tested in shared `ladderMatchBonuses.test.js`; the per-match lookup, pills and medal grid in `hooks/useLadderMatchBonuses.test.ts`, `components/ladder/MatchCard.test.tsx` and `components/performance/MatchMedals.test.js`. | `maestro-seed-match-bonus-flow` in `maestro/sections/ladders.tsx` (`seedHomeCourtFlow` with `bonusOpponent`: Maestro Court Far, an opponent whose record is a run of 2-0 match wins scored through the shared streak CP, an accepted match, and a completed match played through the shared `planLadderGameApproval`); `maestro-cleanup-ladder-test-data` deletes the court and ladder |
| Ladder CP breakdown | `ladder-match-cp-breakdown`: the open accepted match's Schedule card has no result row; the completed match the test user won 2-0 shows Completed and "+N CP W" on its Schedule card; its Match Details header card shows the bounty pill ("+${MAESTRO_BOUNTY_SMALLEST_XP} CP") and the match total with W; both Game Lobby game cards show "CP earned +N CP"; game 2's Game screen has Videos / CP Breakdown tabs, and CP Breakdown lists Win, the win streak ("in a row · ×"), Ranger (long distance) at the top multiplier (`MAESTRO_LONG_DISTANCE_TOP_MULTIPLIER`) and the total, and goes away on Videos. The saved breakdown (`Game.cpBreakdown`, written by `planLadderGameApproval` / `planDisputeResolution`) and its display lines summing to the total are unit-tested in shared `ladderCp.test.js`, `planLadderGameApproval.test.js` and `scoreDoublesLadderGame.test.js`; the user's game and match totals (bounty only on a win, none for matches scored before breakdowns) in `helpers/ladderMatchCp.test.ts`. | `maestro-seed-match-bonus-flow` (the completed match is played through the shared `planLadderGameApproval`, so its games carry the breakdown production writes); `maestro-cleanup-ladder-test-data` deletes the court and ladder |
| Ladder terms | `ladder-info-rules-and-terms-screens`: the ladder menu opens Rules and Terms, and the Terms show section 10, Chargebacks & payment disputes, followed by 11. Court fees | `maestro-seed-cancel-accepted`; `maestro-cleanup-ladder-test-data` |
| Competitions tab: ladders | `competitions-ladder-opens-schedule-on-match-awaiting-approval` (a joined ladder is listed with its matches completed and "1 game awaiting approval"; tapping it opens Schedule scrolled to and glowing on that match, and opening the match scrolls to the game to approve), `competitions-ladder-opens-schedule-on-next-match` (with nothing to approve it shows "Next match …" and opens Schedule on the earliest accepted match). Target picking, standings and the list row are unit-tested in `helpers/ladderCompetitionEntry.test.ts` and `__tests__/auth/CompetitionScreenGate.test.tsx`. | `maestro-seed-competitions-ladder-{awaiting,playable}` in `maestro/sections/ladders.tsx` (`maestro/seeds/seedCompetitionsLadder.js`: the completed match is approved through the shared `planLadderGameApproval`); `maestro-cleanup-ladder-test-data` |
| Live ladder How to Play | `ladder-info-how-to-play-opens-join`: the Matchmaking page starts with "What's a ladder?" like the pre-registration guide; the Winning the Final page has Invite players and a "Keep up with the ladder" follow card with the Instagram and TikTok links, visible without scrolling, and never the pre-registration "Don't miss the launch" text; the last button is Join Now and opens the join modal. `ladder-info-how-to-play-participant` covers the participant button | `maestro-seed-join-singles-open`; `maestro-cleanup-ladder-test-data` |
| Pre-registration launching while open | `prereg-launch-guide-join-now`: a player on the last How to Play page when the pre-registration launches gets Join Now (never "Got it"), which opens the live ladder; `prereg-launch-signup-join-now`: a player on the sign-up page sees "{name} is now live." with Join Now instead of "isn't open for pre-registration" | `maestro-seed-prereg-launch` (`maestro/seeds/seedPreRegistrationLaunch.js`: an open pre-registration for Maestro Join Singles, launched into it 90 s later); `maestro-cleanup-ladder-test-data` |
| Chats tab | `chats-tab-*` | `maestro-seed-chats-*` in `maestro/sections/ladders.tsx` (`seedChatsTab` uses the ladder cancellation seed) |
| Core harness | `core-harness-unlock-and-sign-out` | `maestro/sections/core.tsx` (`maestro-sign-out`), `maestro-cleanup-test-data` |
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
