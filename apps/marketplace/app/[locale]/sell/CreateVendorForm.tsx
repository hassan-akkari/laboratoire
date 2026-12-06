"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createVendorAction } from "@/features/vendors/actions";
import type { FormState } from "@/features/vendors/types";
import { slugify } from "@/lib/slug";

function Field({
  name,
  label,
  state,
  children,
}: {
  name: string;
  label: string;
  state: FormState;
  children: ReactNode;
}) {
  const error = state && !state.ok && state.field === name ? state.error : null;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CreateVendorForm({
  locale,
  timezones,
}: {
  locale: string;
  timezones: string[];
}) {
  const [state, action, pending] = useActionState(createVendorAction, null as FormState);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [onSite, setOnSite] = useState(false);
  const tzRef = useRef<HTMLInputElement>(null);

  // Suggest the visitor's own time zone; it stays editable.
  useEffect(() => {
    if (tzRef.current && !tzRef.current.value) {
      tzRef.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
  }, []);

  const formError = state && !state.ok && !state.field ? state.error : null;

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <Field name="displayName" label="Business name" state={state}>
        <Input
          id="displayName"
          name="displayName"
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugEdited) setSlug(slugify(e.target.value));
          }}
        />
      </Field>
      <Field name="slug" label="Address" state={state}>
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          onChange={(e) => {
            setSlugEdited(true);
            setSlug(e.target.value);
          }}
        />
      </Field>
      <Field name="description" label="Description" state={state}>
        <Textarea id="description" name="description" maxLength={2000} rows={4} />
      </Field>
      <Field name="timezone" label="Time zone" state={state}>
        <Input id="timezone" name="timezone" required list="timezones" ref={tzRef} />
        <datalist id="timezones">
          {timezones.map((tz) => (
            <option key={tz} value={tz} />
          ))}
        </datalist>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="worksOnSite"
          checked={onSite}
          onChange={(e) => setOnSite(e.target.checked)}
        />
        I work on site at the customer&apos;s location
      </label>
      {onSite ? (
        <fieldset className="flex flex-col gap-4 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Where you work</legend>
          {state && !state.ok && state.field === "area" ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          <Field name="areaCountry" label="Country (two letters, e.g. CH)" state={state}>
            <Input id="areaCountry" name="areaCountry" maxLength={2} required />
          </Field>
          <Field name="areaCity" label="City" state={state}>
            <Input id="areaCity" name="areaCity" maxLength={80} required />
          </Field>
          <Field name="areaPostalCode" label="Postal code (optional)" state={state}>
            <Input id="areaPostalCode" name="areaPostalCode" maxLength={20} />
          </Field>
          <Field name="areaRadiusKm" label="Radius in km (optional)" state={state}>
            <Input id="areaRadiusKm" name="areaRadiusKm" type="number" min={1} max={200} />
          </Field>
        </fieldset>
      ) : null}
      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Creating..." : "Create vendor account"}
      </Button>
    </form>
  );
}
