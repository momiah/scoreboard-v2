export const STORED_USER_RETRY_DELAYS_MS = [1000, 2000, 4000];

type LoadStoredUserDeps<T> = {
  getStoredUserId: () => Promise<string | null>;
  fetchUser: (userId: string) => Promise<T | null>;
  wait?: (ms: number) => Promise<void>;
  retryDelaysMs?: number[];
};

export type StoredUserResult<T> =
  | { status: "signedOut" }
  | { status: "loaded"; user: T }
  | { status: "failed"; userId: string };

const defaultWait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const loadStoredUser = async <T>({
  getStoredUserId,
  fetchUser,
  wait = defaultWait,
  retryDelaysMs = STORED_USER_RETRY_DELAYS_MS,
}: LoadStoredUserDeps<T>): Promise<StoredUserResult<T>> => {
  const userId = await getStoredUserId();
  if (!userId) return { status: "signedOut" };

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    if (attempt > 0) await wait(retryDelaysMs[attempt - 1]);
    try {
      const user = await fetchUser(userId);
      if (user) return { status: "loaded", user };
    } catch (error) {
      console.error("Stored user load failed:", error);
    }
  }

  return { status: "failed", userId };
};
