const docs: Record<string, Record<string, unknown>> = {};

jest.mock("firebase-admin", () => ({
  firestore: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => ({ data: () => docs[`${name}/${id}`] }),
      }),
    }),
  }),
}));

import { ogPreview } from "./ogPreview";

const DAY_MS = 24 * 60 * 60 * 1000;

const get = async (path: string) => {
  const res = {
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    redirectedTo: undefined as string | undefined,
    set(name: string, value: string) {
      this.headers[name] = value;
    },
    send(body: unknown) {
      this.body = body;
    },
    redirect(url: string) {
      this.redirectedTo = url;
    },
    on() {
      return this;
    },
  };
  await (ogPreview as unknown as (req: unknown, res: unknown) => unknown)(
    { path, query: {}, headers: {}, method: "GET" },
    res,
  );
  return res;
};

const freeLadder = {
  name: "Copenhagen Men's Singles",
  ladderType: "Singles",
  genderType: "Mens",
  status: "registrationOpen",
  registrationOpensAt: new Date(Date.now() - DAY_MS),
  registrationClosesAt: new Date(Date.now() + 30 * DAY_MS),
  entryFee: 0,
  startAtEntrants: 512,
  currencyType: "GBP",
  maxPlayers: 1024,
  participantCount: 100,
};

beforeEach(() => {
  Object.keys(docs).forEach((key) => delete docs[key]);
  docs["ladders/free"] = freeLadder;
  docs["ladders/paid"] = { ...freeLadder, entryFee: 10 };
  docs["ladders/closed"] = { ...freeLadder, status: "playoffs" };
  docs["ladderPreRegistrations/pre"] = { ...freeLadder, entryFee: 10 };
});

describe("ogPreview ladder links", () => {
  it.each([
    ["free", "Free to enter."],
    ["paid", "Registration is open."],
    ["closed", "See it on Court Champs."],
  ])("previews a %s ladder and opens its page", async (id, suffix) => {
    const { body } = await get(`/preview/ladder/${id}`);
    const html = String(body);
    expect(html).toContain("Copenhagen Men&#39;s Singles · Court Champs Ladder");
    expect(html).toMatch(/content="Prize pool up to [^"]+"/);
    expect(html).toContain(suffix);
    expect(html).toContain(`url=https://courtchamps.com/join/ladder/${id}"`);
    expect(html).toContain(
      `https://courtchamps.com/preview/og-image/ladder/${id}.png`,
    );
  });

  it.each(["free", "paid", "closed"])(
    "draws the %s ladder's card",
    async (id) => {
      const { headers, body } = await get(`/preview/og-image/ladder/${id}.png`);
      expect(headers["Content-Type"]).toBe("image/png");
      expect((body as Buffer).subarray(1, 4).toString()).toBe("PNG");
    },
  );

  it("still opens the join page when the ladder doesn't exist", async () => {
    const { body } = await get("/preview/ladder/missing");
    expect(String(body)).toContain("https://courtchamps.com/join/ladder/missing");
    const image = await get("/preview/og-image/ladder/missing.png");
    expect(image.redirectedTo).toContain("court-champ-logo-icon.png");
  });

  it("keeps the pre-registration preview", async () => {
    const { body } = await get("/preview/ladder-pre-registration/pre");
    expect(String(body)).toContain("Free to pre-register.");
    expect(String(body)).toContain(
      "url=https://courtchamps.com/join/ladder-pre-registration/pre",
    );
  });
});
