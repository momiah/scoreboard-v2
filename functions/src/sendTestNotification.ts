import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import {
  getNotificationDefinition,
  isNotificationKey,
} from "courtchamps-shared";
import type {
  NotificationTemplateOverride,
  NotificationVars,
} from "courtchamps-shared";

import { buildNotification } from "./helpers/buildNotification";
import { sendNotification } from "./helpers/sendNotification";

const STAFF_ROLES = ["owner", "admin", "moderator"];

/**
 * Staff only: sends one notification, worded with the admin's draft edit and
 * the catalogue's example values, to the caller's own inbox and devices.
 */
export const sendTestNotification = functions.https.onCall(
  async (
    request: functions.https.CallableRequest<{
      key?: unknown;
      override?: Pick<NotificationTemplateOverride, "title" | "message">;
    }>,
  ) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new functions.https.HttpsError("unauthenticated", "Sign in first.");
    }
    const role = (
      await admin.firestore().collection("userRoles").doc(uid).get()
    ).data()?.role;
    if (!STAFF_ROLES.includes(role)) {
      throw new functions.https.HttpsError(
        "permission-denied",
        "Only staff can send test notifications.",
      );
    }
    const key = request.data?.key;
    if (typeof key !== "string" || !isNotificationKey(key)) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "Unknown notification.",
      );
    }
    const { title, message } = request.data.override ?? {};
    const notification = await buildNotification({
      key,
      vars: getNotificationDefinition(key).example as NotificationVars<
        typeof key
      >,
      recipientId: uid,
      senderId: "system",
      override: {
        ...(title ? { title } : {}),
        ...(message ? { message } : {}),
        enabled: true,
      },
    });
    await sendNotification(notification);
    const user = (
      await admin.firestore().collection("users").doc(uid).get()
    ).data();
    return {
      recipientId: uid,
      username: user?.username ?? null,
      devices: (user?.pushTokens ?? []).length,
    };
  },
);
