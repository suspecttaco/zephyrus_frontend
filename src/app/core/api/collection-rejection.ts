import type { components } from "./generated/schema";

type RejectionDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const COLLECTION_REJECTION_REASONS = [
    "debts_changed",
    "nothing_to_collect",
    "amount_exceeds_balance",
    "too_many_debts",
] as const satisfies readonly NonNullable<RejectionDetailSchema["reason"]>[];

export type CollectionConflictReason = (typeof COLLECTION_REJECTION_REASONS)[number];

export function isCollectionConflictReason(value: unknown): value is CollectionConflictReason {
    return (COLLECTION_REJECTION_REASONS as readonly unknown[]).includes(value);
}
