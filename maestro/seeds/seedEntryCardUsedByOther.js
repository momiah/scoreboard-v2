import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_ENTRY_CARDS_COLLECTION,
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  buildLadderParticipant,
} from "@shared";
import { resetHomeCourtNotifications, seedFixtureUser } from "./homeCourtFixtures";
import {
  MAESTRO_JOIN_OTHER_ID,
  MAESTRO_JOIN_SINGLES_LADDER_ID,
  MAESTRO_JOIN_SINGLES_LADDER_NAME,
  otherPlayer,
} from "./seedLadderJoinFlow";

/**
 * Models a second account having entered with the test user's card: the test
 * user's paid entry in Maestro Join Singles, and the card that paid for it,
 * become the other fixture player's, as if they had paid. The test user is
 * left without a place or a payment, free to try to join again.
 */
export const seedEntryCardUsedByOther = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("seedEntryCardUsedByOther: testUser with a userId is required");
  }
  const ladderRef = doc(db, "ladders", MAESTRO_JOIN_SINGLES_LADDER_ID);
  const userPaymentRef = doc(ladderRef, LADDER_ENTRY_PAYMENTS_COLLECTION, testUser.userId);
  const payment = (await getDoc(userPaymentRef)).data();
  if (payment?.status !== LADDER_ENTRY_PAYMENT_STATUS.PAID) {
    throw new Error("seedEntryCardUsedByOther: pay for the test user's entry first");
  }
  const cards = await getDocs(
    query(
      collection(ladderRef, LADDER_ENTRY_CARDS_COLLECTION),
      where("payerId", "==", testUser.userId),
    ),
  );
  if (cards.empty) {
    throw new Error("seedEntryCardUsedByOther: the test user's card was not recorded");
  }

  await seedFixtureUser(otherPlayer, "maestro-join-other@example.com");
  await setDoc(doc(ladderRef, LADDER_ENTRY_PAYMENTS_COLLECTION, MAESTRO_JOIN_OTHER_ID), {
    ...payment,
    entrantKey: MAESTRO_JOIN_OTHER_ID,
    payerId: MAESTRO_JOIN_OTHER_ID,
    playerIds: [MAESTRO_JOIN_OTHER_ID],
  });
  await Promise.all(
    cards.docs.map((card) =>
      setDoc(card.ref, {
        ...card.data(),
        payerId: MAESTRO_JOIN_OTHER_ID,
        entrantKey: MAESTRO_JOIN_OTHER_ID,
      }),
    ),
  );
  await setDoc(
    doc(ladderRef, "ladderParticipants", MAESTRO_JOIN_OTHER_ID),
    buildLadderParticipant(otherPlayer),
  );

  await deleteDoc(userPaymentRef);
  await deleteDoc(doc(ladderRef, "ladderParticipants", testUser.userId));
  await resetHomeCourtNotifications({
    testUser,
    ladderId: MAESTRO_JOIN_SINGLES_LADDER_ID,
    ladderName: MAESTRO_JOIN_SINGLES_LADDER_NAME,
  });
  return {
    ladderId: MAESTRO_JOIN_SINGLES_LADDER_ID,
    cards: cards.size,
    paymentIntentId: payment.paymentIntentId,
  };
};
