import { ApiError, BACKEND_ERROR_CODES, type ApiErrorCode } from "./api-error";
import { describeApiError, ERROR_MESSAGES } from "./error-messages";

const EXPECTED: Record<ApiErrorCode, string> = {
    invalid_request: "Revisa los datos e inténtalo de nuevo.",
    unauthorized: "Tu sesión no es válida o expiró. Inicia sesión de nuevo.",
    forbidden: "No tienes permiso para hacer esto.",
    not_found: "No encontramos lo que buscas.",
    method_not_allowed: "Esta acción no está disponible.",
    conflict: "La acción choca con el estado actual. Actualiza e inténtalo de nuevo.",
    payload_too_large: "La información enviada es demasiado grande.",
    unsupported_media_type: "El formato enviado no es compatible.",
    unprocessable_entity: "No pudimos procesar la solicitud. Revisa los datos.",
    internal_server_error: "Algo salió mal de nuestro lado. Inténtalo más tarde.",
    service_unavailable: "El servicio no está disponible por ahora. Inténtalo en un momento.",
    gateway_timeout: "La operación tardó demasiado. Inténtalo de nuevo.",
    too_many_requests: "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
    network_error: "No hay conexión con el servidor. Revisa tu red.",
    unexpected_error: "Ocurrió un error inesperado.",
};

describe("describeApiError", () => {
    it.each(Object.keys(EXPECTED) as ApiErrorCode[])("devuelve el texto exacto para %s", (code) => {
        expect(describeApiError(new ApiError(400, code, "English backend message"))).toBe(EXPECTED[code]);
        expect(ERROR_MESSAGES[code]).toBe(EXPECTED[code]);
    });

    it("cubre todos los códigos del backend", () => {
        for (const code of Object.keys(BACKEND_ERROR_CODES)) {
            expect(EXPECTED).toHaveProperty(code);
        }
    });

    it("nunca devuelve el message del backend", () => {
        const text = describeApiError(new ApiError(404, "not_found", "Resource not found"));
        expect(text).not.toContain("Resource not found");
    });

    it("incluye la espera de too_many_requests", () => {
        expect(describeApiError(new ApiError(429, "too_many_requests", "x", [], null, 45))).toBe(
            "Demasiados intentos. Espera 45 segundos e inténtalo de nuevo.",
        );
        expect(describeApiError(new ApiError(429, "too_many_requests", "x", [], null, 1))).toBe(
            "Demasiados intentos. Espera 1 segundo e inténtalo de nuevo.",
        );
    });

    it("un valor que no es ApiError usa el texto de unexpected_error", () => {
        expect(describeApiError(new Error("x"))).toBe(EXPECTED.unexpected_error);
        expect(describeApiError(undefined)).toBe(EXPECTED.unexpected_error);
    });
});
