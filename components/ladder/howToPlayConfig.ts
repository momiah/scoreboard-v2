import type Ionicons from "@expo/vector-icons/Ionicons";

export type HowToPlayIcon = keyof typeof Ionicons.glyphMap;

export type HowToPlayTone = "white" | "blue" | "gold" | "red";

/** A line of guide text: plain strings, and highlighted runs in a tone. */
export type HowToPlayRichText = (
  string | { text: string; tone: HowToPlayTone }
)[];

export interface HowToPlayCardText {
  icon: HowToPlayIcon;
  /** A bold line above the text. */
  title?: string;
  /** `{noun}` becomes "player" or "team" for the ladder. */
  text: HowToPlayRichText;
}

export type HowToPlayTextPage = "matchmaking" | "post-game" | "accept-game";

export interface HowToPlayVariantConfig {
  /** Opens on the Season One intro with the prize pool counting up. */
  intro: boolean;
  /** Shows the ladder's current size and prize pool under the playoff table. */
  showLadderSize: boolean;
  /** Shows the Achievement Medals and Rank Matters pages. */
  showScoringDetails: boolean;
  /** The follow-us card on the last page, above the social links. */
  follow: { title: string; text: string };
  /** The cards on the pages whose wording differs between variants. */
  cards: Record<HowToPlayTextPage, HowToPlayCardText[]>;
}

const HIDDEN_OPPONENT_POST: HowToPlayCardText = {
  icon: "eye-off-outline",
  text: [
    "You'll ",
    { text: "never know your opponent", tone: "white" },
    " until they accept your match.",
  ],
};

const HIDDEN_OPPONENT_ACCEPT: HowToPlayCardText = {
  icon: "eye-off-outline",
  text: [
    "Your opponent is ",
    { text: "hidden", tone: "white" },
    " until you accept the match.",
  ],
};

const WHAT_IS_A_LADDER: HowToPlayCardText = {
  icon: "podium-outline",
  title: "What's a ladder?",
  text: [
    "A ranked competition where a large group of {noun}s compete across a wide region. When the season ends, the top {noun}s go head to head in a knockout tournament.",
  ],
};

const WHAT_IS_MATCHMAKING: HowToPlayCardText = {
  icon: "swap-horizontal-outline",
  title: "What's Matchmaking?",
  text: [
    "Matchmaking lets you schedule games with other {noun}s in the ladder, on your time and your terms.",
  ],
};

const POST_A_MATCH: HowToPlayCardText = {
  icon: "calendar-outline",
  text: [
    "Choose your court and post a match. Pick a ",
    { text: "day and time", tone: "white" },
    " that suits you, then wait for another member to accept.",
  ],
};

export const HOW_TO_PLAY_VARIANTS = {
  liveLadder: {
    intro: true,
    showLadderSize: true,
    showScoringDetails: true,
    follow: {
      title: "Keep up with the ladder",
      text: "Follow us for highlights, results and news of the next season.",
    },
    cards: {
      matchmaking: [
        WHAT_IS_A_LADDER,
        WHAT_IS_MATCHMAKING,
        {
          icon: "enter-outline",
          text: [
            "Head over to the ",
            { text: "Match Making", tone: "blue" },
            " tab to post or find matches to progress in the ladder.",
          ],
        },
      ],
      "post-game": [POST_A_MATCH, HIDDEN_OPPONENT_POST],
      "accept-game": [
        {
          icon: "map-outline",
          text: [
            "Rather explore? Browse ",
            { text: "live matches", tone: "white" },
            " in the ",
            { text: "Match Making", tone: "blue" },
            " tab at courts across the ladder and accept one that suits you.",
          ],
        },
        HIDDEN_OPPONENT_ACCEPT,
      ],
    },
  },
  preRegistration: {
    intro: true,
    showLadderSize: false,
    showScoringDetails: false,
    follow: {
      title: "Don't miss the launch",
      text: "Follow us to hear first when ladders open near you.",
    },
    cards: {
      matchmaking: [
        WHAT_IS_A_LADDER,
        WHAT_IS_MATCHMAKING,
        {
          icon: "enter-outline",
          text: [
            "Once you ",
            { text: "join the ladder", tone: "white" },
            ", you can enter the ",
            { text: "Match Making arena", tone: "blue" },
            " to post or find matches to progress in the competition.",
          ],
        },
      ],
      "post-game": [POST_A_MATCH, HIDDEN_OPPONENT_POST],
      "accept-game": [
        {
          icon: "map-outline",
          text: [
            "Rather explore? Browse ",
            { text: "live matches", tone: "white" },
            " at courts across the ladder and accept one that suits you.",
          ],
        },
        HIDDEN_OPPONENT_ACCEPT,
      ],
    },
  },
} satisfies Record<string, HowToPlayVariantConfig>;

export type HowToPlayVariant = keyof typeof HOW_TO_PLAY_VARIANTS;
