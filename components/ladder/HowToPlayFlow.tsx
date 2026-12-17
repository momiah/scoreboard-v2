import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
} from "react-native";
import type { ImageSourcePropType } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { AntDesign } from "@expo/vector-icons";

import {
  BOUNTY_XP,
  LONG_DISTANCE_XP_MULTIPLIERS,
  DECISIVE_WIN_MARGIN,
  DECISIVE_WIN_XP_MULTIPLIER,
  getWinStreakXpMultiplier,
  WIN_STREAK_MEDALS,
  RANK_GAP_XP_MULTIPLIERS,
  LADDER_MATCH_BEST_OF_OPTIONS,
  LADDER_PLAYOFF_SIZES,
  LADDER_PLAYOFF_TIE_DAYS,
  LADDER_PLAYOFF_STRUCTURE,
  getEffectiveLadderSize,
  getLadderPlayoffStructure,
  getLadderPrizePlaces,
  PAYOUT_STRUCTURE,
  calculateLadderPrizePool,
  ccImageEndpoint,
  socialMediaPlatforms,
  ICON_MAP,
  LADDER_SEASON_PHASE,
  getLadderSeasonPhases,
} from "@shared";
import type { LadderSeasonPhaseKey } from "@shared";
import { handleSocialPress } from "../../helpers/handleSocialPress";
import { medalIcons } from "@/rankingMedals";
import { ladders } from "@/mockImages";

import type { Ladder } from "@shared/types";
import { PulseRing, Reveal, RevealContext } from "./HowToPlayReveal";
import {
  NavButton,
  NavButtonText,
  NavRow,
  PagerDots,
  PagerList,
  usePager,
  type PagerPage,
} from "./HowToPlayPager";
import HowToPlayLadderClimb from "./HowToPlayLadderClimb";
import { HowToPlayBackground } from "./HowToPlayBackdrop";
import { SCREEN_BG } from "./howToPlayTheme";
import { useAndroidTopInset } from "../../hooks/useAndroidTopInset";
import HowToPlayIntro from "./HowToPlayIntro";
import {
  HOW_TO_PLAY_VARIANTS,
  type HowToPlayCardText,
  type HowToPlayRichText,
  type HowToPlayVariant,
  type HowToPlayVariantConfig,
} from "./howToPlayConfig";
import { formatCurrency } from "../../helpers/formatCurrency";
import { ladderEntrantNoun } from "../../helpers/ladderEntrantNoun";
import { fillUpStartTarget } from "../../helpers/ladderPhases";
import {
  getLadderPrizeTable,
  type LadderPrizeRow,
} from "../../helpers/ladderPlayoffPrizes";

const COMPACT_SCREEN_HEIGHT = 760;

const useCompactScreen = () =>
  useWindowDimensions().height < COMPACT_SCREEN_HEIGHT;

/** The ladder details the guide describes: a live ladder, or one still being advertised. */
export type HowToPlayLadder = Pick<
  Ladder,
  | "ladderType"
  | "entryFee"
  | "currencyType"
  | "maxPlayers"
  | "payoutStructure"
  | "participantCount"
  | "playoffBracketSize"
  | "playoffEntrantCount"
> &
  Partial<Pick<Ladder, "startAtEntrants">>;

const SCORING_DETAIL_PAGES = ["cp-boosters", "upsets"];

const MATCH_STEPS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: "qr-code-outline", text: "Check in at the court" },
  { icon: "people-outline", text: "Play your opponent" },
  { icon: "create-outline", text: "Report your scores" },
];

interface HowToPlayFlowProps {
  ladder: HowToPlayLadder | null;
  maxPlayers: number;
  playoffs?: boolean;
  onClose: () => void;
  onReadRules: () => void;
  /** Shown in place of Next on the last page. */
  finalAction: React.ReactNode;
  /** Which guide this is; its wording and pages come from howToPlayConfig. */
  variant: HowToPlayVariant;
  /** Shows an Invite friends button on the last page. */
  onInvite?: () => void;
}

