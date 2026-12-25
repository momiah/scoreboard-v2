import { TEAM_ACCOUNT_BLOCKED_MESSAGE } from "./accountStrikes";

/** Why a doubles team couldn't join a ladder, by the join's failure reason. */
export const TEAM_JOIN_FAILURE_MESSAGES: Record<string, string> = {
  closed: "Registration for this ladder has closed.",
  not_open: "Registration for this ladder hasn't opened yet.",
  full: "This ladder is full.",
  account_blocked: TEAM_ACCOUNT_BLOCKED_MESSAGE,
  team_not_found: "This team no longer exists.",
  team_pending: "Your partner needs to accept before the team can join.",
  team_incomplete: "A team needs two players before it can join.",
  member_conflict: "A member of this team is already in the ladder.",
};
