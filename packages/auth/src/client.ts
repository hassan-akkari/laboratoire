import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";

/** Browser client with the plugins matching `createAuth`. Same-origin by default. */
export function createAppAuthClient() {
  return createAuthClient({ plugins: [emailOTPClient(), passkeyClient()] });
}