const HowToPlayFlow: React.FC<HowToPlayFlowProps> = ({
  ladder,
  maxPlayers,
  playoffs,
  onClose,
  onReadRules,
  finalAction,
  variant,
  onInvite,
}) => {
  const config: HowToPlayVariantConfig = HOW_TO_PLAY_VARIANTS[variant];
  const { showLadderSize } = config;
  const showIntro = config.intro && !!ladder;
  const noun = ladderEntrantNoun(ladder?.ladderType);
  const { playoffSpots } = getLadderPlayoffStructure(maxPlayers);

  const finalsPage: PagerPage = {
    key: "finals",
    render: () => (
      <FinalsPage
        onReadRules={onReadRules}
        onInvite={onInvite}
        prizePlaces={getLadderPrizePlaces(
          maxPlayers,
          (ladder?.entryFee ?? 0) > 0,
          ladder?.payoutStructure ?? PAYOUT_STRUCTURE.LINEAR,
        )}
        isPaid={(ladder?.entryFee ?? 0) > 0}
        follow={config.follow}
      />
    ),
  };

  const playoffPages: PagerPage[] = [
    {
      key: "playoffs-intro",
      render: () => (
        <PageBody
          icon="trophy-outline"
          title="Welcome to the Playoffs"
          paragraphs={[
            `The top ${ladder?.playoffBracketSize ? `${ladder.playoffBracketSize} ` : ""}${noun}s made the cut.`,
            "Every tie is a knockout. Win and you move on, lose and you're out.",
          ]}
        />
      ),
    },
    {
      key: "playoffs-structure",
      render: () => (
        <PlayoffsPage
          maxPlayers={maxPlayers}
          registeredCount={ladder?.participantCount ?? 0}
          entryFee={ladder?.entryFee ?? 0}
          currencyType={ladder?.currencyType ?? "GBP"}
          showLadderSize={showLadderSize}
        />
      ),
    },
    {
      key: "playoffs-prize-table",
      render: () =>
        ladder ? (
          <PrizeTablePage
            rows={getLadderPrizeTable(ladder)}
            currencyType={ladder.currencyType}
            isPaid={(ladder.entryFee ?? 0) > 0}
            noun={noun}
          />
        ) : null,
    },
    {
      key: "playoffs-home-away",
      render: () => (
        <PageBody
          icon="home-outline"
          title="Home and Away"
          paragraphs={[
            `Each tie is two matches, one at each ${noun}'s home court.`,
            `Match 1: the lower-ranked ${noun} hosts.\nMatch 2: the higher-ranked ${noun} hosts.`,
          ]}
        />
      ),
    },
    {
      key: "playoffs-arrange",
      render: () => (
        <PageBody
          icon="calendar-outline"
          title="Arrange Your Home Match"
          paragraphs={[
            "The host picks the court and time. Their opponent accepts, or can decline once.",
            "Match 1 is arranged first, then Match 2 can be arranged.",
            "After match 1 is complete, you have the option to complete match 2 in the same venue.",
          ]}
        />
      ),
    },
    {
      key: "playoffs-aggregate",
      render: () => (
        <PageBody
          icon="swap-horizontal-outline"
          title="Win on Aggregate"
          paragraphs={[
            `The ${noun} that wins more games across both matches goes through.`,
            "If both matches result in a draw, a deciding game is played on the same court. You can request the game to be played on a later date if you've run out of time.",
          ]}
        />
      ),
    },
    {
      key: "playoffs-deadline",
      render: () => (
        <PageBody
          icon="hourglass-outline"
          title={`${LADDER_PLAYOFF_TIE_DAYS} Days to Finish`}
          paragraphs={[
            `Both matches must be played within ${LADDER_PLAYOFF_TIE_DAYS} days.`,
            "If time runs out, the tie goes to whoever won more games, then points, then the higher rank.",
            "If nothing was played, neither side goes through.",
          ]}
        />
      ),
    },
    finalsPage,
  ];

  const regularPages: PagerPage[] = useMemo(
    () =>
      [
        {
          key: "intro",
          render: () =>
            showIntro && ladder ? (
              <HowToPlayIntro
                ladderType={ladder.ladderType}
                entryFee={ladder.entryFee ?? 0}
                currencyType={ladder.currencyType ?? "GBP"}
                maxPlayers={maxPlayers}
              />
            ) : (
              <PageBody
                image={{ uri: ccImageEndpoint }}
                title={"Welcome to the official \n Court Champs Ladder"}
                paragraphs={[
                  "Climb the ranks by playing other members.",
                  "This guide covers how games work, how you earn Court Points (CP) and how the season ends.",
                ]}
              />
            ),
        },
        {
          key: "matchmaking",
          render: () => (
            <PageBody
              hero={<MatchmakingHero />}
              title="Matchmaking, Made Simple"
              paragraphs={[]}
              dense
            >
              <CardList cards={toCards(config.cards.matchmaking, noun)} dense />
            </PageBody>
          ),
        },
        {
          key: "post-game",
          render: () => (
            <PageBody
              icon="add-circle-outline"
              title="Post a Match"
              paragraphs={[]}
            >
              <CardList cards={toCards(config.cards["post-game"], noun)} />
            </PageBody>
          ),
        },
        {
          key: "accept-game",
          render: () => (
            <PageBody
              hero={<AcceptHero />}
              title="Accept a Match"
              paragraphs={[]}
            >
              <CardList cards={toCards(config.cards["accept-game"], noun)} />
            </PageBody>
          ),
        },
        {
          key: "challenge-accepted",
          render: () => (
            <PageBody
              icon="checkmark-circle-outline"
              title="Match Accepted"
              paragraphs={[]}
            >
              <StepList>
                {MATCH_STEPS.map((step, stepIndex) => (
                  <Reveal key={step.text} order={2 + stepIndex} from="right">
                    <StepRow>
                      <StepIcon>
                        <Ionicons name={step.icon} size={22} color="#00A2FF" />
                      </StepIcon>
                      <StepText>{step.text}</StepText>
                    </StepRow>
                    {stepIndex < MATCH_STEPS.length - 1 ? <StepLine /> : null}
                  </Reveal>
                ))}
              </StepList>
            </PageBody>
          ),
        },
        {
          key: "objective",
          render: () => (
            <PageBody
              hero={<ObjectiveHero />}
              title="The Objective"
              paragraphs={[]}
            >
              <ObjectiveTiles playoffSpots={playoffSpots} />
            </PageBody>
          ),
        },
        {
          key: "cp-boosters",
          render: () => <AchievementMedalsPage />,
        },
        {
          key: "upsets",
          render: () => (
            <PageBody
              hero={<RankMattersHero />}
              title="Rank Matters"
              paragraphs={[]}
            >
              <CardList
                cards={[
                  {
                    icon: "trending-up-outline",
                    gold: true,
                    text: (
                      <>
                        {"Beat a "}
                        <Accent>higher-ranked opponent</Accent>
                        {" and win "}
                        <Accent
                          gold
                        >{`up to ${UPSET_MAX_MULTIPLIER} bonus CP`}</Accent>
                        {"."}
                      </>
                    ),
                  },
                  {
                    icon: "trending-down-outline",
                    red: true,
                    text: (
                      <>
                        {"Lose against a "}
                        <Accent>lower-ranked opponent</Accent>
                        {" and "}
                        <Accent
                          red
                        >{`lose up to ${UPSET_MAX_MULTIPLIER} extra CP`}</Accent>
                        {"."}
                      </>
                    ),
                  },
                ]}
              />
              <Reveal order={4}>
                <FootNote>
                  The bigger the CP gap, the bigger the swing. In doubles, it
                  compares each team&apos;s combined CP.
                </FootNote>
              </Reveal>
            </PageBody>
          ),
        },
        {
          key: "season",
          render: () => (
            <SeasonPage
              noun={noun}
              playoffSpots={playoffSpots}
              maxPlayers={maxPlayers}
              isPaid={(ladder?.entryFee ?? 0) > 0}
              startAtEntrants={fillUpStartTarget(ladder)}
            />
          ),
        },
        {
          key: "playoffs",
          render: () => (
            <PlayoffsPage
              maxPlayers={maxPlayers}
              registeredCount={ladder?.participantCount ?? 0}
              entryFee={ladder?.entryFee ?? 0}
              currencyType={ladder?.currencyType ?? "GBP"}
              showLadderSize={showLadderSize}
            />
          ),
        },
        finalsPage,
      ].filter(
        (page) =>
          config.showScoringDetails || !SCORING_DETAIL_PAGES.includes(page.key),
      ),
    [
      maxPlayers,
      onReadRules,
      config,
      noun,
      showIntro,
      playoffSpots,
      showLadderSize,
      onInvite,
      ladder?.participantCount,
      ladder?.entryFee,
      ladder?.currencyType,
    ],
  );
  const pages = playoffs ? playoffPages : regularPages;
  const pager = usePager(pages.length);
  const { index, lastIndex, goTo } = pager;
  const topInset = useAndroidTopInset();
  const compact = useCompactScreen();

  return (
    <Screen>
      <HowToPlayBackground />
      <TopBar style={{ marginTop: topInset }}>
        <TopBarTitle>How to Play</TopBarTitle>
      </TopBar>
      <TouchableOpacity
        onPress={onClose}
        testID="how-to-play-close"
        accessibilityRole="button"
        accessibilityLabel="Close How to Play"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={{
          alignSelf: "flex-end",
          position: "absolute",
          top: 10 + topInset,
          right: 10,
          zIndex: 10,
        }}
      >
        <AntDesign name="close-circle" size={compact ? 24 : 30} color="red" />
      </TouchableOpacity>

      <PagerList pager={pager} pages={pages} />
      <PagerDots pages={pages} index={index} testID="how-to-play-dots" />

      <NavRow>
        <NavButton
          onPress={() => goTo(index - 1)}
          disabled={index === 0}
          testID="how-to-play-back"
        >
          <NavButtonText disabled={index === 0}>Back</NavButtonText>
        </NavButton>

        {index < lastIndex ? (
          <NavButton
            primary
            onPress={() => goTo(index + 1)}
            testID="how-to-play-next"
          >
            <NavButtonText>
              {showIntro && index === 0 ? "Show me how" : "Next"}
            </NavButtonText>
          </NavButton>
        ) : (
          finalAction
        )}
      </NavRow>
    </Screen>
  );
};

