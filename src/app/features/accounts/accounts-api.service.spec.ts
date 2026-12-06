import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import type { Observable } from "rxjs";
import { authInterceptor, AuthService } from "@app/core/auth";
import { AccountsApi } from "./accounts-api.service";

const ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(AccountsApi), http: TestBed.inject(HttpTestingController) };
}

describe("AccountsApi", () => {
    it.each([
        ["list", "GET", "/api/v1/accounts", (api: AccountsApi) => api.list()],
        ["get", "GET", `/api/v1/accounts/${ID}`, (api: AccountsApi) => api.get(ID)],
        ["summary", "GET", `/api/v1/cuentas/${ID}/resumen`, (api: AccountsApi) => api.summary(ID)],
        ["remove", "DELETE", `/api/v1/accounts/${ID}`, (api: AccountsApi) => api.remove(ID)],
    ] as const)("%s llama %s %s con la sesión", (_name, method, url, call) => {
        const { api, http } = setup();
        (call(api) as Observable<unknown>).subscribe();
        const req = http.expectOne(url);
        expect(req.request.method).toBe(method);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
        expect(req.request.body).toBeNull();
    });

    it("create envía POST /accounts con el cuerpo tal cual", () => {
        const { api, http } = setup();
        api.create({ name: "Oro", type: "CREDIT", creditLimitInCents: 123450, cutOffDay: 18 }).subscribe();
        const req = http.expectOne("/api/v1/accounts");
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual({ name: "Oro", type: "CREDIT", creditLimitInCents: 123450, cutOffDay: 18 });
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("update envía PUT /accounts/{id} con el cuerpo mínimo", () => {
        const { api, http } = setup();
        api.update(ID, { name: "Nueva", paymentDueDays: null }).subscribe();
        const req = http.expectOne(`/api/v1/accounts/${ID}`);
        expect(req.request.method).toBe("PUT");
        expect(req.request.body).toEqual({ name: "Nueva", paymentDueDays: null });
    });

    it("codifica el id en la ruta", () => {
        const { api, http } = setup();
        api.get("a/b ?").subscribe();
        http.expectOne("/api/v1/accounts/a%2Fb%20%3F");
    });
});
