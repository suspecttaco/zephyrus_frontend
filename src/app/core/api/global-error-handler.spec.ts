import { ApiError } from "./api-error";
import { GlobalErrorHandler } from "./global-error-handler";

describe("GlobalErrorHandler", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("registra code, status y requestId de un ApiError sin cuerpo ni cabeceras", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const error = new ApiError(409, "conflict", "secret backend text", [{ field: "pwd", message: "leak" }], "r-9");
        new GlobalErrorHandler().handleError(error);
        expect(spy).toHaveBeenCalledTimes(1);
        const [line] = spy.mock.calls[0] as [string];
        expect(line).toBe("ApiError: code=conflict status=409 requestId=r-9");
        expect(line).not.toContain("secret backend text");
        expect(line).not.toContain("leak");
    });

    it("no imprime availableInCents de un detalle", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const error = new ApiError(
            409,
            "insufficient_funds",
            "x",
            [{ field: "amountInCents", message: "m", availableInCents: 150000 }],
            "r-1",
        );
        new GlobalErrorHandler().handleError(error);
        expect(spy.mock.calls[0]).toEqual(["ApiError: code=insufficient_funds status=409 requestId=r-1"]);
        expect(String(spy.mock.calls[0])).not.toContain("150000");
    });

    it("registra el error completo si no es ApiError", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const error = new TypeError("boom");
        new GlobalErrorHandler().handleError(error);
        expect(spy).toHaveBeenCalledWith(error);
    });
});
