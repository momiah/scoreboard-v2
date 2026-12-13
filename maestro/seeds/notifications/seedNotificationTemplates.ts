import type { UserProfile } from "@shared/types";
import { renderNotification } from "@shared";
import { sendClubInvite } from "../../../helpers/clubs/sendClubInvite";
import {
  clearNotificationOverrideCache,
  primeNotificationOverride,
} from "../../../helpers/notifications/buildNotification";
import {
  CLUB_FIXTURE_IDS,
  CLUB_NAME_PREFIX,
  cleanupClubTestData,
  fixtureUser,
  recreateClub,
  seedClubFixtureUsers,
  type ClubServices,
} from "../clubs/seedClubs";

export const EDITED_CLUB_NAME = `${CLUB_NAME_PREFIX} Edited Wording Club`;
export const MUTED_CLUB_NAME = `${CLUB_NAME_PREFIX} Muted Club`;
export const EDITED_CLUB_INVITE = "Maestro edit: come and play at {club}";

/**
 * Sends the test user two club invites: one with an admin's edited wording,
 * one while an admin has switched club invites off. The edits only live in
 * this app's memory, so live users never see them.
 */
export const seedNotificationTemplates = async ({
  services,
  testUser,
}: {
  services: ClubServices;
  testUser: UserProfile;
}) => {
  await cleanupClubTestData({ testUser });
  await seedClubFixtureUsers();
  const owner = fixtureUser("maestroClubOwner");
  const edited = {
    clubId: CLUB_FIXTURE_IDS.inboxClub,
    clubName: EDITED_CLUB_NAME,
  };
  const muted = {
    clubId: CLUB_FIXTURE_IDS.fixtureClub,
    clubName: MUTED_CLUB_NAME,
  };
  await recreateClub(services, edited.clubId, owner, edited.clubName);
  await recreateClub(services, muted.clubId, owner, muted.clubName);

  try {
    primeNotificationOverride("club.invite", { message: EDITED_CLUB_INVITE });
    const editedSent = await sendClubInvite({
      club: edited,
      senderId: owner.userId,
      recipientId: testUser.userId,
      sendNotification: services.sendNotification,
    });
    if (!editedSent) throw new Error("Edited club invite was not sent");

    primeNotificationOverride("club.invite", { enabled: false });
    const mutedSent = await sendClubInvite({
      club: muted,
      senderId: owner.userId,
      recipientId: testUser.userId,
      sendNotification: services.sendNotification,
    });
    if (!mutedSent) throw new Error("Muted club invite was not recorded");
  } finally {
    clearNotificationOverrideCache();
  }

  return {
    expected: {
      editedInvite: renderNotification(
        "club.invite",
        { club: EDITED_CLUB_NAME },
        { message: EDITED_CLUB_INVITE },
      )!.message,
      defaultEditedInvite: renderNotification("club.invite", {
        club: EDITED_CLUB_NAME,
      })!.message,
      mutedClub: MUTED_CLUB_NAME,
    },
  };
};
