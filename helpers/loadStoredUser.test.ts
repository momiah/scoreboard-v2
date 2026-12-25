import { loadStoredUser } from "./loadStoredUser";

const noWait = () => Promise.resolve();

describe("loadStoredUser", () => {
  it("reports signed out when no user id is stored", async () => {
    const fetchUser = jest.fn();
    const result = await loadStoredUser({
      getStoredUserId: async () => null,
      fetchUser,
      wait: noWait,
    });
    expect(result).toEqual({ status: "signedOut" });
    expect(fetchUser).not.toHaveBeenCalled();
  });

  it("loads the stored user on the first try", async () => {
    const result = await loadStoredUser({
      getStoredUserId: async () => "u1",
      fetchUser: async () => ({ userId: "u1" }),
      wait: noWait,
    });
    expect(result).toEqual({ status: "loaded", user: { userId: "u1" } });
  });

  it("retries after a failed read and then loads the user", async () => {
    const fetchUser = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ userId: "u1" });
    const wait = jest.fn(noWait);
    const result = await loadStoredUser({
      getStoredUserId: async () => "u1",
      fetchUser,
      wait,
      retryDelaysMs: [10, 20, 40],
    });
    expect(result).toEqual({ status: "loaded", user: { userId: "u1" } });
    expect(fetchUser).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls).toEqual([[10], [20]]);
  });

  it("reports failure, not signed out, when every read fails", async () => {
    const fetchUser = jest.fn().mockResolvedValue(null);
    const result = await loadStoredUser({
      getStoredUserId: async () => "u1",
      fetchUser,
      wait: noWait,
      retryDelaysMs: [1, 1],
    });
    expect(result).toEqual({ status: "failed", userId: "u1" });
    expect(fetchUser).toHaveBeenCalledTimes(3);
  });
});
