// No "server-only" and no path aliases here: the Better Auth CLI loads this file.
import {
  createAuth,
  createConsoleMailer,
  createDrizzleThrottleStore,
  createResendMailer,
} from "@laboratoire/auth";
import { drizzle } from "drizzle-orm/node-postgres";
import { after } from "next/server";
import { randomBytes } from "node:crypto";
import { envValue, resolveAuthSecret } from "./auth-env";
import { dbReady, getDb } from "./db/client";
import * as schema from "./db/schema";

const appName = "Marketplace";

// `next build` imports this module with no env. Without DATABASE_URL a mock
// instance stands in (it fails on first query) and the secret is not checked
// (unset, a random per-process value is used, never Better Auth's public
// default). With DATABASE_URL set, a missing or short BETTER_AUTH_SECRET
// throws here, so every page and endpoint that uses auth fails instead of
// running on a public default. Empty variables (`NAME=`) count as unset.
const db = dbReady ? getDb() : drizzle.mock({ schema });

const resendKey = envValue(process.env.RESEND_API_KEY);
const mailer = resendKey
  ? createResendMailer({
      apiKey: resendKey,
      from: envValue(process.env.EMAIL_FROM) ?? `${appName} <onboarding@resend.dev>`,
      appName,
    })
  : createConsoleMailer();

export const auth = createAuth({
  db,
  schema,
  baseURL: envValue(process.env.BETTER_AUTH_URL) ?? "http://localhost:3003",
  secret: resolveAuthSecret(process.env.BETTER_AUTH_SECRET, dbReady, () =>
    randomBytes(32).toString("base64"),
  ),
  rpID: envValue(process.env.AUTH_RP_ID) ?? "localhost",
  rpName: appName,
  mailer,
  throttle: createDrizzleThrottleStore(db, schema.authThrottle),
  defer: after,
});
