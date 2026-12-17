import React, { useState, useContext } from "react";
import { Modal, ActivityIndicator, Dimensions, View } from "react-native";
import styled from "styled-components/native";
import { AntDesign } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { validateBadmintonScores } from "../../helpers/validateBadmintonScores";
import AddGameDetails from "../scoreboard/AddGame/AddGameDetails";
import moment from "moment";
import {
  GameTeam,
  Game,
  GameResult,
  UserProfile,
  Teams,
  Player,
} from "@shared/types";
import { calculateWin } from "../../helpers/calculateWin";
import {
  LADDER_FROZEN_MESSAGE,
  LADDER_RESULTS_CLOSED_MESSAGE,
} from "@shared/helpers";
import { reportTournamentGame } from "../../helpers/Tournament/reportTournamentGame";
import { UserContext } from "@/context/UserContext";
import { PopupContext } from "@/context/PopupContext";
import { notificationTypes, COMPETITION_TYPES } from "@shared";
import { formatDisplayName } from "@/helpers/formatDisplayName";
import { LeagueContext } from "@/context/LeagueContext";
import { LadderContext } from "@/context/LadderContext";
import VideoUploadModal from "./VideoUploadModal";
import { buildNotification } from "../../helpers/notifications/buildNotification";

const { width: screenWidth } = Dimensions.get("window");

/**
 * When supplied, the modal publishes into a ladder match's shell game (via
 * `updateLadderGame`) instead of a tournament fixture. `tournamentId`/
 * `tournamentName` are ignored in that case.
 */
export type LadderGameContext = {
  ladderId: string;
  matchId: string;
  name: string;
};

type AddTournamentGameModalProps = {
  visible: boolean;
  game: Game | null;
  tournamentType: string;
  onClose: () => void;
  onGameUpdated?: (updatedGame: Game) => void;
  currentUser: UserProfile | null;
  tournamentName: string;
  tournamentId: string;
  ladder?: LadderGameContext | null;
  /**
   * Capture-only mode: when supplied, the entered scores are returned via this
   * callback and nothing is persisted or notified. Used by the dispute flow to
   * collect corrected scores without touching the live match.
   */
  onCapture?: (capturedGame: Game) => void;
  /**
   * Extra validation run after the badminton-score check; return an error string
   * to block submission (e.g. the dispute flow rejects the original score).
   */
  validateScores?: (team1Score: number, team2Score: number) => string | null;
};

