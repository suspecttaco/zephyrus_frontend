import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import type { Provider } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ApiClient, ApiError, errorInterceptor, type components } from "@app/core/api";
import { AWAKE_SERVER } from "@app/testing/awake-server";
import { firstValueFrom } from "rxjs";
import { AuthChannel } from "./auth-channel";
import { authInterceptor } from "./auth.interceptor";
import { AuthService } from "./auth.service";
import { ServerWake } from "@app/core/connection";
import { HINT_KEY, HINT_STORAGE, SessionHint } from "./session-hint";
import { SESSION_LIFECYCLE, type SessionLifecycle } from "./session-lifecycle";
import { SESSION_STORAGE_KEY, STORAGE } from "./session-store";

const TOKEN = "aaa.bbb.ccc";
const NEXT_TOKEN = "ddd.eee.fff";
const NOW = new Date("2026-12-05T12:00:00Z").getTime();
const REFRESH = "/api/v1/auth/refresh-token";
const REVOKE = "/api/v1/auth/refresh-token/revoke";
const REFRESH_SECRET = "R".repeat(43);

const USER: components["schemas"]["User"] = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana",
    role: "MEMBER",
    createdAt: "2026-12-05T10:00:00.000Z",
    emailVerified: true,
};

function session(token = TOKEN, expiresIn = 3600, user = USER): components["schemas"]["AuthSession"] {
    return { user, accessToken: token, tokenType: "Bearer", expiresIn };
}

function problem(status: number, code: string, headers: Record<string, string> = {}) {
    return { body: { error: { code, message: "x" } }, init: { status, statusText: "err", headers } };
}

function setup(url = "/cuentas?x=1", extra: Provider[] = []) {
    const router = { url, navigate: vi.fn().mockResolvedValue(true) };
    const channel = {
        postLogout: vi.fn(),
        handler: null as (() => void) | null,
        onLogout: vi.fn((handler: () => void) => {
            channel.handler = handler;
            return () => undefined;
        }),
    };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: STORAGE, useValue: sessionStorage },
            { provide: HINT_STORAGE, useValue: localStorage },
            { provide: Router, useValue: router },
            { provide: AuthChannel, useValue: channel },
            AWAKE_SERVER,
            ...extra,
        ],
    });
    return {
        service: TestBed.inject(AuthService),
        http: TestBed.inject(HttpTestingController),
        hint: TestBed.inject(SessionHint),
        router,
        channel,
    };
}

type Ctx = ReturnType<typeof setup>;

function stored(expiresAt: number, token = TOKEN) {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ accessToken: token, expiresAt }));
}

async function tick(ms = 0) {
    await vi.advanceTimersByTimeAsync(ms);
}

async function loggedIn(ctx: Ctx, options: { remember?: boolean; expiresIn?: number } = {}) {
    const done = ctx.service.login({ email: "a@b.c", password: "x", remember: options.remember });
    ctx.http.expectOne("/api/v1/auth/login").flush(session(TOKEN, options.expiresIn ?? 3600));
    await done;
}

function setVisibility(state: "visible" | "hidden") {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
}

function clearCookies() {
    for (const part of document.cookie.split(";")) {
        const name = part.split("=")[0]?.trim();
        if (name) {
            document.cookie = `${name}=; Path=/; Max-Age=0`;
        }
    }
}

const ACCESS = [{ outlets: { primary: ["acceso"], modal: null } }];

