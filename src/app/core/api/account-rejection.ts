import type { components } from "./generated/schema";

type RejectionDetailSchema = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

export const ACCOUNT_REJECTION_REASONS = [
    "token_invalid_or_expired",
    "current_password_required",
    "current_password_incorrect",
    "code_required",
    "code_invalid_or_expired",
    "user_not_found",
    "email_not_verified",
    "email_code_unavailable",
    "password_required_to_unlink",
    "mail_disabled",
    "email_unchanged",
] as const satisfies readonly NonNullable<RejectionDetailSchema["reason"]>[];

export type AccountRejectionReason = (typeof ACCOUNT_REJECTION_REASONS)[number];

export type AccountDeletionBlockReason = components["schemas"]["AccountDeletionPreview"]["blockers"][number]["reason"];

export function isAccountRejectionReason(value: unknown): value is AccountRejectionReason {
    return (ACCOUNT_REJECTION_REASONS as readonly unknown[]).includes(value);
}
