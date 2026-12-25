import { useCallback, useContext } from "react";
import { doc, getDoc } from "firebase/firestore";

import { LADDER_TEAM_ENTRY_STATUS } from "@shared/types";
import type { TeamStats } from "@shared/types";
import { db } from "../services/firebase.config";
import { LadderContext } from "../context/LadderContext";
import { useLadderEntryPayment } from "./useLadderEntryPayment";
import type { LadderTeamEntry } from "./useLadderEntryPayment";

export type LadderTeamShareOutcome =
  | { status: "joined" }
  | { status: "awaitingPartner" }
  | { status: "processing" }
  | { status: "cancelled" }
  | { status: "failed"; message: string }
  | { status: "joinFailed"; reason?: string; refunded: boolean };

/** Join failures that mean the place is gone for good, so both shares are refunded now. */
const PLACE_LOST_REASONS = ["closed", "full", "member_conflict"];

const readTeam = async (teamId: string): Promise<TeamStats | null> => {
  const snap = await getDoc(doc(db, "teams", teamId));
  return snap.exists() ? ({ ...(snap.data() as TeamStats), teamId: snap.id } as TeamStats) : null;
};

/**
 * Doubles paid entry: each partner pays their own share, and the team takes
 * its place once both have paid.
 */
export const useLadderTeamEntry = () => {
  const payments = useLadderEntryPayment();
  const { payLadderEntry, getLadderTeamEntry, refundLadderEntry } = payments;
  const { joinLadderAsTeam } = useContext(LadderContext);

  const loadTeamEntry = useCallback(
    async (ladderId: string): Promise<{ entry: LadderTeamEntry; team: TeamStats | null } | null> => {
      try {
        const entry = await getLadderTeamEntry(ladderId);
        if (!entry) return null;
        return { entry, team: entry.teamId ? await readTeam(entry.teamId) : null };
      } catch (error) {
        console.error("Loading team entry failed:", error);
        return null;
      }
    },
    [getLadderTeamEntry],
  );

  /** Takes the team's place if both partners have paid; otherwise it keeps waiting for the partner. */
  const joinIfBothPaid = useCallback(
    async (ladderId: string, team: TeamStats): Promise<LadderTeamShareOutcome> => {
      const entry = await getLadderTeamEntry(ladderId);
      if (entry?.status !== LADDER_TEAM_ENTRY_STATUS.PAID) return { status: "awaitingPartner" };
      if (entry.joined) return { status: "joined" };
      const joined = await joinLadderAsTeam(ladderId, team);
      if (joined.success || joined.alreadyJoined) return { status: "joined" };
      const reason = joined.conflict ? "member_conflict" : joined.reason;
      const refunded =
        !!reason &&
        PLACE_LOST_REASONS.includes(reason) &&
        (await refundLadderEntry({ ladderId, entrantKey: entry.teamKey }));
      return { status: "joinFailed", reason, refunded };
    },
    [getLadderTeamEntry, joinLadderAsTeam, refundLadderEntry],
  );

  /** Pays the user's share through the payment sheet, then joins if the partner has paid too. */
  const payShareAndJoin = useCallback(
    async (ladderId: string, team: TeamStats): Promise<LadderTeamShareOutcome> => {
      const paid = await payLadderEntry({ ladderId, teamId: team.teamId });
      if (paid.status !== "paid") return paid;
      try {
        return await joinIfBothPaid(ladderId, team);
      } catch (error) {
        console.error("Joining after paying a share failed:", error);
        return { status: "awaitingPartner" };
      }
    },
    [payLadderEntry, joinIfBothPaid],
  );

  return { ...payments, loadTeamEntry, joinIfBothPaid, payShareAndJoin, readTeam };
};
