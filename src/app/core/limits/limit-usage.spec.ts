import { provideHttpClient, withInterceptors, HttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { dataChangesInterceptor, errorInterceptor } from "@app/core/api";
import { limitUsage } from "./limit-usage";
import { LimitsService } from "./limits.service";

const USAGE_URL = "/api/v1/limites";

async function setup() {
    TestBed.overrideProvider(LimitsService, { useFactory: () => new LimitsService(), deps: [] });
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([dataChangesInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const client = TestBed.inject(HttpClient);
    const usage = TestBed.runInInjectionContext(() => limitUsage({ resources: ["recurring_payments"] }));
    const settle = async () => {
        TestBed.tick();
        for (let i = 0; i < 6; i++) {
            await Promise.resolve();
        }
        TestBed.tick();
    };
    const answer = async (used: number) => {
        http.expectOne(USAGE_URL).flush({
            writes: null,
            resources: [{ resource: "recurring_payments", used, limit: 100 }],
        });
        await settle();
    };
    const write = async (method: string, url: string, status = 200) => {
        client.request(method, url, { body: {} }).subscribe({ error: () => undefined });
        http.expectOne(url).flush({}, { status, statusText: "s" });
        await settle();
    };
    await settle();
    return { http, usage, answer, write };
}

afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
});

describe("uso tras una escritura", () => {
    it.each(["POST", "PUT", "PATCH", "DELETE"])(
        "un %s vuelve a pedir el uso y actualiza el bloqueo",
        async (method) => {
            const env = await setup();
            await env.answer(99);
            expect(env.usage.full()).toBe(false);
            await env.write(method, "/api/v1/pagos-recurrentes/x");
            await env.answer(100);
            expect(env.usage.full()).toBe(true);
            await env.write(method, "/api/v1/pagos-recurrentes/x");
            await env.answer(99);
            expect(env.usage.blockedBy()).toBeNull();
        },
    );

    it("un rechazo también lo vuelve a pedir", async () => {
        const env = await setup();
        await env.answer(99);
        await env.write("POST", "/api/v1/pagos-recurrentes", 409);
        await env.answer(100);
        expect(env.usage.full()).toBe(true);
    });

    it("una consulta anterior a la escritura no se reutiliza ni pisa a la nueva", async () => {
        const env = await setup();
        const stale = env.http.expectOne(USAGE_URL);
        await env.write("DELETE", "/api/v1/pagos-recurrentes/x");
        await env.answer(99);
        stale.flush({ writes: null, resources: [{ resource: "recurring_payments", used: 100, limit: 100 }] });
        await Promise.resolve();
        expect(env.usage.full()).toBe(false);
    });

    it.each([
        ["GET", "/api/v1/cuentas"],
        ["POST", "/api/v1/auth/refresh"],
        ["POST", "/api/v1/compras-plazos/simular"],
        ["PATCH", "/api/v1/notificaciones/x/leida"],
    ])("%s %s no lo vuelve a pedir", async (method, url) => {
        const env = await setup();
        await env.answer(1);
        await env.write(method, url);
        env.http.expectNone(USAGE_URL);
    });
});
