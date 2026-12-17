import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  LADDER_PRE_REGISTRANTS_SUBCOLLECTION,
  LADDER_PRE_REGISTRATIONS_COLLECTION,
  LADDER_PRE_REGISTRATION_STATUS,
} from "@shared";
import { db } from "../../services/firebase.config";
import {
  JOIN_VARIANT,
  MAESTRO_JOIN_SINGLES_LADDER_ID,
  seedLadderJoinFlowSingles,
} from "./seedLadderJoinFlow";

export const MAESTRO_LAUNCH_PRE_REGISTRATION_ID = "maestro-prereg-launch";
export const MAESTRO_PRE_REGISTRATION_LAUNCH_DELAY_MS = 90000;

const DETAIL_FIELDS = [
  "name",
  "description",
  "image",
  "region",
  "city",
  "countryCode",
  "ladderType",
  "genderType",
  "entryFee",
  "currencyType",
  "payoutStructure",
  "maxPlayers",
  "eligibilityRadiusMiles",
];

const preRegistrationRef = () =>
  doc(db, LADDER_PRE_REGISTRATIONS_COLLECTION, MAESTRO_LAUNCH_PRE_REGISTRATION_ID);

/** On globalThis so a reseed also cancels a launch scheduled by an earlier bundle. */
const cancelPendingLaunch = () => {
  clearTimeout(globalThis.maestroPreRegistrationLaunchTimer);
  globalThis.maestroPreRegistrationLaunchTimer = undefined;
};

/** Launches the pre-registration into its ladder, as the launch job does. */
const launchPreRegistration = () =>
  updateDoc(preRegistrationRef(), {
    status: LADDER_PRE_REGISTRATION_STATUS.LAUNCHED,
    ladderId: MAESTRO_JOIN_SINGLES_LADDER_ID,
    updatedBy: "maestro",
    updatedAt: serverTimestamp(),
  });

/**
 * An open pre-registration for the seeded Join Singles ladder, launched into it
 * after MAESTRO_PRE_REGISTRATION_LAUNCH_DELAY_MS so a flow can be mid-guide
 * when its ladder goes live.
 */
export const seedPreRegistrationLaunch = async ({ testUser }) => {
  cancelPendingLaunch();
  await seedLadderJoinFlowSingles({ testUser, variant: JOIN_VARIANT.OPEN });
  const ladder = (
    await getDoc(doc(db, "ladders", MAESTRO_JOIN_SINGLES_LADDER_ID))
  ).data();
  const details = Object.fromEntries(
    DETAIL_FIELDS.filter((field) => ladder[field] !== undefined).map(
      (field) => [field, ladder[field]],
    ),
  );
  await setDoc(preRegistrationRef(), {
    ...details,
    status: LADDER_PRE_REGISTRATION_STATUS.OPEN,
    expectedOpensAt: null,
    ladderId: null,
    notifiedAt: null,
    createdBy: "maestro",
    createdAt: serverTimestamp(),
    updatedBy: "maestro",
    updatedAt: serverTimestamp(),
  });
  globalThis.maestroPreRegistrationLaunchTimer = setTimeout(() => {
    launchPreRegistration().catch((error) =>
      console.error("Failed to launch the Maestro pre-registration:", error),
    );
  }, MAESTRO_PRE_REGISTRATION_LAUNCH_DELAY_MS);
  return {
    preRegistrationId: MAESTRO_LAUNCH_PRE_REGISTRATION_ID,
    ladderId: MAESTRO_JOIN_SINGLES_LADDER_ID,
  };
};

export const cleanupPreRegistrationLaunch = async () => {
  cancelPendingLaunch();
  const registrants = await getDocs(
    collection(preRegistrationRef(), LADDER_PRE_REGISTRANTS_SUBCOLLECTION),
  );
  await Promise.all(registrants.docs.map((registrant) => deleteDoc(registrant.ref)));
  await deleteDoc(preRegistrationRef());
  return { preRegistrations: [MAESTRO_LAUNCH_PRE_REGISTRATION_ID] };
};
