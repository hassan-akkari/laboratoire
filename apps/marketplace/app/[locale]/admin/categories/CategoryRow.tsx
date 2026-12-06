"use client";

import { useActionState, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  deleteCategoryAction,
  reorderCategoriesAction,
  setCategoryActiveAction,
} from "@/features/categories/actions";
import type { CategoryNode, FormState } from "@/features/categories/types";
import { CategoryForm } from "./CategoryForm";

export function CategoryRow({
  locale,
  node,
  parentId,
  siblingIds,
  index,
  parents,
  hasChildren,
}: {
  locale: string;
  node: CategoryNode;
  parentId: string;
  siblingIds: string[];
  index: number;
  parents: { id: string; name: string }[];
  hasChildren: boolean;
}) {
  const [activeState, activeAction, activePending] = useActionState(
    setCategoryActiveAction,
    null as FormState,
  );
  const [orderState, orderAction, orderPending] = useActionState(
    reorderCategoriesAction,
    null as FormState,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteState, deleteAction, deletePending] = useActionState(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      const next = await deleteCategoryAction(prev, fd);
      if (next?.ok) setDeleteOpen(false);
      return next;
    },
    null as FormState,
  );

  const swap = (to: number) => {
    const next = [...siblingIds];
    [next[index], next[to]] = [next[to], next[index]];
    return next;
  };
  const error = [activeState, orderState, deleteState].find((s) => s && !s.ok)?.error;

  return (
    <div className="flex flex-col gap-1 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate font-medium">{node.name}</span>
          <span className="text-sm text-muted-foreground">/{node.slug}</span>
          {node.active ? null : <Badge variant="secondary">Inactive</Badge>}
        </div>

        <form action={activeAction} className="flex items-center gap-2">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={node.id} />
          <input type="hidden" name="active" value={String(!node.active)} />
          <Switch
            checked={node.active}
            disabled={activePending}
            aria-label={`${node.active ? "Deactivate" : "Activate"} ${node.name}`}
            onClick={(e) => e.currentTarget.form?.requestSubmit()}
            type="button"
          />
        </form>

        {(["up", "down"] as const).map((dir) => {
          const to = dir === "up" ? index - 1 : index + 1;
          const disabled = orderPending || to < 0 || to >= siblingIds.length;
          return (
            <form key={dir} action={orderAction}>
              <input type="hidden" name="locale" value={locale} />
              {disabled
                ? null
                : swap(to).map((id) => <input key={id} type="hidden" name="orderedIds" value={id} />)}
              <Button type="submit" variant="outline" size="sm" disabled={disabled}>
                {dir === "up" ? "Up" : "Down"}
              </Button>
            </form>
          );
        })}

        <CategoryForm
          locale={locale}
          parents={parents}
          lockParent={hasChildren}
          category={{
            id: node.id,
            slug: node.slug,
            name: node.name,
            icon: node.icon,
            parentId,
          }}
        />

        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" disabled={deletePending}>
              Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {node.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This cannot be undone. A category with subcategories or listings cannot be deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <form action={deleteAction} className="flex flex-col gap-2">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="id" value={node.id} />
              {deleteState && !deleteState.ok ? (
                <p role="alert" className="text-sm text-destructive">
                  {deleteState.error}
                </p>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
                <Button type="submit" variant="destructive" disabled={deletePending}>
                  {deletePending ? "Deleting..." : "Delete"}
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
