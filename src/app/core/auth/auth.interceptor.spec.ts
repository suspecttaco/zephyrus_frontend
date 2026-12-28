import { HttpClient, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ApiError, errorInterceptor } from "@app/core/api";
import { firstValueFrom } from "rxjs";
import { authInterceptor } from "./auth.interceptor";
import { AuthService, type UnauthorizedResolution } from "./auth.service";
import { AWAKE_SERVER } from "@app/testing/awake-server";
import { HINT_STORAGE } from "./session-hint";
import { STORAGE } from "./session-store";

const TOKEN = "aaa.bbb.ccc";
const OTHER = "ddd.eee.fff";
const NEXT = "ggg.hhh.iii";

function unauthorized() {
    return {
        body: { error: { code: "unauthorized", message: "x" } },
        init: { status: 401, statusText: "Unauthorized" },
    };
}

function settle(): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

function setup(token: string | null = TOKEN, resolution: UnauthorizedResolution = { kind: "token", token: NEXT }) {
    const auth = {
        accessToken: vi.fn(() => token),
        handleUnauthorized: vi.fn().mockResolvedValue(resolution),
        expire: vi.fn(),
    };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    return { auth, http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController) };
}

const ACCESS = [{ outlets: { primary: ["acceso"], modal: null } }];