export default HowToPlayFlow;
interface PageBodyProps {
  icon?: keyof typeof Ionicons.glyphMap;
  /** Shown in place of the icon. */
  hero?: React.ReactNode;
  title: string;
  paragraphs: React.ReactNode[];
  /** Shows each paragraph as a card with this icon. */
  cardIcons?: (keyof typeof Ionicons.glyphMap)[];
  children?: React.ReactNode;
  image?: ImageSourcePropType;
  /** Keeps the title on one line and tightens the gaps, for pages with a hero and many cards. */
  dense?: boolean;
}

const PageBody: React.FC<PageBodyProps> = ({
  icon,
  hero,
  title,
  paragraphs,
  cardIcons,
  children,
  image,
  dense = false,
}) => {
  const compact = useCompactScreen();
  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        alignItems: "center",
        gap: dense && compact ? 10 : dense || compact ? 14 : 20,
        paddingHorizontal: 30,
        paddingVertical: 16,
      }}
    >
      {hero ?? (icon && <PageIcon icon={icon} />)}
      {image && (
        <Reveal from="pop" style={{ width: "100%" }}>
          <ImageContainer>
            <Image source={image} resizeMode="contain" />
          </ImageContainer>
        </Reveal>
      )}
      <Reveal order={1}>
        <PageTitle
          compact={compact}
          numberOfLines={dense ? 1 : undefined}
          adjustsFontSizeToFit={dense}
          minimumFontScale={0.7}
        >
          {title}
        </PageTitle>
      </Reveal>
      {cardIcons ? (
        <CardList
          cards={paragraphs.map((text, index) => ({
            icon: cardIcons[index] ?? cardIcons[cardIcons.length - 1],
            text,
          }))}
        />
      ) : paragraphs.length > 0 ? (
        <Paragraphs>
          {paragraphs.map((paragraph, index) => (
            <Reveal key={index} order={2 + index}>
              <PageText>{paragraph}</PageText>
            </Reveal>
          ))}
        </Paragraphs>
      ) : null}
      {children}
    </ScrollView>
  );
};

const RichText: React.FC<{ text: HowToPlayRichText; noun: string }> = ({
  text,
  noun,
}) => (
  <>
    {text.map((run, index) => {
      if (typeof run === "string") return run.replace(/\{noun\}/g, noun);
      return (
        <Accent
          key={index}
          blue={run.tone === "blue"}
          gold={run.tone === "gold"}
          red={run.tone === "red"}
        >
          {run.text.replace(/\{noun\}/g, noun)}
        </Accent>
      );
    })}
  </>
);

const toCards = (cards: HowToPlayCardText[], noun: string): Card[] =>
  cards.map((card) => ({
    icon: card.icon,
    text: (
      <>
        {card.title ? <Accent>{`${card.title}\n`}</Accent> : null}
        <RichText text={card.text} noun={noun} />
      </>
    ),
  }));

interface Card {
  icon: keyof typeof Ionicons.glyphMap;
  /** Shown in place of the icon. */
  image?: ImageSourcePropType;
  text: React.ReactNode;
  gold?: boolean;
  red?: boolean;
}

/** Card text size: dense pages drop a step, and a step more on short screens. */
const useBeatSize = (dense: boolean): BeatSize => {
  const compact = useCompactScreen();
  if (!dense) return "regular";
  return compact ? "smallest" : "small";
};

const CardList: React.FC<{
  cards: Card[];
  firstOrder?: number;
  dense?: boolean;
  size?: BeatSize;
}> = ({ cards, firstOrder = 2, dense = false, size: sizeOverride }) => {
  const beatSize = useBeatSize(dense);
  const size = sizeOverride ?? beatSize;
  return (
    <BeatList size={size}>
      {cards.map((card, index) => (
        <Reveal key={index} order={firstOrder + index} from="right">
          <Beat size={size}>
            <BeatIcon gold={card.gold} red={card.red}>
              {card.image ? (
                <TrophyImage
                  source={card.image}
                  resizeMode="contain"
                  size={22}
                />
              ) : (
                <Ionicons
                  name={card.icon}
                  size={18}
                  color={accentColour({
                    gold: card.gold,
                    red: card.red,
                    blue: true,
                  })}
                />
              )}
            </BeatIcon>
            <BeatText size={size}>{card.text}</BeatText>
          </Beat>
        </Reveal>
      ))}
    </BeatList>
  );
};

interface ObjectiveTile {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  gold?: boolean;
}

const objectiveTiles = (playoffSpots: number): ObjectiveTile[] => [
  {
    icon: "flash-outline",
    value: `${LADDER_MATCH_BEST_OF_OPTIONS[0]}–${
      LADDER_MATCH_BEST_OF_OPTIONS[LADDER_MATCH_BEST_OF_OPTIONS.length - 1]
    }`,
    label: "games a match",
  },
  { icon: "trending-up-outline", value: "Earn CP", label: "every win" },
  {
    icon: "trophy-outline",
    value: `Top ${playoffSpots}`,
    label: "go to playoffs",
    gold: true,
  },
];

const ObjectiveTiles: React.FC<{ playoffSpots: number }> = ({
  playoffSpots,
}) => (
  <>
    <Tiles>
      {objectiveTiles(playoffSpots).map((tile, index) => (
        <Reveal
          key={tile.label}
          order={2 + index}
          from="pop"
          style={{ flex: 1 }}
        >
          <Tile gold={tile.gold}>
            <Ionicons
              name={tile.icon}
              size={22}
              color={tile.gold ? "#FFC800" : "#00A2FF"}
            />
            <TileValue gold={tile.gold} numberOfLines={1} adjustsFontSizeToFit>
              {tile.value}
            </TileValue>
            <TileLabel>{tile.label}</TileLabel>
          </Tile>
        </Reveal>
      ))}
    </Tiles>
    <Reveal order={5}>
      <PageText>
        {
          "The more CP (Court Points) you earn, the higher you rank. But bear in mind that you are "
        }
        <Accent red>penalised CP if you lose</Accent>
        {" games."}
      </PageText>
    </Reveal>
  </>
);

const MATCHUP_AVATAR_SIZE = 72;

const HiddenOpponent: React.FC = () => (
  <MatchupAvatar>
    <Ionicons name="help" size={34} color="#7f97a8" />
  </MatchupAvatar>
);

const MatchupHero: React.FC<{ opponent: React.ReactNode }> = ({ opponent }) => (
  <Matchup>
    <Reveal from="pop">
      <MatchupAvatar user>
        <PulseRing size={MATCHUP_AVATAR_SIZE} color="#00A2FF" />
        <Ionicons name="person" size={32} color="white" />
      </MatchupAvatar>
    </Reveal>
    <Reveal order={1} from="pop">
      <Versus>VS</Versus>
    </Reveal>
    <Reveal order={2} from="pop">
      {opponent}
    </Reveal>
  </Matchup>
);

