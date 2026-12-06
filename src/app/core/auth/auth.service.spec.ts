import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ApiError, errorInterceptor, type components } from "@app/core/api";
import { authInterceptor } from "./auth.interceptor";
import { AuthService } from "./auth.service";
import { SESSION_STORAGE_KEY, STORAGE } from "./session-store";

const TOKEN = "aaa.bbb.ccc";
const OTHER_TOKEN = "ddd.eee.fff";
const NOW = new Date("2026-12-05T12:00:00Z").getTime();

const USER: components["schemas"]["User"] = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana",
    role: "MEMBER",
    createdAt: "2026-12-05T10:00:00.000Z",
};

function session(token = TOKEN, expiresIn = 3600): components["schemas"]["AuthSession"] {
    return { user: USER, accessToken: token, tokenType: "Bearer", expiresIn };
}

function problem(status: number, code: string) {
    return { body: { error: { code, message: "x" } }, init: { status, statusText: "err" } };
}

function setup(url = "/cuentas") {
    const router = { url, navigate: vi.fn().mockResolvedValue(true) };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: STORAGE, useValue: sessionStorage },
            { provide: Router, useValue: router },
        ],
    });
    return { service: TestBed.inject(AuthService), http: TestBed.inject(HttpTestingController), router };
}

function stored(expiresAt: number, token = TOKEN) {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ accessToken: token, expiresAt }));
}

