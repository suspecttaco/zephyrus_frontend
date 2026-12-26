import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { ID } from "../account-fixtures";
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

describe("MovementsApi", () => {
    it("list envía GET /cuentas/{id}/movimientos con la consulta y la sesión", () => {
        const { api, http } = setup();
        api.list(ID, {
            page: 2,
            limit: 20,
            type: "EXPENSE",
            from: "2026-12-01T00:00:00-06:00",
            to: "2026-12-07T00:00:00-06:00",
        }).subscribe();
        const req = http.expectOne((r) => r.url === `/api/v1/cuentas/${ID}/movimientos`);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.get("page")).toBe("2");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.get("type")).toBe("EXPENSE");
        expect(req.request.params.get("from")).toBe("2026-12-01T00:00:00-06:00");
        expect(req.request.params.get("to")).toBe("2026-12-07T00:00:00-06:00");
        expect(req.request.params.has("category")).toBe(false);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("get envía GET /cuentas/{cuenta}/movimientos/{id} sin consulta", () => {
        const { api, http } = setup();
        api.get(ID, "5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e01").subscribe();
        const req = http.expectOne(`/api/v1/cuentas/${ID}/movimientos/5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e01`);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.keys()).toEqual([]);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("create envía POST /cuentas/{id}/movimientos con el cuerpo en centavos", () => {
        const { api, http } = setup();
        api.create(ID, { type: "INCOME", amountInCents: 123450, description: "" }).subscribe();
        const req = http.expectOne(`/api/v1/cuentas/${ID}/movimientos`);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual({ type: "INCOME", amountInCents: 123450, description: "" });
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("update envía PUT /cuentas/{cuenta}/movimientos/{id} con la cuenta elegida en el cuerpo", () => {
        const { api, http } = setup();
        const body = {
            type: "EXPENSE",
            amountInCents: 5_000,
            accountId: "b2",
            description: "x",
            date: "2026-12-06T12:00:00.000Z",
        } as const;
        api.update(ID, "m1", body).subscribe();
        const req = http.expectOne(`/api/v1/cuentas/${ID}/movimientos/m1`);
        expect(req.request.method).toBe("PUT");
        expect(req.request.body).toEqual(body);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("remove envía DELETE /cuentas/{cuenta}/movimientos/{id} y resuelve el 204", () => {
        const { api, http } = setup();
        const done = vi.fn();
        api.remove(ID, "m1").subscribe(done);
        const req = http.expectOne(`/api/v1/cuentas/${ID}/movimientos/m1`);
        expect(req.request.method).toBe("DELETE");
        req.flush(null, { status: 204, statusText: "No Content" });
        expect(done).toHaveBeenCalledOnce();
    });
});