const MatchmakingHero: React.FC = () => (
  <MatchupHero opponent={<HiddenOpponent />} />
);

const FLIP_MS = 450;

/** The hidden opponent flips over to reveal them, as if the match was just accepted. */
const RevealingOpponent: React.FC = () => {
  const active = useContext(RevealContext);
  const flip = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    const turn = (toValue: number) =>
      Animated.timing(flip, {
        toValue,
        duration: FLIP_MS,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      });
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1200),
        turn(1),
        Animated.delay(1800),
        turn(0),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, flip]);

  const scaleX = flip.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0, 1],
  });
  const face = (shown: 0 | 1) =>
    flip.interpolate({
      inputRange: [0, 0.5, 0.5001, 1],
      outputRange: shown ? [0, 0, 1, 1] : [1, 1, 0, 0],
    });

  return (
    <Animated.View style={{ transform: [{ scaleX }] }}>
      <Animated.View style={{ opacity: face(0) }}>
        <HiddenOpponent />
      </Animated.View>
      <Animated.View
        style={{ position: "absolute", top: 0, left: 0, opacity: face(1) }}
      >
        <MatchupAvatar revealed>
          <Ionicons name="person" size={32} color="white" />
        </MatchupAvatar>
      </Animated.View>
    </Animated.View>
  );
};

/** The user, ranked lower, takes on a top-ranked opponent while a CP bonus floats up. */
const RankMattersHero: React.FC = () => {
  const active = useContext(RevealContext);
  const rise = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(rise, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.timing(rise, {
          toValue: 0,
          duration: 0,
          useNativeDriver: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, rise]);

  return (
    <Matchup>
      <Reveal from="pop">
        <RankedAvatar>
          <MatchupAvatar user>
            <PulseRing size={MATCHUP_AVATAR_SIZE} color="#00A2FF" />
            <Ionicons name="person" size={32} color="white" />
          </MatchupAvatar>
          <RankChip>
            <RankChipText>#40</RankChipText>
          </RankChip>
        </RankedAvatar>
      </Reveal>
      <Reveal order={1} from="pop">
        <VersusColumn>
          <Animated.View
            style={{
              opacity: rise.interpolate({
                inputRange: [0, 0.15, 0.7, 1],
                outputRange: [0, 1, 1, 0],
              }),
              transform: [
                {
                  translateY: rise.interpolate({
                    inputRange: [0, 1],
                    outputRange: [10, -14],
                  }),
                },
              ],
            }}
          >
            <RankGain>{`+${UPSET_MAX_MULTIPLIER} CP`}</RankGain>
          </Animated.View>
          <Versus>VS</Versus>
        </VersusColumn>
      </Reveal>
      <Reveal order={2} from="pop">
        <RankedAvatar>
          <MatchupAvatar revealed>
            <Ionicons name="person" size={32} color="white" />
            <Crown>
              <Ionicons name="ribbon" size={16} color="#FFC800" />
            </Crown>
          </MatchupAvatar>
          <RankChip gold>
            <RankChipText gold>#3</RankChipText>
          </RankChip>
        </RankedAvatar>
      </Reveal>
    </Matchup>
  );
};

const AcceptHero: React.FC = () => (
  <MatchupHero opponent={<RevealingOpponent />} />
);

const ObjectiveHero: React.FC = () => {
  const compact = useCompactScreen();
  return (
    <Reveal from="pop">
      <HowToPlayLadderClimb rowHeight={compact ? 34 : 42} />
    </Reveal>
  );
};

const PageIcon: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  gold?: boolean;
  /** For pages with a table, where the icon sits beside the title. */
  small?: boolean;
  /** Overrides the size, for pages that need every pixel on small phones. */
  size?: number;
}> = ({ icon, gold, small, size: sizeOverride }) => {
  const compact = useCompactScreen();
  const size = sizeOverride ?? (small ? 56 : compact ? 72 : 96);
  const color = gold ? "#FFC800" : "#00A2FF";
  return (
    <Reveal from="pop">
      <IconCircle gold={gold} size={size}>
        <PulseRing size={size} color={color} />
        <Ionicons name={icon} size={Math.round(size * 0.48)} color={color} />
      </IconCircle>
    </Reveal>
  );
};

interface PrizeTablePageProps {
  rows: LadderPrizeRow[];
  currencyType: string;
  isPaid: boolean;
  noun: "player" | "team";
}

const PrizeTablePage: React.FC<PrizeTablePageProps> = ({
  rows,
  currencyType,
  isPaid,
  noun,
}) => (
  <ScrollView
    contentContainerStyle={{
      flexGrow: 1,
      justifyContent: "center",
      gap: 14,
      paddingHorizontal: 24,
      paddingVertical: 16,
    }}
  >
    <SideHeader>
      <PageIcon icon="trophy-outline" gold small />
      <Reveal order={1}>
        <PageTitle compact>Prize Distribution</PageTitle>
      </Reveal>
    </SideHeader>
    <Paragraphs>
      <Reveal order={2}>
        <PageText>{`What each ${noun} takes home, by where they finish.`}</PageText>
      </Reveal>
      <Reveal order={3}>
        <PageText>
          {isPaid
            ? "Cash is paid and CP is awarded when the playoffs end."
            : "CP is awarded when the playoffs end."}
        </PageText>
      </Reveal>
    </Paragraphs>
    <Table testID="how-to-play-prize-table">
      <TableRow header>
        <TableCell header flex={1.6}>
          Finish
        </TableCell>
        {isPaid ? <TableCell header>Cash each</TableCell> : null}
        <TableCell header>CP each</TableCell>
      </TableRow>
      {rows.map((row, index) => (
        <Reveal key={row.fromPlace} order={4 + index} from="right">
          <TableRow>
            <TableCell flex={1.6} place>
              {row.label}
            </TableCell>
            {isPaid ? (
              <TableCell gold>
                {row.cash > 0 ? formatCurrency(row.cash, currencyType) : "–"}
              </TableCell>
            ) : null}
            <TableCell>{row.cp.toLocaleString()}</TableCell>
          </TableRow>
        </Reveal>
      ))}
    </Table>
  </ScrollView>
);

interface PlayoffsPageProps {
  maxPlayers: number;
  registeredCount: number;
  entryFee: number;
  currencyType: string;
  showLadderSize: boolean;
}

/** Ionicons has no racket, so a phase can use a MaterialCommunityIcons glyph. */
type PhaseIcon =
  | { set: "ionicons"; name: keyof typeof Ionicons.glyphMap }
  | {
      set: "material-community";
      name: keyof typeof MaterialCommunityIcons.glyphMap;
    };

interface SeasonPhase {
  icon: PhaseIcon;
  /** Shown in place of the icon. */
  image?: ImageSourcePropType;
  label: string;
  length?: string;
  text: string;
  gold?: boolean;
}

