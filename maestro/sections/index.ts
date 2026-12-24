import core from "./core";
import clubs from "./clubs";
import ladders from "./ladders";
import preRegistration from "./preRegistration";
import signup from "./signup";
import tournaments from "./tournaments";
import leagues from "./leagues";
import notifications from "./notifications";
import ratings from "./ratings";
import type { HarnessSection } from "./types";

export const HARNESS_SECTIONS: HarnessSection[] = [
  core,
  ladders,
  tournaments,
  leagues,
  clubs,
  notifications,
  ratings,
  preRegistration,
  signup,
];
