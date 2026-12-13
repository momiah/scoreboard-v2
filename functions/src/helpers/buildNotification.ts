import * as admin from "firebase-admin";
import {
  NOTIFICATION_TEMPLATES_COLLECTION,
  notificationSchema,
  renderNotification,
} from "courtchamps-shared";
import type {
  Notification,
  NotificationKey,
  NotificationTemplateOverride,
  NotificationVars,
} from "courtchamps-shared";

const OVERRIDE_CACHE_MS = 5 * 60 * 1000;

const overrideCache = new Map<
  NotificationKey,
  { fetchedAt: number; override: NotificationTemplateOverride | null }
>();

export const getNotificationOverride = async (
  key: NotificationKey,
): Promise<NotificationTemplateOverride | null> => {
  const cached = overrideCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < OVERRIDE_CACHE_MS) {
    return cached.override;
  }
  let override: NotificationTemplateOverride | null = null;
  try {
    const snap = await admin
      .firestore()
      .collection(NOTIFICATION_TEMPLATES_COLLECTION)
      .doc(key)
      .get();
    override = snap.exists
      ? (snap.data() as NotificationTemplateOverride)
      : null;
  } catch (error) {
    console.warn(`Notification override for ${key} unavailable:`, error);
  }
  overrideCache.set(key, { fetchedAt: Date.now(), override });
  return override;
};

/**
 * A notification ready for sendNotification, worded from the catalogue with
 * any admin edit applied. Null when an admin has switched it off.
 */
export const buildNotification = async <K extends NotificationKey>({
  key,
  vars,
  recipientId,
  senderId,
  type,
  data,
  createdAt,
  override,
}: {
  key: K;
  vars: NotificationVars<K>;
  recipientId: string;
  senderId?: string;
  type?: string;
  data?: Notification["data"];
  createdAt?: Notification["createdAt"];
  override?: NotificationTemplateOverride | null;
}): Promise<Notification | null> => {
  const rendered = renderNotification(
    key,
    vars,
    override === undefined ? await getNotificationOverride(key) : override,
  );
  if (!rendered) return null;
  return {
    ...notificationSchema,
    createdAt: createdAt ?? new Date(),
    recipientId,
    ...(senderId ? { senderId } : {}),
    type: type ?? rendered.type,
    ...(rendered.title ? { title: rendered.title } : {}),
    message: rendered.message,
    ...(data ? { data } : {}),
  } as Notification;
};
