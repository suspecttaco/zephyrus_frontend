import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ApiError, errorInterceptor } from "@app/core/api";
import { emptySummary, fullSummary } from "./dashboard-fixtures";
import { DashboardStore } from "./dashboard-store.service";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            DashboardStore,
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    return {
        store: TestBed.inject(DashboardStore),
        http,
        pending: () => http.match((r) => r.url === "/api/v1/tablero"),
        one: (): TestRequest => http.expectOne((r) => r.url === "/api/v1/tablero"),
    };
}

const fail = (request: TestRequest, status: number, code = "internal_server_error") => {
    request.flush({ error: { code, message: "x" } }, { status, statusText: "err" });
};

describe("DashboardStore", () => {
    it("empieza en loading sin contenido y pasa a ready con el resumen", () => {
        const { store, one } = setup();
        expect(store.status()).toBe("loading");
        store.load(30);
        expect(store.status()).toBe("loading");
        one().flush(fullSummary());
        expect(store.status()).toBe("ready");
        expect(store.summary()?.month).toBe("2026-12");
        expect(store.days()).toBe(30);
    });

    it("pide la ventana indicada", () => {
        const { store, one } = setup();
        store.load(7);
        expect(one().request.params.get("upcomingDays")).toBe("7");
        expect(store.days()).toBe(7);
    });

    it("con contenido previo recarga en refreshing y lo conserva hasta que llega la respuesta", () => {
        const { store, one } = setup();
        store.load(30);
        one().flush(emptySummary());
        store.load(30);
        expect(store.status()).toBe("refreshing");
        expect(store.summary()).not.toBeNull();
        one().flush(fullSummary());
        expect(store.status()).toBe("ready");
        expect(store.summary()?.accounts.items).toHaveLength(3);
    });

    it("una respuesta de una generación antigua se descarta (la petición vieja se cancela)", () => {
        const { store, http } = setup();
        store.load(30);
        store.load(90);
        const requests = http.match((r) => r.url === "/api/v1/tablero");
        expect(requests).toHaveLength(2);
        expect(requests[0].cancelled).toBe(true);
        requests[1].flush(fullSummary());
        expect(store.days()).toBe(90);
        expect(store.status()).toBe("ready");
    });

    it("500 sin contenido previo -> error y sin resumen", () => {
        const { store, one } = setup();
        store.load(30);
        fail(one(), 500);
        expect(store.status()).toBe("error");
        expect(store.summary()).toBeNull();
        expect(store.error()).toBeInstanceOf(ApiError);
    });

    it("500 con contenido previo -> ready conservando el resumen y con aviso de recarga", () => {
        const { store, one } = setup();
        store.load(30);
        one().flush(fullSummary());
        store.load(30);
        fail(one(), 500);
        expect(store.status()).toBe("ready");
        expect(store.summary()).not.toBeNull();
        expect(store.refreshError()).toBeInstanceOf(ApiError);
        expect(store.error()).toBeNull();
    });

    it("una recarga correcta limpia el aviso", () => {
        const { store, one } = setup();
        store.load(30);
        one().flush(fullSummary());
        store.load(30);
        fail(one(), 500);
        store.load(30);
        expect(store.refreshError()).toBeNull();
        one().flush(fullSummary());
        expect(store.refreshError()).toBeNull();
    });

    it("un 401 no se traga: queda como error de la API con su código", () => {
        const { store, one } = setup();
        store.load(30);
        fail(one(), 401, "unauthorized");
        expect(store.status()).toBe("error");
        expect((store.error() as ApiError).status).toBe(401);
    });

    it("ngOnDestroy cancela la petición en vuelo", () => {
        const { store, one } = setup();
        store.load(30);
        const request = one();
        store.ngOnDestroy();
        expect(request.cancelled).toBe(true);
    });
});
