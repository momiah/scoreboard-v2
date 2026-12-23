import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import {
  COURT_CHAMPS_SITE_URL,
  formatLadderPrizePool,
  getLadderRegistrationBlock,
  getLadderTitle,
  isCashLadder,
} from "courtchamps-shared/helpers";
import { LADDER_PRE_REGISTRATIONS_COLLECTION } from "courtchamps-shared/types";
import {
  LADDER_CARD_VERSION,
  renderLadderCard,
} from "./ladderCard";

const ladderDetails = (data: admin.firestore.DocumentData) => ({
  entryFee: Number(data.entryFee ?? 0),
  currencyType: String(data.currencyType ?? "GBP"),
  maxPlayers: Number(data.maxPlayers ?? 0),
});

interface LadderPreviewSource {
  collectionName: string;
  missingDescription: string;
  callToAction: (data: admin.firestore.DocumentData, cash: boolean) => string;
  descriptionSuffix: (
    data: admin.firestore.DocumentData,
    cash: boolean,
  ) => string;
}

const isLadderJoinable = (data: admin.firestore.DocumentData) =>
  getLadderRegistrationBlock(data, Date.now()) === null;

const LADDER_PREVIEW_SOURCES: Record<string, LadderPreviewSource> = {
  "ladder-pre-registration": {
    collectionName: LADDER_PRE_REGISTRATIONS_COLLECTION,
    missingDescription: "Pre-register for Court Champs Ladders 🏸",
    callToAction: (_, cash) =>
      cash ? "Free to pre-register" : "Free to enter",
    descriptionSuffix: (_, cash) =>
      cash ? "Free to pre-register." : "Free to enter.",
  },
  ladder: {
    collectionName: "ladders",
    missingDescription: "Join a ladder on Court Champs 🏸",
    callToAction: (data, cash) => {
      if (!isLadderJoinable(data)) return "See the ladder";
      return cash ? "Join now" : "Free to enter";
    },
    descriptionSuffix: (data, cash) => {
      if (!isLadderJoinable(data)) return "See it on Court Champs.";
      return cash ? "Registration is open." : "Free to enter.";
    },
  },
};

const ladderPreviewSource = (
  type: string | undefined,
): LadderPreviewSource | undefined =>
  type !== undefined &&
  Object.prototype.hasOwnProperty.call(LADDER_PREVIEW_SOURCES, type)
    ? LADDER_PREVIEW_SOURCES[type]
    : undefined;

const DEFAULT_IMAGE =
  "https://firebasestorage.googleapis.com/v0/b/scoreboard-app-29148.firebasestorage.app/o/court-champ-logo-icon.png?alt=media&token=226598e8-39ad-441b-a139-b7c56fcfdf6f";

const SITE_URL = COURT_CHAMPS_SITE_URL;

// Competition IDs are built from user-entered names (see generateLeagueId), so
// they can hold any character Firestore allows in a document ID. Reject only
// what Firestore itself would reject; escaping below keeps the HTML safe.
const isValidDocId = (id: unknown): id is string =>
  typeof id === "string" &&
  id.length > 0 &&
  id.length <= 1500 &&
  !id.includes("/") &&
  id !== "." &&
  id !== "..";

