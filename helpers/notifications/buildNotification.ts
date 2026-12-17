import { doc, getDoc } from "firebase/firestore";
import {
  NOTIFICATION_TEMPLATES_COLLECTION,
  notificationSchema,
  renderNotification,
} from "@shared";
import type {
  Notification,
  NotificationKey,
  NotificationTemplateOverride,
  NotificationVars,
} from "@shared";
import { db } from "../../services/firebase.config";

const OVERRIDE_CACHE_MS = 10 * 60 * 1000;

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
    const snap = await getDoc(doc(db, NOTIFICATION_TEMPLATES_COLLECTION, key));
    override = snap.exists()
      ? (snap.data() as NotificationTemplateOverride)
      : null;
  } catch (error) {
    console.warn(`Notification override for ${key} unavailable:`, error);
  }
  overrideCache.set(key, { fetchedAt: Date.now(), override });
  return override;
};

export const clearNotificationOverrideCache = () => overrideCache.clear();

/** Maestro only: use this edit for the key without writing it to Firestore, where live users would get it. */
export const primeNotificationOverride = (
  key: NotificationKey,
  override: NotificationTemplateOverride | null,
) => overrideCache.set(key, { fetchedAt: Date.now(), override });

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
}: {
  key: K;
  vars: NotificationVars<K>;
  recipientId: string;
  senderId?: string;
  type?: string;
  data?: Notification["data"];
}): Promise<Notification | null> => {
  const rendered = renderNotification(
    key,
    vars,
    await getNotificationOverride(key),
  );
  if (!rendered) return null;
  return {
    ...notificationSchema,
    createdAt: new Date(),
    recipientId,
    ...(senderId ? { senderId } : {}),
    type: type ?? rendered.type,
    ...(rendered.title ? { title: rendered.title } : {}),
    message: rendered.message,
    ...(data ? { data } : {}),
  } as Notification;
};