describe("authInterceptor", () => {
    it("adjunta Bearer a las peticiones de la API cuando hay token", () => {
        const { http, ctrl } = setup();
        http.get("/api/v1/cuentas").subscribe();
        expect(ctrl.expectOne("/api/v1/cuentas").request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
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
        http.get("/api/v1/cuentas").subscribe();
        expect(ctrl.expectOne("/api/v1/cuentas").request.headers.has("Authorization")).toBe(false);
    });

    it.each(["https://evil.example/api/v1/cuentas", "//evil.example/api/v1/x", "/otra/ruta", "/api/v10/x", "/api/v1"])(
        "no adjunta a %s",
        (url) => {
            const { http, ctrl } = setup();
            http.get(url).subscribe();
            expect(ctrl.expectOne(url).request.headers.has("Authorization")).toBe(false);
        },
    );

    it.each([
        "/api/v1/auth/login",
        "/api/v1/auth/register",
        "/api/v1/auth/login?x=1",
        "/api/v1/auth/refresh-token",
        "/api/v1/auth/refresh-token/revoke",
    ])("no adjunta Authorization a POST %s aunque haya token", (url) => {
        const { http, ctrl } = setup();
        http.post(url, {}).subscribe();
        expect(ctrl.expectOne(url).request.headers.has("Authorization")).toBe(false);
    });

    it("no sobrescribe una cabecera Authorization propia", () => {
        const { http, ctrl } = setup();
        http.post("/api/v1/auth/logout", {}, { headers: { Authorization: `Bearer ${OTHER}` } }).subscribe();
        expect(ctrl.expectOne("/api/v1/auth/logout").request.headers.get("Authorization")).toBe(`Bearer ${OTHER}`);
    });

    describe("withCredentials", () => {
        it.each([
            "/api/v1/auth/login",
            "/api/v1/auth/register",
            "/api/v1/auth/refresh-token",
            "/api/v1/auth/refresh-token/revoke",
            "/api/v1/auth/logout",
            "/api/v1/auth/refresh-token?x=1",
        ])("POST %s va con credenciales", (url) => {
            const { http, ctrl } = setup();
            http.post(url, {}).subscribe();
            expect(ctrl.expectOne(url).request.withCredentials).toBe(true);
        });

        it.each(["/api/v1/cuentas", "/api/v1/auth/me", "/api/v1/auth/refresh-token/other"])(
            "GET %s no lleva credenciales",
            (url) => {
                const { http, ctrl } = setup();
                http.get(url).subscribe();
                expect(ctrl.expectOne(url).request.withCredentials).toBe(false);
            },
        );

        it("otras rutas de la API con POST tampoco las llevan", () => {
            const { http, ctrl } = setup();
            http.post("/api/v1/cuentas", {}).subscribe();
            expect(ctrl.expectOne("/api/v1/cuentas").request.withCredentials).toBe(false);
        });

        it.each([
            "https://evil.example/api/v1/auth/refresh-token",
            "//evil.example/api/v1/auth/refresh-token",
            "/api/v10/auth/refresh-token",
        ])("nunca hacia otro origen: %s", (url) => {
            const { http, ctrl } = setup();
            http.post(url, {}).subscribe();
            expect(ctrl.expectOne(url).request.withCredentials).toBe(false);
        });
    });

    describe("401 con renovación", () => {
        it("renueva y repite la misma petición una vez con el Bearer nuevo, con cuerpo y cabeceras intactos", async () => {
            const { auth, http, ctrl } = setup();
            const result = firstValueFrom(
                http.post("/api/v1/gastos", { monto: 100 }, { headers: { "Idempotency-Key": "k-1" } }),
            );
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/gastos").flush(body, init);
            await settle();
            expect(auth.handleUnauthorized).toHaveBeenCalledExactlyOnceWith(TOKEN);
            const retry = ctrl.expectOne("/api/v1/gastos");
            expect(retry.request.method).toBe("POST");
            expect(retry.request.body).toEqual({ monto: 100 });
            expect(retry.request.headers.get("Idempotency-Key")).toBe("k-1");
            expect(retry.request.headers.get("Authorization")).toBe(`Bearer ${NEXT}`);
            retry.flush({ ok: true });
            await expect(result).resolves.toEqual({ ok: true });
            expect(auth.expire).not.toHaveBeenCalled();
        });

        it("un GET se repite igual", async () => {
            const { http, ctrl } = setup();
            const result = firstValueFrom(http.get("/api/v1/cuentas?x=1"));
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/cuentas?x=1").flush(body, init);
            await settle();
            ctrl.expectOne("/api/v1/cuentas?x=1").flush([1]);
            await expect(result).resolves.toEqual([1]);
        });

        it("si el reintento también da 401 llama a expire(), no vuelve a renovar y relanza ese ApiError", async () => {
            const { auth, http, ctrl } = setup();
            const result = firstValueFrom(http.get("/api/v1/cuentas")).catch((e: unknown) => e);
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/cuentas").flush(body, init);
            await settle();
            ctrl.expectOne("/api/v1/cuentas").flush(body, init);
            const error = await result;
            expect(error).toBeInstanceOf(ApiError);
            expect((error as ApiError).status).toBe(401);
            expect(auth.handleUnauthorized).toHaveBeenCalledTimes(1);
            expect(auth.expire).toHaveBeenCalledTimes(1);
            ctrl.expectNone("/api/v1/cuentas");
        });

        it("un error distinto de 401 en el reintento no cierra la sesión", async () => {
            const { auth, http, ctrl } = setup();
            const result = firstValueFrom(http.get("/api/v1/cuentas")).catch((e: unknown) => e);
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/cuentas").flush(body, init);
            await settle();
            ctrl.expectOne("/api/v1/cuentas").flush(
                { error: { code: "internal_server_error", message: "x" } },
                { status: 500, statusText: "E" },
            );
            expect(((await result) as ApiError).status).toBe(500);
            expect(auth.expire).not.toHaveBeenCalled();
        });

        it("con ended relanza el 401 original y no repite la petición", async () => {
            const { auth, http, ctrl } = setup(TOKEN, { kind: "ended" });
            const result = firstValueFrom(http.get("/api/v1/cuentas")).catch((e: unknown) => e);
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/cuentas").flush(body, init);
            const error = await result;
            expect((error as ApiError).status).toBe(401);
            expect((error as ApiError).code).toBe("unauthorized");
            ctrl.expectNone("/api/v1/cuentas");
            expect(auth.expire).not.toHaveBeenCalled();
        });

        it("con failed relanza el ApiError de la renovación, no el 401", async () => {
            const renewalError = new ApiError(0, "network_error", "Network error");
            const { http, ctrl } = setup(TOKEN, { kind: "failed", error: renewalError });
            const result = firstValueFrom(http.get("/api/v1/cuentas")).catch((e: unknown) => e);
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/cuentas").flush(body, init);
            expect(await result).toBe(renewalError);
            ctrl.expectNone("/api/v1/cuentas");
        });

        it("el 401 de login, registro, renovación, revocación o de una petición con su propia cabecera no renueva", async () => {
            const { auth, http, ctrl } = setup();
            const { body, init } = unauthorized();
            for (const url of [
                "/api/v1/auth/login",
                "/api/v1/auth/register",
                "/api/v1/auth/refresh-token",
                "/api/v1/auth/refresh-token/revoke",
            ]) {
                const result = firstValueFrom(http.post(url, {})).catch((e: unknown) => e);
                ctrl.expectOne(url).flush(body, init);
                await result;
            }
            const logout = firstValueFrom(
                http.post("/api/v1/auth/logout", {}, { headers: { Authorization: `Bearer ${OTHER}` } }),
            ).catch((e: unknown) => e);
            ctrl.expectOne("/api/v1/auth/logout").flush(body, init);
            await logout;
            expect(auth.handleUnauthorized).not.toHaveBeenCalled();
            expect(auth.expire).not.toHaveBeenCalled();
        });

        it("un 403 o un 500 no renuevan ni cierran", async () => {
            const { auth, http, ctrl } = setup();
            const forbidden = firstValueFrom(http.get("/api/v1/a")).catch((e: unknown) => e);
            ctrl.expectOne("/api/v1/a").flush(
                { error: { code: "forbidden", message: "x" } },
                { status: 403, statusText: "F" },
            );
            expect(((await forbidden) as ApiError).code).toBe("forbidden");
            expect(auth.handleUnauthorized).not.toHaveBeenCalled();
            expect(auth.expire).not.toHaveBeenCalled();
        });

        it("un 401 sin token nunca llama a handleUnauthorized", async () => {
            const { auth, http, ctrl } = setup(null);
            const result = firstValueFrom(http.get("/api/v1/cuentas")).catch((e: unknown) => e);
            const { body, init } = unauthorized();
            ctrl.expectOne("/api/v1/cuentas").flush(body, init);
            await result;
            expect(auth.handleUnauthorized).not.toHaveBeenCalled();
        });

        it("un 401 de otro origen no renueva", async () => {
            const { auth, http, ctrl } = setup();
            const url = "https://otro.example/api/v1/cuentas";
            const result = firstValueFrom(http.get(url)).catch((e: unknown) => e);
            const { body, init } = unauthorized();
            ctrl.expectOne(url).flush(body, init);
            await result;
            expect(auth.handleUnauthorized).not.toHaveBeenCalled();
        });
    });
});

describe("authInterceptor con AuthService real", () => {
    const REFRESH = "/api/v1/auth/refresh-token";

    function real() {
        const router = { url: "/cuentas", navigate: vi.fn().mockResolvedValue(true) };
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
                provideHttpClientTesting(),
                { provide: STORAGE, useValue: sessionStorage },
                { provide: HINT_STORAGE, useValue: localStorage },
                { provide: Router, useValue: router },
                AWAKE_SERVER,
            ],
        });
        return {
            auth: TestBed.inject(AuthService),
            http: TestBed.inject(HttpClient),
            ctrl: TestBed.inject(HttpTestingController),
            router,
        };
    }

    function sessionBody(token: string) {
        return {
            user: {
                id: "1",
                email: "a@b.c",
                name: "A",
                role: "MEMBER",
                createdAt: "2026-01-01T00:00:00Z",
                emailVerified: true,
            },
            accessToken: token,
            tokenType: "Bearer",
            expiresIn: 3600,
        };
    }

    async function signIn(auth: AuthService, ctrl: HttpTestingController, token: string) {
        const done = auth.login({ email: "a@b.c", password: "x" });
        ctrl.expectOne("/api/v1/auth/login").flush(sessionBody(token));
        await done;
    }

    beforeEach(() => {
        sessionStorage.clear();
        localStorage.clear();
    });

    it("tres 401 paralelos producen una sola renovación y las tres peticiones se completan con el token nuevo", async () => {
        const { auth, http, ctrl, router } = real();
        await signIn(auth, ctrl, TOKEN);
        const results = [1, 2, 3].map((n) => firstValueFrom(http.get(`/api/v1/r${String(n)}`)));
        const { body, init } = unauthorized();
        for (const n of [1, 2, 3]) {
            ctrl.expectOne(`/api/v1/r${String(n)}`).flush(body, init);
        }
        await settle();
        ctrl.expectOne(REFRESH).flush(sessionBody(NEXT));
        await settle();
        for (const n of [1, 2, 3]) {
            const retry = ctrl.expectOne(`/api/v1/r${String(n)}`);
            expect(retry.request.headers.get("Authorization")).toBe(`Bearer ${NEXT}`);
            retry.flush({ n });
        }
        await expect(Promise.all(results)).resolves.toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
        expect(auth.status()).toBe("authenticated");
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it("un 401 con un token anterior se repite con el vigente sin renovar", async () => {
        const { auth, http, ctrl, router } = real();
        await signIn(auth, ctrl, TOKEN);
        const pending = firstValueFrom(http.get("/api/v1/lenta"));
        const old = ctrl.expectOne("/api/v1/lenta");
        expect(old.request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
        await signIn(auth, ctrl, OTHER);
        const { body, init } = unauthorized();
        old.flush(body, init);
        await settle();
        ctrl.expectNone(REFRESH);
        const retry = ctrl.expectOne("/api/v1/lenta");
        expect(retry.request.headers.get("Authorization")).toBe(`Bearer ${OTHER}`);
        retry.flush({ ok: 1 });
        await expect(pending).resolves.toEqual({ ok: 1 });
        expect(auth.accessToken()).toBe(OTHER);
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it("si la renovación es denegada cierra la sesión una sola vez y la petición falla con su 401", async () => {
        const { auth, http, ctrl, router } = real();
        await signIn(auth, ctrl, TOKEN);
        const results = [1, 2].map((n) => firstValueFrom(http.get(`/api/v1/r${String(n)}`)).catch((e: unknown) => e));
        const { body, init } = unauthorized();
        ctrl.expectOne("/api/v1/r1").flush(body, init);
        ctrl.expectOne("/api/v1/r2").flush(body, init);
        await settle();
        ctrl.expectOne(REFRESH).flush(body, init);
        const errors = (await Promise.all(results)) as ApiError[];
        expect(errors.map((e) => e.status)).toEqual([401, 401]);
        expect(router.navigate).toHaveBeenCalledTimes(1);
        expect(router.navigate).toHaveBeenCalledWith(ACCESS, {
            queryParams: { motivo: "terminada", retorno: "/cuentas" },
        });
        expect(auth.status()).toBe("anonymous");
    });

    it("si el reintento vuelve a dar 401 cierra con motivo=expirada", async () => {
        const { auth, http, ctrl, router } = real();
        await signIn(auth, ctrl, TOKEN);
        const result = firstValueFrom(http.get("/api/v1/r")).catch((e: unknown) => e);
        const { body, init } = unauthorized();
        ctrl.expectOne("/api/v1/r").flush(body, init);
        await settle();
        ctrl.expectOne(REFRESH).flush(sessionBody(NEXT));
        await settle();
        ctrl.expectOne("/api/v1/r").flush(body, init);
        expect(((await result) as ApiError).status).toBe(401);
        expect(router.navigate).toHaveBeenCalledExactlyOnceWith(ACCESS, {
            queryParams: { motivo: "expirada", retorno: "/cuentas" },
        });
    });
});

describe("authInterceptor y las rutas de cuenta", () => {
    it.each([
        "/auth/email-verification/confirm",
        "/auth/password-recovery",
        "/auth/password-recovery/confirm",
        "/auth/email-change/confirm",
        "/auth/email-change/cancel",
    ])("%s va sin Authorization aunque haya sesión", (path) => {
        const { http, ctrl } = setup();
        http.post(`/api/v1${path}`, {}).subscribe();
        const request = ctrl.expectOne(`/api/v1${path}`).request;
        expect(request.headers.has("Authorization")).toBe(false);
        expect(request.withCredentials).toBe(false);
    });

    it("/auth/password lleva Bearer y cookies; /auth/email-verification solo Bearer", () => {
        const { http, ctrl } = setup();
        http.post("/api/v1/auth/password", {}).subscribe();
        http.post("/api/v1/auth/email-verification", {}).subscribe();
        const change = ctrl.expectOne("/api/v1/auth/password").request;
        expect([change.headers.has("Authorization"), change.withCredentials]).toEqual([true, true]);
        const resend = ctrl.expectOne("/api/v1/auth/email-verification").request;
        expect([resend.headers.has("Authorization"), resend.withCredentials]).toEqual([true, false]);
    });
});
