import type { AccountRejectionReason } from "./account-rejection";
import type { CategoryConflictReason } from "./category-conflict";
import type { CollectionConflictReason } from "./collection-rejection";
import type { ExpenseRejectionReason } from "./expense-rejection";
import type { components } from "./generated/schema";
import type { InstallmentEditReason } from "./installment-edit-rejection";
import type { ReleaseNoteConflictReason } from "./release-note-conflict";

export type BackendErrorCode = components["schemas"]["Error"]["error"]["code"];
export type ApiErrorCode = BackendErrorCode | "network_error" | "unexpected_error";

export type LimitedResource = NonNullable<
    NonNullable<components["schemas"]["Error"]["error"]["details"]>[number]["resource"]
>;

export type LimitRejectionReason = "limit_reached" | "write_quota_exceeded";

export interface ApiErrorDetail {
    readonly field: string;
    readonly message: string;
    readonly availableInCents?: number;
    readonly reason?:
        | ExpenseRejectionReason
        | AccountRejectionReason
        | LimitRejectionReason
        | CategoryConflictReason
        | InstallmentEditReason
        | ReleaseNoteConflictReason
        | CollectionConflictReason;
    readonly minimumTotalInCents?: number;
    readonly debtId?: string;
    readonly categoryId?: string;
    readonly count?: number;
    readonly resource?: LimitedResource;
    readonly limit?: number;
}

export const BACKEND_ERROR_CODES = {
    invalid_request: true,
    unauthorized: true,
    forbidden: true,
    not_found: true,
    method_not_allowed: true,
    conflict: true,
    payload_too_large: true,
    unsupported_media_type: true,
    unprocessable_entity: true,
    internal_server_error: true,
    service_unavailable: true,
    gateway_timeout: true,
    too_many_requests: true,
    insufficient_funds: true,
    credit_limit_exceeded: true,
    invitation_not_available: true,
    limit_reached: true,
    write_quota_exceeded: true,
} as const satisfies Record<BackendErrorCode, true>;

export function isBackendErrorCode(value: unknown): value is BackendErrorCode {
    return typeof value === "string" && Object.hasOwn(BACKEND_ERROR_CODES, value);
}

export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: ApiErrorCode,
        message: string,
        readonly details: readonly ApiErrorDetail[] = [],
        readonly requestId: string | null = null,
        readonly retryAfterSeconds: number | null = null,
    ) {
        super(message);
        this.name = "ApiError";
    }
}
