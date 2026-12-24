import { ApiError, BACKEND_ERROR_CODES, type ApiErrorCode } from "./api-error";
import { availableInCentsOf, FUNDS_ERROR_CODES, isFundsErrorCode } from "./funds-error";
import { ERROR_MESSAGES } from "./error-messages";

describe("isFundsErrorCode", () => {
    const all = Object.keys(ERROR_MESSAGES) as ApiErrorCode[];

    it("revisa los 18 códigos y solo acepta los dos de fondos", () => {
        expect(all).toHaveLength(18);
        expect(all.filter((code) => isFundsErrorCode(code)).sort()).toEqual([
            "credit_limit_exceeded",
            "insufficient_funds",
        ]);
    });

    it("FUNDS_ERROR_CODES son códigos del backend", () => {
        for (const code of FUNDS_ERROR_CODES) {
            expect(BACKEND_ERROR_CODES).toHaveProperty(code);
        }
    });

    it("conflict ya no es un código de fondos", () => {
        expect(isFundsErrorCode("conflict")).toBe(false);
    });
});

describe("availableInCentsOf", () => {
    const error = (details: ConstructorParameters<typeof ApiError>[3]) =>
        new ApiError(409, "insufficient_funds", "x", details);

    it("lee el importe del detalle de amountInCents", () => {
        expect(availableInCentsOf(error([{ field: "amountInCents", message: "m", availableInCents: 150000 }]))).toBe(
            150000,
        );
    });

    it("devuelve 0 cuando el disponible es cero", () => {
        expect(availableInCentsOf(error([{ field: "amountInCents", message: "m", availableInCents: 0 }]))).toBe(0);
    });

    it("salta un detalle de otro campo que va primero", () => {
        expect(
            availableInCentsOf(
                error([
                    { field: "date", message: "m", availableInCents: 1 },
                    { field: "amountInCents", message: "m", availableInCents: 70 },
                ]),
            ),
        ).toBe(70);
    });

    it("devuelve null sin detalles, con otro campo o con el valor omitido", () => {
        expect(availableInCentsOf(error([]))).toBeNull();
        expect(availableInCentsOf(error([{ field: "date", message: "m", availableInCents: 5 }]))).toBeNull();
        expect(availableInCentsOf(error([{ field: "amountInCents", message: "m" }]))).toBeNull();
    });

    it("con varios detalles de amountInCents usa el primero con valor", () => {
        expect(
            availableInCentsOf(
                error([
                    { field: "amountInCents", message: "a" },
                    { field: "amountInCents", message: "b", availableInCents: 9 },
                    { field: "amountInCents", message: "c", availableInCents: 10 },
                ]),
            ),
        ).toBe(9);
    });

    it("lee la forma, no el código: otro código con el mismo detalle devuelve el valor", () => {
        const other = new ApiError(409, "conflict", "x", [
            { field: "amountInCents", message: "m", availableInCents: 3 },
        ]);
        expect(availableInCentsOf(other)).toBe(3);
    });
});
