import { HttpErrorResponse, type HttpInterceptorFn } from "@angular/common/http";
import { catchError, from, switchMap, throwError, type Observable } from "rxjs";
import { isAccountRejectionReason } from "./account-rejection";
import { ApiError, isBackendErrorCode, type ApiErrorDetail, type LimitRejectionReason } from "./api-error";
import { isCategoryConflictReason } from "./category-conflict";
import { isCollectionConflictReason } from "./collection-rejection";
import { isExpenseRejectionReason } from "./expense-rejection";
import { isInstallmentEditReason } from "./installment-edit-rejection";
import { isLimitedResource } from "./limit-messages";
import { isReleaseNoteConflictReason } from "./release-note-conflict";

export function toApiError(error: unknown): ApiError {
    if (error instanceof ApiError) {
        return error;
    }
    if (!(error instanceof HttpErrorResponse)) {
        return new ApiError(0, "unexpected_error", "Unexpected error");
    }
    const requestId = error.headers.get("X-Request-Id");
    const retryAfterSeconds = parseRetryAfter(error.headers.get("Retry-After"));
    if (error.status === 0) {
        return new ApiError(0, "network_error", "Network error", [], requestId, retryAfterSeconds);
    }
    const body = parseBody(error.error);
    if (body) {
        return new ApiError(error.status, body.code, body.message, body.details, requestId, retryAfterSeconds);
    }
    return new ApiError(error.status, "unexpected_error", "Unexpected error", [], requestId, retryAfterSeconds);
}

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

// Una descarga pide el archivo como Blob y el servidor responde sus errores en JSON: se lee para no perder el código.
function readBlobError(error: HttpErrorResponse): Observable<never> {
    const blob = error.error as Blob;
    return from(blob.text()).pipe(
        switchMap((text) => {
            const readable = new HttpErrorResponse({
                error: parseJson(text),
                headers: error.headers,
                status: error.status,
                url: error.url ?? undefined,
            });
            return throwError(() => toApiError(readable));
        }),
    );
}

export const errorInterceptor: HttpInterceptorFn = (req, next) =>
    next(req).pipe(
        catchError((error: unknown) => {
            if (error instanceof HttpErrorResponse && error.error instanceof Blob && /json/i.test(error.error.type)) {
                return readBlobError(error);
            }
            return throwError(() => toApiError(error));
        }),
    );

function parseRetryAfter(value: string | null): number | null {
    if (value === null || !/^\d+$/.test(value.trim())) {
        return null;
    }
    const seconds = Number(value);
    return seconds > 0 ? seconds : null;
}

function parseBody(body: unknown) {
    if (typeof body !== "object" || body === null || !("error" in body)) {
        return null;
    }
    const { error } = body;
    if (typeof error !== "object" || error === null) {
        return null;
    }
    const { code, message } = error as { code?: unknown; message?: unknown; details?: unknown };
    if (!isBackendErrorCode(code) || typeof message !== "string") {
        return null;
    }
    return { code, message, details: parseDetails((error as { details?: unknown }).details) };
}

function parseDetails(details: unknown): ApiErrorDetail[] {
    if (!Array.isArray(details)) {
        return [];
    }
    return details.flatMap((item: unknown) => {
        if (typeof item !== "object" || item === null) {
            return [];
        }
        const { field, message, availableInCents, reason, resource, limit } = item as {
            field?: unknown;
            message?: unknown;
            availableInCents?: unknown;
            reason?: unknown;
            resource?: unknown;
            limit?: unknown;
        };
        const { categoryId, count, minimumTotalInCents, debtId } = item as {
            categoryId?: unknown;
            count?: unknown;
            minimumTotalInCents?: unknown;
            debtId?: unknown;
        };
        if (typeof field !== "string" || typeof message !== "string") {
            return [];
        }
        return [
            {
                field,
                message,
                ...(isAmountInCents(availableInCents) ? { availableInCents } : {}),
                ...(isExpenseRejectionReason(reason) ||
                isAccountRejectionReason(reason) ||
                isLimitRejectionReason(reason) ||
                isCategoryConflictReason(reason) ||
                isInstallmentEditReason(reason) ||
                isReleaseNoteConflictReason(reason) ||
                isCollectionConflictReason(reason)
                    ? { reason }
                    : {}),
                ...(isLimitedResource(resource) ? { resource } : {}),
                ...(isAmountInCents(limit) && limit > 0 ? { limit } : {}),
                ...(typeof categoryId === "string" ? { categoryId } : {}),
                ...(isCount(count) ? { count } : {}),
                ...(isAmountInCents(minimumTotalInCents) ? { minimumTotalInCents } : {}),
                ...(typeof debtId === "string" ? { debtId } : {}),
            },
        ];
    });
}

function isLimitRejectionReason(value: unknown): value is LimitRejectionReason {
    return value === "limit_reached" || value === "write_quota_exceeded";
}

function isAmountInCents(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
