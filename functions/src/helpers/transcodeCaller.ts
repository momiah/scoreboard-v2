const PROJECT_ID = "scoreboard-app-29148";
const REGION = "us-central1";

export const TRANSCODE_FUNCTION_URL = `https://${REGION}-${PROJECT_ID}.cloudfunctions.net/transcodeVideo`;

let runtimeServiceAccount: Promise<string | undefined> | undefined;

const ownServiceAccount = (): Promise<string | undefined> => {
  runtimeServiceAccount ??= import("google-auth-library")
    .then(({ GoogleAuth }) => new GoogleAuth().getCredentials())
    .then((credentials) => credentials.client_email)
    .catch((error) => {
      runtimeServiceAccount = undefined;
      throw error;
    });
  return runtimeServiceAccount;
};

/**
 * transcodeVideo is triggered only by updateGameVideoUrl, which signs the
 * request with a Google ID token for this project's runtime service account
 * (both functions run as it). Anyone else is refused.
 */
export const isTrustedTranscodeCaller = async (
  authorization: string | undefined,
): Promise<boolean> => {
  const idToken = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  if (!idToken) return false;
  try {
    const { OAuth2Client } = await import("google-auth-library");
    const ticket = await new OAuth2Client().verifyIdToken({
      idToken,
      audience: TRANSCODE_FUNCTION_URL,
    });
    const payload = ticket.getPayload();
    const expected = await ownServiceAccount();
    return Boolean(
      expected && payload?.email_verified && payload.email === expected,
    );
  } catch (error) {
    console.warn("[transcodeVideo] Caller token rejected:", error);
    return false;
  }
};
