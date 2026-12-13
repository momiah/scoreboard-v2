import { COLLECTION_NAMES } from "@shared";
import type { CollectionName, Notification } from "@shared";
import type { Club } from "@shared/types";
import { addPendingInvite } from "../addPendingInvite";
import { buildNotification } from "../notifications/buildNotification";

export const sendClubInvite = async ({
  club,
  senderId,
  recipientId,
  sendNotification,
}: {
  club: Pick<Club, "clubId" | "clubName">;
  senderId: string;
  recipientId: string;
  sendNotification: (notification: Notification | null) => Promise<void>;
}): Promise<boolean> => {
  const invited = await addPendingInvite({
    collectionName: COLLECTION_NAMES.clubs as CollectionName,
    documentId: club.clubId,
    userId: recipientId,
  });
  if (!invited) return false;

  await sendNotification(
    await buildNotification({
      key: "club.invite",
      vars: { club: club.clubName },
      recipientId,
      senderId,
      data: { clubId: club.clubId },
    }),
  );
  return true;
};
