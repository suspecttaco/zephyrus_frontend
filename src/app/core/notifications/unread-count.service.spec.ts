import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ApiError, errorInterceptor } from "@app/core/api";
import { AuthService, authInterceptor } from "@app/core/auth";
import { UnreadCountService } from "./unread-count.service";

const URL = "/api/v1/notificaciones/unread-count";

function setup() {
    const user = signal<{ id: string } | null>({ id: "u1" });
    const auth = { accessToken: vi.fn(() => "tok"), handleUnauthorized: vi.fn(), user };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    return { auth, user, service: TestBed.inject(UnreadCountService), http: TestBed.inject(HttpTestingController) };
}

describe("UnreadCountService", () => {
    it("empieza sin contador y en reposo", () => {
        const { service } = setup();
        expect(service.count()).toBeNull();
        expect(service.status()).toBe("idle");
    });

    it("refresh pide GET /notificaciones/unread-count con Bearer y guarda el número", async () => {
        const { service, http } = setup();
        const pending = service.refresh();
        expect(service.status()).toBe("loading");
        const req = http.expectOne(URL);
        expect(req.request.method).toBe("GET");
        expect(req.request.headers.get("Authorization")).toBe("Bearer tok");
        req.flush({ unreadCount: 3 });
        await pending;
        expect(service.count()).toBe(3);
        expect(service.status()).toBe("idle");
        http.verify();
    });

    it("una respuesta obsoleta se ignora", async () => {
        const { service, http } = setup();
        const first = service.refresh();
        const second = service.refresh();
        const [one, two] = http.match(URL);
        two.flush({ unreadCount: 7 });
        await second;
        one.flush({ unreadCount: 1 });
        await first;
        expect(service.count()).toBe(7);
        expect(service.status()).toBe("idle");
    });

    it("un error conserva el último valor y marca status=error con el ApiError", async () => {
        const { service, http } = setup();
        const ok = service.refresh();
        http.expectOne(URL).flush({ unreadCount: 4 });
        await ok;
        const failing = service.refresh();
        http.expectOne(URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await failing;
        expect(service.count()).toBe(4);
        expect(service.status()).toBe("error");
        expect(service.error()).toBeInstanceOf(ApiError);
    });

    it("sin red deja el contador en null y status=error", async () => {
        const { service, http } = setup();
        const pending = service.refresh();
        http.expectOne(URL).error(new ProgressEvent("error"));
        await pending;
        expect(service.count()).toBeNull();
        expect(service.status()).toBe("error");
        expect((service.error() as ApiError).code).toBe("network_error");
    });

    it("un 401 pasa por el interceptor: handleUnauthorized recibe el token usado", async () => {
        const { auth, service, http } = setup();
        const pending = service.refresh();
        http.expectOne(URL).flush({ error: { code: "unauthorized", message: "x" } }, { status: 401, statusText: "x" });
        await pending;
        expect(auth.handleUnauthorized).toHaveBeenCalledWith("tok");
        expect(service.status()).toBe("error");
    });
});

function hide(state: "visible" | "hidden"): void {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
}

describe("UnreadCountService: ajuste y reinicio", () => {
    it("adjust mueve el contador, nunca por debajo de 0 y sin contador no inventa uno", () => {
        const { service } = setup();
        service.adjust(-1);
        expect(service.count()).toBeNull();
        service.count.set(2);
        service.adjust(-1);
        expect(service.count()).toBe(1);
        service.adjust(-5);
        expect(service.count()).toBe(0);
        service.adjust(1);
        expect(service.count()).toBe(1);
    });

    it("reset vacía el contador y descarta una respuesta en vuelo", async () => {
        const { service, http } = setup();
        const pending = service.refresh();
        service.reset();
        http.expectOne(URL).flush({ unreadCount: 9 });
        await pending;
        expect(service.count()).toBeNull();
        expect(service.status()).toBe("idle");
    });

    it("al cambiar de usuario el contador se reinicia", async () => {
        const { service, user, http } = setup();
        const pending = service.refresh();
        http.expectOne(URL).flush({ unreadCount: 4 });
        await pending;
        expect(service.count()).toBe(4);
        user.set({ id: "u2" });
        TestBed.tick();
        expect(service.count()).toBeNull();
    });

    it("al perder la sesión el contador se reinicia y el sondeo se detiene", () => {
        vi.useFakeTimers();
        const { service, user, http } = setup();
        service.startPolling();
        user.set(null);
        TestBed.tick();
        expect(service.count()).toBeNull();
        vi.advanceTimersByTime(180_000);
        http.expectNone(URL);
        expect(vi.getTimerCount()).toBe(0);
        vi.useRealTimers();
    });
});

describe("UnreadCountService: sondeo", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        Reflect.deleteProperty(document, "visibilityState");
        vi.useRealTimers();
    });

    async function flushOne(http: HttpTestingController, count: number) {
        http.expectOne(URL).flush({ unreadCount: count });
        await vi.advanceTimersByTimeAsync(0);
    }

    it("pide el contador cada 60 s con la pestaña visible y no antes", async () => {
        const { service, http } = setup();
        service.startPolling();
        service.startPolling();
        await vi.advanceTimersByTimeAsync(59_999);
        http.expectNone(URL);
        await vi.advanceTimersByTimeAsync(1);
        await flushOne(http, 1);
        await vi.advanceTimersByTimeAsync(60_000);
        await flushOne(http, 2);
        expect(service.count()).toBe(2);
        service.stopPolling();
    });

    it("con la pestaña oculta no sondea y al volver tras 60 s refresca de inmediato", async () => {
        const { service, http } = setup();
        service.startPolling();
        const first = service.refresh({ quiet: true });
        await flushOne(http, 1);
        await first;
        hide("hidden");
        await vi.advanceTimersByTimeAsync(180_000);
        http.expectNone(URL);
        hide("visible");
        await flushOne(http, 5);
        expect(service.count()).toBe(5);
        service.stopPolling();
    });

    it("volver antes de 60 s desde la última respuesta no pide nada", async () => {
        const { service, http } = setup();
        service.startPolling();
        const first = service.refresh({ quiet: true });
        await flushOne(http, 1);
        await first;
        hide("hidden");
        await vi.advanceTimersByTimeAsync(20_000);
        hide("visible");
        http.expectNone(URL);
        service.stopPolling();
    });

    it("un error del sondeo es silencioso: conserva el contador y no cambia status ni error", async () => {
        const { service, http } = setup();
        service.count.set(4);
        service.startPolling();
        await vi.advanceTimersByTimeAsync(60_000);
        http.expectOne(URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await vi.advanceTimersByTimeAsync(0);
        expect(service.count()).toBe(4);
        expect(service.status()).toBe("idle");
        expect(service.error()).toBeNull();
        service.stopPolling();
    });

    it("un refresco silencioso que triunfa limpia un error anterior", async () => {
        const { service, http } = setup();
        const failing = service.refresh();
        http.expectOne(URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await failing;
        expect(service.status()).toBe("error");
        const quiet = service.refresh({ quiet: true });
        expect(service.status()).toBe("error");
        http.expectOne(URL).flush({ unreadCount: 2 });
        await quiet;
        expect(service.status()).toBe("idle");
        expect(service.error()).toBeNull();
    });

    it("refreshed$ emite la cuenta, la anterior y el motivo", async () => {
        const { service, http } = setup();
        const events: unknown[] = [];
        service.refreshed$.subscribe((event) => events.push(event));
        const first = service.refresh({ reason: "manual" });
        http.expectOne(URL).flush({ unreadCount: 1 });
        await first;
        const second = service.refresh({ quiet: true, reason: "push" });
        http.expectOne(URL).flush({ unreadCount: 3 });
        await second;
        expect(events).toEqual([
            { count: 1, previous: null, reason: "manual" },
            { count: 3, previous: 1, reason: "push" },
        ]);
    });

    it("stopPolling deja el servicio sin temporizadores ni oyentes", async () => {
        const { service, http } = setup();
        const baseline = vi.getTimerCount();
        service.startPolling();
        expect(vi.getTimerCount()).toBeGreaterThan(baseline);
        service.stopPolling();
        expect(vi.getTimerCount()).toBe(baseline);
        await vi.advanceTimersByTimeAsync(300_000);
        hide("visible");
        http.expectNone(URL);
    });
});
