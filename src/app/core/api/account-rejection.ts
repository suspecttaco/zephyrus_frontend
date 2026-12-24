import type { components } from "./generated/schema";

type RejectionDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const ACCOUNT_REJECTION_REASONS = [
    "token_invalid_or_expired",
    "current_password_required",
    "current_password_incorrect",
] as const satisfies readonly NonNullable<RejectionDetailSchema["reason"]>[];

export type AccountRejectionReason = (typeof ACCOUNT_REJECTION_REASONS)[number];

export function isAccountRejectionReason(value: unknown): value is AccountRejectionReason {
    return (ACCOUNT_REJECTION_REASONS as readonly unknown[]).includes(value);
}
