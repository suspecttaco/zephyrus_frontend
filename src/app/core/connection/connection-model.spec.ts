import { ApiError } from "@app/core/api";
import {
    BACKOFF_MS,
    IDLE_MS,
    MAX_ATTEMPTS,
    RECOVERED_MS,
    backoffDelay,
    classifyFailure,
    parseHealth,
    rateLimitDelayMs,
} from "./connection-model";
import { CONNECTION_TEXTS } from "./connection-texts";

const error = (status: number, code: ApiError["code"]) => new ApiError(status, code, "x");

describe("classifyFailure", () => {
    it("status 0 (network_error) es servidor inalcanzable", () => {
        expect(classifyFailure(error(0, "network_error"))).toBe("unreachable");
    });

    it.each([502, 503, 504])("%s sin cuerpo del backend es inalcanzable", (status) => {
        expect(classifyFailure(error(status, "unexpected_error"))).toBe("unreachable");
    });

    it.each([
        [503, "service_unavailable"],
        [504, "gateway_timeout"],
    ] as const)("%s con cuerpo del backend (%s) es servidor vivo con error", (status, code) => {
        expect(classifyFailure(error(status, code))).toBe("alive-error");
    });

    it.each([
        [400, "invalid_request"],
        [401, "unauthorized"],
        [403, "forbidden"],
        [404, "not_found"],
        [409, "conflict"],
        [413, "payload_too_large"],
        [415, "unsupported_media_type"],
        [422, "unprocessable_entity"],
        [429, "too_many_requests"],
        [500, "internal_server_error"],
        [500, "unexpected_error"],
    ] as const)("%s %s no cambia el aviso", (status, code) => {
        expect(classifyFailure(error(status, code))).toBe("ignore");
    });
});

describe("parseHealth", () => {
    const body = (status: string, database: unknown) => ({ status, timestamp: "t", services: { database } });

    it("lee la base de un cuerpo Health válido", () => {
        expect(parseHealth(body("ok", "up"))).toEqual({ database: "up" });
        expect(parseHealth(body("degraded", "down"))).toEqual({ database: "down" });
        expect(parseHealth(body("ok", "disabled"))).toEqual({ database: "disabled" });
    });

    it("una base desconocida es respuesta viva sin información de base", () => {
        expect(parseHealth(body("ok", "maintenance"))).toEqual({ database: "unknown" });
    });

    it.each([
        ["HTML", "<html>Service waking up</html>"],
        ["null", null],
        ["estado ajeno", body("fine", "up")],
        ["sin services", { status: "ok" }],
        ["base no textual", body("ok", 3)],
    ])("cuerpo inválido (%s) devuelve null", (_name, value) => {
        expect(parseHealth(value)).toBeNull();
    });
});

describe("tiempos", () => {
    it("la espera crece 2, 4, 8, 16 y se queda en 30 s", () => {
        expect(BACKOFF_MS).toEqual([2000, 4000, 8000, 16000, 30000]);
        expect([0, 1, 2, 3, 4, 5, 9].map((step) => backoffDelay(step, 0.5))).toEqual([
            2000, 4000, 8000, 16000, 30000, 30000, 30000,
        ]);
    });

    it("la variación es de ±20 %", () => {
        expect(backoffDelay(0, 0)).toBe(1600);
        expect(backoffDelay(0, 1)).toBe(2400);
    });

    it("el 429 espera Retry-After con tope de 60 s y 30 s por defecto", () => {
        expect(rateLimitDelayMs(null)).toBe(30_000);
        expect(rateLimitDelayMs(10)).toBe(10_000);
        expect(rateLimitDelayMs(500)).toBe(60_000);
    });

    it("constantes de tope, recuperado e inactividad", () => {
        expect([MAX_ATTEMPTS, RECOVERED_MS, IDLE_MS]).toEqual([12, 6000, 600_000]);
    });
});

describe("CONNECTION_TEXTS", () => {
    it("nunca habla de datos temporales y todos los avisos con riesgo advierten del guardado", () => {
        const all = JSON.stringify(CONNECTION_TEXTS).toLowerCase();
        expect(all).not.toContain("temporal");
        for (const phase of [CONNECTION_TEXTS.reconnecting, CONNECTION_TEXTS.waking, CONNECTION_TEXTS.gaveUp]) {
            expect(phase.body).toContain(
                "Si estabas guardando algo, puede haberse guardado aunque no veas la respuesta: revisa antes de repetirlo.",
            );
        }
        expect(CONNECTION_TEXTS.databaseDown.body).toContain("revisa si quedó guardado antes de repetirlo");
    });

    it("el aviso de reconexión pide esperar hasta un minuto", () => {
        expect(CONNECTION_TEXTS.reconnecting.body).toContain("hasta un minuto");
        expect(CONNECTION_TEXTS.reconnecting.body).toContain("Espera antes de reintentar");
    });
});