describe("AuthService", () => {
    beforeEach(() => {
        sessionStorage.clear();
        localStorage.clear();
        clearCookies();
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
        vi.spyOn(Math, "random").mockReturnValue(0.5);
    });

    afterEach(() => {
        Reflect.deleteProperty(document, "visibilityState");
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe("restore", () => {
        it("sin sesión ni marcador queda anónimo sin ninguna petición", async () => {
            const { service, http } = setup();
            await service.restore();
            expect(service.status()).toBe("anonymous");
            expect(service.user()).toBeNull();
            http.expectNone(() => true);
        });

        it("con sesión vigente pasa por checking, pide /auth/me con el token y queda autenticado sin rotar nada", async () => {
            stored(NOW + 600_000);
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
            expect(service.accessToken()).toBe(TOKEN);
            http.expectNone(REFRESH);
        });

        it("con sesión vencida y sin marcador borra y queda anónimo sin petición", async () => {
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

        it("/auth/me con 401 y sin marcador queda anónimo, sin renovar ni navegar", async () => {
            stored(NOW + 600_000);
            const { service, http, router } = setup();
            const done = service.restore();
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/me").flush(body, init);
            await expect(done).resolves.toBeUndefined();
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            http.expectNone(REFRESH);
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it("/auth/me con 401 y marcador renueva y autentica con el usuario de la renovación, sin otro /auth/me", async () => {
            stored(NOW + 600_000);
            const { service, http, hint } = setup();
            hint.write("remember");
            const done = service.restore();
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/me").flush(body, init);
            await tick();
            http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await done;
            expect(service.status()).toBe("authenticated");
            expect(service.accessToken()).toBe(NEXT_TOKEN);
            http.expectNone("/api/v1/auth/me");
        });

        it.each([409, 429, 500, 503])(
            "/auth/me con %i conserva la sesión guardada y el marcador a la espera de reintento",
            async (status) => {
                stored(NOW + 600_000);
                const { service, http, hint, router } = setup();
                hint.write("remember");
                const done = service.restore();
                expect(service.restorePhase()).toBe("restoring");
                const { body, init } = problem(status, "internal_server_error");
                http.expectOne("/api/v1/auth/me").flush(body, init);
                await done;
                expect(service.restorePhase()).toBe("unreachable");
                expect(service.status()).toBe("checking");
                expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
                expect(localStorage.getItem(HINT_KEY)).toBe("remember");
                expect(router.navigate).not.toHaveBeenCalled();
                http.expectNone(REFRESH);
            },
        );

        it.each([400, 415])("/auth/me con %i borra la sesión y queda anónimo como antes", async (status) => {
            stored(NOW + 600_000);
            const { service, http } = setup();
            const done = service.restore();
            const { body, init } = problem(status, "invalid_request");
            http.expectOne("/api/v1/auth/me").flush(body, init);
            await done;
            expect(service.status()).toBe("anonymous");
            expect(service.restorePhase()).toBe("done");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
        });

        it("tras 70 s sin respuesta cancela /auth/me y conserva la sesión", async () => {
            stored(NOW + 600_000);
            const { service, http } = setup();
            const done = service.restore();
            const req = http.expectOne("/api/v1/auth/me");
            await tick(69_999);
            expect(req.cancelled).toBe(false);
            await tick(1);
            await done;
            expect(req.cancelled).toBe(true);
            expect(service.restorePhase()).toBe("unreachable");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
        });

        it("reintentar repite la restauración y solo entonces resuelve ready", async () => {
            stored(NOW + 600_000);
            const { service, http } = setup();
            let ready = false;
            void service.ready.then(() => {
                ready = true;
            });
            const first = service.restore();
            http.expectOne("/api/v1/auth/me").error(new ProgressEvent("error"));
            await first;
            expect(ready).toBe(false);
            const second = service.retryRestore();
            expect(service.restorePhase()).toBe("restoring");
            http.expectOne("/api/v1/auth/me").flush(USER);
            await second;
            await tick();
            expect(ready).toBe(true);
            expect(service.restorePhase()).toBe("done");
            expect(service.status()).toBe("authenticated");
        });

        it("con el servidor sin despertar no envía /auth/me ni borra nada", async () => {
            stored(NOW + 600_000);
            const { service, http } = setup("/", [
                {
                    provide: ServerWake,
                    useValue: { isWarm: () => false, ensureAwake: () => Promise.resolve(false) },
                },
            ]);
            await service.restore();
            expect(service.restorePhase()).toBe("unreachable");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
            http.expectNone(() => true);
        });

        it("si otra pestaña cierra la sesión durante la espera, termina anónimo y va al acceso", async () => {
            stored(NOW + 600_000);
            const { service, http, router, channel } = setup();
            const done = service.restore();
            const req = http.expectOne("/api/v1/auth/me");
            channel.handler?.();
            expect(service.restorePhase()).toBe("done");
            req.flush(USER);
            await done;
            expect(service.status()).toBe("anonymous");
            expect(router.navigate).toHaveBeenCalledWith(ACCESS);
        });

        it("sin nada que restaurar no hay fase de espera", () => {
            const { service } = setup();
            void service.restore();
            expect(service.restorePhase()).toBe("done");
        });

        it("sin sesión pero con marcador renueva por cookie y autentica sin pedir /auth/me", async () => {
            const { service, http, hint } = setup();
            hint.write("remember");
            const done = service.restore();
            const req = http.expectOne(REFRESH);
            expect(req.request.body).toEqual({});
            req.flush(session(NEXT_TOKEN, 3600, { ...USER, name: "Ana B" }));
            await done;
            expect(service.status()).toBe("authenticated");
            expect(service.user()?.name).toBe("Ana B");
            expect(JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) ?? "{}")).toEqual({
                accessToken: NEXT_TOKEN,
                expiresAt: NOW + 3_600_000,
            });
            http.expectNone("/api/v1/auth/me");
        });

        it("con sesión vencida y marcador renueva por cookie", async () => {
            stored(NOW - 5000);
            const { service, http, hint } = setup();
            hint.write("remember");
            const done = service.restore();
            http.expectOne(REFRESH).flush(session());
            await done;
            expect(service.status()).toBe("authenticated");
            http.expectNone("/api/v1/auth/me");
        });

        it("marcador browser con zx_live presente renueva", async () => {
            const { service, http, hint } = setup();
            hint.write("browser");
            const done = service.restore();
            http.expectOne(REFRESH).flush(session());
            await done;
            expect(service.status()).toBe("authenticated");
        });

        it("marcador browser sin zx_live revoca, borra el marcador al confirmarse y queda anónimo sin renovar", async () => {
            const { service, http, hint } = setup();
            hint.write("browser");
            clearCookies();
            const done = service.restore();
            http.expectNone(REFRESH);
            const req = http.expectOne(REVOKE);
            expect(req.request.method).toBe("POST");
            expect(req.request.body).toEqual({});
            expect(localStorage.getItem(HINT_KEY)).toBe("browser");
            req.flush(null, { status: 204, statusText: "No Content" });
            await done;
            expect(service.status()).toBe("anonymous");
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
        });

        it.each(["5xx", "red"] as const)(
            "si la revocación falla (%s) conserva el marcador, queda anónimo y no renueva",
            async (kind) => {
                const { service, http, hint } = setup();
                hint.write("browser");
                clearCookies();
                const done = service.restore();
                const req = http.expectOne(REVOKE);
                if (kind === "5xx") {
                    const { body, init } = problem(500, "internal_server_error");
                    req.flush(body, init);
                } else {
                    req.error(new ProgressEvent("error"));
                }
                await expect(done).resolves.toBeUndefined();
                expect(service.status()).toBe("anonymous");
                expect(localStorage.getItem(HINT_KEY)).toBe("browser");
                http.expectNone(REFRESH);
            },
        );

        it("tras un fallo de la revocación, la siguiente restauración la reintenta y entonces borra el marcador", async () => {
            const first = setup();
            first.hint.write("browser");
            clearCookies();
            const failing = first.service.restore();
            first.http.expectOne(REVOKE).error(new ProgressEvent("error"));
            await failing;
            expect(localStorage.getItem(HINT_KEY)).toBe("browser");
            TestBed.resetTestingModule();
            const second = setup();
            const retry = second.service.restore();
            second.http.expectOne(REVOKE).flush(null, { status: 204, statusText: "No Content" });
            await retry;
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            second.http.expectNone(REFRESH);
        });

        it.each(["remember", "browser"] as const)(
            "si mientras despierta el servidor otra pestaña inicia sesión (%s), no revoca su cookie",
            async (mode) => {
                let awake: (value: boolean) => void = () => undefined;
                const { service, http, hint } = setup("/", [
                    {
                        provide: ServerWake,
                        useValue: {
                            isWarm: () => false,
                            ensureAwake: () => new Promise<boolean>((resolve) => (awake = resolve)),
                        },
                    },
                ]);
                hint.write("browser");
                clearCookies();
                const done = service.restore();
                hint.write(mode);
                awake(true);
                await done;
                http.expectNone(REVOKE);
                expect(localStorage.getItem(HINT_KEY)).toBe(mode);
                expect(service.status()).toBe("anonymous");
            },
        );

        it("con /auth/me 401, marcador browser y sin zx_live aplica la revocación, no la renovación", async () => {
            stored(NOW + 600_000);
            const { service, http, hint } = setup();
            hint.write("browser");
            clearCookies();
            const done = service.restore();
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/me").flush(body, init);
            await tick();
            http.expectNone(REFRESH);
            http.expectOne(REVOKE).flush(null, { status: 204, statusText: "No Content" });
            await done;
            expect(service.status()).toBe("anonymous");
        });

        it("renovación denegada al restaurar borra marcadores y queda anónimo sin navegar ni avisar", async () => {
            const { service, http, hint, router } = setup();
            hint.write("remember");
            const done = service.restore();
            const { body, init } = problem(401, "unauthorized");
            http.expectOne(REFRESH).flush(body, init);
            await done;
            expect(service.status()).toBe("anonymous");
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it("renovación fallida al restaurar espera reintento conservando el marcador", async () => {
            const { service, http, hint, router } = setup();
            hint.write("remember");
            const done = service.restore();
            const { body, init } = problem(500, "internal_server_error");
            http.expectOne(REFRESH).flush(body, init);
            await expect(done).resolves.toBeUndefined();
            expect(service.status()).toBe("checking");
            expect(service.restorePhase()).toBe("unreachable");
            expect(localStorage.getItem(HINT_KEY)).toBe("remember");
            expect(router.navigate).not.toHaveBeenCalled();
        });
    });

    describe("login y registro", () => {
        it("login envía { email, password, refreshTransport: 'cookie' } sin Authorization y guarda solo { accessToken, expiresAt }", async () => {
            const { service, http } = setup();
            const done = service.login({ email: "Ana@Example.com", password: "  clave1  " });
            const req = http.expectOne("/api/v1/auth/login");
            expect(req.request.body).toEqual({
                email: "Ana@Example.com",
                password: "  clave1  ",
                refreshTransport: "cookie",
            });
            expect(req.request.headers.has("Authorization")).toBe(false);
            expect(req.request.withCredentials).toBe(true);
            req.flush(session());
            await done;
            http.expectNone("/api/v1/auth/me");
            expect(service.status()).toBe("authenticated");
            expect(service.user()).toEqual(USER);
            const raw = sessionStorage.getItem(SESSION_STORAGE_KEY) ?? "";
            expect(JSON.parse(raw)).toEqual({ accessToken: TOKEN, expiresAt: NOW + 3_600_000 });
            expect(raw).not.toContain("ana@example.com");
        });

        it("register envía { name, email, password, refreshTransport: 'cookie' } y guarda la sesión", async () => {
            const { service, http } = setup();
            const done = service.register({ name: "Ana", email: "ana@example.com", password: "clave123" });
            const req = http.expectOne("/api/v1/auth/register");
            expect(req.request.body).toEqual({
                name: "Ana",
                email: "ana@example.com",
                password: "clave123",
                refreshTransport: "cookie",
            });
            expect(req.request.withCredentials).toBe(true);
            req.flush(session(), { status: 201, statusText: "Created" });
            await done;
            http.expectNone(() => true);
            expect(service.status()).toBe("authenticated");
            expect(service.accessToken()).toBe(TOKEN);
        });

        it("sin remember escribe el marcador browser y la cookie zx_live; con remember escribe remember", async () => {
            const first = setup();
            await loggedIn(first);
            expect(localStorage.getItem(HINT_KEY)).toBe("browser");
            expect(first.hint.browserAlive()).toBe(true);
            TestBed.resetTestingModule();
            localStorage.clear();
            clearCookies();
            const second = setup();
            await loggedIn(second, { remember: true });
            expect(localStorage.getItem(HINT_KEY)).toBe("remember");
            expect(second.hint.browserAlive()).toBe(false);
        });

        it("register con remember: true escribe el marcador remember", async () => {
            const { service, http } = setup();
            const done = service.register({ name: "Ana", email: "a@b.c", password: "x", remember: true });
            http.expectOne("/api/v1/auth/register").flush(session(), { status: 201, statusText: "Created" });
            await done;
            expect(localStorage.getItem(HINT_KEY)).toBe("remember");
        });

        it("ignora un refreshToken que el servidor devolviera por error: no se guarda en ningún sitio", async () => {
            const { service, http } = setup();
            const done = service.login({ email: "a@b.c", password: "x", remember: true });
            http.expectOne("/api/v1/auth/login").flush({
                ...session(),
                refreshToken: REFRESH_SECRET,
                refreshExpiresIn: 604800,
            });
            await done;
            const dump =
                JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)]) + document.cookie;
            expect(dump).not.toContain(REFRESH_SECRET);
            expect(JSON.stringify(service.user())).not.toContain(REFRESH_SECRET);
        });

        it("rechaza con el ApiError y deja la sesión anónima sin marcador", async () => {
            const { service, http } = setup();
            const done = service.login({ email: "a@b.c", password: "x" });
            const { body, init } = problem(401, "unauthorized");
            http.expectOne("/api/v1/auth/login").flush(body, init);
            await expect(done).rejects.toBeInstanceOf(ApiError);
            expect(service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
        });
    });

    describe("handleUnauthorized y renovación", () => {
        it("renueva, aplica el token nuevo y conserva status authenticated durante todo el proceso", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            expect(ctx.service.status()).toBe("authenticated");
            const req = ctx.http.expectOne(REFRESH);
            expect(req.request.body).toEqual({});
            expect(req.request.headers.has("Authorization")).toBe(false);
            expect(req.request.withCredentials).toBe(true);
            expect(ctx.service.status()).toBe("authenticated");
            req.flush(session(NEXT_TOKEN));
            expect(await pending).toEqual({ kind: "token", token: NEXT_TOKEN });
            expect(ctx.service.accessToken()).toBe(NEXT_TOKEN);
            expect(ctx.service.status()).toBe("authenticated");
            expect(
                (JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) ?? "{}") as { accessToken: string })
                    .accessToken,
            ).toBe(NEXT_TOKEN);
            expect(ctx.router.navigate).not.toHaveBeenCalled();
        });

        it("el rol que trae la renovación se refleja sin nuevo login", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            expect(ctx.service.role()).toBe("MEMBER");
            const pending = ctx.service.handleUnauthorized(TOKEN);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN, 3600, { ...USER, role: "SYSTEM_ADMIN" }));
            await pending;
            expect(ctx.service.role()).toBe("SYSTEM_ADMIN");
            expect(ctx.service.atLeast("SYSTEM_ADMIN")).toBe(true);
        });

        it("con el token usado distinto al vigente resuelve token sin petición", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            expect(await ctx.service.handleUnauthorized("zzz.yyy.xxx")).toEqual({ kind: "token", token: TOKEN });
            ctx.http.expectNone(REFRESH);
        });

        it("sin sesión resuelve ended sin petición ni navegación", async () => {
            const ctx = setup();
            expect(await ctx.service.handleUnauthorized(TOKEN)).toEqual({ kind: "ended" });
            ctx.http.expectNone(() => true);
            expect(ctx.router.navigate).not.toHaveBeenCalled();
        });

        it("tres llamadas simultáneas producen una sola petición y el mismo resultado", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const all = Promise.all([1, 2, 3].map(() => ctx.service.handleUnauthorized(TOKEN)));
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            const results = await all;
            expect(results).toEqual(Array(3).fill({ kind: "token", token: NEXT_TOKEN }));
            ctx.http.expectNone(REFRESH);
        });

        it("tras renovar, una llamada con el token anterior no vuelve a renovar", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const first = ctx.service.handleUnauthorized(TOKEN);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await first;
            expect(await ctx.service.handleUnauthorized(TOKEN)).toEqual({ kind: "token", token: NEXT_TOKEN });
            ctx.http.expectNone(REFRESH);
        });

        it("401 de la renovación cierra la sesión con motivo=terminada, el retorno y borra los tres almacenes", async () => {
            const ctx = setup("/cuentas?x=1");
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            const { body, init } = problem(401, "unauthorized");
            ctx.http.expectOne(REFRESH).flush(body, init);
            expect(await pending).toEqual({ kind: "ended" });
            expect(ctx.service.status()).toBe("anonymous");
            expect(ctx.service.accessToken()).toBeNull();
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            expect(ctx.hint.browserAlive()).toBe(false);
            expect(ctx.router.navigate).toHaveBeenCalledExactlyOnceWith(ACCESS, {
                queryParams: { motivo: "terminada", retorno: "/cuentas?x=1" },
            });
        });

        it("varias renovaciones fallidas simultáneas producen una sola navegación", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const all = Promise.all([ctx.service.handleUnauthorized(TOKEN), ctx.service.handleUnauthorized(TOKEN)]);
            const { body, init } = problem(401, "unauthorized");
            ctx.http.expectOne(REFRESH).flush(body, init);
            await all;
            expect(ctx.router.navigate).toHaveBeenCalledTimes(1);
        });

        it.each([
            [400, "invalid_request"],
            [415, "unsupported_media_type"],
        ])("%i de la renovación cierra con motivo=expirada", async (status, code) => {
            const ctx = setup("/");
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            const { body, init } = problem(status, code);
            ctx.http.expectOne(REFRESH).flush(body, init);
            expect(await pending).toEqual({ kind: "ended" });
            expect(ctx.router.navigate).toHaveBeenCalledWith(ACCESS, {
                queryParams: { motivo: "expirada", retorno: null },
            });
            await tick(60_000);
            ctx.http.expectNone(REFRESH);
        });

        it.each([
            [500, "internal_server_error"],
            [409, "conflict"],
        ])("un fallo %i conserva la sesión, el marcador y devuelve el ApiError", async (status, code) => {
            const ctx = setup();
            await loggedIn(ctx, { remember: true });
            const pending = ctx.service.handleUnauthorized(TOKEN);
            const { body, init } = problem(status, code);
            if (status === 409) {
                for (const wait of [0, 500, 1000]) {
                    await tick(wait);
                    ctx.http.expectOne(REFRESH).flush(body, init);
                }
            } else {
                ctx.http.expectOne(REFRESH).flush(body, init);
            }
            const result = await pending;
            expect(result.kind).toBe("failed");
            expect((result as { error: ApiError }).error.status).toBe(status);
            expect(ctx.service.status()).toBe("authenticated");
            expect(ctx.service.accessToken()).toBe(TOKEN);
            expect(localStorage.getItem(HINT_KEY)).toBe("remember");
            expect(ctx.router.navigate).not.toHaveBeenCalled();
        });

        it("un 429 conserva la sesión y no vuelve a llamar hasta pasado Retry-After", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const first = ctx.service.handleUnauthorized(TOKEN);
            const { body, init } = problem(429, "too_many_requests", { "Retry-After": "30" });
            ctx.http.expectOne(REFRESH).flush(body, init);
            const result = await first;
            expect((result as { error: ApiError }).error.status).toBe(429);
            expect(ctx.service.status()).toBe("authenticated");
            expect(ctx.router.navigate).not.toHaveBeenCalled();
            const second = await ctx.service.handleUnauthorized(TOKEN);
            expect(second.kind).toBe("failed");
            ctx.http.expectNone(REFRESH);
        });

        it("un cierre de sesión durante la renovación descarta el resultado tardío", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            const req = ctx.http.expectOne(REFRESH);
            const closing = ctx.service.logout();
            req.flush(session(NEXT_TOKEN));
            expect(await pending).toEqual({ kind: "ended" });
            expect(ctx.service.status()).toBe("anonymous");
            expect(ctx.service.accessToken()).toBeNull();
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            ctx.http.expectOne("/api/v1/auth/logout").flush(null, { status: 204, statusText: "No Content" });
            ctx.http.expectOne(REVOKE).flush(null, { status: 204, statusText: "No Content" });
            await closing;
        });

        it("un nuevo inicio de sesión durante la renovación descarta el resultado tardío", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            const stale = ctx.http.expectOne(REFRESH);
            const again = ctx.service.login({ email: "a@b.c", password: "x" });
            ctx.http.expectOne("/api/v1/auth/login").flush(session("ggg.hhh.iii"));
            await again;
            stale.flush(session(NEXT_TOKEN));
            expect(await pending).toEqual({ kind: "ended" });
            expect(ctx.service.accessToken()).toBe("ggg.hhh.iii");
        });

        it("en modo browser una renovación vuelve a marcar el navegador como vivo", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            document.cookie = "zx_live=; Path=/; Max-Age=0";
            expect(ctx.hint.browserAlive()).toBe(false);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await pending;
            expect(ctx.hint.browserAlive()).toBe(true);
        });

        it("ni el token de acceso ni el refresh token aparecen en ningún console.*", async () => {
            const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
                vi.spyOn(console, method).mockImplementation(() => undefined),
            );
            const ctx = setup();
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            ctx.http.expectOne(REFRESH).flush({ ...session(NEXT_TOKEN), refreshToken: REFRESH_SECRET });
            await pending;
            const out = ctx.service.logout();
            ctx.http.expectOne("/api/v1/auth/logout").error(new ProgressEvent("error"));
            ctx.http.expectOne(REVOKE).error(new ProgressEvent("error"));
            await out;
            for (const spy of spies) {
                const calls = JSON.stringify(spy.mock.calls);
                expect(calls).not.toContain(TOKEN);
                expect(calls).not.toContain(NEXT_TOKEN);
                expect(calls).not.toContain(REFRESH_SECRET);
            }
        });
    });

    describe("renovación proactiva", () => {
        it("renueva a expiresAt − 60 s con expiresIn de 3600 s", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            await tick(3_539_999);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await tick();
            expect(ctx.service.accessToken()).toBe(NEXT_TOKEN);
            expect(ctx.service.status()).toBe("authenticated");
            expect(ctx.router.navigate).not.toHaveBeenCalled();
        });

        it("con expiresIn de 60 s el adelanto es el 20 % (12 s)", async () => {
            const ctx = setup();
            await loggedIn(ctx, { expiresIn: 60 });
            await tick(47_999);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH);
        });

        it("tras renovar reprograma el siguiente ciclo contra el nuevo expiresIn", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            await tick(3_540_000);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await tick();
            await tick(3_539_999);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH);
        });

        it("restaurar con /auth/me programa la renovación antes de expiresAt", async () => {
            stored(NOW + 600_000);
            const ctx = setup();
            const done = ctx.service.restore();
            ctx.http.expectOne("/api/v1/auth/me").flush(USER);
            await done;
            await tick(539_999);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH);
        });

        it("con la pestaña oculta no renueva y al volver a ser visible renueva de inmediato", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            setVisibility("hidden");
            await tick(3_540_000);
            await tick(600_000);
            ctx.http.expectNone(REFRESH);
            expect(ctx.service.status()).toBe("authenticated");
            setVisibility("visible");
            document.dispatchEvent(new Event("visibilitychange"));
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await tick();
            expect(ctx.service.accessToken()).toBe(NEXT_TOKEN);
        });

        it("volver a ser visible antes de renewAt no renueva", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            setVisibility("hidden");
            await tick(1000);
            setVisibility("visible");
            document.dispatchEvent(new Event("visibilitychange"));
            ctx.http.expectNone(REFRESH);
        });

        it("un visibilitychange con la pestaña aún oculta no renueva", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            setVisibility("hidden");
            await tick(3_540_000);
            document.dispatchEvent(new Event("visibilitychange"));
            ctx.http.expectNone(REFRESH);
        });

        it("un fallo transitorio no cierra la sesión y reintenta a 15, 30 y 60 s sin pasar de expiresAt", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const { body, init } = problem(500, "internal_server_error");
            await tick(3_540_000);
            ctx.http.expectOne(REFRESH).flush(body, init);
            await tick();
            expect(ctx.service.status()).toBe("authenticated");
            await tick(14_999);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH).flush(body, init);
            await tick();
            await tick(30_000 - 1);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH).flush(body, init);
            await tick();
            expect(ctx.service.status()).toBe("authenticated");
            await tick(15_000);
            ctx.http.expectOne(REFRESH).flush(body, init);
            await tick();
            await tick(600_000);
            ctx.http.expectNone(REFRESH);
            expect(ctx.router.navigate).not.toHaveBeenCalled();
        });

        it("una renovación proactiva denegada cierra la sesión con motivo=terminada", async () => {
            const ctx = setup("/cuentas");
            await loggedIn(ctx);
            await tick(3_540_000);
            const { body, init } = problem(401, "unauthorized");
            ctx.http.expectOne(REFRESH).flush(body, init);
            await tick();
            expect(ctx.service.status()).toBe("anonymous");
            expect(ctx.router.navigate).toHaveBeenCalledExactlyOnceWith(ACCESS, {
                queryParams: { motivo: "terminada", retorno: "/cuentas" },
            });
        });

        it("el temporizador se cancela con logout y con expire", async () => {
            const first = setup();
            await loggedIn(first);
            const closing = first.service.logout();
            first.http.expectOne("/api/v1/auth/logout").flush(null, { status: 204, statusText: "No Content" });
            first.http.expectOne(REVOKE).flush(null, { status: 204, statusText: "No Content" });
            await closing;
            await tick(7_200_000);
            first.http.expectNone(REFRESH);
            TestBed.resetTestingModule();
            localStorage.clear();
            const second = setup();
            await loggedIn(second);
            second.service.expire();
            await tick(7_200_000);
            second.http.expectNone(REFRESH);
        });

        it("respeta el tope de setTimeout (2^31−1 ms) con vencimientos lejanos", async () => {
            const ctx = setup();
            await loggedIn(ctx, { expiresIn: 3_000_000 });
            await tick(2 ** 31 - 1);
            ctx.http.expectNone(REFRESH);
            await tick(3_000_000_000 - 60_000 - (2 ** 31 - 1) - 1);
            ctx.http.expectNone(REFRESH);
            await tick(1);
            ctx.http.expectOne(REFRESH);
        });

        it("volver a iniciar sesión reprograma el temporizador anterior", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            await tick(3_000_000);
            const again = ctx.service.login({ email: "a@b.c", password: "x" });
            ctx.http.expectOne("/api/v1/auth/login").flush(session(NEXT_TOKEN));
            await again;
            await tick(700_000);
            ctx.http.expectNone(REFRESH);
            expect(ctx.service.status()).toBe("authenticated");
        });
    });

    describe("expire", () => {
        it.each(["/", "/acceso", "/acceso?modo=registro"])("omite retorno si la URL actual es %s", async (url) => {
            const ctx = setup(url);
            await loggedIn(ctx);
            ctx.service.expire();
            expect(ctx.router.navigate).toHaveBeenCalledWith(ACCESS, {
                queryParams: { motivo: "expirada", retorno: null },
            });
        });

        it.each(["expirada", "terminada"] as const)(
            "expire(%s) navega con ese motivo y es idempotente",
            async (reason) => {
                const ctx = setup("/cuentas?x=1");
                await loggedIn(ctx);
                ctx.service.expire(reason);
                ctx.service.expire(reason);
                expect(ctx.service.status()).toBe("anonymous");
                expect(ctx.router.navigate).toHaveBeenCalledExactlyOnceWith(ACCESS, {
                    queryParams: { motivo: reason, retorno: "/cuentas?x=1" },
                });
                expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
                expect(localStorage.getItem(HINT_KEY)).toBeNull();
            },
        );

        it("expire() sin sesión no navega", () => {
            const { service, router } = setup();
            service.expire();
            expect(router.navigate).not.toHaveBeenCalled();
        });
    });

    describe("código de invitación guardado", () => {
        const KEY = "zx.invitation";
        const save = () => {
            sessionStorage.setItem(KEY, JSON.stringify({ code: "ABCD", savedAt: Date.now() }));
        };

        it("cerrar sesión lo borra", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            save();
            void ctx.service.logout();
            expect(sessionStorage.getItem(KEY)).toBeNull();
        });

        it("cerrar sesión desde otra pestaña lo borra", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            save();
            ctx.channel.handler?.();
            expect(sessionStorage.getItem(KEY)).toBeNull();
        });

        it("eliminar la cuenta lo borra", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            save();
            await ctx.service.closeDeletedAccount(() => Promise.resolve());
            expect(sessionStorage.getItem(KEY)).toBeNull();
        });

        it("expirar la sesión lo conserva", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            save();
            ctx.service.expire();
            expect(sessionStorage.getItem(KEY)).not.toBeNull();
        });
    });

    describe("logout", () => {
        it("limpia y navega de inmediato, avisa a otras pestañas y envía /logout con el token capturado y /revoke sin Authorization", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const done = ctx.service.logout();
            expect(ctx.service.status()).toBe("anonymous");
            expect(ctx.service.accessToken()).toBeNull();
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            expect(ctx.hint.browserAlive()).toBe(false);
            expect(ctx.router.navigate).toHaveBeenCalledExactlyOnceWith(ACCESS);
            expect(ctx.channel.postLogout).toHaveBeenCalledTimes(1);
            const logout = ctx.http.expectOne("/api/v1/auth/logout");
            expect(logout.request.method).toBe("POST");
            expect(logout.request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
            expect(logout.request.withCredentials).toBe(true);
            const revoke = ctx.http.expectOne(REVOKE);
            expect(revoke.request.headers.has("Authorization")).toBe(false);
            expect(revoke.request.withCredentials).toBe(true);
            logout.flush(null, { status: 204, statusText: "No Content" });
            revoke.flush(null, { status: 204, statusText: "No Content" });
            await done;
            expect(ctx.router.navigate).toHaveBeenCalledTimes(1);
        });

        it("con marcador y sin token solo envía /revoke", async () => {
            const ctx = setup();
            ctx.hint.write("remember");
            const done = ctx.service.logout();
            ctx.http.expectNone("/api/v1/auth/logout");
            ctx.http.expectOne(REVOKE).flush(null, { status: 204, statusText: "No Content" });
            await done;
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            expect(ctx.router.navigate).toHaveBeenCalledWith(ACCESS);
        });

        it("sin token ni marcador no hace peticiones ni navega y no falla", async () => {
            const { service, http, router, channel } = setup();
            await expect(service.logout()).resolves.toBeUndefined();
            http.expectNone(() => true);
            expect(router.navigate).not.toHaveBeenCalled();
            expect(channel.postLogout).not.toHaveBeenCalled();
        });

        it("ignora un 401 de /logout y un fallo de red de /revoke sin expirar ni rechazar", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const done = ctx.service.logout();
            const { body, init } = problem(401, "unauthorized");
            ctx.http.expectOne("/api/v1/auth/logout").flush(body, init);
            ctx.http.expectOne(REVOKE).error(new ProgressEvent("error"));
            await expect(done).resolves.toBeUndefined();
            expect(ctx.service.status()).toBe("anonymous");
            expect(ctx.router.navigate).toHaveBeenCalledTimes(1);
            expect(ctx.router.navigate).toHaveBeenCalledWith(ACCESS);
        });
    });

    describe("cierre desde otra pestaña", () => {
        it("cierra localmente, sin llamadas, y navega a /acceso sin motivo", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            ctx.channel.handler?.();
            expect(ctx.service.status()).toBe("anonymous");
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            expect(ctx.router.navigate).toHaveBeenCalledExactlyOnceWith(ACCESS);
            ctx.http.expectNone(() => true);
            await tick(7_200_000);
            ctx.http.expectNone(() => true);
        });

        it("sin sesión en esta pestaña no navega", () => {
            const ctx = setup();
            ctx.channel.handler?.();
            expect(ctx.router.navigate).not.toHaveBeenCalled();
        });

        it("descarta una renovación en vuelo", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            const req = ctx.http.expectOne(REFRESH);
            ctx.channel.handler?.();
            req.flush(session(NEXT_TOKEN));
            expect(await pending).toEqual({ kind: "ended" });
            expect(ctx.service.status()).toBe("anonymous");
        });
    });

    describe("rol y usuario", () => {
        it("hasRole y atLeast siguen el orden lector < miembro < administrador", async () => {
            const ctx = setup();
            expect(ctx.service.hasRole("MEMBER")).toBe(false);
            expect(ctx.service.atLeast("READER")).toBe(false);
            await loggedIn(ctx);
            expect(ctx.service.hasRole("MEMBER")).toBe(true);
            expect(ctx.service.hasRole("READER", "SYSTEM_ADMIN")).toBe(false);
            expect(ctx.service.atLeast("READER")).toBe(true);
            expect(ctx.service.atLeast("MEMBER")).toBe(true);
            expect(ctx.service.atLeast("SYSTEM_ADMIN")).toBe(false);
        });

        it("updateUser asigna el usuario autenticado sin tocar token ni expiración", async () => {
            const ctx = setup();
            await loggedIn(ctx);
            const before = sessionStorage.getItem(SESSION_STORAGE_KEY);
            const updated = { ...USER, name: "Ana María" };
            ctx.service.updateUser(updated);
            expect(ctx.service.user()).toEqual(updated);
            expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBe(before);
            ctx.http.expectNone(() => true);
        });

        it("updateUser se ignora si la sesión no está autenticada", async () => {
            const { service } = setup();
            await service.restore();
            service.updateUser({ ...USER, name: "Otra" });
            expect(service.user()).toBeNull();
        });
    });

    describe("ganchos del ciclo de sesión", () => {
        function hooked(overrides: Partial<SessionLifecycle> = {}) {
            const hook = { onStart: vi.fn().mockResolvedValue(undefined), onEnd: vi.fn(), ...overrides };
            const ctx = setup("/cuentas?x=1", [{ provide: SESSION_LIFECYCLE, multi: true, useValue: hook }]);
            return { ...ctx, hook };
        }

        it("login llama a onStart con el usuario y espera a que termine antes de resolver", async () => {
            let release: () => void = () => undefined;
            const { service, http, hook } = hooked({
                onStart: vi.fn(() => new Promise<void>((resolve) => (release = resolve))),
            });
            let resolved = false;
            const done = service.login({ email: "a@b.c", password: "x" }).then(() => {
                resolved = true;
            });
            http.expectOne("/api/v1/auth/login").flush(session());
            await tick();
            expect(hook.onStart).toHaveBeenCalledExactlyOnceWith(USER);
            expect(service.status()).toBe("authenticated");
            expect(resolved).toBe(false);
            release();
            await done;
            expect(resolved).toBe(true);
        });

        it("register llama a onStart con el usuario", async () => {
            const { service, http, hook } = hooked();
            const done = service.register({ name: "Ana", email: "a@b.c", password: "x" });
            http.expectOne("/api/v1/auth/register").flush(session());
            await done;
            expect(hook.onStart).toHaveBeenCalledExactlyOnceWith(USER);
        });

        it("la restauración por token llama a onStart tras /auth/me y antes de resolver restore()", async () => {
            stored(NOW + 600_000);
            const { service, http, hook } = hooked();
            const done = service.restore();
            http.expectOne("/api/v1/auth/me").flush(USER);
            await done;
            expect(hook.onStart).toHaveBeenCalledExactlyOnceWith(USER);
            expect(hook.onEnd).not.toHaveBeenCalled();
        });

        it("la restauración por cookie llama a onStart con el usuario de la renovación, una sola vez", async () => {
            const { service, http, hint, hook } = hooked();
            hint.write("remember");
            const done = service.restore();
            await tick();
            http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await done;
            expect(hook.onStart).toHaveBeenCalledExactlyOnceWith(USER);
            expect(service.status()).toBe("authenticated");
        });

        it("una renovación proactiva no vuelve a llamar a onStart", async () => {
            const ctx = hooked();
            await loggedIn(ctx);
            await tick(3_540_000);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            await tick();
            expect(ctx.hook.onStart).toHaveBeenCalledTimes(1);
        });

        it("el reintento tras un 401 tampoco llama a onStart", async () => {
            const ctx = hooked();
            await loggedIn(ctx);
            const pending = ctx.service.handleUnauthorized(TOKEN);
            ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
            expect(await pending).toEqual({ kind: "token", token: NEXT_TOKEN });
            expect(ctx.hook.onStart).toHaveBeenCalledTimes(1);
        });

        it("onEnd se llama una vez en logout, expire, cierre cruzado y restauración fallida", async () => {
            const logout = hooked();
            await loggedIn(logout);
            void logout.service.logout();
            expect(logout.hook.onEnd).toHaveBeenCalledTimes(1);

            TestBed.resetTestingModule();
            const expire = hooked();
            await loggedIn(expire);
            expire.service.expire();
            expire.service.expire();
            expect(expire.hook.onEnd).toHaveBeenCalledTimes(1);

            TestBed.resetTestingModule();
            const cross = hooked();
            await loggedIn(cross);
            cross.channel.handler?.();
            expect(cross.hook.onEnd).toHaveBeenCalledTimes(1);

            TestBed.resetTestingModule();
            stored(NOW + 600_000);
            const failed = hooked();
            const done = failed.service.restore();
            const { body, init } = problem(400, "invalid_request");
            failed.http.expectOne("/api/v1/auth/me").flush(body, init);
            await done;
            expect(failed.hook.onEnd).toHaveBeenCalledTimes(1);
            expect(failed.hook.onStart).not.toHaveBeenCalled();
        });

        it("también se llama a onEnd en el arranque sin sesión", async () => {
            const { service, hook } = hooked();
            await service.restore();
            expect(hook.onEnd).toHaveBeenCalledTimes(1);
            expect(hook.onStart).not.toHaveBeenCalled();
        });

        it("un gancho que lanza no rompe la sesión", async () => {
            const { service, http } = hooked({
                onStart: vi.fn().mockRejectedValue(new Error("falla")),
                onEnd: vi.fn(() => {
                    throw new Error("falla");
                }),
            });
            const done = service.login({ email: "a@b.c", password: "x" });
            http.expectOne("/api/v1/auth/login").flush(session());
            await expect(done).resolves.toBeUndefined();
            expect(service.status()).toBe("authenticated");
            expect(() => {
                service.expire();
            }).not.toThrow();
            expect(service.status()).toBe("anonymous");
        });
    });
});

