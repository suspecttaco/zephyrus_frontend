import { HttpClient, HttpContext } from "@angular/common/http";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ApiError, errorInterceptor } from "@app/core/api";
import { ConnectionMonitor } from "./connection-monitor.service";
import { CONNECTION_PROBE, connectionInterceptor } from "./connection.interceptor";

function setup() {
    const report = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([connectionInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ConnectionMonitor, useValue: { report } },
        ],
    });
    return { report, http: TestBed.inject(HttpClient), controller: TestBed.inject(HttpTestingController) };
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
    return promise.then(
        () => {
            throw new Error("debía fallar");
        },
        (error: unknown) => error as ApiError,
    );
}

describe("connectionInterceptor", () => {
    it("una respuesta correcta de la API reporta alive", () => {
        const { report, http, controller } = setup();
        http.get("/api/v1/accounts").subscribe();
        controller.expectOne("/api/v1/accounts").flush([]);
        expect(report).toHaveBeenCalledExactlyOnceWith({ kind: "alive" });
    });

    it("status 0 reporta unreachable y el error sigue llegando intacto", async () => {
        const { report, http, controller } = setup();
        const result = failure(new Promise((_, reject) => http.get("/api/v1/accounts").subscribe({ error: reject })));
        controller.expectOne("/api/v1/accounts").error(new ProgressEvent("error"), { status: 0 });
        const error = await result;
        expect(error).toBeInstanceOf(ApiError);
        expect(error.code).toBe("network_error");
        expect(report).toHaveBeenCalledExactlyOnceWith({ kind: "unreachable" });
    });

    it.each([502, 503, 504])("%s sin cuerpo del backend reporta unreachable", async (status) => {
        const { report, http, controller } = setup();
        const result = failure(new Promise((_, reject) => http.get("/api/v1/accounts").subscribe({ error: reject })));
        controller.expectOne("/api/v1/accounts").flush("<html></html>", { status, statusText: "x" });
        expect((await result).status).toBe(status);
        expect(report).toHaveBeenCalledExactlyOnceWith({ kind: "unreachable" });
    });

    it("503 con cuerpo del backend reporta alive-error", async () => {
        const { report, http, controller } = setup();
        const result = failure(new Promise((_, reject) => http.get("/api/v1/accounts").subscribe({ error: reject })));
        controller
            .expectOne("/api/v1/accounts")
            .flush({ error: { code: "service_unavailable", message: "down" } }, { status: 503, statusText: "x" });
        expect((await result).code).toBe("service_unavailable");
        expect(report).toHaveBeenCalledExactlyOnceWith({ kind: "alive-error" });
    });

    it.each([400, 401, 404, 409, 429, 500])("%s con cuerpo reporta alive (el servidor responde)", async (status) => {
        const { report, http, controller } = setup();
        const code = status === 429 ? "too_many_requests" : "invalid_request";
        const result = failure(new Promise((_, reject) => http.get("/api/v1/accounts").subscribe({ error: reject })));
        controller.expectOne("/api/v1/accounts").flush({ error: { code, message: "x" } }, { status, statusText: "x" });
        await result;
        expect(report).toHaveBeenCalledExactlyOnceWith({ kind: "alive" });
    });

    it("ignora las URLs ajenas a la API", () => {
        const { report, http, controller } = setup();
        http.get("https://example.com/data").subscribe();
        controller.expectOne("https://example.com/data").flush({});
        expect(report).not.toHaveBeenCalled();
    });

    it("ignora las peticiones marcadas como sondeo", () => {
        const { report, http, controller } = setup();
        http.get("/api/v1/health", { context: new HttpContext().set(CONNECTION_PROBE, true) }).subscribe({
            error: () => undefined,
        });
        controller.expectOne("/api/v1/health").error(new ProgressEvent("error"), { status: 0 });
        expect(report).not.toHaveBeenCalled();
    });

    it("una petición cancelada por el cliente no reporta nada", () => {
        const { report, http, controller } = setup();
        const subscription = http.get("/api/v1/accounts").subscribe();
        subscription.unsubscribe();
        expect(controller.expectOne("/api/v1/accounts").cancelled).toBe(true);
        expect(report).not.toHaveBeenCalled();
    });
});