const PHASE_ICONS: Record<LadderSeasonPhaseKey, PhaseIcon> = {
  [LADDER_SEASON_PHASE.REGISTRATION_OPEN]: {
    set: "ionicons",
    name: "person-add-outline",
  },
  [LADDER_SEASON_PHASE.SEASON_STARTS]: {
    set: "material-community",
    name: "badminton",
  },
  [LADDER_SEASON_PHASE.REGISTRATION_CLOSED]: {
    set: "ionicons",
    name: "lock-closed-outline",
  },
  [LADDER_SEASON_PHASE.PLAYOFFS]: {
    set: "ionicons",
    name: "git-network-outline",
  },
  [LADDER_SEASON_PHASE.COMPLETED]: { set: "ionicons", name: "trophy-outline" },
};

/** A ladder season's phases. The copy and timings come from courtchamps-shared. */
const seasonPhases = (
  noun: "player" | "team",
  playoffSpots: number,
  isPaid: boolean,
  startAtEntrants?: number,
): SeasonPhase[] =>
  getLadderSeasonPhases({ noun, playoffSpots, isPaid, startAtEntrants }).map(
    (phase) => {
      const completed = phase.key === LADDER_SEASON_PHASE.COMPLETED;
      return {
        icon: PHASE_ICONS[phase.key],
        label: phase.label,
        length: phase.length,
        text: phase.text,
        ...(completed ? { image: ladders[0], gold: true } : {}),
      };
    },
  );

const SeasonPage: React.FC<{
  noun: "player" | "team";
  playoffSpots: number;
  maxPlayers: number;
  isPaid: boolean;
  startAtEntrants?: number;
}> = ({ noun, playoffSpots, maxPlayers, isPaid, startAtEntrants }) => {
  const compact = useCompactScreen();
  const phases = seasonPhases(noun, playoffSpots, isPaid, startAtEntrants);
  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        gap: compact ? 12 : 16,
        paddingHorizontal: 24,
        paddingVertical: 16,
      }}
    >
      <SideHeader>
        <PageIcon
          icon="calendar-outline"
          small
          size={compact ? 44 : undefined}
        />
        <Reveal order={1}>
          <PageTitle compact style={compact ? { fontSize: 20 } : undefined}>
            The Season
          </PageTitle>
        </Reveal>
      </SideHeader>
      <PhaseList>
        {phases.map((phase, index) => (
          <Reveal key={phase.label} order={2 + index} from="right">
            <PhaseRow compact={compact}>
              <PhaseRail>
                <PhaseDot gold={phase.gold} compact={compact}>
                  {phase.image ? (
                    <TrophyImage
                      source={phase.image}
                      resizeMode="contain"
                      size={compact ? 20 : 24}
                    />
                  ) : phase.icon.set === "material-community" ? (
                    <MaterialCommunityIcons
                      name={phase.icon.name}
                      size={compact ? 16 : 18}
                      color={phase.gold ? "#FFC800" : "#00A2FF"}
                    />
                  ) : (
                    <Ionicons
                      name={phase.icon.name}
                      size={compact ? 16 : 18}
                      color={phase.gold ? "#FFC800" : "#00A2FF"}
                    />
                  )}
                </PhaseDot>
                {index < phases.length - 1 ? <PhaseLine /> : null}
              </PhaseRail>
              <PhaseBody compact={compact}>
                <PhaseHeader>
                  <PhaseLabel gold={phase.gold} compact={compact}>
                    {phase.label}
                  </PhaseLabel>
                  {phase.length ? (
                    <PhaseLength>
                      <PhaseLengthText>{phase.length}</PhaseLengthText>
                    </PhaseLength>
                  ) : null}
                </PhaseHeader>
                <PhaseText>{phase.text}</PhaseText>
              </PhaseBody>
            </PhaseRow>
          </Reveal>
        ))}
      </PhaseList>
      <Reveal order={2 + phases.length}>
        <FootNote testID="how-to-play-season-full-ladder">
          {`Based on a full ladder of ${maxPlayers.toLocaleString("en-GB")} ${noun}s.`}
        </FootNote>
      </Reveal>
    </ScrollView>
  );
};

const PlayoffsPage: React.FC<PlayoffsPageProps> = ({
  maxPlayers,
  registeredCount,
  entryFee,
  currencyType,
  showLadderSize,
}) => {
  const effectiveSize = getEffectiveLadderSize(registeredCount, maxPlayers);
  const isPaid = entryFee > 0;
  const prizePool = calculateLadderPrizePool({
    entryFee,
    participantCount: registeredCount,
  });

  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        gap: 14,
        paddingHorizontal: 24,
        paddingVertical: 16,
      }}
    >
      <SideHeader>
        <PageIcon icon="git-network-outline" small />
        <Reveal order={1}>
          <PageTitle compact>The Playoffs</PageTitle>
        </Reveal>
      </SideHeader>
      <CardList
        cards={[
          {
            icon: "flag-outline",
            gold: true,
            text: (
              <>
                {"When the season ends, the "}
                <Accent gold>top players</Accent>
                {" go into a "}
                <Accent gold>knockout</Accent>
                {"."}
              </>
            ),
          },
          {
            icon: "hourglass-outline",
            text: (
              <>
                {"Each round has "}
                <Accent>{`${LADDER_PLAYOFF_TIE_DAYS} days`}</Accent>
                {" to be played."}
              </>
            ),
          },
        ]}
      />
      <Table>
        <TableRow header>
          <TableCell header flex={1.2}>
            Final ladder size
          </TableCell>
          <TableCell header>Playoff spots</TableCell>
          {isPaid ? <TableCell header>Win cash</TableCell> : null}
        </TableRow>
        {LADDER_PLAYOFF_SIZES.map((size, index) => {
          const row = LADDER_PLAYOFF_STRUCTURE[size];
          const isCurrent = size === effectiveSize;
          return (
            <Reveal key={size} order={5 + index} from="right">
              <TableRow highlighted={isCurrent}>
                <TableCell flex={1.2} highlighted={isCurrent}>
                  {size}
                </TableCell>
                <TableCell highlighted={isCurrent}>
                  {row.playoffSpots}
                </TableCell>
                {isPaid ? (
                  <TableCell highlighted={isCurrent}>
                    {row.inTheMoney}
                  </TableCell>
                ) : null}
              </TableRow>
            </Reveal>
          );
        })}
      </Table>
      <FootNote testID="how-to-play-playoff-highlight">
        The bracket size depends on how many players have registered when
        registration closes.
      </FootNote>
      {showLadderSize ? (
        <FootNote>
          Current ladder size: {registeredCount} / {maxPlayers}
          {isPaid && (
            <>
              {" "}
              with a total cash prize pool of{" "}
              {formatCurrency(prizePool.cash, currencyType)}
            </>
          )}{" "}
          {isPaid ? "and a" : "with a"} CP prize pool of {prizePool.xp} CP.
        </FootNote>
      ) : null}
    </ScrollView>
  );
};

