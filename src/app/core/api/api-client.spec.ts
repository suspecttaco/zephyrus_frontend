import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { firstValueFrom } from "rxjs";
import { expectTypeOf } from "vitest";
import { ApiClient, type ResponseBody } from "./api-client";
import { API_BASE_URL } from "./api-config";
import type { components } from "./generated/schema";

describe("ApiClient", () => {
    let api: ApiClient;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        api = TestBed.inject(ApiClient);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        http.verify();
    });

    it("get('/health') pide /api/v1/health con GET", () => {
        api.get("/health").subscribe();
        const req = http.expectOne("/api/v1/health");
        expect(req.request.method).toBe("GET");
        req.flush({});
    });

    it("post('/auth/login') envía el cuerpo y devuelve la sesión tipada", async () => {
        const session: components["schemas"]["AuthSession"] = {
            accessToken: "token-de-prueba",
            tokenType: "Bearer",
            expiresIn: 3600,
            user: {
                id: "00000000-0000-4000-8000-000000000000",
                email: "ana@example.com",
                name: "Ana",
                role: "MEMBER",
                createdAt: "2026-01-01T00:00:00.000Z",
                emailVerified: true,
            },
        };
        const result = firstValueFrom(api.post("/auth/login", { body: { email: "ana@example.com", password: "x" } }));
        const req = http.expectOne("/api/v1/auth/login");
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual({ email: "ana@example.com", password: "x" });
        req.flush(session);
        const body = await result;
        expect(body.accessToken).toBe("token-de-prueba");
        expectTypeOf(body).toEqualTypeOf<components["schemas"]["AuthSession"]>();
    });

    it("sustituye los parámetros de ruta con encodeURIComponent", () => {
        api.get("/accounts/{id}", { params: { path: { id: "a/b c" } } }).subscribe();
        http.expectOne("/api/v1/accounts/a%2Fb%20c").flush({});
    });

    it("omite undefined y null en query, repite arreglos y serializa booleanos", () => {
        const query = { limit: 5, from: undefined, to: null, ids: ["a", "b"], active: true, off: false };
        api.get("/accounts/{accountId}/movements", {
            params: { path: { accountId: "x" }, query: query as never },
        }).subscribe();
        const req = http.expectOne((r) => r.url === "/api/v1/accounts/x/movements");
        expect(req.request.params.keys().sort()).toEqual(["active", "ids", "limit", "off"]);
        expect(req.request.params.getAll("ids")).toEqual(["a", "b"]);
        expect(req.request.params.get("limit")).toBe("5");
        expect(req.request.params.get("active")).toBe("true");
        expect(req.request.params.get("off")).toBe("false");
        req.flush({});
    });

    it("emite undefined en una respuesta 204", async () => {
        const result = firstValueFrom(api.delete("/accounts/{id}", { params: { path: { id: "1" } } }));
        const req = http.expectOne("/api/v1/accounts/1");
        expect(req.request.method).toBe("DELETE");
        req.flush(null, { status: 204, statusText: "No Content" });
        await expect(result).resolves.toBeUndefined();
        expectTypeOf<ResponseBody<"/accounts/{id}", "delete">>().toBeUndefined();
    });

    it("no añade Authorization ni withCredentials", () => {
        api.get("/health").subscribe();
        const req = http.expectOne("/api/v1/health");
        expect(req.request.headers.has("Authorization")).toBe(false);
        expect(req.request.withCredentials).toBe(false);
        req.flush({});
    });

    it("envía los encabezados indicados", () => {
        api.post("/accounts", {
            body: { name: "Nómina", type: "DEBIT" },
            headers: { "Idempotency-Key": "k-1" },
        }).subscribe();
        const req = http.expectOne("/api/v1/accounts");
        expect(req.request.headers.get("Idempotency-Key")).toBe("k-1");
        req.flush({});
    });

    it("usa el API_BASE_URL sobrescrito", () => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                { provide: API_BASE_URL, useValue: "http://api.local/api/v1" },
            ],
        });
        const client = TestBed.inject(ApiClient);
        const controller = TestBed.inject(HttpTestingController);
        client.get("/health").subscribe();
        controller.expectOne("http://api.local/api/v1/health").flush({});
        http = controller;
    });

    it("rechaza en compilación rutas, métodos y cuerpos incorrectos", () => {
        const neverCalled = (_calls: () => void) => undefined;
        neverCalled(() => {
            // @ts-expect-error la ruta no existe en el OpenAPI
            api.get("/no-existe");
            // @ts-expect-error la ruta existe pero no admite PUT
            api.put("/health");
            // @ts-expect-error propiedad desconocida en el cuerpo
            api.post("/auth/login", { body: { email: "a@b.c", password: "x", extra: 1 } });
            // @ts-expect-error falta una propiedad obligatoria del cuerpo
            api.post("/auth/login", { body: { email: "a@b.c" } });
            // @ts-expect-error falta el cuerpo obligatorio
            api.post("/auth/login");
            // @ts-expect-error falta el parámetro de ruta obligatorio
            api.get("/accounts/{id}");
            // @ts-expect-error params.path sin la clave obligatoria
            api.get("/accounts/{id}", { params: { path: {} } });
        });
    });

    it("tipa la respuesta de getCurrentUser", async () => {
        const result = firstValueFrom(api.get("/auth/me"));
        http.expectOne("/api/v1/auth/me").flush({ id: "1" });
        expectTypeOf(await result).toEqualTypeOf<components["schemas"]["User"]>();
    });
});
