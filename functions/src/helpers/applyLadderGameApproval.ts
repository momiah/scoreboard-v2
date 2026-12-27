import * as admin from "firebase-admin";

import type {
  LadderMatch,
  ScoreboardProfile,
  TeamStats,
  UserProfile,
} from "courtchamps-shared/types";
import { planLadderGameApproval } from "courtchamps-shared/helpers";
import type {
  LadderApprovalActor,
  PlanLadderGameApprovalResult,
} from "courtchamps-shared/helpers";

const LADDER_PARTICIPANTS = "ladderParticipants";
const LADDER_TEAMS = "ladderTeams";
const USERS = "users";

/**
 * Inside a transaction: read every doc the shared approval planner needs for
 * one game, run it, and write what it returns. The app's approve callable and
 * the auto-approval job both go through here, so they score identically.
 */
export const applyLadderGameApproval = async ({
  db,
  tx,
  ladderRef,
  matchRef,
  match,
  gameId,
  actor,
  ladderStatus,
  now,
}: {
  db: admin.firestore.Firestore;
  tx: admin.firestore.Transaction;
  ladderRef: admin.firestore.DocumentReference;
  matchRef: admin.firestore.DocumentReference;
  match: LadderMatch;
  gameId: string;
  actor: LadderApprovalActor;
  ladderStatus: string | null | undefined;
  now: Date;
}): Promise<PlanLadderGameApprovalResult> => {
  const playerIds = match.participants ?? [];
  const teamKeys =
    (match.teams?.length ?? 0) >= 2
      ? (match.teams ?? []).map((team) => team.teamKey)
      : [];
  const [participantSnaps, userSnaps, teamSnaps] = await Promise.all([
    Promise.all(
      playerIds.map((uid) => tx.get(ladderRef.collection(LADDER_PARTICIPANTS).doc(uid))),
    ),
    Promise.all(playerIds.map((uid) => tx.get(db.collection(USERS).doc(uid)))),
    Promise.all(
      teamKeys.map((key) => tx.get(ladderRef.collection(LADDER_TEAMS).doc(key))),
    ),
  ]);

  const plan = await planLadderGameApproval({
    match,
    gameId,
    actor,
    ladderStatus,
    participants: participantSnaps
      .filter((snap) => snap.exists)
      .map((snap) => snap.data() as ScoreboardProfile),
    users: userSnaps
      .filter((snap) => snap.exists)
      .map((snap) => snap.data() as UserProfile),
    ladderTeams: teamSnaps
      .filter((snap) => snap.exists)
      .map((snap) => snap.data() as TeamStats),
    now,
  });
  if (!plan.ok) return plan;

  plan.participants.forEach((p) => {
    if (p.userId) tx.set(ladderRef.collection(LADDER_PARTICIPANTS).doc(p.userId), p);
  });
  if (plan.fullyApproved) {
    plan.users.forEach((u) => {
      if (u.userId) {
        tx.update(db.collection(USERS).doc(u.userId), {
          profileDetail: u.profileDetail,
        });
      }
    });
  }
  plan.teams.forEach((team) => {
    tx.set(ladderRef.collection(LADDER_TEAMS).doc(team.teamKey), team);
  });
  tx.update(matchRef, plan.matchUpdate as Record<string, unknown>);
  return plan;
};