const FinalsPage: React.FC<{
  onReadRules: () => void;
  onInvite?: () => void;
  prizePlaces: number;
  isPaid: boolean;
  follow: { title: string; text: string };
}> = ({ onReadRules, onInvite, prizePlaces, isPaid, follow }) => {
  const compact = useCompactScreen();
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [tight, setTight] = useState(false);
  useEffect(() => {
    if (!tight && viewportHeight > 0 && contentHeight > viewportHeight + 1) {
      setTight(true);
    }
  }, [tight, viewportHeight, contentHeight]);
  const [champion, ...placed] = ladders;
  const heroSize = tight ? 96 : compact ? 104 : 128;
  const trophySize = tight ? 34 : 40;
  const followIconSize = tight ? 26 : 30;
  return (
    <ScrollView
      testID={tight ? "how-to-play-finals-tight" : "how-to-play-finals"}
      onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
      onContentSizeChange={(_, height) => setContentHeight(height)}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        alignItems: "center",
        gap: tight ? 14 : compact ? 12 : 16,
        paddingHorizontal: 24,
        paddingVertical: tight ? 12 : 16,
      }}
    >
      <Reveal from="pop">
        <IconCircle gold size={heroSize}>
          <PulseRing size={heroSize} color="#FFC800" />
          <TrophyImage
            source={champion}
            resizeMode="contain"
            size={heroSize * 0.66}
          />
        </IconCircle>
      </Reveal>
      <TrophyRow>
        {placed.map((trophy, index) => (
          <Reveal key={index} order={1 + index} from="pop">
            <TrophyImage
              source={trophy}
              resizeMode="contain"
              size={trophySize}
            />
          </Reveal>
        ))}
      </TrophyRow>
      <Reveal order={4}>
        <PageTitle compact={compact || tight}>Winning the Final</PageTitle>
      </Reveal>
      <CardList
        firstOrder={5}
        size={tight ? "small" : undefined}
        cards={[
          {
            icon: "trophy-outline",
            image: champion,
            gold: true,
            text: (
              <>
                {"Win the Final to be crowned "}
                <Accent gold>champion</Accent>
                {`! Top\u00A0${prizePlaces} ${isPaid ? "paid" : "awarded CP"} in a full ladder.`}
              </>
            ),
          },
          {
            icon: "cash-outline",
            text: (
              <>
                <Accent gold>Cash prizes</Accent>
                {" (for paid ladders) are paid and "}
                <Accent blue>CP</Accent>
                {" is awarded once the playoffs finish."}
              </>
            ),
          },
        ]}
      />
      <Reveal order={7} style={{ alignSelf: "stretch" }}>
        <FinalsActions>
          <ReadRulesButton
            onPress={onReadRules}
            style={{ flex: 1, paddingVertical: tight ? 12 : 14 }}
          >
            <AntDesign name="book" size={15} color="#00A2FF" />
            <ButtonText>Read the full rules</ButtonText>
          </ReadRulesButton>
          {onInvite ? (
            <ReadRulesButton
              onPress={onInvite}
              style={{ flex: 1, paddingVertical: tight ? 12 : 14 }}
              testID="how-to-play-invite-players"
            >
              <Ionicons name="share-social-outline" size={16} color="#00A2FF" />
              <ButtonText>Invite players</ButtonText>
            </ReadRulesButton>
          ) : null}
        </FinalsActions>
      </Reveal>
      <Reveal order={8} style={{ alignSelf: "stretch" }}>
        <FollowCard testID="how-to-play-follow-us">
          <FollowTitle>{follow.title}</FollowTitle>
          <FootNote>{follow.text}</FootNote>
          <FollowIcons>
            {socialMediaPlatforms.map((platform) => (
              <TouchableOpacity
                key={platform}
                onPress={() => handleSocialPress(platform)}
                hitSlop={8}
                testID={`how-to-play-follow-${platform.toLowerCase()}`}
                accessibilityRole="link"
                accessibilityLabel={`Follow Court Champs on ${platform}`}
              >
                <Ionicons
                  name={ICON_MAP[platform as keyof typeof ICON_MAP]}
                  size={followIconSize}
                  color="#00A2FF"
                />
              </TouchableOpacity>
            ))}
          </FollowIcons>
        </FollowCard>
      </Reveal>
    </ScrollView>
  );
};

const UPSET_MAX_MULTIPLIER = `${RANK_GAP_XP_MULTIPLIERS[0].multiplier}×`;

/** An Assassin's winning margin, worded for the sport. */
const DECISIVE_WIN_LEAD = `${DECISIVE_WIN_MARGIN}\u2011point lead`;

interface MedalGuideEntry {
  medal: ImageSourcePropType;
  name: string;
  how: string;
  boost: string;
}

const winStreakMedal = (streak: number): MedalGuideEntry => ({
  medal: (medalIcons as Record<string, ImageSourcePropType>)[
    `win_streak_${streak}`
  ],
  name: `${streak} Win Streak`,
  how: `Win ${streak} games in a row`,
  boost: `${getWinStreakXpMultiplier(streak)}×`,
});

const [LONGEST_DISTANCE] = LONG_DISTANCE_XP_MULTIPLIERS;
const SHORTEST_DISTANCE =
  LONG_DISTANCE_XP_MULTIPLIERS[LONG_DISTANCE_XP_MULTIPLIERS.length - 1];
const [BIGGEST_BOUNTY] = BOUNTY_XP;
const SMALLEST_BOUNTY = BOUNTY_XP[BOUNTY_XP.length - 1];

const MEDAL_GUIDE: MedalGuideEntry[] = [
  ...WIN_STREAK_MEDALS.map(({ streak }) => winStreakMedal(streak)),
  {
    medal: medalIcons.demon_win,
    name: "Assassin",
    how: `Win a game with a ${DECISIVE_WIN_LEAD}`,
    boost: `${DECISIVE_WIN_XP_MULTIPLIER}×`,
  },
  {
    medal: medalIcons.long_distance,
    name: "Ranger",
    how: "Travel further to play opponents",
    boost: `${SHORTEST_DISTANCE.multiplier}–${LONGEST_DISTANCE.multiplier}×`,
  },
  {
    medal: medalIcons.bounty,
    name: "Bounty",
    how: "End a match win streak",
    boost: `${SMALLEST_BOUNTY.xp}–${BIGGEST_BOUNTY.xp}`,
  },
];

const AchievementMedalsPage: React.FC = () => {
  const compact = useCompactScreen();
  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        alignItems: "center",
        gap: compact ? 12 : 16,
        paddingHorizontal: 24,
        paddingVertical: 16,
      }}
    >
      <Reveal>
        <PageTitle compact={compact}>Achievement Medals</PageTitle>
      </Reveal>
      <Reveal order={1}>
        <PageText>
          Earn bonus CP for win streaks, big wins, long-distance wins and
          bounties.
        </PageText>
      </Reveal>
      <BeatList size="small">
        {MEDAL_GUIDE.map((entry, index) => (
          <Reveal key={entry.name} order={2 + index} from="right">
            <MedalRow>
              <MedalImage source={entry.medal} resizeMode="contain" />
              <MedalInfo>
                <MedalName>{entry.name}</MedalName>
                <MedalHow>{entry.how}</MedalHow>
              </MedalInfo>
              <Boost>
                <BoostValue numberOfLines={1} adjustsFontSizeToFit>
                  {entry.boost}
                </BoostValue>
                <BoostUnit>CP</BoostUnit>
              </Boost>
            </MedalRow>
          </Reveal>
        ))}
      </BeatList>
      <Reveal order={2 + MEDAL_GUIDE.length}>
        <FootNote>
          Each bonus is applied as a multiplier top-up. Losing also applies
          multipliers, except for long-distance losses.
        </FootNote>
      </Reveal>
    </ScrollView>
  );
};

const MedalRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingVertical: 5,
  paddingHorizontal: 12,
  borderRadius: 12,
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  borderWidth: 1,
  borderColor: "rgba(255, 255, 255, 0.06)",
});

const MedalImage = styled.Image({
  width: 36,
  height: 36,
});

const MedalInfo = styled.View({
  flex: 1,
  gap: 2,
});

const MedalName = styled.Text({
  color: "#ffffff",
  fontSize: 15,
  fontWeight: "bold",
});

const MedalHow = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
});

const Boost = styled.View({
  width: 70,
  marginRight: -12,
  alignItems: "center",
  paddingVertical: 2,
  borderLeftWidth: 1,
  borderLeftColor: "rgba(255, 255, 255, 0.08)",
});

const BoostValue = styled.Text({
  alignSelf: "stretch",
  paddingHorizontal: 4,
  textAlign: "center",
  color: "#FFC800",
  fontSize: 19,
  fontWeight: "bold",
});

const BoostUnit = styled.Text({
  color: "#9fb8c8",
  fontSize: 11,
  fontWeight: "bold",
  letterSpacing: 1,
});

const Matchup = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 22,
});

interface MatchupAvatarStyle {
  user?: boolean;
  revealed?: boolean;
}

const matchupGlow = ({ user, revealed }: MatchupAvatarStyle) => {
  if (user) return "#00A2FF";
  if (revealed) return "#FFC800";
  return undefined;
};

const MatchupAvatar = styled.View<MatchupAvatarStyle>(
  (avatar: MatchupAvatarStyle) => {
    const glow = matchupGlow(avatar);
    return {
      width: MATCHUP_AVATAR_SIZE,
      height: MATCHUP_AVATAR_SIZE,
      borderRadius: MATCHUP_AVATAR_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: glow ? "transparent" : "rgba(255, 255, 255, 0.04)",
      borderWidth: 2,
      borderStyle: glow ? "solid" : "dashed",
      borderColor: glow ?? "#33445a",
      shadowColor: glow ?? "transparent",
      shadowOpacity: glow ? "0.9" : "0",
      shadowRadius: 12,
      shadowOffset: "0px 0px",
    };
  },
);

const RankedAvatar = styled.View({
  alignItems: "center",
});

const RankChip = styled.View<{ gold?: boolean }>(
  ({ gold }: { gold?: boolean }) => ({
    marginTop: -10,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: "rgb(3, 16, 31)",
    borderWidth: 1,
    borderColor: gold ? "#FFC800" : "#00A2FF",
  }),
);

const RankChipText = styled.Text<{ gold?: boolean }>(
  ({ gold }: { gold?: boolean }) => ({
    color: gold ? "#FFC800" : "#00A2FF",
    fontSize: 12,
    fontWeight: "bold",
  }),
);

const Crown = styled.View({
  position: "absolute",
  top: -10,
  right: -2,
  width: 26,
  height: 26,
  borderRadius: 13,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "rgb(3, 16, 31)",
  borderWidth: 1,
  borderColor: "#FFC800",
});

const VersusColumn = styled.View({
  alignItems: "center",
});

const RankGain = styled.Text({
  color: "#FFC800",
  fontSize: 13,
  fontWeight: "bold",
});

const Versus = styled.Text({
  color: "#FFC800",
  fontSize: 22,
  fontWeight: "bold",
  fontStyle: "italic",
});

const PhaseList = styled.View({
  alignSelf: "stretch",
});

const PhaseRow = styled.View<{ compact?: boolean }>(
  ({ compact }: { compact?: boolean }) => ({
    flexDirection: "row",
    gap: compact ? 10 : 14,
  }),
);

const PhaseRail = styled.View({
  alignItems: "center",
});

const PhaseDot = styled.View<{ gold?: boolean; compact?: boolean }>(
  ({ gold, compact }: { gold?: boolean; compact?: boolean }) => ({
    width: compact ? 32 : 38,
    height: compact ? 32 : 38,
    borderRadius: compact ? 16 : 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: gold
      ? "rgba(255, 200, 0, 0.12)"
      : "rgba(0, 162, 255, 0.12)",
    borderWidth: 1,
    borderColor: gold ? "rgba(255, 200, 0, 0.45)" : "rgba(0, 162, 255, 0.45)",
  }),
);

const PhaseLine = styled.View({
  flex: 1,
  width: 2,
  minHeight: 14,
  marginVertical: 4,
  borderRadius: 1,
  backgroundColor: "rgba(0, 162, 255, 0.35)",
});

const PhaseBody = styled.View<{ compact?: boolean }>(
  ({ compact }: { compact?: boolean }) => ({
    flex: 1,
    paddingTop: compact ? 5 : 7,
    paddingBottom: compact ? 10 : 16,
    gap: compact ? 2 : 4,
  }),
);

const PhaseHeader = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
});

const PhaseLabel = styled.Text<{ gold?: boolean; compact?: boolean }>(
  ({ gold, compact }: { gold?: boolean; compact?: boolean }) => ({
    color: gold ? "#FFC800" : "#ffffff",
    fontSize: compact ? 14 : 16,
    fontWeight: "bold",
  }),
);

const PhaseLength = styled.View({
  paddingVertical: 2,
  paddingHorizontal: 8,
  borderRadius: 999,
  backgroundColor: "rgba(0, 162, 255, 0.12)",
});

const PhaseLengthText = styled.Text({
  color: "#00A2FF",
  fontSize: 12,
  fontWeight: "bold",
});

const PhaseText = styled.Text({
  color: "#c9d6e3",
  fontSize: 14,
  lineHeight: "20px",
});

const StepList = styled.View({
  alignSelf: "center",
});

const StepRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 16,
});

const STEP_ICON_SIZE = 50;

const StepIcon = styled.View({
  width: STEP_ICON_SIZE,
  height: STEP_ICON_SIZE,
  borderRadius: STEP_ICON_SIZE / 2,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "rgba(0, 162, 255, 0.12)",
  borderWidth: 1,
  borderColor: "rgba(0, 162, 255, 0.45)",
});

const StepLine = styled.View({
  width: 2,
  height: 26,
  marginVertical: 4,
  marginLeft: STEP_ICON_SIZE / 2 - 1,
  borderRadius: 1,
  backgroundColor: "rgba(0, 162, 255, 0.35)",
});

type BeatSize = "regular" | "small" | "smallest";

interface BeatSizeProps {
  size?: BeatSize;
}

const BEAT_SIZES: Record<
  BeatSize,
  { gap: number; padding: number; fontSize: number; lineHeight: number }
> = {
  regular: { gap: 10, padding: 12, fontSize: 15, lineHeight: 21 },
  small: { gap: 8, padding: 10, fontSize: 14, lineHeight: 19 },
  smallest: { gap: 6, padding: 8, fontSize: 13, lineHeight: 17 },
};

