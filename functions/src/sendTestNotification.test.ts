jest.mock("firebase-functions", () => {
  class HttpsError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return { https: { onCall: (handler: unknown) => handler, HttpsError } };
});

const docs: Record<string, Record<string, unknown> | undefined> = {};
jest.mock("firebase-admin", () => ({
  firestore: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => ({
          exists: Boolean(docs[`${name}/${id}`]),
          data: () => docs[`${name}/${id}`],
        }),
      }),
    }),
  }),
}));

const mockSendNotification = jest.fn();
jest.mock("./helpers/sendNotification", () => ({
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
}));

import { sendTestNotification } from "./sendTestNotification";

const call = sendTestNotification as unknown as (
  request: unknown,
) => Promise<unknown>;

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(docs)) delete docs[key];
  docs["users/admin-1"] = { username: "ProAdmin", pushTokens: ["t1", "t2"] };
});

it("refuses anyone who isn't staff", async () => {
  docs["userRoles/admin-1"] = undefined;
  await expect(
    call({ auth: { uid: "admin-1" }, data: { key: "video.commented" } }),
  ).rejects.toMatchObject({ code: "permission-denied" });
  expect(mockSendNotification).not.toHaveBeenCalled();
});

it("refuses an unknown notification", async () => {
  docs["userRoles/admin-1"] = { role: "admin" };
  await expect(
    call({ auth: { uid: "admin-1" }, data: { key: "nope" } }),
  ).rejects.toMatchObject({ code: "invalid-argument" });
});

it("sends the draft wording with example values to the caller", async () => {
  docs["userRoles/admin-1"] = { role: "owner" };
  await expect(
    call({
      auth: { uid: "admin-1" },
      data: {
        key: "video.commented",
        override: { title: "Test", message: "{name} left a comment" },
      },
    }),
  ).resolves.toEqual({
    recipientId: "admin-1",
    username: "ProAdmin",
    devices: 2,
  });
  expect(mockSendNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      recipientId: "admin-1",
      title: "Test",
      message: "Sam Taylor left a comment",
    }),
  );
});
