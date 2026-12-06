"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

type Step = "start" | "code" | "offer-passkey";

const CODE_SENT =
  "If that address can receive email, a sign-in code is on its way. It expires in 5 minutes.";

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const done = () => {
    router.replace(next);
    router.refresh();
  };

  // Conditional UI: lets the browser offer saved passkeys in the email field's autofill.
  useEffect(() => {
    let cancelled = false;
    const pkc = typeof window === "undefined" ? undefined : window.PublicKeyCredential;
    void pkc?.isConditionalMediationAvailable?.().then(async (available) => {
      if (!available || cancelled) return;
      const { error } = await authClient.signIn.passkey({ autoFill: true });
      if (!error && !cancelled) done();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  async function signInWithPasskey() {
    setError(null);
    setBusy(true);
    const { error } = await authClient.signIn.passkey();
    setBusy(false);
    if (error) setError("Passkey sign-in did not complete. Try again or use an email code.");
    else done();
  }

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    setBusy(false);
    // The same message whether or not the address has an account.
    if (error?.status === 429) setError("Too many requests. Wait a minute and try again.");
    else if (error && error.status !== 400) setError("Something went wrong. Try again.");
    else if (error) setError("Enter a valid email address.");
    else setStep("code");
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await authClient.signIn.emailOtp({ email, otp: code.trim() });
    if (error) {
      setBusy(false);
      setError(
        error.status === 429
          ? "Too many attempts. Request a new code later."
          : "That code is not valid or has expired.",
      );
      return;
    }
    const { data: passkeys } = await authClient.passkey.listUserPasskeys();
    setBusy(false);
    if (passkeys && passkeys.length === 0) setStep("offer-passkey");
    else done();
  }

  async function addPasskey() {
    setError(null);
    setBusy(true);
    const { error } = await authClient.passkey.addPasskey();
    setBusy(false);
    if (error) setError("The passkey was not added. You can add one later from your account.");
    else done();
  }

  if (step === "offer-passkey") {
    return (
      <section className="flex flex-col gap-4">
        <p>You are signed in. Next time, sign in with one tap: add a passkey to this device.</p>
        <Button onClick={addPasskey} disabled={busy}>
          Add a passkey
        </Button>
        <Button variant="ghost" onClick={done} disabled={busy}>
          Skip for now
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={verifyCode} className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{CODE_SENT}</p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="code">Sign-in code</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={8}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy}>
          Sign in
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setCode("");
            setStep("start");
          }}
        >
          Use a different email
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <Button onClick={signInWithPasskey} disabled={busy}>
        Sign in with passkey
      </Button>
      <form onSubmit={sendCode} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username webauthn"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy}>
          Email me a code
        </Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
