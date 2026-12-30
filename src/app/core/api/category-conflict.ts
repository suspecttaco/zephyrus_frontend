import type { components } from "./generated/schema";

type ConflictDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const CATEGORY_CONFLICT_REASONS = [
    "name_taken",
    "name_archived",
    "category_protected",
    "category_in_use",
] as const satisfies readonly NonNullable<ConflictDetailSchema["reason"]>[];

export type CategoryConflictReason = (typeof CATEGORY_CONFLICT_REASONS)[number];

export function isCategoryConflictReason(value: unknown): value is CategoryConflictReason {
    return typeof value === "string" && (CATEGORY_CONFLICT_REASONS as readonly string[]).includes(value);
}