describe("AuthService.replaceSession", () => {
    const PASSWORD = "/api/v1/auth/password";

    beforeEach(() => {
        sessionStorage.clear();
        localStorage.clear();
        clearCookies();
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        Reflect.deleteProperty(navigator, "locks");
    });

    function change(ctx: Ctx) {
        return ctx.service.replaceSession(() =>
            firstValueFrom(
                TestBed.inject(ApiClient).post("/auth/password", {
                    body: { currentPassword: "a", newPassword: "b", refreshTransport: "cookie" },
                    headers: { Authorization: `Bearer ${ctx.service.accessToken() ?? ""}` },
                }),
            ),
        );
    }

    it("adopta la sesión nueva dentro del candado, sin cambiar el marcador ni repetir ganchos de inicio", async () => {
        const locks: string[] = [];
        Object.defineProperty(navigator, "locks", {
            value: {
                request: (name: string, run: () => Promise<unknown>) => {
                    locks.push(name);
                    return run();
                },
            },
            configurable: true,
        });
        const onStart = vi.fn();
        const hook: SessionLifecycle = { onStart, onEnd: vi.fn() };
        const ctx = setup("/perfil", [{ provide: SESSION_LIFECYCLE, multi: true, useValue: hook }]);
        await loggedIn(ctx, { remember: true });
        const done = change(ctx);
        await tick();
        ctx.http.expectOne(PASSWORD).flush(session(NEXT_TOKEN));
        await done;
        expect(locks).toEqual(["zx-auth-refresh"]);
        expect(ctx.service.accessToken()).toBe(NEXT_TOKEN);
        expect(ctx.hint.read()).toBe("remember");
        expect(onStart).toHaveBeenCalledTimes(1);
        expect(ctx.router.navigate).not.toHaveBeenCalled();
    });

    it("un 401 concurrente espera la sesión nueva en vez de renovar con la cookie revocada", async () => {
        const ctx = setup("/perfil");
        await loggedIn(ctx);
        const done = change(ctx);
        await tick();
        const concurrent = ctx.service.handleUnauthorized(TOKEN);
        await tick();
        ctx.http.expectNone(REFRESH);
        ctx.http.expectOne(PASSWORD).flush(session(NEXT_TOKEN));
        await done;
        await expect(concurrent).resolves.toEqual({ kind: "token", token: NEXT_TOKEN });
        ctx.http.expectNone(REFRESH);
        expect(ctx.service.status()).toBe("authenticated");
        expect(ctx.router.navigate).not.toHaveBeenCalled();
    });

    it("si la respuesta se pierde, falla sin cerrar la sesión y quien esperaba renueva", async () => {
        const ctx = setup("/perfil");
        await loggedIn(ctx);
        const done = change(ctx);
        const failed = expect(done).rejects.toMatchObject({ status: 0 });
        await tick();
        const concurrent = ctx.service.handleUnauthorized(TOKEN);
        await tick();
        ctx.http.expectOne(PASSWORD).error(new ProgressEvent("error"));
        await failed;
        await tick();
        ctx.http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
        await expect(concurrent).resolves.toEqual({ kind: "token", token: NEXT_TOKEN });
    });

    it("un rechazo sin peticiones esperando no dispara ninguna renovación", async () => {
        const ctx = setup("/perfil");
        await loggedIn(ctx);
        const done = change(ctx);
        const failed = expect(done).rejects.toMatchObject({ status: 422 });
        await tick();
        const { body, init } = problem(422, "unprocessable_entity");
        ctx.http.expectOne(PASSWORD).flush(body, init);
        await failed;
        await tick();
        ctx.http.expectNone(REFRESH);
        expect(ctx.service.accessToken()).toBe(TOKEN);
    });

    it("si la sesión se cierra mientras tanto, no revive", async () => {
        const ctx = setup("/perfil");
        await loggedIn(ctx);
        const done = change(ctx);
        await tick();
        ctx.channel.handler?.();
        ctx.http.expectOne(PASSWORD).flush(session(NEXT_TOKEN));
        await done;
        expect(ctx.service.accessToken()).toBeNull();
        expect(ctx.service.status()).toBe("anonymous");
    });
});

