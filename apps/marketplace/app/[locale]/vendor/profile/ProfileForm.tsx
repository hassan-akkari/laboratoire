"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  submitForReviewAction,
  updateProfileAction,
} from "@/features/vendors/actions";
import { formKey, type FormState } from "@/lib/form-state";

type Profile = {
  displayName: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  timezone: string;
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  instagramUrl: string | null;
};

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

export function ProfileForm({
  locale,
  profile,
  timezones,
  canEdit,
  canEditSlug,
  canSubmit,
}: {
  locale: string;
  profile: Profile;
  timezones: string[];
  canEdit: boolean;
  canEditSlug: boolean;
  canSubmit: boolean;
}) {
  const [state, action, pending] = useActionState(updateProfileAction, null as FormState);
  const [submitState, submitAction, submitting] = useActionState(
    submitForReviewAction,
    null as FormState,
  );
  const formError = state && !state.ok && !state.field ? state.error : null;
  // After a failed save, show what was typed instead of the saved profile.
  const saved: Record<keyof Profile, string> = {
    displayName: profile.displayName,
    slug: profile.slug,
    tagline: profile.tagline ?? "",
    description: profile.description ?? "",
    timezone: profile.timezone,
    contactEmail: profile.contactEmail ?? "",
    contactPhone: profile.contactPhone ?? "",
    websiteUrl: profile.websiteUrl ?? "",
    instagramUrl: profile.instagramUrl ?? "",
  };
  const v = { ...saved, ...state?.echo };

  return (
    <div className="flex flex-col gap-6">
      <form key={formKey(state)} action={action} className="flex flex-col gap-5">
        <input type="hidden" name="locale" value={locale} />
        <fieldset disabled={!canEdit} className="flex flex-col gap-5">
          <Field name="displayName" label="Business name" state={state}>
            <Input
              id="displayName"
              name="displayName"
              required
              minLength={2}
              maxLength={80}
              defaultValue={v.displayName}
            />
          </Field>
          <Field name="slug" label="Address" state={state}>
            <Input
              id="slug"
              name="slug"
              required
              defaultValue={v.slug}
              readOnly={!canEditSlug}
            />
          </Field>
          <Field name="tagline" label="Tagline" state={state}>
            <Input id="tagline" name="tagline" maxLength={140} defaultValue={v.tagline} />
          </Field>
          <Field name="description" label="Description" state={state}>
            <Textarea
              id="description"
              name="description"
              rows={5}
              maxLength={2000}
              defaultValue={v.description}
            />
          </Field>
          <Field name="timezone" label="Time zone" state={state}>
            <Input id="timezone" name="timezone" required list="timezones" defaultValue={v.timezone} />
            <datalist id="timezones">
              {timezones.map((tz) => (
                <option key={tz} value={tz} />
              ))}
            </datalist>
          </Field>
          <Field name="contactEmail" label="Contact email" state={state}>
            <Input id="contactEmail" name="contactEmail" type="email" defaultValue={v.contactEmail} />
          </Field>
          <Field name="contactPhone" label="Contact phone" state={state}>
            <Input id="contactPhone" name="contactPhone" maxLength={40} defaultValue={v.contactPhone} />
          </Field>
          <Field name="websiteUrl" label="Website" state={state}>
            <Input id="websiteUrl" name="websiteUrl" type="url" defaultValue={v.websiteUrl} />
          </Field>
          <Field name="instagramUrl" label="Instagram" state={state}>
            <Input id="instagramUrl" name="instagramUrl" type="url" defaultValue={v.instagramUrl} />
          </Field>
        </fieldset>
        {formError ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        {state?.ok ? <p role="status" className="text-sm">Saved.</p> : null}
        {canEdit ? (
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Saving..." : "Save profile"}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            The profile cannot be edited in the current status.
          </p>
        )}
      </form>

      {canSubmit ? (
        <form action={submitAction} className="flex flex-col gap-2 border-t pt-6">
          <input type="hidden" name="locale" value={locale} />
          <p className="text-sm text-muted-foreground">
            Save your changes first. Submitting sends the profile to our team for review.
          </p>
          {submitState && !submitState.ok ? (
            <p role="alert" className="text-sm text-destructive">
              {submitState.error}
            </p>
          ) : null}
          <Button type="submit" disabled={submitting} className="self-start">
            {submitting ? "Submitting..." : "Submit for review"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
