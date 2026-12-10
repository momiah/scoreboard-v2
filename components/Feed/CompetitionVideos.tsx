import React, {
  useState,
  useEffect,
  useContext,
  useCallback,
  useRef,
} from "react";
import {
  FlatList,
  ViewToken,
  ViewabilityConfig,
  RefreshControl,
} from "react-native";
import styled from "styled-components/native";
import {
  getFirestore,
  collection,
  query,
  where,
  orderBy,
  getDocs,
} from "firebase/firestore";
import { COLLECTION_NAMES } from "@shared";
import { GAME_VIDEO_TYPE, GameVideo } from "@shared/types";
import { UserContext } from "../../context/UserContext";
import GameVideoCard from "../Feed/GameVideoCard";
import { useLikeVideo } from "../../hooks/useLikeVideo";
import { Ionicons } from "@expo/vector-icons";

interface CompetitionVideosProps {
  competitionId: string;
  gameIds?: string[];
  emptyText?: string;
}

const videoDocId = (video: GameVideo) =>
  `${video.gameId}_${video.postedBy.userId}`;

const VIEWABILITY_CONFIG: ViewabilityConfig = {
  itemVisiblePercentThreshold: 80,
};

const CompetitionVideos: React.FC<CompetitionVideosProps> = ({
  competitionId,
  gameIds,
  emptyText = "No videos have been uploaded for this competition yet.",
}) => {
  const { currentUser } = useContext(UserContext);
  const { likedVideoIds, handleLike, initLikedVideos } = useLikeVideo();

  const [videos, setVideos] = useState<GameVideo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const gameIdsKey = gameIds?.join(",");

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      if (viewableItems.length > 0) {
        setActiveVideoId(videoDocId(viewableItems[0].item));
      }
    },
    [],
  );

  const viewabilityConfigCallbackPairs = useRef([
    { viewabilityConfig: VIEWABILITY_CONFIG, onViewableItemsChanged },
  ]);

  const fetchVideos = useCallback(
    async (isRefresh = false) => {
      if (!isRefresh) {
        setIsLoading(true);
        setVideos([]);
      }
      try {
        const matchGameIds = gameIdsKey?.split(",").filter(Boolean);
        if (matchGameIds && matchGameIds.length === 0) {
          setVideos([]);
          return;
        }
        const db = getFirestore();
        const videosRef = collection(db, COLLECTION_NAMES.gameVideos);
        const gameVideoFilters = [
          where("competitionId", "==", competitionId),
          where("videoApproved", "==", true),
          where("videoType", "==", GAME_VIDEO_TYPE.GAME),
        ];
        const snap = await getDocs(
          matchGameIds
            ? query(
                videosRef,
                ...gameVideoFilters,
                where("gameId", "in", matchGameIds),
              )
            : query(
                videosRef,
                ...gameVideoFilters,
                orderBy("createdAt", "desc"),
              ),
        );
        const fetched = snap.docs.map((doc) => doc.data() as GameVideo);
        if (matchGameIds) {
          fetched.sort(
            (a, b) =>
              matchGameIds.indexOf(a.gameId) - matchGameIds.indexOf(b.gameId),
          );
        }
        setVideos(fetched);

        if (currentUser && fetched.length > 0) {
          const likedByMap = Object.fromEntries(
            fetched.map((v) => [videoDocId(v), v.likedBy ?? []]),
          );
          initLikedVideos(likedByMap, currentUser.userId);
        }
      } catch (error) {
        console.error("[CompetitionVideos] Failed to fetch videos:", error);
      } finally {
        setIsLoading(false);
      }
    },
    [competitionId, gameIdsKey, currentUser],
  );

  useEffect(() => {
    fetchVideos();
  }, [fetchVideos]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchVideos(true);
    setRefreshing(false);
  }, [fetchVideos]);

  if (isLoading) {
    return (
      <>
        <GameVideoCard
          isLoading
          isActive={false}
          onLike={() => {}}
          isLiked={false}
          initiallyLiked={false}
        />
        <GameVideoCard
          isLoading
          isActive={false}
          onLike={() => {}}
          isLiked={false}
          initiallyLiked={false}
        />
      </>
    );
  }

  return (
    <FlatList
      data={videos}
      keyExtractor={videoDocId}
      viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs.current}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor="white"
          colors={["white"]}
          progressBackgroundColor="#00A2FF"
        />
      }
      renderItem={({ item }) => (
        <GameVideoCard
          video={item}
          isActive={videoDocId(item) === activeVideoId}
          onLike={(id) => handleLike(id, currentUser?.userId ?? "")}
          isLiked={likedVideoIds.has(videoDocId(item))}
          initiallyLiked={
            item.likedBy?.includes(currentUser?.userId ?? "") ?? false
          }
          currentUserId={currentUser?.userId}
          onVideoDeleted={fetchVideos}
          competitionPage={true}
        />
      )}
      ListEmptyComponent={
        <EmptyContainer testID="competition-videos-empty">
          <Ionicons
            name="videocam-off-outline"
            size={100}
            color="rgba(255,255,255,0.2)"
          />
          <EmptyText>{emptyText}</EmptyText>
        </EmptyContainer>
      }
    />
  );
};

const EmptyText = styled.Text({
  color: "rgba(255,255,255,0.4)",
  fontSize: 14,
  textAlign: "center",
  fontStyle: "italic",
  marginTop: 40,
  paddingHorizontal: 20,
});

const EmptyContainer = styled.View({
  alignItems: "center",
  marginTop: 60,
  gap: 12,
});

export default CompetitionVideos;
