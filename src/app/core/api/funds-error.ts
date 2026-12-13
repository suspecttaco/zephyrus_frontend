import type { ApiError, ApiErrorCode, BackendErrorCode } from "./api-error";

export const FUNDS_ERROR_CODES = [
    "insufficient_funds",
    "credit_limit_exceeded",
] as const satisfies readonly BackendErrorCode[];

export type FundsErrorCode = (typeof FUNDS_ERROR_CODES)[number];

export function isFundsErrorCode(code: ApiErrorCode): code is FundsErrorCode {
    return (FUNDS_ERROR_CODES as readonly string[]).includes(code);
}

export function availableInCentsOf(error: ApiError): number | null {
    const detail = error.details.find((item) => item.field === "amountInCents" && item.availableInCents !== undefined);
    return detail?.availableInCents ?? null;
}
