"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  removePasskey,
  renamePasskey,
  signOutOtherSessions,
} from "@/features/account/actions";
import type { ActionResult, PasskeyRow } from "@/features/account/types";
import { authClient } from "@/lib/auth-client";

const formatDate = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d) : "Never";

export function PasskeyList({
  passkeys,
  canAdd,
  canRemoveLast,
  signedOutPath,
}: {
  passkeys: PasskeyRow[];
  canAdd: boolean;
  canRemoveLast: boolean;
  signedOutPath: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const act = (fn: () => Promise<ActionResult>, success: string) =>
    startTransition(async () => {
      const r = await fn();
      setMessage(r.ok ? success : r.error);
      if (r.ok) setEditing(null);
    });

  async function addPasskey() {
    setMessage(null);
    const { error } = await authClient.passkey.addPasskey();
    if (error) setMessage(error.message ?? "The passkey was not added.");
    else {
      setMessage("Passkey added.");
      router.refresh();
    }
  }

  async function signOut() {
    await authClient.signOut();
    router.replace(signedOutPath);
    router.refresh();
  }

  const isLast = passkeys.length <= 1;

  return (
    <>
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Passkeys</h2>
        {passkeys.length === 0 ? (
          <p className="text-muted-foreground">No passkeys yet.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {passkeys.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
                {editing?.id === p.id ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      act(() => renamePasskey(p.id, editing.name), "Passkey renamed.");
                    }}
                  >
                    <Input
                      aria-label="Passkey name"
                      value={editing.name}
                      onChange={(e) => setEditing({ id: p.id, name: e.target.value })}
                    />
                    <Button type="submit" size="sm" disabled={pending}>
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <div className="flex-1">
                      <p className="font-medium">{p.name || "Unnamed passkey"}</p>
                      <p className="text-sm text-muted-foreground">
                        Created {formatDate(p.createdAt)} · Last used {formatDate(p.lastUsedAt)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing({ id: p.id, name: p.name ?? "" })}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={pending || (isLast && !canRemoveLast)}
                      title={isLast && !canRemoveLast ? "An admin account keeps at least one passkey." : undefined}
                      onClick={() => act(() => removePasskey(p.id), "Passkey removed.")}
                    >
                      Remove
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <div>
          <Button onClick={addPasskey} disabled={!canAdd || pending}>
            Add a passkey
          </Button>
          {!canAdd && (
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in with your passkey to add another passkey.
            </p>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Sessions</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={signOut}>
            Sign out
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => act(signOutOtherSessions, "Signed out of all other sessions.")}
          >
            Sign out other sessions
          </Button>
        </div>
      </section>

      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </>
  );
}