describe("AuthService.closeDeletedAccount", () => {
    const DELETION = "/api/v1/auth/account-deletion";

    beforeEach(() => {
        sessionStorage.clear();
        localStorage.clear();
        clearCookies();
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    function erase(ctx: Ctx) {
        return ctx.service.closeDeletedAccount(() =>
            firstValueFrom(
                TestBed.inject(ApiClient).post("/auth/account-deletion", {
                    body: { currentPassword: "a" },
                    headers: { Authorization: `Bearer ${ctx.service.accessToken() ?? ""}` },
                }),
            ),
        );
    }

    async function ready() {
        const onEnd = vi.fn();
        const hook: SessionLifecycle = { onStart: vi.fn(), onEnd };
        const ctx = setup("/perfil/eliminar-cuenta", [{ provide: SESSION_LIFECYCLE, multi: true, useValue: hook }]);
        await loggedIn(ctx, { remember: true });
        return { ...ctx, onEnd };
    }

    it("204: queda anónimo, sin almacén ni marcador, avisa a las pestañas, sin navegar ni llamar a logout", async () => {
        const ctx = await ready();
        const done = erase(ctx);
        await tick();
        ctx.http.expectOne(DELETION).flush(null, { status: 204, statusText: "No Content" });
        await done;
        expect(ctx.service.status()).toBe("anonymous");
        expect(ctx.service.accessToken()).toBeNull();
        expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
        expect(localStorage.getItem(HINT_KEY)).toBeNull();
        expect(ctx.onEnd).toHaveBeenCalledTimes(1);
        expect(ctx.channel.postLogout).toHaveBeenCalledTimes(1);
        expect(ctx.router.navigate).not.toHaveBeenCalled();
        await tick(4_000_000);
        ctx.http.expectNone(() => true);
    });

    it("el 401 que llega antes del 204 espera y termina sin «sesión terminada»", async () => {
        const ctx = await ready();
        const done = erase(ctx);
        await tick();
        const concurrent = ctx.service.handleUnauthorized(TOKEN);
        await tick();
        ctx.http.expectNone(REFRESH);
        ctx.http.expectOne(DELETION).flush(null, { status: 204, statusText: "No Content" });
        await done;
        await tick();
        const { body, init } = problem(401, "unauthorized");
        for (const request of ctx.http.match(REFRESH)) {
            request.flush(body, init);
        }
        await expect(concurrent).resolves.toEqual({ kind: "ended" });
        expect(ctx.router.navigate).not.toHaveBeenCalled();
    });

    it("si el borrado falla conserva la sesión y vuelve a programar la renovación", async () => {
        const ctx = await ready();
        const done = erase(ctx);
        const failed = expect(done).rejects.toMatchObject({ status: 409 });
        await tick();
        const { body, init } = problem(409, "conflict");
        ctx.http.expectOne(DELETION).flush(body, init);
        await failed;
        expect(ctx.service.status()).toBe("authenticated");
        expect(ctx.service.accessToken()).toBe(TOKEN);
        expect(ctx.channel.postLogout).not.toHaveBeenCalled();
        await tick(3_600_000);
        ctx.http.expectOne(REFRESH);
    });

    describe("completeExternalSignIn", () => {
        const started = () => {
            const onStart = vi.fn();
            const ctx = setup("/acceso/google", [
                { provide: SESSION_LIFECYCLE, multi: true, useValue: { onStart, onEnd: vi.fn() } },
            ]);
            return { ...ctx, onStart };
        };

        it.each([
            [true, "remember"],
            [false, "browser"],
        ])(
            "abre la sesión con la cookie (mantener=%s), escribe el marcador %s y avisa el inicio",
            async (remember, mode) => {
                const { service, http, onStart } = started();
                await service.restore();
                const done = service.completeExternalSignIn(remember);
                await tick();
                http.expectOne(REFRESH).flush(session(NEXT_TOKEN));
                expect(await done).toBe("ok");
                expect(service.isAuthenticated()).toBe(true);
                expect(service.accessToken()).toBe(NEXT_TOKEN);
                expect(localStorage.getItem(HINT_KEY)).toBe(mode);
                expect(onStart).toHaveBeenCalledWith(USER);
            },
        );

        it.each([
            [401, "unauthorized", "denied"],
            [429, "too_many_requests", "failed"],
            [503, "service_unavailable", "failed"],
        ])("con %s devuelve %s sin sesión", async (status, code, result) => {
            const { service, http, onStart } = started();
            await service.restore();
            const done = service.completeExternalSignIn(true);
            await tick();
            const { body, init } = problem(status, code);
            http.expectOne(REFRESH).flush(body, init);
            expect(await done).toBe(result);
            expect(service.status()).toBe("anonymous");
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
            expect(onStart).not.toHaveBeenCalled();
        });
    });
});
