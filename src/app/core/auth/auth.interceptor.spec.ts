import { HttpClient, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ApiError, errorInterceptor } from "@app/core/api";
import { firstValueFrom } from "rxjs";
import { authInterceptor } from "./auth.interceptor";
import { AuthService } from "./auth.service";
import { STORAGE } from "./session-store";

const TOKEN = "aaa.bbb.ccc";
const OTHER = "ddd.eee.fff";

function unauthorized() {
    return {
        body: { error: { code: "unauthorized", message: "x" } },
        init: { status: 401, statusText: "Unauthorized" },
    };
}

function setup(token: string | null = TOKEN) {
    const auth = { accessToken: vi.fn(() => token), handleUnauthorized: vi.fn() };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    return { auth, http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController) };
}

describe("authInterceptor", () => {
    it("adjunta Bearer a las peticiones de la API cuando hay token", () => {
        const { http, ctrl } = setup();
        http.get("/api/v1/accounts").subscribe();
        expect(ctrl.expectOne("/api/v1/accounts").request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
    });

    it("conserva el cuerpo y la query sin modificarlos", () => {
        const { http, ctrl } = setup();
        http.post("/api/v1/gastos?x=1", { a: 1 }).subscribe();
        const req = ctrl.expectOne("/api/v1/gastos?x=1");
        expect(req.request.body).toEqual({ a: 1 });
        expect(req.request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
    });

    it("no adjunta nada sin token", () => {
        const { http, ctrl } = setup(null);
        http.get("/api/v1/accounts").subscribe();
        expect(ctrl.expectOne("/api/v1/accounts").request.headers.has("Authorization")).toBe(false);
    });

    it.each(["https://evil.example/api/v1/accounts", "//evil.example/api/v1/x", "/otra/ruta", "/api/v10/x", "/api/v1"])(
        "no adjunta a %s",
        (url) => {
            const { http, ctrl } = setup();
            http.get(url).subscribe();
            expect(ctrl.expectOne(url).request.headers.has("Authorization")).toBe(false);
        },
    );

    it.each(["/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/login?x=1"])(
        "no adjunta a POST %s",
        (url) => {
            const { http, ctrl } = setup();
            http.post(url, {}).subscribe();
            expect(ctrl.expectOne(url).request.headers.has("Authorization")).toBe(false);
        },
    );

    it("no sobrescribe una cabecera Authorization propia", () => {
        const { http, ctrl } = setup();
        http.post("/api/v1/auth/logout", {}, { headers: { Authorization: `Bearer ${OTHER}` } }).subscribe();
        expect(ctrl.expectOne("/api/v1/auth/logout").request.headers.get("Authorization")).toBe(`Bearer ${OTHER}`);
    });

    it("un 401 autenticado llama a handleUnauthorized con el token usado y relanza el mismo ApiError", async () => {
        const { auth, http, ctrl } = setup();
        const result = firstValueFrom(http.get("/api/v1/accounts")).catch((e: unknown) => e);
        const { body, init } = unauthorized();
        ctrl.expectOne("/api/v1/accounts").flush(body, init);
        const error = await result;
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).status).toBe(401);
        expect((error as ApiError).code).toBe("unauthorized");
        expect(auth.handleUnauthorized).toHaveBeenCalledExactlyOnceWith(TOKEN);
    });

    it("el 401 de login o de una petición con su propia cabecera no dispara handleUnauthorized", async () => {
        const { auth, http, ctrl } = setup();
        const login = firstValueFrom(http.post("/api/v1/auth/login", {})).catch((e: unknown) => e);
        const { body, init } = unauthorized();
        ctrl.expectOne("/api/v1/auth/login").flush(body, init);
        await login;
        const logout = firstValueFrom(
            http.post("/api/v1/auth/logout", {}, { headers: { Authorization: `Bearer ${OTHER}` } }),
        ).catch((e: unknown) => e);
        ctrl.expectOne("/api/v1/auth/logout").flush(body, init);
        await logout;
        expect(auth.handleUnauthorized).not.toHaveBeenCalled();
    });

    it("otros errores (403, 500) no disparan handleUnauthorized", async () => {
        const { auth, http, ctrl } = setup();
        const forbidden = firstValueFrom(http.get("/api/v1/a")).catch((e: unknown) => e);
        ctrl.expectOne("/api/v1/a").flush(
            { error: { code: "forbidden", message: "x" } },
            { status: 403, statusText: "F" },
        );
        expect(((await forbidden) as ApiError).code).toBe("forbidden");
        expect(auth.handleUnauthorized).not.toHaveBeenCalled();
    });

    it("un 401 sin token nunca llama a handleUnauthorized", async () => {
        const { auth, http, ctrl } = setup(null);
        const result = firstValueFrom(http.get("/api/v1/accounts")).catch((e: unknown) => e);
        const { body, init } = unauthorized();
        ctrl.expectOne("/api/v1/accounts").flush(body, init);
        await result;
        expect(auth.handleUnauthorized).not.toHaveBeenCalled();
    });
});

describe("authInterceptor con AuthService real", () => {
    function real() {
        const router = { url: "/cuentas", navigate: vi.fn().mockResolvedValue(true) };
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
                provideHttpClientTesting(),
                { provide: STORAGE, useValue: sessionStorage },
                { provide: Router, useValue: router },
            ],
        });
        return {
            auth: TestBed.inject(AuthService),
            http: TestBed.inject(HttpClient),
            ctrl: TestBed.inject(HttpTestingController),
            router,
        };
    }

    async function signIn(auth: AuthService, ctrl: HttpTestingController, token: string) {
        const done = auth.login({ email: "a@b.c", password: "x" });
        ctrl.expectOne("/api/v1/auth/login").flush({
            user: { id: "1", email: "a@b.c", name: "A", role: "MEMBER", createdAt: "2026-01-01T00:00:00Z" },
            accessToken: token,
            tokenType: "Bearer",
            expiresIn: 3600,
        });
        await done;
    }

    beforeEach(() => {
        sessionStorage.clear();
    });

    it("varios 401 simultáneos producen una sola navegación", async () => {
        const { auth, http, ctrl, router } = real();
        await signIn(auth, ctrl, TOKEN);
        const results = [1, 2, 3].map((n) => firstValueFrom(http.get(`/api/v1/r${String(n)}`)).catch(() => null));
        const { body, init } = unauthorized();
        for (const n of [1, 2, 3]) {
            ctrl.expectOne(`/api/v1/r${String(n)}`).flush(body, init);
        }
        await Promise.all(results);
        expect(router.navigate).toHaveBeenCalledTimes(1);
        expect(auth.status()).toBe("anonymous");
    });

    it("un 401 de una petición con un token anterior no cierra la sesión actual", async () => {
        const { auth, http, ctrl, router } = real();
        await signIn(auth, ctrl, TOKEN);
        const pending = firstValueFrom(http.get("/api/v1/lenta")).catch(() => null);
        const old = ctrl.expectOne("/api/v1/lenta");
        expect(old.request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
        await signIn(auth, ctrl, OTHER);
        const { body, init } = unauthorized();
        old.flush(body, init);
        await pending;
        expect(auth.status()).toBe("authenticated");
        expect(auth.accessToken()).toBe(OTHER);
        expect(router.navigate).not.toHaveBeenCalled();
    });
});