// Matches React Router on the website: a name like "100% Club" isn't valid
// percent-encoding, so fall back to the raw segment rather than rejecting it.
const decodeSegment = (segment: string | undefined): string | undefined => {
  if (segment === undefined) return undefined;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const safeImage = (value: unknown): string =>
  typeof value === "string" && /^https?:\/\//.test(value)
    ? value
    : DEFAULT_IMAGE;

const asText = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.trim() ? value : fallback;

const renderPreview = ({
  title,
  description,
  image,
  url,
  type,
}: {
  title: string;
  description: string;
  image: string;
  url: string;
  type: string;
}): string => {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const i = escapeHtml(image);
  const u = escapeHtml(url);
  return `<!DOCTYPE html>
<html>
  <head>
    <meta property="og:title" content="${t}" />
    <meta property="og:description" content="${d}" />
    <meta property="og:image" content="${i}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:url" content="${u}" />
    <meta property="og:type" content="${type}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${t}" />
    <meta name="twitter:description" content="${d}" />
    <meta name="twitter:image" content="${i}" />
    <meta http-equiv="refresh" content="0;url=${u}" />
  </head>
  <body style="background-color:rgb(3, 16, 31);margin:0;"></body>
</html>`;
};

const PREVIEW_SOURCES: Record<
  string,
  {
    collectionName: string;
    fieldPrefix: string;
    fallbackTitle: string;
    fallbackDescription: string;
  }
> = {
  league: {
    collectionName: "leagues",
    fieldPrefix: "league",
    fallbackTitle: "Court Champs Competition",
    fallbackDescription: "Join this competition on Court Champs 🏸",
  },
  tournament: {
    collectionName: "tournaments",
    fieldPrefix: "tournament",
    fallbackTitle: "Court Champs Competition",
    fallbackDescription: "Join this competition on Court Champs 🏸",
  },
  club: {
    collectionName: "clubs",
    fieldPrefix: "club",
    fallbackTitle: "Court Champs Club",
    fallbackDescription: "Join this club on Court Champs 🏸",
  },
};

export const ogPreview = functions.https.onRequest(async (req, res) => {
  const parts = req.path.split("/").filter(Boolean);

  // ── Video preview ─────────────────────────────────────────────────────────
  if (parts[0] === "og" && parts[1] === "videos") {
    const docId = req.query.v;

    if (!isValidDocId(docId)) {
      res.redirect(SITE_URL);
      return;
    }

    const url = `${SITE_URL}/videos?v=${encodeURIComponent(docId)}`;

    try {
      const videoDoc = await admin
        .firestore()
        .collection("gameVideos")
        .doc(docId)
        .get();
      const data = videoDoc.data();

      const team1 = data?.teams?.team1;
      const team2 = data?.teams?.team2;

      const formatTeam = (
        team: Record<
          string,
          { firstName: string; lastName: string } | undefined
        >,
      ) => {
        const players = [team?.player1, team?.player2]
          .filter(Boolean)
          .map((p) => `${p!.firstName} ${p!.lastName[0]}`)
          .join(" · ");
        return players;
      };

      res.set("Cache-Control", "public, max-age=300, s-maxage=600");
      res.send(
        renderPreview({
          title: `${formatTeam(team1)} vs ${formatTeam(team2)} · ${asText(data?.competitionName, "Court Champs")}`,
          description: "Watch this game on Court Champs 🏸",
          image: safeImage(data?.thumbnailUrl),
          url,
          type: "video.other",
        }),
      );
    } catch (error) {
      console.error("[ogPreview] Video error:", error);
      res.redirect(url);
    }
    return;
  }

  // ── Ladder and pre-registration preview image ─────────────────────────────
  const imageSource =
    parts[1] === "og-image" ? ladderPreviewSource(parts[2]) : undefined;
  if (imageSource) {
    const docId = decodeSegment(parts[3]?.replace(/\.png$/, ""));
    if (!isValidDocId(docId)) {
      res.redirect(DEFAULT_IMAGE);
      return;
    }
    try {
      const doc = await admin
        .firestore()
        .collection(imageSource.collectionName)
        .doc(docId)
        .get();
      const data = doc.data();
      if (!data) {
        res.redirect(DEFAULT_IMAGE);
        return;
      }
      const details = ladderDetails(data);
      const cash = isCashLadder(details);
      res.set("Content-Type", "image/png");
      res.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
      res.send(
        renderLadderCard({
          title:
            getLadderTitle(data) || asText(data.name, "Court Champs Ladder"),
          prizePool: formatLadderPrizePool(details),
          cash,
          callToAction: imageSource.callToAction(data, cash),
        }),
      );
    } catch (error) {
      console.error("[ogPreview] Ladder image error:", error);
      res.redirect(DEFAULT_IMAGE);
    }
    return;
  }

  // ── Ladder and pre-registration preview ───────────────────────────────────
  const ladderSource = ladderPreviewSource(parts[1]);
  if (ladderSource) {
    const docId = decodeSegment(parts[2]);
    if (!isValidDocId(docId)) {
      res.redirect(SITE_URL);
      return;
    }
    const encodedId = encodeURIComponent(docId);
    const url = `${SITE_URL}/join/${parts[1]}/${encodedId}`;
    try {
      const doc = await admin
        .firestore()
        .collection(ladderSource.collectionName)
        .doc(docId)
        .get();
      const data = doc.data();
      const details = ladderDetails(data ?? {});

      res.set("Cache-Control", "public, max-age=300, s-maxage=600");
      res.send(
        renderPreview({
          title: `${asText(data?.name, "Court Champs")} · Court Champs Ladder`,
          description: data
            ? `Prize pool up to ${formatLadderPrizePool(details)}. ${ladderSource.descriptionSuffix(data, isCashLadder(details))}`
            : ladderSource.missingDescription,
          image: data
            ? `${SITE_URL}/preview/og-image/${parts[1]}/${encodedId}.png?v=${LADDER_CARD_VERSION}`
            : DEFAULT_IMAGE,
          url,
          type: "website",
        }),
      );
    } catch (error) {
      console.error("[ogPreview] Ladder error:", error);
      res.redirect(url);
    }
    return;
  }

  // ── Competition preview ───────────────────────────────────────────────────
  const type = decodeSegment(parts[1]);
  const id = decodeSegment(parts[2]);

  if (!type || !isValidDocId(id)) {
    res.redirect(SITE_URL);
    return;
  }

  const { collectionName, fieldPrefix, fallbackTitle, fallbackDescription } =
    Object.prototype.hasOwnProperty.call(PREVIEW_SOURCES, type)
      ? PREVIEW_SOURCES[type]
      : PREVIEW_SOURCES.tournament;
  const nameField = `${fieldPrefix}Name`;
  const imageField = `${fieldPrefix}Image`;
  const descField = `${fieldPrefix}Description`;
  const url = `${SITE_URL}/join/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;

  try {
    const doc = await admin
      .firestore()
      .collection(collectionName)
      .doc(id)
      .get();
    const data = doc.data();

    res.set("Cache-Control", "public, max-age=300, s-maxage=600");
    res.send(
      renderPreview({
        title: asText(data?.[nameField], fallbackTitle),
        description: asText(data?.[descField], fallbackDescription),
        image: safeImage(data?.[imageField]),
        url,
        type: "website",
      }),
    );
  } catch (error) {
    console.error("ogPreview error:", error);
    res.redirect(url);
  }
});
