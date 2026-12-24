import type { ApiError } from "./api-error";
import type { components } from "./generated/schema";

type RejectionDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const EXPENSE_REJECTION_REASONS = [
    "split_mismatch",
    "unknown_category",
    "not_a_member",
    "group_deleted",
    "unknown_shopping_list",
    "split_required",
    "share_below_minimum",
] as const satisfies readonly NonNullable<RejectionDetailSchema["reason"]>[];

export type ExpenseRejectionReason = (typeof EXPENSE_REJECTION_REASONS)[number];

export interface ExpenseRejection {
    readonly reason: ExpenseRejectionReason;
    readonly field: string;
}

export function isExpenseRejectionReason(value: unknown): value is ExpenseRejectionReason {
    return typeof value === "string" && (EXPENSE_REJECTION_REASONS as readonly string[]).includes(value);
}

export function expenseRejectionOf(error: ApiError): ExpenseRejection | null {
    if (error.status !== 422) {
        return null;
    }
    for (const detail of error.details) {
        if (isExpenseRejectionReason(detail.reason)) {
            return { reason: detail.reason, field: detail.field };
        }
    }
    return null;
}
