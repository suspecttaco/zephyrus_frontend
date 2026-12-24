import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ConnectionMonitor } from "./connection-monitor.service";
import { ServerWake } from "./server-wake.service";

const HEALTH = "/api/v1/health";
const OK = { status: "ok", services: { database: "up" } };

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return {
        wake: TestBed.inject(ServerWake),
        monitor: TestBed.inject(ConnectionMonitor),
        http: TestBed.inject(HttpTestingController),
    };
}

describe("ServerWake", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("con respuesta en los últimos 10 min no sondea", async () => {
        const { wake, monitor, http } = setup();
        monitor.lastAliveAt = Date.now() - 599_999;
        await expect(wake.ensureAwake()).resolves.toBe(true);
        http.expectNone(HEALTH);
    });

    it.each([OK, { status: "degraded", services: { database: "down" } }])(
        "en frío sondea /health y un cuerpo de salud vale: %o",
        async (body) => {
            const { wake, monitor, http } = setup();
            monitor.lastAliveAt = Date.now() - 600_000;
            const awake = wake.ensureAwake();
            http.expectOne(HEALTH).flush(body);
            await expect(awake).resolves.toBe(true);
            expect(monitor.lastAliveAt).toBe(Date.now());
        },
    );

    it.each([
        ["red", null],
        ["502", 502],
        ["503", 503],
        ["429", 429],
        ["cuerpo no válido", 200],
    ])("reintenta a los 2 s ante %s", async (_name, status) => {
        const { wake, http } = setup();
        const awake = wake.ensureAwake();
        const first = http.expectOne(HEALTH);
        if (status === null) {
            first.error(new ProgressEvent("error"));
        } else {
            first.flush("<html></html>", { status, statusText: "x" });
        }
        await vi.advanceTimersByTimeAsync(1999);
        http.expectNone(HEALTH);
        await vi.advanceTimersByTimeAsync(1);
        http.expectOne(HEALTH).flush(OK);
        await expect(awake).resolves.toBe(true);
    });

    it("cada intento dura 45 s como máximo y el total 90 s", async () => {
        const { wake, http } = setup();
        let result: boolean | undefined;
        void wake.ensureAwake().then((value) => (result = value));
        const first = http.expectOne(HEALTH);
        await vi.advanceTimersByTimeAsync(45_000);
        expect(first.cancelled).toBe(true);
        await vi.advanceTimersByTimeAsync(2000);
        const second = http.expectOne(HEALTH);
        await vi.advanceTimersByTimeAsync(42_999);
        expect(result).toBeUndefined();
        await vi.advanceTimersByTimeAsync(1);
        expect(second.cancelled).toBe(true);
        expect(result).toBe(false);
        await vi.advanceTimersByTimeAsync(10_000);
        http.expectNone(HEALTH);
    });

    it("comparte una sola espera y la siguiente vuelve a sondear tras un fallo", async () => {
        const { wake, http } = setup();
        const one = wake.ensureAwake();
        const two = wake.ensureAwake();
        expect(two).toBe(one);
        http.expectOne(HEALTH).flush(OK);
        await one;
        await vi.advanceTimersByTimeAsync(600_000);
        const later = wake.ensureAwake();
        http.expectOne(HEALTH).flush(OK);
        await expect(later).resolves.toBe(true);
    });
});
