import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { globalMovement, globalPage } from "./movement-fixtures";
import { MovementsApi } from "./movements-api.service";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(MovementsApi), http: TestBed.inject(HttpTestingController) };
}

describe("MovementsApi.listAll", () => {
    it("envía GET /api/v1/movimientos con la query exacta y la sesión", () => {
        const { api, http } = setup();
        let received: unknown;
        api.listAll({
            page: 2,
            limit: 20,
            includeTotals: "true",
            type: "EXPENSE",
            category: "RENT",
            from: "2026-12-01T00:00:00-06:00",
            to: "2027-01-01T00:00:00-06:00",
            accountIds: "a,b",
            q: "renta",
        }).subscribe((value) => (received = value));
        const req = http.expectOne((r) => r.url === "/api/v1/movimientos");
        expect(req.request.method).toBe("GET");
        expect(Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]))).toEqual({
            page: "2",
            limit: "20",
            includeTotals: "true",
            type: "EXPENSE",
            category: "RENT",
            from: "2026-12-01T00:00:00-06:00",
            to: "2027-01-01T00:00:00-06:00",
            accountIds: "a,b",
            q: "renta",
        });
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
        const page = globalPage([globalMovement()]);
        req.flush(page);
        expect(received).toEqual(page);
    });

    it("sin filtros solo manda lo mínimo y nunca usa rutas por cuenta", () => {
        const { api, http } = setup();
        api.listAll({ page: 1, limit: 20, includeTotals: "true" }).subscribe();
        const req = http.expectOne((r) => r.url === "/api/v1/movimientos");
        expect(req.request.params.keys().sort()).toEqual(["includeTotals", "limit", "page"]);
        expect(req.request.url).not.toMatch(/\/cuentas\/[^/]+/);
    });
});
