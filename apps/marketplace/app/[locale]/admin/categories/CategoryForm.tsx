"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createCategoryAction,
  updateCategoryAction,
} from "@/features/categories/actions";
import { formKey, type FormState } from "@/lib/form-state";

export type CategoryDefaults = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  parentId: string;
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

/** Create (no `category`) or edit dialog. */
export function CategoryForm({
  locale,
  parents,
  category,
  lockParent = false,
}: {
  locale: string;
  parents: { id: string; name: string }[];
  category?: CategoryDefaults;
  /** A category that has children cannot be moved under a parent. */
  lockParent?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const submit = category ? updateCategoryAction : createCategoryAction;
  const [state, action, pending] = useActionState(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      const next = await submit(prev, fd);
      if (next?.ok) setOpen(false);
      return next;
    },
    null as FormState,
  );
  const formError = state && !state.ok && !state.field ? state.error : null;
  const parentChoices = parents.filter((p) => p.id !== category?.id);
  // After a failed save the dialog shows what was typed, not the stored values.
  const v = {
    name: category?.name ?? "",
    slug: category?.slug ?? "",
    description: "",
    icon: category?.icon ?? "",
    parentId: category?.parentId ?? "",
    ...state?.echo,
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={category ? "outline" : "default"} size={category ? "sm" : "default"}>
          {category ? "Edit" : "New category"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
        </DialogHeader>
        <form key={formKey(state)} action={action} className="flex flex-col gap-4">
          <input type="hidden" name="locale" value={locale} />
          {category ? <input type="hidden" name="id" value={category.id} /> : null}
          <Field name="name" label="Name (en)" state={state}>
            <Input
              id="name"
              name="name"
              required
              minLength={2}
              maxLength={80}
              defaultValue={v.name}
            />
          </Field>
          <Field name="slug" label="Slug" state={state}>
            <Input id="slug" name="slug" required defaultValue={v.slug} />
          </Field>
          <Field name="description" label={category ? "Description (empty keeps the current one)" : "Description"} state={state}>
            <Textarea
              id="description"
              name="description"
              rows={3}
              maxLength={500}
              defaultValue={v.description}
            />
          </Field>
          <Field name="icon" label="Icon" state={state}>
            <Input id="icon" name="icon" maxLength={40} defaultValue={v.icon} />
          </Field>
          <Field name="parentId" label="Parent" state={state}>
            <select
              id="parentId"
              name="parentId"
              defaultValue={v.parentId}
              disabled={lockParent}
              className="h-8 rounded-lg border bg-background px-2.5 text-sm"
            >
              <option value="">None (top level)</option>
              {parentChoices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Saving..." : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
