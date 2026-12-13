import { ApiError } from "./api-error";
import { fieldErrors, groupFieldErrors } from "./field-errors";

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

describe("groupFieldErrors", () => {
    it("agrupa todos los mensajes por campo en el orden recibido, sin duplicados exactos", () => {
        const error = new ApiError(400, "invalid_request", "x", [
            { field: "password", message: "uno" },
            { field: "email", message: "correo" },
            { field: "password", message: "dos" },
            { field: "password", message: "uno" },
        ]);
        const grouped = groupFieldErrors(error);
        expect([...grouped.keys()]).toEqual(["password", "email"]);
        expect(grouped.get("password")).toEqual(["uno", "dos"]);
        expect(grouped.get("email")).toEqual(["correo"]);
    });

    it("una clave __proto__ no contamina nada", () => {
        const error = new ApiError(400, "invalid_request", "x", [{ field: "__proto__", message: "m" }]);
        const grouped = groupFieldErrors(error);
        expect(grouped.get("__proto__")).toEqual(["m"]);
        expect(({} as Record<string, unknown>)["m"]).toBeUndefined();
        expect(Object.keys(Object.prototype)).toEqual([]);
    });

    it("devuelve un Map vacío sin details o sin ApiError", () => {
        expect(groupFieldErrors(new ApiError(409, "conflict", "x")).size).toBe(0);
        expect(groupFieldErrors(new Error("x")).size).toBe(0);
    });

    it("no modifica fieldErrors de F1", () => {
        const error = new ApiError(400, "invalid_request", "x", [
            { field: "a", message: "1" },
            { field: "a", message: "2" },
        ]);
        expect(fieldErrors(error)).toEqual({ a: "1" });
    });
});

describe("importe en los detalles", () => {
    const withAmount = new ApiError(409, "insufficient_funds", "x", [
        { field: "amountInCents", message: "m", availableInCents: 150000 },
    ]);
    const without = new ApiError(409, "insufficient_funds", "x", [{ field: "amountInCents", message: "m" }]);

    it("availableInCents no altera fieldErrors ni groupFieldErrors", () => {
        expect(fieldErrors(withAmount)).toEqual(fieldErrors(without));
        expect(groupFieldErrors(withAmount)).toEqual(groupFieldErrors(without));
    });
});
