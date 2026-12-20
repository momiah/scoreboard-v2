import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { REPORT_STATUS, planReportStrikes } from "@shared";
import { db } from "../services/firebase.config";

const toDate = (value) =>
  value?.toDate ? value.toDate() : value ? new Date(value) : null;

/**
 * Adds every upheld report to its players' `conduct.history`, dated when it
 * was upheld, so the player rating counts strikes from before the history
 * existed. Uses the shared planReportStrikes and keeps only its history: the
 * strike counts are already right. Safe to run twice; a report already in a
 * player's history is replaced, not added again. Run as staff.
 */
export const backfillConductHistory = async () => {
  const reports = await getDocs(
    query(collection(db, "reports"), where("status", "==", REPORT_STATUS.APPROVED)),
  );

  let scanned = 0;
  let updated = 0;
  let skipped = 0;

  for (const reportDoc of reports.docs) {
    scanned += 1;
    const report = { ...reportDoc.data(), reportId: reportDoc.id };
    const upheldAt = toDate(report.resolvedAt) ?? toDate(report.createdAt);
    const userIds = report.target?.userIds ?? [];
    if (!upheldAt || !report.ladderId || userIds.length === 0) {
      skipped += 1;
      continue;
    }
    const users = await Promise.all(
      userIds.map(async (userId) => (await getDoc(doc(db, "users", userId))).data() ?? {}),
    );
    const plan = planReportStrikes({ report, counts: [], users, mode: "apply", now: upheldAt });
    for (const [index, userId] of userIds.entries()) {
      await updateDoc(doc(db, "users", userId), {
        "conduct.history": plan.userUpdates[index].conduct.history,
      });
      updated += 1;
    }
  }

  return { scanned, updated, skipped };
};
