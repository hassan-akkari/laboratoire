-- Custom migration: CHECK constraints on the CLI-generated auth tables (spec §5.3).
-- Kept out of lib/db/auth-schema.ts so that file stays exactly as the Better Auth CLI writes it.
ALTER TABLE "user" ADD CONSTRAINT "user_role_check" CHECK ("role" IN ('user', 'admin'));--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_auth_method_check" CHECK ("auth_method" IN ('email_otp', 'passkey'));
