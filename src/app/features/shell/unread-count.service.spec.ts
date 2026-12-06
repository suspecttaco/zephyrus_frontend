import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ApiError, errorInterceptor } from "@app/core/api";
import { AuthService, authInterceptor } from "@app/core/auth";
import { UnreadCountService } from "./unread-count.service";

const URL = "/api/v1/notificaciones/unread-count";

function setup() {
    const auth = { accessToken: vi.fn(() => "tok"), handleUnauthorized: vi.fn() };
    TestBed.configureTestingModule({
        providers: [
            UnreadCountService,
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    return { auth, service: TestBed.inject(UnreadCountService), http: TestBed.inject(HttpTestingController) };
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
