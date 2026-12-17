import { onSchedule } from "firebase-functions/v2/scheduler";
import * as admin from "firebase-admin";

import { sendNotification } from "./helpers/sendNotification";
import { buildNotification } from "./helpers/buildNotification";
import { notificationTypes } from "courtchamps-shared";
import { League, Tournament } from "courtchamps-shared/types";

const TIMEZONE = "Europe/London";

export const notifyOwnersToInvitePlayers = onSchedule(
  { schedule: "every 336 hours", timeZone: TIMEZONE }, // every 2 weeks
  async () => {
    const db = admin.firestore();
    try {
      const [leaguesSnapshot, tournamentsSnapshot] = await Promise.all([
        db.collection("leagues").where("prizesDistributed", "==", false).get(),
        db
          .collection("tournaments")
          .where("prizesDistributed", "==", false)
          .get(),
      ]);

      // Process leagues
      for (const doc of leaguesSnapshot.docs) {
        const league = doc.data() as League;
        const leagueId = doc.id;
        const participants = league.leagueParticipants || [];

        if (participants.length > 1) continue;

        const ownerId = league.leagueOwner?.userId;
        if (!ownerId) {
          console.warn(`⚠️ League ${leagueId} has no owner, skipping`);
          continue;
        }

        await sendNotification(
          await buildNotification({
            key: "competition.ownerInvitePlayers",
            vars: { competitionType: "league" },
            recipientId: ownerId,
            senderId: "system",
            type: notificationTypes.INFORMATION.LEAGUE.TYPE,
            data: { leagueId },
          }),
        );
      }

      // Process tournaments
      for (const doc of tournamentsSnapshot.docs) {
        const tournament = doc.data() as Tournament;
        const tournamentId = doc.id;
        const participants = tournament.tournamentParticipants || [];

        if (participants.length > 1) continue;

        const ownerId = tournament.tournamentOwner?.userId;
        if (!ownerId) {
          console.warn(`⚠️ Tournament ${tournamentId} has no owner, skipping`);
          continue;
        }

        await sendNotification(
          await buildNotification({
            key: "competition.ownerInvitePlayers",
            vars: { competitionType: "tournament" },
            recipientId: ownerId,
            senderId: "system",
            type: notificationTypes.INFORMATION.TOURNAMENT.TYPE,
            data: { tournamentId },
          }),
        );
      }
    } catch (error) {
      console.error("❌ Notify owners job failed:", error);
    }
  },
);
