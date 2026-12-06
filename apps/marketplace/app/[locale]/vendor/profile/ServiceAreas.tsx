"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addServiceAreaAction,
  removeServiceAreaAction,
} from "@/features/vendors/actions";
import { formKey, type FormState } from "@/lib/form-state";

type Area = {
  id: string;
  country: string;
  city: string;
  postalCode: string | null;
  radiusKm: number | null;
};

function RemoveForm({ locale, area, disabled }: { locale: string; area: Area; disabled: boolean }) {
  const [state, action, pending] = useActionState(removeServiceAreaAction, null as FormState);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="areaId" value={area.id} />
      <Button type="submit" variant="ghost" size="sm" disabled={disabled || pending}>
        Remove
      </Button>
      {state && !state.ok ? (
        <span role="alert" className="text-sm text-destructive">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

export function ServiceAreas({
  locale,
  areas,
  canEdit,
}: {
  locale: string;
  areas: Area[];
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(addServiceAreaAction, null as FormState);
  // After a failed add, the four inputs start from what was typed.
  const echo = state?.echo;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Service areas</h2>
      {areas.length === 0 ? (
        <p className="text-sm text-muted-foreground">No areas yet.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {areas.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 p-3">
              <span>
                {a.city}, {a.country}
                {a.postalCode ? ` ${a.postalCode}` : ""}
                {a.radiusKm ? ` (${a.radiusKm} km)` : ""}
              </span>
              <RemoveForm locale={locale} area={a} disabled={!canEdit} />
            </li>
          ))}
        </ul>
      )}
      <form key={formKey(state)} action={action} className="grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="locale" value={locale} />
        <fieldset disabled={!canEdit} className="contents">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newCountry">Country (e.g. CH)</Label>
            <Input id="newCountry" name="areaCountry" maxLength={2} required defaultValue={echo?.areaCountry ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newCity">City</Label>
            <Input id="newCity" name="areaCity" maxLength={80} required defaultValue={echo?.areaCity ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newPostal">Postal code (optional)</Label>
            <Input id="newPostal" name="areaPostalCode" maxLength={20} defaultValue={echo?.areaPostalCode ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newRadius">Radius in km (optional)</Label>
            <Input
              id="newRadius"
              name="areaRadiusKm"
              type="number"
              min={1}
              max={200}
              defaultValue={echo?.areaRadiusKm ?? ""}
            />
          </div>
        </fieldset>
        {state && !state.ok ? (
          <p role="alert" className="text-sm text-destructive sm:col-span-2">
            {state.error}
          </p>
        ) : null}
        <Button type="submit" disabled={!canEdit || pending} className="self-start">
          {pending ? "Adding..." : "Add area"}
        </Button>
      </form>
    </section>
  );
}
