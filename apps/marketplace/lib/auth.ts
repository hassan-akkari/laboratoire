// No "server-only" and no path aliases here: the Better Auth CLI loads this file.
import {
  createAuth,
  createConsoleMailer,
  createDrizzleThrottleStore,
  createResendMailer,
} from "@laboratoire/auth";
import { drizzle } from "drizzle-orm/node-postgres";
import { after } from "next/server";
import { dbReady, getDb } from "./db/client";
import * as schema from "./db/schema";

const appName = "Marketplace";

// `next build` imports this module with no env. Without DATABASE_URL a mock
// instance stands in (it fails on first query); the app shows its setup state.
const db = dbReady ? getDb() : drizzle.mock({ schema });

const mailer = process.env.RESEND_API_KEY
  ? createResendMailer({
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.EMAIL_FROM ?? `${appName} <onboarding@resend.dev>`,
      appName,
    })
  : createConsoleMailer();

export const auth = createAuth({
  db,
  schema,
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3003",
  secret: process.env.BETTER_AUTH_SECRET ?? "",
  rpID: process.env.AUTH_RP_ID ?? "localhost",
  rpName: appName,
  mailer,
  throttle: createDrizzleThrottleStore(db, schema.authThrottle),
  defer: after,
});
