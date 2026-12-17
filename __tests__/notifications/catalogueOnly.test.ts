import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "../..");
const SOURCE_DIRS = [
  "components",
  "context",
  "helpers",
  "hooks",
  "navigation",
  "screens",
  "services",
  "utils",
  "functions/src",
];
const SOURCE_FILE = /\.(js|jsx|ts|tsx)$/;
const TEST_FILE = /\.test\.(js|jsx|ts|tsx)$/;

// The admin broadcast is free text typed in the admin panel each time.
const ALLOWED = new Set([
  "helpers/notifications/buildNotification.ts",
  "functions/src/helpers/buildNotification.ts",
  "functions/src/helpers/sendNotification.ts",
  "functions/src/broadcastNotification.ts",
  "components/BroadcastNotificationButton.tsx",
]);

const HAND_BUILT = [
  { pattern: /\.\.\.notificationSchema\b/, why: "spreads notificationSchema" },
  {
    pattern: /sendNotification\(\s*\{/,
    why: "passes a literal to sendNotification",
  },
  {
    pattern: /sendPushNotification\(\s*\{/,
    why: "passes a literal to sendPushNotification",
  },
];

const listFiles = (dir: string): string[] =>
  fs
    .readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .flatMap((entry) => {
      const relative = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "node_modules" || entry.name === "lib"
          ? []
          : listFiles(relative);
      }
      return SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)
        ? [relative]
        : [];
    });

describe("notifications come from the shared catalogue", () => {
  const files = SOURCE_DIRS.filter((dir) => fs.existsSync(path.join(ROOT, dir)))
    .flatMap(listFiles)
    .filter((file) => !ALLOWED.has(file));

  it("finds source files to check", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("builds every notification with buildNotification and a catalogue key", () => {
    const offenders = files.flatMap((file) => {
      const source = fs.readFileSync(path.join(ROOT, file), "utf8");
      return HAND_BUILT.filter(({ pattern }) => pattern.test(source)).map(
        ({ why }) => `${file} ${why}`,
      );
    });
    expect(offenders).toEqual([]);
  });
});
