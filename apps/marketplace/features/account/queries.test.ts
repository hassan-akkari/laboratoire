import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { passkey } from "@/lib/db/schema";
import { makeUser } from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { countPasskeys, listPasskeys } from "./queries";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(async () => {
  await close();
});

async function addPasskey(userId: string, name: string, createdAt: Date) {
  await db.insert(passkey).values({
    userId,
    name,
    publicKey: `pk-${name}`,
    credentialID: `cred-${userId}-${name}`,
    counter: 0,
    deviceType: "singleDevice",
    backedUp: false,
    createdAt,
  });
}

describe("account queries", () => {
  it("counts only the given user's passkeys", async () => {
    const anna = await makeUser(db);
    const ben = await makeUser(db);
    await addPasskey(anna.id, "laptop", new Date("2027-01-01"));
    await addPasskey(anna.id, "phone", new Date("2027-01-02"));
    await addPasskey(ben.id, "key", new Date("2027-01-03"));
    expect(await countPasskeys(db, anna.id)).toBe(2);
    expect(await countPasskeys(db, ben.id)).toBe(1);
    expect(await countPasskeys(db, (await makeUser(db)).id)).toBe(0);
  });

  it("lists the user's passkeys, oldest first, without key material", async () => {
    const u = await makeUser(db);
    await addPasskey(u.id, "phone", new Date("2027-02-02"));
    await addPasskey(u.id, "laptop", new Date("2027-02-01"));
    const rows = await listPasskeys(db, u.id);
    expect(rows.map((r) => r.name)).toEqual(["laptop", "phone"]);
    expect(Object.keys(rows[0]).sort()).toEqual(["createdAt", "id", "lastUsedAt", "name"]);
  });
});