const BeatList = styled.View<BeatSizeProps>(({ size }: BeatSizeProps) => ({
  alignSelf: "stretch",
  gap: BEAT_SIZES[size ?? "regular"].gap,
}));

const Beat = styled.View<BeatSizeProps>(({ size }: BeatSizeProps) => ({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingVertical: BEAT_SIZES[size ?? "regular"].padding,
  paddingHorizontal: 14,
  borderRadius: 12,
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  borderWidth: 1,
  borderColor: "rgba(255, 255, 255, 0.06)",
}));

const beatIconTint = ({ gold, red }: AccentColour) => {
  if (red) return "rgba(255, 107, 107, 0.14)";
  if (gold) return "rgba(255, 200, 0, 0.12)";
  return "rgba(0, 162, 255, 0.15)";
};

const BeatIcon = styled.View<AccentColour>((icon: AccentColour) => ({
  width: 34,
  height: 34,
  borderRadius: 17,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: beatIconTint(icon),
}));

const BeatText = styled.Text<BeatSizeProps>(({ size }: BeatSizeProps) => ({
  flex: 1,
  color: "#c9d6e3",
  fontSize: BEAT_SIZES[size ?? "regular"].fontSize,
  lineHeight: `${BEAT_SIZES[size ?? "regular"].lineHeight}px`,
}));

interface AccentColour {
  blue?: boolean;
  gold?: boolean;
  red?: boolean;
}

const accentColour = ({ blue, gold, red }: AccentColour) => {
  if (red) return "#FF6B6B";
  if (gold) return "#FFC800";
  if (blue) return "#00A2FF";
  return "#ffffff";
};

const Accent = styled.Text<AccentColour>((accent: AccentColour) => ({
  fontWeight: "bold",
  color: accentColour(accent),
}));

const Tiles = styled.View({
  flexDirection: "row",
  alignSelf: "stretch",
  gap: 10,
});

const Tile = styled.View<{ gold?: boolean }>(
  ({ gold }: { gold?: boolean }) => ({
    alignItems: "center",
    gap: 4,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: gold ? "rgba(255, 200, 0, 0.3)" : "rgba(0, 162, 255, 0.3)",
    backgroundColor: gold
      ? "rgba(255, 200, 0, 0.08)"
      : "rgba(0, 162, 255, 0.08)",
  }),
);

const TileValue = styled.Text<{ gold?: boolean }>(
  ({ gold }: { gold?: boolean }) => ({
    color: gold ? "#FFC800" : "#ffffff",
    fontSize: 20,
    fontWeight: "bold",
  }),
);

const TileLabel = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
  textAlign: "center",
});

const StepText = styled.Text({
  color: "#ffffff",
  fontSize: 17,
  fontWeight: "bold",
});

const Screen = styled.View({
  flex: 1,
  backgroundColor: SCREEN_BG,
});

const TopBar = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  paddingHorizontal: 15,
  paddingVertical: 15,
});

const TopBarTitle = styled.Text({
  color: "#ffffff",
  fontSize: 18,
  fontWeight: "bold",
});

const IconCircle = styled.View<{ gold?: boolean; size: number }>(
  ({ gold, size }: { gold?: boolean; size: number }) => ({
    width: size,
    height: size,
    borderRadius: size / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: gold
      ? "rgba(255, 200, 0, 0.12)"
      : "rgba(0, 162, 255, 0.12)",
    borderWidth: 1,
    borderColor: gold ? "rgba(255, 200, 0, 0.35)" : "rgba(0, 162, 255, 0.35)",
  }),
);

const SideHeader = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  gap: 16,
});

const PageTitle = styled.Text<{ compact?: boolean }>(
  ({ compact }: { compact?: boolean }) => ({
    color: "#ffffff",
    fontSize: compact ? 23 : 27,
    fontWeight: "bold",
    textAlign: "center",
  }),
);

const PageText = styled.Text({
  color: "#cccccc",
  fontSize: 15,
  lineHeight: "22px",
  textAlign: "center",
});

const Paragraphs = styled.View({
  gap: 12,
});

const FootNote = styled.Text({
  color: "#7f97a8",
  fontSize: 12,
  lineHeight: "18px",
  textAlign: "center",
});

const Table = styled.View({
  borderRadius: 12,
  borderWidth: 1,
  borderColor: "#192336",
  overflow: "hidden",
});

const TableRow = styled.View<{ header?: boolean; highlighted?: boolean }>(
  ({ header, highlighted }: { header?: boolean; highlighted?: boolean }) => ({
    flexDirection: "row",
    backgroundColor: header
      ? "#0A1F33"
      : highlighted
        ? "rgba(0, 162, 255, 0.14)"
        : "transparent",
    borderTopWidth: header ? 0 : 1,
    borderTopColor: "#192336",
  }),
);

const ReadRulesButton = styled.TouchableOpacity({
  paddingVertical: 14,
  borderRadius: 12,
  backgroundColor: "rgba(0, 162, 255, 0.08)",
  borderWidth: 1,
  borderColor: "rgba(0, 162, 255, 0.45)",
  alignItems: "center",
  justifyContent: "center",
  flexDirection: "row",
  gap: 8,
});

const FollowCard = styled.View({
  alignItems: "center",
  gap: 6,
});

const FollowTitle = styled.Text({
  color: "white",
  fontSize: 15,
  fontWeight: "bold",
  textAlign: "center",
});

const FollowIcons = styled.View({
  flexDirection: "row",
  justifyContent: "center",
  gap: 32,
  marginTop: 4,
});

const FinalsActions = styled.View({
  flexDirection: "row",
  gap: 10,
});

const TrophyRow = styled.View({
  flexDirection: "row",
  justifyContent: "center",
  gap: 18,
});

const TrophyImage = styled.Image<{ size: number }>(
  ({ size }: { size: number }) => ({
    width: size,
    height: size,
  }),
);

const ButtonText = styled.Text({
  color: "white",
  fontSize: 14,
  fontWeight: "bold",
});

interface TableCellStyle {
  header?: boolean;
  highlighted?: boolean;
  gold?: boolean;
  place?: boolean;
  flex?: number;
}

const tableCellColor = ({
  header,
  highlighted,
  gold,
  place,
}: TableCellStyle) => {
  if (header) return "#9fb8c8";
  if (gold) return "#FFC800";
  if (highlighted || place) return "#00A2FF";
  return "#e2e8f0";
};

const TableCell = styled.Text<TableCellStyle>((cell: TableCellStyle) => ({
  flex: cell.flex ?? 1,
  paddingVertical: 9,
  paddingHorizontal: 10,
  fontSize: 13,
  textAlign: "center",
  fontWeight:
    cell.header || cell.highlighted || cell.gold || cell.place
      ? "bold"
      : "normal",
  color: tableCellColor(cell),
}));

const ImageContainer = styled.View({
  width: "100%",
  height: 200,
  alignItems: "center",
  justifyContent: "center",
});

const Image = styled.Image({
  width: "90%",
  height: "90%",
});

export { NavButton as HowToPlayButton, NavButtonText as HowToPlayButtonText };
