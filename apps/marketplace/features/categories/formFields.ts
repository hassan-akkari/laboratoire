// Plain module: the category dialog's fields echoed back after a failed save
// (see lib/form-state.ts). Never the category id or the locale.

export const CATEGORY_FIELDS = ["name", "slug", "description", "icon", "parentId"] as const;
