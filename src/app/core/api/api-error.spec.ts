import { ApiError, BACKEND_ERROR_CODES, isBackendErrorCode } from "./api-error";
import { ERROR_MESSAGES } from "./error-messages";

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

    it("cada código del backend tiene texto y los dos sintéticos también", () => {
        expect(Object.keys(ERROR_MESSAGES).sort()).toEqual(
            [...Object.keys(BACKEND_ERROR_CODES), "network_error", "unexpected_error"].sort(),
        );
        expect(isBackendErrorCode("conflict")).toBe(true);
        expect(isBackendErrorCode("network_error")).toBe(false);
        expect(isBackendErrorCode("desconocido")).toBe(false);
    });
});
