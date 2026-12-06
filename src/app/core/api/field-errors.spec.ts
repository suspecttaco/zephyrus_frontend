import { ApiError } from "./api-error";
import { fieldErrors } from "./field-errors";

describe("fieldErrors", () => {
    it("conserva el primer mensaje por campo", () => {
        const error = new ApiError(400, "invalid_request", "x", [
            { field: "email", message: "primero" },
            { field: "email", message: "segundo" },
            { field: "name", message: "otro" },
        ]);
        expect(fieldErrors(error)).toEqual({ email: "primero", name: "otro" });
    });

    it("conserva campos con punto o corchetes tal cual", () => {
        const error = new ApiError(400, "invalid_request", "x", [{ field: "items[0].amountInCents", message: "m" }]);
        expect(fieldErrors(error)).toEqual({ "items[0].amountInCents": "m" });
    });

    it("devuelve {} sin details o sin ApiError", () => {
        expect(fieldErrors(new ApiError(409, "conflict", "x"))).toEqual({});
        expect(fieldErrors(new Error("x"))).toEqual({});
    });
});
