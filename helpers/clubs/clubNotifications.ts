import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import {
  COLLECTION_NAMES,
  COMPETITION_TYPES,
  notificationTypes,
  renderDefaultNotification,
} from "@shared";
import type { Notification, NotificationKey, NotificationVars } from "@shared";
import type { Club } from "@shared/types";
import { db } from "../../services/firebase.config";
import { buildNotification } from "../notifications/buildNotification";

type SendNotification = (notification: Notification | null) => Promise<void>;

export const clubNotification = <K extends NotificationKey>({
  clubId,
  recipientId,
  senderId,
  key,
  vars,
}: {
  clubId: string;
  recipientId: string;
  senderId: string;
  key: K;
  vars: NotificationVars<K>;
}): Promise<Notification | null> =>
  buildNotification({
    key,
    vars,
    recipientId,
    senderId,
    type: notificationTypes.INFORMATION.CLUB.TYPE,
    data: { clubId },
  });

export const clubJoinResponseMessage = (clubName: string, accepted: boolean) =>
  renderDefaultNotification(
    accepted ? "club.joinAccepted" : "club.joinDeclined",
    { club: clubName },
  ).message;

export const clubLeftMessage = (memberName: string, clubName: string) =>
  renderDefaultNotification("club.memberLeft", {
    name: memberName,
    club: clubName,
  }).message;

const clubCompetitionCreatedVars = ({
  creatorName,
  competitionType,
  name,
  clubName,
}: {
  creatorName: string;
  competitionType: "league" | "tournament";
  name: string;
  clubName: string;
}) => ({
  name: creatorName,
  competitionType,
  competition: name,
  club: clubName,
});

export const clubCompetitionCreatedMessage = (
  args: Parameters<typeof clubCompetitionCreatedVars>[0],
) =>
  renderDefaultNotification(
    "club.competitionCreated",
    clubCompetitionCreatedVars(args),
  ).message;

export const getClubName = async (clubId: string): Promise<string | null> => {
  const snap = await getDoc(doc(db, COLLECTION_NAMES.clubs, clubId));
  return snap.exists() ? ((snap.data() as Club).clubName ?? null) : null;
};

export const notifyClubMembersOfCompetition = async ({
  clubId,
  competitionType,
  competitionId,
  name,
  creatorId,
  creatorName,
  sendNotification,
}: {
  clubId: string;
  competitionType: "league" | "tournament";
  competitionId: string;
  name: string;
  creatorId: string;
  creatorName: string;
  sendNotification: SendNotification;
}): Promise<string[]> => {
  const [clubName, participantsSnap] = await Promise.all([
    getClubName(clubId),
    getDocs(collection(db, COLLECTION_NAMES.clubs, clubId, "participants")),
  ]);
  if (!clubName) return [];

  const isLeague = competitionType === COMPETITION_TYPES.LEAGUE;
  const recipientIds = participantsSnap.docs
    .map((participant) => participant.id)
    .filter((id) => id !== creatorId);

  const vars = clubCompetitionCreatedVars({
    creatorName,
    competitionType,
    name,
    clubName,
  });

  await Promise.allSettled(
    recipientIds.map((recipientId) =>
      buildNotification({
        key: "club.competitionCreated",
        vars,
        recipientId,
        senderId: creatorId,
        type: isLeague
          ? notificationTypes.INFORMATION.LEAGUE.TYPE
          : notificationTypes.INFORMATION.TOURNAMENT.TYPE,
        data: isLeague
          ? { leagueId: competitionId, clubId }
          : { tournamentId: competitionId, clubId },
      }).then(sendNotification),
    ),
  );
  return recipientIds;
};
