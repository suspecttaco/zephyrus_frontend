import { COLLECTION_REJECTION_REASONS, isCollectionConflictReason } from "./collection-rejection";
import { isAccountRejectionReason } from "./account-rejection";
import { ApiError, BACKEND_ERROR_CODES, isBackendErrorCode, type ApiErrorDetail } from "./api-error";
import type { components } from "./generated/schema";
import { ERROR_MESSAGES } from "./error-messages";

describe("causas del cobro agrupado", () => {
    type SchemaDetail = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];

    it.each(COLLECTION_REJECTION_REASONS)("%s es asignable desde el esquema y la reconoce la guarda", (reason) => {
        const detail = { field: "snapshot", message: "m", reason } satisfies SchemaDetail;
        const assignable: ApiErrorDetail = detail;
        expect(assignable.reason).toBe(reason);
        expect(isCollectionConflictReason(reason)).toBe(true);
    });

    it("son las cuatro del contrato y no reconoce otras", () => {
        expect([...COLLECTION_REJECTION_REASONS]).toEqual([
            "debts_changed",
            "nothing_to_collect",
            "amount_exceeds_balance",
            "too_many_debts",
        ]);
        expect(isCollectionConflictReason("limit_reached")).toBe(false);
        expect(isCollectionConflictReason(undefined)).toBe(false);
    });
});

describe("ApiError", () => {
    it("extiende Error y conserva sus campos", () => {
        const error = new ApiError(409, "conflict", "msg", [{ field: "a", message: "b" }], "req-1", 5);
        expect(error).toBeInstanceOf(Error);
        expect(error.name).toBe("ApiError");
        expect([error.status, error.code, error.message, error.requestId, error.retryAfterSeconds]).toEqual([
            409,
            "conflict",
            "msg",
            "req-1",
            5,
        ]);
        expect(error.details).toEqual([{ field: "a", message: "b" }]);
    });

    it("usa valores por defecto sin detalles, requestId ni espera", () => {
        const error = new ApiError(500, "internal_server_error", "x");
        expect([error.details, error.requestId, error.retryAfterSeconds]).toEqual([[], null, null]);
    });

    it("conserva availableInCents en el detalle", () => {
        const details = [{ field: "amountInCents", message: "m", availableInCents: 150000 }];
        expect(new ApiError(409, "insufficient_funds", "x", details).details).toEqual(details);
    });

    it("un detalle del esquema generado es asignable a ApiErrorDetail", () => {
        type SchemaDetail = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];
        const detail = { field: "amountInCents", message: "m", availableInCents: 0 } satisfies SchemaDetail;
        const assignable: ApiErrorDetail = detail;
        expect(assignable.availableInCents).toBe(0);
    });

    it.each(["code_required", "code_invalid_or_expired", "email_not_verified"] as const)(
        "%s está en el esquema generado y es una causa de cuenta conocida",
        (reason) => {
            type SchemaDetail = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];
            const detail = { field: "code", message: "m", reason } satisfies SchemaDetail;
            const assignable: ApiErrorDetail = detail;
            expect(assignable.reason).toBe(reason);
            expect(isAccountRejectionReason(reason)).toBe(true);
        },
    );

    it("un detalle con reason del esquema generado es asignable a ApiErrorDetail", () => {
        type SchemaDetail = NonNullable<components["schemas"]["Error"]["error"]["details"]>[number];
        const detail = { field: "split", message: "m", reason: "split_mismatch" } satisfies SchemaDetail;
        const assignable: ApiErrorDetail = detail;
        expect(assignable.reason).toBe("split_mismatch");
    });

    it("cada código del backend tiene texto y los dos sintéticos también", () => {
        expect(Object.keys(ERROR_MESSAGES).sort()).toEqual(
            [...Object.keys(BACKEND_ERROR_CODES), "network_error", "unexpected_error"].sort(),
        );
        expect(isBackendErrorCode("conflict")).toBe(true);
        expect(isBackendErrorCode("insufficient_funds")).toBe(true);
        expect(isBackendErrorCode("credit_limit_exceeded")).toBe(true);
        expect(isBackendErrorCode("network_error")).toBe(false);
        expect(isBackendErrorCode("desconocido")).toBe(false);
    });
});
