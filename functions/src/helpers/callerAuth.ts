import * as admin from "firebase-admin";
import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

// Same roles firestore.rules isStaff() accepts.
export const STAFF_ROLES: readonly string[] = ["owner", "admin", "moderator"];

export const requireSignedIn = (request: CallableRequest<unknown>): string => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
  return uid;
};

export const isStaff = async (uid: string): Promise<boolean> => {
  const role = (
    await admin.firestore().collection("userRoles").doc(uid).get()
  ).data()?.role;
  return typeof role === "string" && STAFF_ROLES.includes(role);
};

export const requireStaff = async (
  request: CallableRequest<unknown>,
): Promise<string> => {
  const uid = requireSignedIn(request);
  if (!(await isStaff(uid))) {
    throw new HttpsError("permission-denied", "Staff only.");
  }
  return uid;
};
