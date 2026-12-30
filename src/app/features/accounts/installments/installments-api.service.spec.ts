import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { CARD_ID, PURCHASE_ID } from "./installment-fixtures";
import { InstallmentsApi } from "./installments-api.service";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(InstallmentsApi), http: TestBed.inject(HttpTestingController) };
}

const BASE = "/api/v1/compras-plazos";

describe("InstallmentsApi", () => {
    it("list envía GET con cuenta, activa, página y límite y la sesión", () => {
        const { api, http } = setup();
        api.list({ cuenta: CARD_ID, page: 2, limit: 20, activa: "true" }).subscribe();
        const req = http.expectOne((r) => r.url === BASE);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.get("cuenta")).toBe(CARD_ID);
        expect(req.request.params.get("page")).toBe("2");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.get("activa")).toBe("true");
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("list sin activa no envía el parámetro", () => {
        const { api, http } = setup();
        api.list({ cuenta: CARD_ID, page: 1, limit: 20 }).subscribe();
        expect(http.expectOne((r) => r.url === BASE).request.params.has("activa")).toBe(false);
    });

    it("get pide GET /compras-plazos/{id}", () => {
        const { api, http } = setup();
        api.get(PURCHASE_ID).subscribe();
        const req = http.expectOne(`${BASE}/${PURCHASE_ID}`);
        expect(req.request.method).toBe("GET");
    });

    it("create envía POST con el cuerpo exacto en centavos", () => {
        const { api, http } = setup();
        const body = {
            accountId: CARD_ID,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
            monthlyPaymentInCents: 50_000,
        };
        api.create(body).subscribe();
        const req = http.expectOne(BASE);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual(body);
    });

    it("cancel envía POST con cuerpo vacío a su ruta en español y no existe llamada de pago", () => {
        const { api, http } = setup();
        expect("pay" in api).toBe(false);
        api.cancel(PURCHASE_ID).subscribe();
        const cancel = http.expectOne(`${BASE}/${PURCHASE_ID}/cancelar`);
        expect(cancel.request.method).toBe("POST");
        expect(cancel.request.body).toEqual({});
    });

    it("advance envía {count} o {amountInCents}, nunca ambos", () => {
        const { api, http } = setup();
        api.advance(PURCHASE_ID, { count: 2 }).subscribe();
        expect(http.expectOne(`${BASE}/${PURCHASE_ID}/adelantar`).request.body).toEqual({ count: 2 });
        api.advance(PURCHASE_ID, { amountInCents: 60_000 }).subscribe();
        expect(http.expectOne(`${BASE}/${PURCHASE_ID}/adelantar`).request.body).toEqual({ amountInCents: 60_000 });
    });

    it("edit envía PATCH con solo los campos cambiados", () => {
        const { api, http } = setup();
        api.edit(PURCHASE_ID, { category: null }).subscribe();
        const req = http.expectOne(`${BASE}/${PURCHASE_ID}`);
        expect([req.request.method, req.request.body]).toEqual(["PATCH", { category: null }]);
    });

    it("la simulación del alta y las dos operaciones de asiento usan su ruta, verbo y cuerpo", () => {
        const { api, http } = setup();
        const body = {
            accountId: CARD_ID,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
            monthlyPaymentInCents: 50_000,
            postedDate: "2026-12-01",
        };
        api.preview(body).subscribe();
        api.previewPostingDate(PURCHASE_ID, "2026-12-02").subscribe();
        api.changePostingDate(PURCHASE_ID, "2026-12-03").subscribe();
        const preview = http.expectOne(`${BASE}/simular`);
        expect([preview.request.method, preview.request.body]).toEqual(["POST", body]);
        const check = http.expectOne(`${BASE}/${PURCHASE_ID}/fecha-asiento/simular`);
        expect([check.request.method, check.request.body]).toEqual(["POST", { postedDate: "2026-12-02" }]);
        const change = http.expectOne(`${BASE}/${PURCHASE_ID}/fecha-asiento`);
        expect([change.request.method, change.request.body]).toEqual(["PUT", { postedDate: "2026-12-03" }]);
    });
});
