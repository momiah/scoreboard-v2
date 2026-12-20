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
import { requireStaff } from "./helpers/callerAuth";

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
    const uid = await requireStaff(request);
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
