import { canHandleHighQualityImages } from "../utils/canRenderHighQualityImages";

// const gameMedals = {
//   //Old halo 3 medals
//   // win_streak_3: require("./WinStreak_3.png"),
//   // win_streak_5: require("./WinStreak_5.png"),
//   // win_streak_7: require("./WinStreak_7.png"),
//   // demon_win: require("./Demon_Win.png"),
// };

export const cpBoosters = require("./booster_medals.png");

const highQualityMedals = {
  win_streak_3: require("./winStreak3.png"),
  win_streak_5: require("./winStreak5.png"),
  win_streak_7: require("./winStreak7.png"),
  demon_win: require("./assassin.png"),
  long_distance: require("./longDistance.png"),
  bounty: require("./bounty.png"),
};

const lowQualityMedals = {
  win_streak_3: require("./ranking/micro-rank-icons/micro-winStreak3.png"),
  win_streak_5: require("./ranking/micro-rank-icons/micro-winStreak5.png"),
  win_streak_7: require("./ranking/micro-rank-icons/micro-winStreak7.png"),
  demon_win: require("./ranking/micro-rank-icons/micro-assassin.png"),
  long_distance: require("./ranking/micro-rank-icons/micro-longDistance.png"),
  bounty: require("./ranking/micro-rank-icons/micro-bounty.png"),
};

const gameMedals = canHandleHighQualityImages()
  ? highQualityMedals
  : lowQualityMedals;

/** Medal artwork sized for small icons, whatever the device. */
export { lowQualityMedals as medalIcons };

export default gameMedals;