describe("AuthService", () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe("restore", () => {
        it("sin sesión guardada queda anónimo sin llamar a la API", async () => {
            const { service, http } = setup();
            await service.restore();
            expect(service.status()).toBe("anonymous");
            expect(service.user()).toBeNull();
            http.expectNone(() => true);
        });

        it("con sesión vigente pasa por checking, pide /auth/me con el token y queda autenticado", async () => {
            stored(NOW + 60_000);
            const { service, http } = setup();
            const done = service.restore();
            expect(service.status()).toBe("checking");
            const req = http.expectOne("/api/v1/auth/me");
            expect(req.request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
            req.flush(USER);
            await done;
            expect(service.status()).toBe("authenticated");
            expect(service.user()).toEqual(USER);
            expect(service.role()).toBe("MEMBER");
            expect(service.isAuthenticated()).toBe(true);
            expect(service.accessToken()).toBe(TOKEN);
        });

        it("con sesión vencida borra y queda anónimo sin petición", async () => {
            stored(NOW - 1);
            const { service, http } = setup();
            await service.restore();
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            http.expectNone(() => true);
        });

        it("con expiresAt igual a ahora cuenta como vencida", async () => {
            stored(NOW);
            const { service, http } = setup();
            await service.restore();
            expect(service.status()).toBe("anonymous");
            http.expectNone(() => true);
        });

        it("con token ilegible borra y queda anónimo sin petición", async () => {
            sessionStorage.setItem(
                SESSION_STORAGE_KEY,
                JSON.stringify({ accessToken: "no-es-jwt", expiresAt: NOW + 1e6 }),
            );
            const { service, http } = setup();
            await service.restore();
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            http.expectNone(() => true);
        });

        it("/auth/me con 401 borra y queda anónimo sin navegar", async () => {
            stored(NOW + 60_000);
            const { service, http, router } = setup();
            const done = service.restore();
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/me").flush(body, init);
            await expect(done).resolves.toBeUndefined();
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it("/auth/me con 500 queda anónimo con el almacenamiento vacío", async () => {
            stored(NOW + 60_000);
            const { service, http } = setup();
            const done = service.restore();
            const { body, init } = problem(500, "internal_server_error");
            http.expectOne("/api/v1/auth/me").flush(body, init);
            await done;
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
        });

        it("sin red queda anónimo", async () => {
            stored(NOW + 60_000);
            const { service, http } = setup();
            const done = service.restore();
            http.expectOne("/api/v1/auth/me").error(new ProgressEvent("error"));
            await done;
            expect(service.status()).toBe("anonymous");
        });

        it("tras 8 s de espera queda anónimo, cancela la petición y no rechaza", async () => {
            stored(NOW + 60_000);
            const { service, http } = setup();
            const done = service.restore();
            const req = http.expectOne("/api/v1/auth/me");
            vi.advanceTimersByTime(8000);
            await expect(done).resolves.toBeUndefined();
            expect(req.cancelled).toBe(true);
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
        });
    });

    describe("login y registro", () => {
        it("login guarda { accessToken, expiresAt } sin llamar a /auth/me ni guardar el usuario", async () => {
            const { service, http } = setup();
            const done = service.login({ email: "Ana@Example.com", password: "  clave1  " });
            const req = http.expectOne("/api/v1/auth/login");
            expect(req.request.body).toEqual({ email: "Ana@Example.com", password: "  clave1  " });
            expect(req.request.headers.has("Authorization")).toBe(false);
            req.flush(session());
            await done;
            http.expectNone("/api/v1/auth/me");
            expect(service.status()).toBe("authenticated");
            expect(service.user()).toEqual(USER);
            const raw = sessionStorage.getItem(SESSION_STORAGE_KEY) ?? "";
            expect(JSON.parse(raw)).toEqual({ accessToken: TOKEN, expiresAt: NOW + 3_600_000 });
            expect(raw).not.toContain("ana@example.com");
            expect(localStorage.length).toBe(0);
        });

        it("register envía exactamente { name, email, password } y guarda la sesión", async () => {
            const { service, http } = setup();
            const done = service.register({ name: "Ana", email: "ana@example.com", password: "clave123" });
            const req = http.expectOne("/api/v1/auth/register");
            expect(req.request.body).toEqual({ name: "Ana", email: "ana@example.com", password: "clave123" });
            req.flush(session(), { status: 201, statusText: "Created" });
            await done;
            http.expectNone(() => true);
            expect(service.status()).toBe("authenticated");
            expect(service.accessToken()).toBe(TOKEN);
        });

        it("rechaza con el ApiError y deja la sesión anónima", async () => {
            const { service, http } = setup();
            const done = service.login({ email: "a@b.c", password: "x" });
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/login").flush(body, init);
            await expect(done).rejects.toBeInstanceOf(ApiError);
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
        });
    });

    describe("expiración", () => {
        async function loggedIn(url?: string) {
            const ctx = setup(url);
            const done = ctx.service.login({ email: "a@b.c", password: "x" });
            ctx.http.expectOne("/api/v1/auth/login").flush(session());
            await done;
            return ctx;
        }

        it("al llegar expiresAt borra la sesión y navega a /acceso con motivo y retorno", async () => {
            const { service, router } = await loggedIn("/cuentas?x=1");
            vi.advanceTimersByTime(3_599_999);
            expect(service.status()).toBe("authenticated");
            vi.advanceTimersByTime(1);
            expect(service.status()).toBe("anonymous");
            expect(service.accessToken()).toBeNull();
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(router.navigate).toHaveBeenCalledTimes(1);
            expect(router.navigate).toHaveBeenCalledWith(["/acceso"], {
                queryParams: { motivo: "expirada", retorno: "/cuentas?x=1" },
            });
        });

        it.each(["/", "/acceso", "/acceso?modo=registro"])("omite retorno si la URL actual es %s", async (url) => {
            const { service, router } = await loggedIn(url);
            service.expire();
            expect(router.navigate).toHaveBeenCalledWith(["/acceso"], {
                queryParams: { motivo: "expirada", retorno: null },
            });
        });

        it("expire() es idempotente", async () => {
            const { service, router } = await loggedIn();
            service.expire();
            service.expire();
            vi.advanceTimersByTime(3_600_000);
            expect(router.navigate).toHaveBeenCalledTimes(1);
        });

        it("expire() sin sesión no navega", () => {
            const { service, router } = setup();
            service.expire();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it("restaurar programa el temporizador hasta expiresAt", async () => {
            stored(NOW + 5000);
            const { service, http, router } = setup();
            const done = service.restore();
            http.expectOne("/api/v1/auth/me").flush(USER);
            await done;
            vi.advanceTimersByTime(5000);
            expect(service.status()).toBe("anonymous");
            expect(router.navigate).toHaveBeenCalledTimes(1);
        });

        it("handleUnauthorized ignora un token distinto al vigente y expira con el vigente", async () => {
            const { service, router } = await loggedIn();
            service.handleUnauthorized(OTHER_TOKEN);
            expect(service.status()).toBe("authenticated");
            expect(router.navigate).not.toHaveBeenCalled();
            service.handleUnauthorized(TOKEN);
            expect(service.status()).toBe("anonymous");
            expect(router.navigate).toHaveBeenCalledTimes(1);
        });

        it("volver a iniciar sesión reprograma el temporizador anterior", async () => {
            const { service, http, router } = await loggedIn();
            vi.advanceTimersByTime(3_000_000);
            const again = service.login({ email: "a@b.c", password: "x" });
            http.expectOne("/api/v1/auth/login").flush(session(OTHER_TOKEN));
            await again;
            vi.advanceTimersByTime(700_000);
            expect(service.status()).toBe("authenticated");
            expect(router.navigate).not.toHaveBeenCalled();
        });
    });

    describe("logout", () => {
        async function loggedIn() {
            const ctx = setup();
            const done = ctx.service.login({ email: "a@b.c", password: "x" });
            ctx.http.expectOne("/api/v1/auth/login").flush(session());
            await done;
            return ctx;
        }

        it("limpia y navega de inmediato, y envía el token capturado en Authorization", async () => {
            const { service, http, router } = await loggedIn();
            const done = service.logout();
            expect(service.status()).toBe("anonymous");
            expect(service.accessToken()).toBeNull();
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(router.navigate).toHaveBeenCalledWith(["/acceso"]);
            const req = http.expectOne("/api/v1/auth/logout");
            expect(req.request.method).toBe("POST");
            expect(req.request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
            req.flush(null, { status: 204, statusText: "No Content" });
            await done;
            expect(router.navigate).toHaveBeenCalledTimes(1);
        });

        it("con 401 del servidor limpia igual, sin expirar ni fallar", async () => {
            const { service, http, router } = await loggedIn();
            const done = service.logout();
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/logout").flush(body, init);
            await expect(done).resolves.toBeUndefined();
            expect(service.status()).toBe("anonymous");
            expect(router.navigate).toHaveBeenCalledTimes(1);
            expect(router.navigate).toHaveBeenCalledWith(["/acceso"]);
        });

        it("con la red caída limpia igual y no rechaza", async () => {
            const { service, http } = await loggedIn();
            const done = service.logout();
            http.expectOne("/api/v1/auth/logout").error(new ProgressEvent("error"));
            await expect(done).resolves.toBeUndefined();
            expect(service.status()).toBe("anonymous");
        });

        it("sin sesión no hace petición y no falla", async () => {
            const { service, http, router } = setup();
            await expect(service.logout()).resolves.toBeUndefined();
            http.expectNone(() => true);
            expect(router.navigate).not.toHaveBeenCalled();
        });
    });

    describe("rol", () => {
        it("hasRole y atLeast siguen el orden lector < miembro < administrador", async () => {
            const { service, http } = setup();
            expect(service.hasRole("MEMBER")).toBe(false);
            expect(service.atLeast("READER")).toBe(false);
            const done = service.login({ email: "a@b.c", password: "x" });
            http.expectOne("/api/v1/auth/login").flush(session());
            await done;
            expect(service.hasRole("MEMBER")).toBe(true);
            expect(service.hasRole("READER", "HOUSEHOLD_ADMIN")).toBe(false);
            expect(service.atLeast("READER")).toBe(true);
            expect(service.atLeast("MEMBER")).toBe(true);
            expect(service.atLeast("HOUSEHOLD_ADMIN")).toBe(false);
        });
    });

    describe("updateUser", () => {
        const UPDATED = { ...USER, name: "Ana María", email: "ana.maria@example.com" };

        it("asigna el usuario autenticado sin pedir /auth/me ni tocar el token ni la expiración", async () => {
            const { service, http } = setup();
            const done = service.login({ email: "a@b.c", password: "x" });
            http.expectOne("/api/v1/auth/login").flush(session());
            await done;
            const stored = sessionStorage.getItem(SESSION_STORAGE_KEY);
            service.updateUser(UPDATED);
            expect(service.user()).toEqual(UPDATED);
            expect(service.accessToken()).toBe(TOKEN);
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBe(stored);
            expect(service.status()).toBe("authenticated");
            http.expectNone(() => true);
            vi.advanceTimersByTime(3_599_000);
            expect(service.status()).toBe("authenticated");
            vi.advanceTimersByTime(2000);
            expect(service.status()).toBe("anonymous");
        });

        it("se ignora si la sesión no está autenticada", async () => {
            const { service } = setup();
            await service.restore();
            service.updateUser(UPDATED);
            expect(service.user()).toBeNull();
            expect(service.status()).toBe("anonymous");
        });
    });

    it("el token no aparece en ningún console.*", async () => {
        const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
            vi.spyOn(console, method).mockImplementation(() => undefined),
        );
        const { service, http } = setup();
        const done = service.login({ email: "a@b.c", password: "x" });
        http.expectOne("/api/v1/auth/login").flush(session());
        await done;
        const out = service.logout();
        http.expectOne("/api/v1/auth/logout").error(new ProgressEvent("error"));
        await out;
        for (const spy of spies) {
            expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN);
        }
    });
});
