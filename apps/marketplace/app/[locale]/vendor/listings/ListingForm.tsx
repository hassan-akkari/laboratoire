"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createListingAction, updateListingAction } from "@/features/listings/actions";
import { formKey, type ListingFormState as FormState } from "@/features/listings/formState";

export type ListingFormValues = {
  title: string;
  slug: string;
  summary: string;
  description: string;
  categoryId: string;
  priceModel: string;
  priceFrom: string;
  priceTo: string;
  currency: string;
  delivery: string;
  durationMin: string;
};

export const EMPTY_LISTING: ListingFormValues = {
  title: "",
  slug: "",
  summary: "",
  description: "",
  categoryId: "",
  priceModel: "fixed",
  priceFrom: "",
  priceTo: "",
  currency: "EUR",
  delivery: "onsite",
  durationMin: "",
};

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs disabled:opacity-50";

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

export function ListingForm({
  locale,
  listingId,
  values,
  categories,
  canEdit,
}: {
  locale: string;
  /** Present when editing; absent when creating. */
  listingId?: string;
  values: ListingFormValues;
  categories: { id: string; label: string }[];
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(
    listingId ? updateListingAction : createListingAction,
    null as FormState,
  );
  const formError = state && !state.ok && !state.field ? state.error : null;
  // After a failed submit, show what was typed instead of the saved values.
  const v: ListingFormValues = { ...values, ...state?.echo };
  // A category that was switched off since is not in the list; keep it visible.
  const knownCategory = categories.some((c) => c.id === v.categoryId);

  return (
    <form key={formKey(state)} action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      {listingId ? <input type="hidden" name="listingId" value={listingId} /> : null}
      <fieldset disabled={!canEdit} className="flex flex-col gap-5">
        <Field name="title" label="Title" state={state}>
          <Input id="title" name="title" required minLength={3} maxLength={120} defaultValue={v.title} />
        </Field>
        <Field name="slug" label="Address" state={state}>
          <Input id="slug" name="slug" required defaultValue={v.slug} />
        </Field>
        <Field name="categoryId" label="Category" state={state}>
          <select
            id="categoryId"
            name="categoryId"
            required
            defaultValue={v.categoryId}
            className={SELECT_CLASS}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {v.categoryId && !knownCategory ? (
              <option value={v.categoryId}>Current category (inactive)</option>
            ) : null}
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field name="summary" label="Summary" state={state}>
          <Input id="summary" name="summary" maxLength={200} defaultValue={v.summary} />
        </Field>
        <Field name="description" label="Description" state={state}>
          <Textarea id="description" name="description" rows={6} maxLength={5000} defaultValue={v.description} />
        </Field>
        <Field name="priceModel" label="Pricing" state={state}>
          <select id="priceModel" name="priceModel" defaultValue={v.priceModel} className={SELECT_CLASS}>
            <option value="fixed">Fixed price</option>
            <option value="from">From a price</option>
            <option value="range">Price range</option>
            <option value="quote">On request</option>
          </select>
        </Field>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <Field name="priceFrom" label="Price (from)" state={state}>
            <Input id="priceFrom" name="priceFrom" inputMode="decimal" placeholder="45.50" defaultValue={v.priceFrom} />
          </Field>
          <Field name="priceTo" label="Price (to, ranges only)" state={state}>
            <Input id="priceTo" name="priceTo" inputMode="decimal" defaultValue={v.priceTo} />
          </Field>
          <Field name="currency" label="Currency" state={state}>
            <Input id="currency" name="currency" maxLength={3} defaultValue={v.currency} />
          </Field>
        </div>
        <Field name="delivery" label="Where it happens" state={state}>
          <select id="delivery" name="delivery" defaultValue={v.delivery} className={SELECT_CLASS}>
            <option value="onsite">At the customer</option>
            <option value="remote">Remote</option>
            <option value="both">Both</option>
          </select>
        </Field>
        <Field name="durationMin" label="Duration (minutes)" state={state}>
          <Input id="durationMin" name="durationMin" inputMode="numeric" defaultValue={v.durationMin} />
        </Field>
      </fieldset>
      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-sm">
          Saved.
        </p>
      ) : null}
      {canEdit ? (
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Saving..." : listingId ? "Save listing" : "Create listing"}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">Listings cannot be changed right now.</p>
      )}
    </form>
  );
}
