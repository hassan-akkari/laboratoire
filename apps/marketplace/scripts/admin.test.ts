import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { auditEvents, user } from "@/lib/db/schema";
import { makePasskey, makeUser } from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { grantAdmin, revokeAdmin } from "./admin";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

const roleOf = async (id: string) =>
  (await db.select().from(user).where(eq(user.id, id)))[0].role;
const auditFor = (entityId: string) =>
  db.select().from(auditEvents).where(eq(auditEvents.entityId, entityId));
const userCount = async () => (await db.select().from(user)).length;

describe("grantAdmin", () => {
  it("refuses an email with no user and creates no row", async () => {
    const before = await userCount();
    const res = await grantAdmin(db, "nobody@example.com");
    expect(res.ok).toBe(false);
    expect(await userCount()).toBe(before);
    expect((await db.select().from(auditEvents)).length).toBe(0);
  });

  it("refuses a user with zero passkeys", async () => {
    const u = await makeUser(db);
    const res = await grantAdmin(db, u.email);
    expect(res.ok).toBe(false);
    expect(await roleOf(u.id)).toBe("user");
    expect(await auditFor(u.id)).toHaveLength(0);
  });

  it("promotes a user with a passkey and writes admin.granted", async () => {
    const u = await makeUser(db);
    await makePasskey(db, { userId: u.id });
    const res = await grantAdmin(db, u.email);
    expect(res.ok).toBe(true);
    expect(await roleOf(u.id)).toBe("admin");
    const audit = await auditFor(u.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "admin.granted",
      entityType: "user",
      actorId: u.id,
      actorEmail: u.email,
      metadata: { via: "cli" },
    });
  });

  it("treats ' Admin@Example.com ' and 'admin@example.com' as the same user", async () => {
    const u = await makeUser(db, { email: "admin@example.com" });
    await makePasskey(db, { userId: u.id });
    const res = await grantAdmin(db, " Admin@Example.com ");
    expect(res.ok).toBe(true);
    expect(await roleOf(u.id)).toBe("admin");
  });

  it("refuses an existing admin and writes no second audit row", async () => {
    const u = await makeUser(db);
    await makePasskey(db, { userId: u.id });
    expect((await grantAdmin(db, u.email)).ok).toBe(true);
    expect((await grantAdmin(db, u.email)).ok).toBe(false);
    expect(await auditFor(u.id)).toHaveLength(1);
  });
});

describe("revokeAdmin", () => {
  it("demotes an admin and writes admin.revoked", async () => {
    const u = await makeUser(db, { role: "admin" });
    const res = await revokeAdmin(db, u.email.toUpperCase());
    expect(res.ok).toBe(true);
    expect(await roleOf(u.id)).toBe("user");
    const audit = await auditFor(u.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "admin.revoked", metadata: { via: "cli" } });
  });

  it("refuses a non-admin and an unknown email, writing no audit row", async () => {
    const u = await makeUser(db);
    expect((await revokeAdmin(db, u.email)).ok).toBe(false);
    expect((await revokeAdmin(db, "ghost@example.com")).ok).toBe(false);
    expect(await auditFor(u.id)).toHaveLength(0);
  });
});
