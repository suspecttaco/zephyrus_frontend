import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor, type ApiError, type components } from "@app/core/api";
import { AWAKE_SERVER } from "@app/testing/awake-server";
import { TokenRenewer, type RenewOutcome } from "./token-renewer";

const URL = "/api/v1/auth/refresh-token";
const SESSION: components["schemas"]["AuthSession"] = {
    user: {
        id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
        email: "ana@example.com",
        name: "Ana",
        role: "MEMBER",
        createdAt: "2026-12-05T10:00:00.000Z",
        emailVerified: true,
    },
    accessToken: "aaa.bbb.ccc",
    tokenType: "Bearer",
    expiresIn: 3600,
};

function problem(status: number, code: string, headers: Record<string, string> = {}) {
    return { body: { error: { code, message: "x" } }, init: { status, statusText: "err", headers } };
}

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(), AWAKE_SERVER],
    });
    return { renewer: TestBed.inject(TokenRenewer), http: TestBed.inject(HttpTestingController) };
}

async function flushMicrotasks() {
    await vi.advanceTimersByTimeAsync(0);
}

function setLocks(value: unknown) {
    Object.defineProperty(navigator, "locks", { value, configurable: true });
}

describe("TokenRenewer", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-14T12:00:00Z"));
        vi.spyOn(Math, "random").mockReturnValue(0.5);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        Reflect.deleteProperty(navigator, "locks");
    });

    it("renueva con POST y cuerpo {} sin ningún refreshToken y devuelve la sesión", async () => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const req = http.expectOne(URL);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual({});
        expect(JSON.stringify(req.request.body)).not.toContain("refreshToken");
        req.flush(SESSION);
        expect(await result).toEqual({ kind: "renewed", session: SESSION });
    });

    it("409 espera 500 ms y reintenta con éxito", async () => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const { body, init } = problem(409, "conflict");
        http.expectOne(URL).flush(body, init);
        await vi.advanceTimersByTimeAsync(499);
        http.expectNone(URL);
        await vi.advanceTimersByTimeAsync(1);
        http.expectOne(URL).flush(SESSION);
        expect((await result).kind).toBe("renewed");
    });

    it("409 tres veces (500 ms y 1 s de espera) termina en failed con el 409", async () => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const { body, init } = problem(409, "conflict");
        http.expectOne(URL).flush(body, init);
        await vi.advanceTimersByTimeAsync(500);
        http.expectOne(URL).flush(body, init);
        await vi.advanceTimersByTimeAsync(999);
        http.expectNone(URL);
        await vi.advanceTimersByTimeAsync(1);
        http.expectOne(URL).flush(body, init);
        const outcome = await result;
        expect(outcome.kind).toBe("failed");
        expect((outcome as { error: ApiError }).error.status).toBe(409);
        http.expectNone(URL);
    });

    it("las esperas del 409 varían un ±20 % para que varias pestañas no choquen", async () => {
        vi.spyOn(Math, "random").mockReturnValue(1);
        const { renewer, http } = setup();
        const result = renewer.request();
        const { body, init } = problem(409, "conflict");
        http.expectOne(URL).flush(body, init);
        await vi.advanceTimersByTimeAsync(599);
        http.expectNone(URL);
        await vi.advanceTimersByTimeAsync(1);
        http.expectOne(URL).flush(SESSION);
        await result;
    });

    it("401 termina como denied", async () => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const { body, init } = problem(401, "unauthorized");
        http.expectOne(URL).flush(body, init);
        expect(await result).toEqual({ kind: "ended", reason: "denied" });
    });

    it.each([
        [400, "invalid_request"],
        [415, "unsupported_media_type"],
    ])("%i termina como unavailable sin reintentar", async (status, code) => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const { body, init } = problem(status, code);
        http.expectOne(URL).flush(body, init);
        expect(await result).toEqual({ kind: "ended", reason: "unavailable" });
        await vi.advanceTimersByTimeAsync(5000);
        http.expectNone(URL);
    });

    it("429 con Retry-After bloquea las siguientes renovaciones sin tráfico hasta que pase el plazo", async () => {
        const { renewer, http } = setup();
        const first = renewer.request();
        const { body, init } = problem(429, "too_many_requests", { "Retry-After": "120" });
        http.expectOne(URL).flush(body, init);
        const outcome = await first;
        expect(outcome.kind).toBe("failed");
        expect((outcome as { error: ApiError }).error.retryAfterSeconds).toBe(120);

        const second = await renewer.request();
        http.expectNone(URL);
        expect(second).toEqual(outcome);

        await vi.advanceTimersByTimeAsync(119_999);
        expect((await renewer.request()).kind).toBe("failed");
        http.expectNone(URL);

        await vi.advanceTimersByTimeAsync(1);
        const third = renewer.request();
        http.expectOne(URL).flush(SESSION);
        expect((await third).kind).toBe("renewed");
    });

    it("429 sin Retry-After bloquea 60 s", async () => {
        const { renewer, http } = setup();
        const first = renewer.request();
        const { body, init } = problem(429, "too_many_requests");
        http.expectOne(URL).flush(body, init);
        await first;
        await vi.advanceTimersByTimeAsync(59_999);
        await renewer.request();
        http.expectNone(URL);
        await vi.advanceTimersByTimeAsync(1);
        const next = renewer.request();
        http.expectOne(URL).flush(SESSION);
        await next;
    });

    it("una renovación correcta limpia el bloqueo", async () => {
        const { renewer, http } = setup();
        const first = renewer.request();
        const { body, init } = problem(429, "too_many_requests", { "Retry-After": "1" });
        http.expectOne(URL).flush(body, init);
        await first;
        await vi.advanceTimersByTimeAsync(1000);
        const ok = renewer.request();
        http.expectOne(URL).flush(SESSION);
        await ok;
        const again = renewer.request();
        http.expectOne(URL).flush(SESSION);
        expect((await again).kind).toBe("renewed");
    });

    it.each([
        [500, "internal_server_error"],
        [503, "service_unavailable"],
        [413, "payload_too_large"],
    ])("%i es failed y no bloquea", async (status, code) => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const { body, init } = problem(status, code);
        http.expectOne(URL).flush(body, init);
        const outcome = await result;
        expect(outcome.kind).toBe("failed");
        expect((outcome as { error: ApiError }).error.status).toBe(status);
        const next = renewer.request();
        http.expectOne(URL).flush(SESSION);
        await next;
    });

    it("sin red es failed con network_error", async () => {
        const { renewer, http } = setup();
        const result = renewer.request();
        http.expectOne(URL).error(new ProgressEvent("error"));
        const outcome = await result;
        expect(outcome.kind).toBe("failed");
        expect((outcome as { error: ApiError }).error.code).toBe("network_error");
    });

    it("tras 70 s sin respuesta cancela la petición y es failed con network_error", async () => {
        const { renewer, http } = setup();
        const result = renewer.request();
        const req = http.expectOne(URL);
        await vi.advanceTimersByTimeAsync(69_999);
        expect(req.cancelled).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        const outcome: RenewOutcome = await result;
        expect(req.cancelled).toBe(true);
        expect(outcome.kind).toBe("failed");
        expect((outcome as { error: ApiError }).error.code).toBe("network_error");
    });

    it("con navigator.locks ejecuta la renovación dentro del bloqueo zx-auth-refresh", async () => {
        const request = vi.fn((_name: string, callback: () => Promise<unknown>) => callback());
        setLocks({ request });
        const { renewer, http } = setup();
        const result = renewer.request();
        await flushMicrotasks();
        expect(request).toHaveBeenCalledExactlyOnceWith("zx-auth-refresh", expect.any(Function));
        http.expectOne(URL).flush(SESSION);
        expect((await result).kind).toBe("renewed");
    });

    it("si el bloqueo no se concede renueva igualmente", async () => {
        setLocks({ request: vi.fn().mockRejectedValue(new Error("denegado")) });
        const { renewer, http } = setup();
        const result = renewer.request();
        await flushMicrotasks();
        http.expectOne(URL).flush(SESSION);
        expect((await result).kind).toBe("renewed");
    });

    it("sin navigator.locks renueva directamente y en la misma pasada", () => {
        const { renewer, http } = setup();
        void renewer.request();
        http.expectOne(URL).flush(SESSION);
    });

    describe("revoke", () => {
        it("envía POST con cuerpo {} a /auth/refresh-token/revoke", async () => {
            const { renewer, http } = setup();
            const done = renewer.revoke();
            const req = http.expectOne("/api/v1/auth/refresh-token/revoke");
            expect(req.request.method).toBe("POST");
            expect(req.request.body).toEqual({});
            req.flush(null, { status: 204, statusText: "No Content" });
            await expect(done).resolves.toBe(true);
        });

        it("devuelve false ante errores del servidor y de la red, sin rechazar", async () => {
            const { renewer, http } = setup();
            const first = renewer.revoke();
            const { body, init } = problem(500, "internal_server_error");
            http.expectOne("/api/v1/auth/refresh-token/revoke").flush(body, init);
            await expect(first).resolves.toBe(false);
            const second = renewer.revoke();
            http.expectOne("/api/v1/auth/refresh-token/revoke").error(new ProgressEvent("error"));
            await expect(second).resolves.toBe(false);
        });

        it("no ejecuta la revocación bloqueada por un 429 de la renovación", async () => {
            const { renewer, http } = setup();
            const first = renewer.request();
            const { body, init } = problem(429, "too_many_requests");
            http.expectOne(URL).flush(body, init);
            await first;
            const done = renewer.revoke();
            http.expectOne("/api/v1/auth/refresh-token/revoke").flush(null, { status: 204, statusText: "No Content" });
            await done;
        });
    });

    describe("con el servidor sin responder desde hace rato", () => {
        const HEALTH = "/api/v1/health";
        const REVOKE = "/api/v1/auth/refresh-token/revoke";
        const OK = { status: "ok", services: { database: "up" } };

        function cold() {
            TestBed.configureTestingModule({
                providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
            });
            return { renewer: TestBed.inject(TokenRenewer), http: TestBed.inject(HttpTestingController) };
        }

        it("no envía la renovación hasta que /health responde", async () => {
            const { renewer, http } = cold();
            const result = renewer.request();
            const health = http.expectOne(HEALTH);
            await vi.advanceTimersByTimeAsync(30_000);
            http.expectNone(URL);
            health.flush(OK);
            await flushMicrotasks();
            http.expectOne(URL).flush(SESSION);
            expect((await result).kind).toBe("renewed");
        });

        it("si el servidor no despierta en 90 s falla con network_error sin haber rotado", async () => {
            const { renewer, http } = cold();
            const result = renewer.request();
            for (let elapsed = 0; elapsed <= 90_000; elapsed += 2000) {
                http.match(HEALTH).forEach((request) => {
                    request.error(new ProgressEvent("error"));
                });
                await vi.advanceTimersByTimeAsync(2000);
            }
            const outcome = await result;
            expect(outcome.kind).toBe("failed");
            expect((outcome as { error: ApiError }).error.code).toBe("network_error");
            http.expectNone(URL);
        });

        it("la revocación también espera a /health y no sale si mientras tanto ya no se quiere", async () => {
            const { renewer, http } = cold();
            let wanted = true;
            const done = renewer.revoke(() => wanted);
            const health = http.expectOne(HEALTH);
            http.expectNone(REVOKE);
            wanted = false;
            health.flush(OK);
            await expect(done).resolves.toBe(false);
            http.expectNone(REVOKE);
        });

        it("una renovación que ya no se quiere tampoco rota el token", async () => {
            const { renewer, http } = cold();
            const result = renewer.request(() => false);
            http.expectOne(HEALTH).flush(OK);
            expect((await result).kind).toBe("failed");
            http.expectNone(URL);
        });
    });

    it("exclusive usa el mismo candado que la renovación y no repite la tarea si falla", async () => {
        const request = vi.fn((_name: string, run: () => Promise<unknown>) => run());
        setLocks({ request });
        const { renewer } = setup();
        const task = vi.fn(() => Promise.reject(new Error("boom")));
        await expect(renewer.exclusive(task)).rejects.toThrow("boom");
        expect(task).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0]?.[0]).toBe("zx-auth-refresh");
    });

    it("si el candado no se concede, exclusive ejecuta la tarea sin él", async () => {
        setLocks({ request: () => Promise.reject(new Error("denegado")) });
        const { renewer } = setup();
        await expect(renewer.exclusive(() => Promise.resolve("ok"))).resolves.toBe("ok");
    });
});
