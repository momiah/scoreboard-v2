#!/bin/zsh
# Runs every flow (or those matching a glob fragment) one at a time and retries a
# failed flow once, so a timing blip in a long run is reported as "flaky" instead of
# failing the suite. Exits non-zero only when a flow fails twice.
#   .maestro/run-suite.sh            # everything
#   .maestro/run-suite.sh team-      # flows whose name contains "team-"
#   .maestro/run-suite.sh =team-disband-open   # exactly that flow
#   MAESTRO_DEVICE=emulator-5554 .maestro/run-suite.sh   # a specific device (needed with more than one booted)
#   MAESTRO_METRO_PORT (from .maestro/.env, default 8081) is the Metro this checkout serves
cd "$(dirname "$0")/.."
set -a; source .maestro/.env; set +a
export MAESTRO_METRO_PORT="${MAESTRO_METRO_PORT:-8081}"
export MAESTRO_METRO_URL="http://localhost:${MAESTRO_METRO_PORT}"
export MAESTRO_PLAYOFF_TIE_DAYS="$(node -p "require('courtchamps-shared').LADDER_PLAYOFF_TIE_DAYS")"
export MAESTRO_LADDER_HOST_ARRANGE_HOURS="$(node -p "require('courtchamps-shared').LADDER_PLAYOFF_HOST_ARRANGE_HOURS")"
export MAESTRO_LADDER_REGISTRATION_CLOSE_DAYS="$(node -p "require('courtchamps-shared').LADDER_REGISTRATION_CLOSE_DAYS")"
export MAESTRO_LADDER_SEASON_START_DAYS="$(node -p "require('courtchamps-shared').LADDER_SEASON_START_DAYS")"
export MAESTRO_LADDER_SEASON_EXTENSION_DAYS="$(node -p "require('courtchamps-shared').LADDER_SEASON_EXTENSION_DAYS")"
export MAESTRO_LADDER_PLAYOFF_START_DAYS="$(node -p "require('courtchamps-shared').LADDER_PLAYOFF_START_DAYS")"
export MAESTRO_LADDER_POSTING_CLOSE_DAYS="$(node -p "require('courtchamps-shared').LADDER_POSTING_CLOSE_DAYS")"
export MAESTRO_USERNAME_MIN_LENGTH="$(node -p "require('courtchamps-shared/helpers').USERNAME_MIN_LENGTH")"
export MAESTRO_USERNAME_MAX_LENGTH="$(node -p "require('courtchamps-shared/helpers').USERNAME_MAX_LENGTH")"
export MAESTRO_LADDER_CP_PER_ENTRANT="$(node -p "require('courtchamps-shared').LADDER_XP_PER_PLAYER")"
export MAESTRO_LADDER_AUTO_ACCEPT_HOURS="$(node -p "require('courtchamps-shared').LADDER_PLAYOFF_MATCH_AUTO_ACCEPT_HOURS")"
export MAESTRO_LADDER_MIN_ENTRANTS="$(node -p "require('courtchamps-shared').LADDER_MIN_ENTRANTS_TO_START")"
export MAESTRO_PLATFORM_FEE_PERCENT="$(node -p "require('courtchamps-shared').PLATFORM_FEE_PERCENT")"
export MAESTRO_TERMS_VERSION="$(node -p "require('courtchamps-shared').TERMS_VERSION")"
export MAESTRO_SUPPORT_REPLY_HOURS="$(node -p "require('courtchamps-shared').SUPPORT_REPLY_HOURS")"
export MAESTRO_CONTACT_EMAIL="$(node -p "require('courtchamps-shared').COURT_CHAMPS_CONTACT_EMAIL")"
export MAESTRO_LONG_DISTANCE_TOP_MULTIPLIER="$(node -p "require('courtchamps-shared').LONG_DISTANCE_XP_MULTIPLIERS[0].multiplier")"
export MAESTRO_BOUNTY_TOP_XP="$(node -p "require('courtchamps-shared').BOUNTY_XP[0].xp")"
export MAESTRO_BOUNTY_SMALLEST_XP="$(node -p "const b=require('courtchamps-shared').BOUNTY_XP;b[b.length-1].xp")"
export MAESTRO_GAME_LOSS_CP="$(node -p "Math.abs(require('courtchamps-shared').GAME_XP_BASE.LOSS)")"
export MAESTRO_FAMILIARITY_FIRST_REDUCED_MEETING="$(node -p "require('courtchamps-shared').LADDER_FAMILIARITY_FULL_CP_MEETINGS + 1")"
export MAESTRO_FAMILIARITY_FIRST_REDUCED_SHARE="$(node -p "const s=require('courtchamps-shared');s.formatLadderCpShare(s.getLadderFamiliarityCpShare(s.LADDER_FAMILIARITY_FULL_CP_MEETINGS + 1))")"
export MAESTRO_FAMILIARITY_NEXT_SHARE="$(node -p "const s=require('courtchamps-shared');s.formatLadderCpShare(s.getLadderFamiliarityCpShare(s.LADDER_FAMILIARITY_FULL_CP_MEETINGS + 2))")"
pattern="${1:-}"
device=(); [ -n "${MAESTRO_DEVICE:-}" ] && device=(--device "$MAESTRO_DEVICE")
forward() {
  [[ "${MAESTRO_DEVICE:-}" == emulator-* ]] || return 0
  adb -s "$MAESTRO_DEVICE" reverse "tcp:$MAESTRO_METRO_PORT" "tcp:$MAESTRO_METRO_PORT" >/dev/null
  # Real (not mocked) GPS at maestro-eligibility-court, so free ladders can be joined.
  adb -s "$MAESTRO_DEVICE" emu geo fix -0.1278 51.5074 >/dev/null
  true
}
# Gboard's stylus tutorial otherwise takes over the first text field and swallows inputText.
[[ "${MAESTRO_DEVICE:-}" == emulator-* ]] && adb -s "$MAESTRO_DEVICE" shell settings put secure stylus_handwriting_enabled 0
pass=0; flaky=(); failed=()
if [[ "$pattern" == "="* ]]; then flows=(".maestro/flows/${pattern#=}.yaml"); else flows=(.maestro/flows/*${pattern}*.yaml); fi
for flow in "${flows[@]}"; do
  name="$(basename "$flow" .yaml)"
  forward
  if maestro "${device[@]}" test "$flow" >"/tmp/maestro-$name.log" 2>&1; then
    echo "PASS  $name"; pass=$((pass + 1))
  elif forward; maestro "${device[@]}" test "$flow" >"/tmp/maestro-$name.retry.log" 2>&1; then
    echo "FLAKY $name (passed on retry)"; flaky+=("$name")
  else
    echo "FAIL  $name"; failed+=("$name")
    grep -E "FAILED|Assertion is|not found|Seed failed" "/tmp/maestro-$name.retry.log" | head -3
  fi
done
echo "passed: $pass, flaky: ${#flaky[@]}, failed: ${#failed[@]}"
[ ${#flaky[@]} -gt 0 ] && printf 'flaky: %s\n' "${flaky[@]}"
[ ${#failed[@]} -eq 0 ]
