import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { NOMINA_ID, VISA_ID } from "./cutoff-fixtures";
import { CutoffsApi } from "./cutoffs-api.service";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(CutoffsApi), http: TestBed.inject(HttpTestingController) };
}

const BASE = "/api/v1";

describe("CutoffsApi", () => {
    it("list envía GET /cuentas/cortes sin parámetros y con la sesión", () => {
        const { api, http } = setup();
        api.list().subscribe();
        const req = http.expectOne(`${BASE}/cuentas/cortes`);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.keys()).toEqual([]);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("cycle envía página y límite y omite cutOffDate cuando no hace falta", () => {
        const { api, http } = setup();
        api.cycle(VISA_ID, { page: 1, limit: 20 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/cuentas/${VISA_ID}/ciclos`);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.get("page")).toBe("1");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.has("cutOffDate")).toBe(false);
    });

    it("cycle con cutOffDate lo envía tal cual y una cadena vacía no", () => {
        const { api, http } = setup();
        api.cycle(VISA_ID, { cutOffDate: "2026-11-15", page: 2, limit: 20 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/cuentas/${VISA_ID}/ciclos`);
        expect(req.request.params.get("cutOffDate")).toBe("2026-11-15");
        expect(req.request.params.get("page")).toBe("2");
        api.cycle(VISA_ID, { cutOffDate: "", page: 1, limit: 20 }).subscribe();
        const second = http.expectOne((r) => r.url === `${BASE}/cuentas/${VISA_ID}/ciclos`);
        expect(second.request.params.has("cutOffDate")).toBe(false);
    });

    it("payments envía GET con página y límite y sin from, to, sortBy ni order", () => {
        const { api, http } = setup();
        api.payments(VISA_ID, { page: 3, limit: 20 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/cuentas/${VISA_ID}/pagos`);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.keys().sort()).toEqual(["limit", "page"]);
        expect(req.request.params.get("page")).toBe("3");
    });

    it("pay envía POST con el cuerpo exacto en centavos", () => {
        const { api, http } = setup();
        const body = { sourceAccountId: NOMINA_ID, amountInCents: 50_000, description: "Parcial" };
        api.pay(VISA_ID, body).subscribe();
        const req = http.expectOne(`${BASE}/cuentas/${VISA_ID}/pagos`);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual(body);
    });
});