const AddTournamentGameModal = ({
  visible,
  game,
  tournamentType,
  onClose,
  onGameUpdated,
  currentUser,
  tournamentName,
  tournamentId,
  ladder = null,
  onCapture,
  validateScores,
}: AddTournamentGameModalProps) => {
  const { getUserById, sendNotification } = useContext(UserContext);
  const { updateTournamentGame } = useContext(LeagueContext);
  const { updateLadderGame } = useContext(LadderContext);
  const { showBottomToast } = useContext(PopupContext);
  const [team1Score, setTeam1Score] = useState("");
  const [team2Score, setTeam2Score] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [submittedGame, setSubmittedGame] = useState<{
    gameId: string;
    gamescore: string;
    date: string;
    teams: Teams;
  } | null>(null);

  const gameNumber = game?.gameNumber ?? null;
  const court = game?.court ?? null;
  const approvalStatus = game?.approvalStatus ?? "Pending";

  const isCurrentUserInGame = () => {
    if (!game) return false;
    const checkTeam = (team?: GameTeam | null) => {
      if (!team) return false;
      return (
        team.player1?.userId === currentUser?.userId ||
        team.player2?.userId === currentUser?.userId
      );
    };
    return checkTeam(game.team1) || checkTeam(game.team2);
  };

  const canCurrentUserReport = isCurrentUserInGame();

  const areScoresEntered = () =>
    team1Score.trim() !== "" && team2Score.trim() !== "";

  const resetForm = () => {
    setTeam1Score("");
    setTeam2Score("");
    setErrorText("");
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    if (!game) {
      setErrorText("No game selected.");
      return;
    }

    if (!areScoresEntered()) {
      setErrorText("Please enter scores for both teams.");
      return;
    }

    const score1 = parseInt(team1Score);
    const score2 = parseInt(team2Score);

    const validationError = validateBadmintonScores(score1, score2);
    if (validationError) {
      setErrorText(validationError);
      return;
    }

    const extraError = validateScores?.(score1, score2);
    if (extraError) {
      setErrorText(extraError);
      return;
    }

    setLoading(true);

    const team1: GameTeam = {
      player1: game?.team1?.player1 ?? null,
      player2: game?.team1?.player2 ?? null,
      score: score1,
    };

    const team2: GameTeam = {
      player1: game?.team2?.player1 ?? null,
      player2: game?.team2?.player2 ?? null,
      score: score2,
    };

    const result = calculateWin(team1, team2, tournamentType) as GameResult;
    const gamescore = `${score1}-${score2}`;
    const date = moment().format("DD-MM-YYYY");

    const gameResult: Game = {
      gameId: game.gameId,
      gamescore,
      date,
      reportedAt: new Date(),
      reportedTime: moment().format("HH:mm"),
      team1,
      team2,
      result,
      numberOfApprovals: 0,
      numberOfDeclines: 0,
      approvalStatus: "Pending",
      reporter: currentUser?.userId || "",
      court: game?.court,
      gameNumber: game?.gameNumber,
      createdAt: game?.createdAt,
      createdTime: game?.createdTime,
      approvers: game?.approvers || [],
    };

    // Capture-only: hand the corrected game back and stop — no notifications,
    // no writes to the live match (the dispute owns persistence on resolution).
    if (onCapture) {
      onCapture(gameResult);
      setLoading(false);
      resetForm();
      onClose();
      return;
    }

    const notifyLadderOpponents = async (ladder: LadderGameContext) => {
      const isCurrentUserTeam1 = [
        team1.player1?.userId,
        team1.player2?.userId,
      ].includes(currentUser?.userId);

      const opponentUserIds = isCurrentUserTeam1
        ? [team2.player1?.userId, team2.player2?.userId].filter(Boolean)
        : [team1.player1?.userId, team1.player2?.userId].filter(Boolean);

      const requestForOpponentApprovals = (await Promise.all(
        opponentUserIds.map(getUserById),
      )) as Array<{ userId: string; [key: string]: unknown }>;

      const name = formatDisplayName(currentUser);
      for (const user of requestForOpponentApprovals) {
        const recipient = {
          recipientId: user.userId,
          senderId: currentUser?.userId,
        };
        await sendNotification(
          await buildNotification({
            ...recipient,
            key: "ladderMatch.scoreReported",
            vars: { name, ladder: ladder.name },
            type: notificationTypes.ACTION.ADD_GAME.LADDER,
            data: {
              ladderId: ladder.ladderId,
              matchId: ladder.matchId,
              gameId: game.gameId,
            },
          }),
        );
      }
    };

    let reported: {
      gameResult: Game;
      gamescore: string;
      date: string;
      team1: GameTeam;
      team2: GameTeam;
    };
    try {
      if (ladder) {
        const outcome = await updateLadderGame({
          ladderId: ladder.ladderId,
          matchId: ladder.matchId,
          updatedGame: gameResult,
        });
        if (!outcome.success) {
          throw new Error(
            outcome.reason === "unavailable"
              ? "already been reported"
              : outcome.reason === "match_decided"
                ? "match already decided"
                : outcome.reason === "frozen"
                  ? LADDER_FROZEN_MESSAGE
                  : outcome.reason === "results_closed"
                    ? LADDER_RESULTS_CLOSED_MESSAGE
                    : "Failed to submit ladder game result.",
          );
        }
        reported = { gameResult, gamescore, date, team1, team2 };
      } else {
        reported = await reportTournamentGame({
          game,
          score1,
          score2,
          tournamentType,
          tournamentName,
          tournamentId,
          reporter: currentUser as UserProfile,
          getUserById,
          sendNotification,
          updateTournamentGame,
        });
      }
    } catch (updateError: unknown) {
      const errorMessage =
        updateError instanceof Error ? updateError.message : "";
      const alreadyReported =
        errorMessage.includes("already been reported") ||
        errorMessage.includes("already been processed");
      const matchDecided = errorMessage.includes("match already decided");
      const frozen = errorMessage.includes(LADDER_FROZEN_MESSAGE);
      const resultsClosed = errorMessage.includes(
        LADDER_RESULTS_CLOSED_MESSAGE,
      );

      setLoading(false);
      setErrorText(
        alreadyReported
          ? "This game has already been reported. Please refresh to see the latest status."
          : matchDecided
            ? "This match is already decided — no further games can be reported."
            : frozen
              ? `${LADDER_FROZEN_MESSAGE}.`
              : resultsClosed
                ? `${LADDER_RESULTS_CLOSED_MESSAGE}.`
                : "Failed to submit game result. Please try again.",
      );
      return;
    }
    if (ladder) await notifyLadderOpponents(ladder);

    if (onGameUpdated) {
      onGameUpdated(reported.gameResult);
    }

    setLoading(false);
    resetForm();

    // Both flows follow submit with an optional video upload; the modal is
    // pointed at the ladder match subcollection or the tournament below.
    setSubmittedGame({
      gameId: game.gameId,
      gamescore,
      date,
      teams: {
        team1: {
          player1: team1.player1 as Player,
          ...(team1.player2 && { player2: team1.player2 as Player }),
        },
        team2: {
          player1: team2.player1 as Player,
          ...(team2.player2 && { player2: team2.player2 as Player }),
        },
      },
    });
  };

  // if (!game) return null;

  return (
    <Modal
      animationType="slide"
      transparent
      visible={visible && !!game}
      onRequestClose={handleClose}
    >
      <ModalContainer>
        <ModalContent>
          <CloseButton onPress={handleClose}>
            <AntDesign name="close-circle" size={30} color="red" />
          </CloseButton>

          <AddGameDetails
            team1Score={team1Score}
            setTeam1Score={setTeam1Score}
            team2Score={team2Score}
            setTeam2Score={setTeam2Score}
            selectedPlayers={{ team1: [null, null], team2: [null, null] }}
            setSelectedPlayers={() => {}}
            leagueType={tournamentType}
            isReadOnly={true}
            gameNumber={gameNumber}
            court={court}
            approvalStatus={approvalStatus}
            presetPlayers={{
              team1: {
                player1: game?.team1?.player1 ?? undefined,
                player2: game?.team1?.player2 ?? undefined,
              },
              team2: {
                player1: game?.team2?.player1 ?? undefined,
                player2: game?.team2?.player2 ?? undefined,
              },
            }}
          />

          {errorText && <ErrorText>{errorText}</ErrorText>}
          {!canCurrentUserReport && (
            <ErrorText>
              Only participants of this game can report the result.
            </ErrorText>
          )}

          <SubmitButton
            testID="add-game-submit"
            onPress={handleSubmit}
            disabled={loading || !areScoresEntered() || !canCurrentUserReport}
            style={{
              backgroundColor:
                loading || !areScoresEntered() || !canCurrentUserReport
                  ? "#666"
                  : "#00A2FF",
              opacity:
                loading || !areScoresEntered() || !canCurrentUserReport
                  ? 0.6
                  : 1,
            }}
          >
            {loading ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <SubmitText>Submit</SubmitText>
            )}
          </SubmitButton>
        </ModalContent>
      </ModalContainer>

      {submittedGame && currentUser && (
        <VideoUploadModal
          visible={!!submittedGame}
          onClose={() => {
            setSubmittedGame(null);
            onClose();
            showBottomToast(
              ladder
                ? "Score sent to your opponent for approval"
                : "Game published!",
              "success",
            );
          }}
          gameId={submittedGame.gameId}
          competitionId={ladder ? ladder.ladderId : tournamentId}
          competitionName={ladder ? ladder.name : tournamentName}
          competitionType={
            ladder ? COMPETITION_TYPES.LADDER : COMPETITION_TYPES.TOURNAMENT
          }
          matchId={ladder ? ladder.matchId : undefined}
          gamescore={submittedGame.gamescore}
          date={submittedGame.date}
          teams={submittedGame.teams}
          currentUser={currentUser}
          icon="checkmark-circle-outline"
          iconColor="#00A2FF"
          showAddLaterHint={true}
        />
      )}
    </Modal>
  );
};

// Styled Components
const ModalContainer = styled(BlurView).attrs({
  intensity: 80,
  tint: "dark",
})({
  flex: 1,
  justifyContent: "center",
  alignItems: "center",
  backgroundColor: "rgba(2, 13, 24, 0.9)",
});

const ModalContent = styled.View({
  backgroundColor: "rgba(2, 13, 24, 1)",
  padding: 20,
  borderRadius: 10,
  width: screenWidth - 40,
  alignItems: "center",
});

const CloseButton = styled.TouchableOpacity({
  alignSelf: "flex-end",
  position: "absolute",
  top: 10,
  right: 10,
  zIndex: 10,
});

const ErrorText = styled.Text({
  color: "red",
  fontSize: 12,
  textAlign: "center",
  marginBottom: 16,
  fontStyle: "italic",
});

const SubmitButton = styled.TouchableOpacity({
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  padding: 10,
  marginTop: 20,
  borderRadius: 8,
  width: screenWidth <= 400 ? 250 : 300,
  backgroundColor: "#00A2FF",
});

const SubmitText = styled.Text({
  color: "#fff",
  fontSize: 16,
  fontWeight: "600",
});

export default AddTournamentGameModal;
