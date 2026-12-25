import * as admin from "firebase-admin";
import { autoApproveLeagueGames } from "./autoApproveLeagueGames";
import { distributeLeaguePrizes } from "./distributeLeaguePrizes";
import { broadcastNotification } from "./broadcastNotification";
import {
  distributeTournamentPrizes,
  distributeTournamentPrizesOnComplete,
} from "./distributeTournamentPrizes";
import { ogPreview } from "./ogPreview";
import { autoApproveTournamentGames } from "./autoApproveTournamentGames";
import { autoApproveLadderGames } from "./autoApproveLadderGames";
import { autoExpireLadderMatches } from "./autoExpireLadderMatches";
import { onLadderMatchStatusChange } from "./onLadderMatchStatusChange";
import { onLadderPrizePayoutReviewed } from "./onLadderPrizePayoutReviewed";
import { autoVoidLadderDisputes } from "./autoVoidLadderDisputes";
import { processLadderPhases } from "./processLadderPhases";
import { recordLadderArrival } from "./recordLadderArrival";
import { verifyLadderEligibility } from "./verifyLadderEligibility";
import { sendLadderMatchReminders } from "./sendLadderMatchReminders";
import { notifyOwnersToInvitePlayers } from "./notifyOwnersToInvitePlayers";
import { transcodeVideo } from "./transcodeVideo";
import { deleteVideo } from "./deleteVideo";
import { onVideoReported } from "./onVideoReported";
import { stripConfirmPassword } from "./stripConfirmPassword";
import { sendTestNotification } from "./sendTestNotification";
import { processLadderPreRegistrationLaunches } from "./processLadderPreRegistrationLaunches";
import { sendMail, retryMail } from "./sendMail";
import {
  generateR2UploadUrl,
  updateGameVideoUrl,
  checkR2VideoExists,
} from "./videoFunctions";
import {
  createLadderEntryPayment,
  confirmLadderEntryPayment,
  refundLadderEntry,
  withdrawLadderTeamEntryPayment,
  remindLadderTeamPartnerToPay,
  getLadderTeamEntry,
  getPendingLadderTeamShares,
  getLadderPaymentHistory,
  createPrizeBankLink,
  refreshPrizeBankAccount,
  getPrizeCashWaiting,
  stripeWebhook,
  onLadderPrizePayoutWritten,
  onLadderParticipantJoined,
  onLadderTeamJoined,
  onLadderParticipantLeft,
  onLadderTeamLeft,
  settleLadderPayments,
} from "./payments/paymentFunctions";
import {
  checkEmailAvailable,
  checkUsernameAvailable,
} from "./signupAvailability";

import {
  onSportsmanshipRatingCreated,
  releaseClosedSportsmanshipRatings,
} from "./sportsmanshipRatings";

admin.initializeApp();

export {
  distributeLeaguePrizes,
  broadcastNotification,
  distributeTournamentPrizes,
  distributeTournamentPrizesOnComplete,
  ogPreview,
  autoApproveLeagueGames,
  autoApproveTournamentGames,
  autoApproveLadderGames,
  autoExpireLadderMatches,
  onLadderMatchStatusChange,
  onSportsmanshipRatingCreated,
  releaseClosedSportsmanshipRatings,
  onLadderPrizePayoutReviewed,
  autoVoidLadderDisputes,
  processLadderPhases,
  recordLadderArrival,
  verifyLadderEligibility,
  sendLadderMatchReminders,
  notifyOwnersToInvitePlayers,
  generateR2UploadUrl,
  updateGameVideoUrl,
  checkR2VideoExists,
  transcodeVideo,
  deleteVideo,
  onVideoReported,
  processLadderPreRegistrationLaunches,
  sendMail,
  retryMail,
  checkEmailAvailable,
  checkUsernameAvailable,
  createLadderEntryPayment,
  confirmLadderEntryPayment,
  refundLadderEntry,
  withdrawLadderTeamEntryPayment,
  remindLadderTeamPartnerToPay,
  getLadderTeamEntry,
  getPendingLadderTeamShares,
  getLadderPaymentHistory,
  createPrizeBankLink,
  refreshPrizeBankAccount,
  getPrizeCashWaiting,
  stripeWebhook,
  onLadderPrizePayoutWritten,
  onLadderParticipantJoined,
  onLadderTeamJoined,
  onLadderParticipantLeft,
  onLadderTeamLeft,
  settleLadderPayments,
  stripConfirmPassword,
  sendTestNotification,
};
