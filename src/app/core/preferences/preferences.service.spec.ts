import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ApiError, errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { PALETTE_KEY, THEME_KEY, THEME_STORAGE, ThemeService, type Palette } from "@app/core/theme";
import { ToastService, formatCurrency, formatLocale, formatTimeZone, setFormat } from "@app/shared";
import { PREFERENCES_KEY, PREFERENCES_STORAGE, PreferencesCache } from "./preferences-cache";
import {
    COLOR_SCHEME_QUERY,
    LOAD_TIMEOUT_MS,
    PALETTE_SAVE_ERROR,
    PreferencesService,
    THEME_SAVE_ERROR,
} from "./preferences.service";
import { DEFAULT_REMINDERS } from "./preferences.model";

const USER: SessionUser = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana",
    role: "MEMBER",
    createdAt: "2026-12-05T10:00:00.000Z",
    emailVerified: true,
};
const URL = `/api/v1/usuarios/${USER.id}/preferencias`;
const SAVED_AT = "2026-12-15T18:00:00.000Z";

class FakeStorage {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.data.set(key, value);
    }
    removeItem(key: string): void {
        this.data.delete(key);
    }
}

class FakeScheme {
    matches: boolean;
    private readonly listeners = new Set<() => void>();
    constructor(dark: boolean) {
        this.matches = dark;
    }
    addEventListener(_type: string, listener: () => void): void {
        this.listeners.add(listener);
    }
    removeEventListener(_type: string, listener: () => void): void {
        this.listeners.delete(listener);
    }
    change(dark: boolean): void {
        this.matches = dark;
        for (const listener of this.listeners) {
            listener();
        }
    }
}

function body(patch: Record<string, unknown> = {}) {
    return {
        userId: USER.id,
        currency: "MXN",
        locale: "es-MX",
        theme: "LIGHT",
        palette: "BOSQUE",
        timeZone: "America/Mexico_City",
        updatedAt: null,
        ...patch,
    };
}

function setup({
    dark = false,
    localTheme,
    localPalette,
}: { dark?: boolean; localTheme?: "light" | "dark"; localPalette?: Palette } = {}) {
    const user = signal<SessionUser | null>(USER);
    const prefsStorage = new FakeStorage();
    const themeStorage = new FakeStorage();
    if (localTheme) {
        themeStorage.setItem(THEME_KEY, localTheme);
    }
    if (localPalette) {
        themeStorage.setItem(PALETTE_KEY, localPalette);
    }
    const scheme = new FakeScheme(dark);
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user } },
            { provide: PREFERENCES_STORAGE, useValue: prefsStorage },
            { provide: THEME_STORAGE, useValue: themeStorage },
            { provide: COLOR_SCHEME_QUERY, useValue: scheme },
        ],
    });
    return {
        user,
        prefsStorage,
        themeStorage,
        scheme,
        service: TestBed.inject(PreferencesService),
        theme: TestBed.inject(ThemeService),
        toasts: TestBed.inject(ToastService),
        http: TestBed.inject(HttpTestingController),
    };
}

type Env = ReturnType<typeof setup>;

function patches(env: Env): TestRequest[] {
    return env.http.match((request) => request.method === "PATCH" && request.url === URL);
}

function expectPatch(env: Env): TestRequest {
    return env.http.expectOne((request) => request.method === "PATCH" && request.url === URL);
}

async function loaded(env: Env, response: Record<string, unknown> = body()): Promise<void> {
    const promise = env.service.load();
    env.http.expectOne(URL).flush(response);
    await promise;
}

function fail(request: TestRequest, status: number, code = "internal_server_error", details: unknown[] = []): void {
    request.flush({ error: { code, message: "x", details } }, { status, statusText: "err" });
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
    vi.useRealTimers();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-palette");
});

describe("PreferencesService: carga (R1)", () => {
    it("pide una sola vez las preferencias con el id del usuario y aplica los valores efectivos", async () => {
        const env = setup();
        const first = env.service.load();
        const second = env.service.load();
        const request = env.http.expectOne(URL);
        expect(request.request.method).toBe("GET");
        request.flush(body({ currency: "USD", locale: "en-US", updatedAt: SAVED_AT }));
        await Promise.all([first, second]);
        env.http.verify();
        expect(env.service.status()).toBe("ready");
        expect(formatCurrency()).toBe("USD");
        expect(formatLocale()).toBe("en-US");
        expect(env.service.confirmed()).toEqual({
            currency: "USD",
            locale: "en-US",
            theme: "LIGHT",
            palette: "bosque",
            timeZone: "America/Mexico_City",
            ...DEFAULT_REMINDERS,
            updatedAt: SAVED_AT,
        });
        expect(JSON.parse(env.prefsStorage.data.get(PREFERENCES_KEY) ?? "")).toEqual({
            userId: USER.id,
            currency: "USD",
            locale: "en-US",
            timeZone: "America/Mexico_City",
            theme: "LIGHT",
            palette: "bosque",
        });
    });

    it("sin sesión no hay petición y el estado queda en reposo", async () => {
        const env = setup();
        env.user.set(null);
        await env.service.load();
        env.http.verify();
        expect(env.service.status()).toBe("idle");
    });

    it("a los 3 s abandona la carga: failed con los defectos y sin cerrar la sesión", async () => {
        vi.useFakeTimers();
        const env = setup();
        const promise = env.service.load();
        expect(env.service.status()).toBe("loading");
        await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS);
        await promise;
        expect(env.service.status()).toBe("failed");
        expect(formatCurrency()).toBe("MXN");
        expect(formatLocale()).toBe("es-MX");
    });

    it("tras el tope usa la caché del mismo usuario", async () => {
        vi.useFakeTimers();
        const env = setup();
        env.prefsStorage.data.set(
            PREFERENCES_KEY,
            JSON.stringify({ userId: USER.id, currency: "EUR", locale: "es-ES" }),
        );
        const promise = env.service.load();
        await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS);
        await promise;
        expect(env.service.status()).toBe("failed");
        expect(formatCurrency()).toBe("EUR");
        expect(formatLocale()).toBe("es-ES");
    });

    it.each([
        [
            "500",
            (request: TestRequest) => {
                fail(request, 500);
            },
        ],
        [
            "404",
            (request: TestRequest) => {
                fail(request, 404, "not_found");
            },
        ],
        [
            "red",
            (request: TestRequest) => {
                request.error(new ProgressEvent("error"));
            },
        ],
    ])("%s deja el estado en failed con la caché", async (_name, respond) => {
        const env = setup();
        env.prefsStorage.data.set(
            PREFERENCES_KEY,
            JSON.stringify({ userId: USER.id, currency: "USD", locale: "en-US" }),
        );
        const promise = env.service.load();
        respond(env.http.expectOne(URL));
        await promise;
        expect(env.service.status()).toBe("failed");
        expect(formatCurrency()).toBe("USD");
    });

    it("la caché de otro usuario no se usa", async () => {
        const env = setup();
        env.prefsStorage.data.set(
            PREFERENCES_KEY,
            JSON.stringify({ userId: "otro", currency: "USD", locale: "en-US" }),
        );
        const promise = env.service.load();
        fail(env.http.expectOne(URL), 500);
        await promise;
        expect(formatCurrency()).toBe("MXN");
    });

    it("reintentar tras un fallo vuelve a pedir y deja ready", async () => {
        const env = setup();
        const failed = env.service.load();
        fail(env.http.expectOne(URL), 500);
        await failed;
        await loaded(env, body({ currency: "COP", updatedAt: SAVED_AT }));
        expect(env.service.status()).toBe("ready");
        expect(formatCurrency()).toBe("COP");
    });

    it.each([
        [{ currency: "XXX" }, "MXN", "en-US"],
        [{ locale: "zz-ZZ" }, "USD", "es-MX"],
        [{ theme: "NOPE" }, "USD", "en-US"],
    ])("una clave inválida %j se sustituye sola", async (patch, currency, locale) => {
        const env = setup();
        await loaded(env, body({ currency: "USD", locale: "en-US", updatedAt: SAVED_AT, ...patch }));
        expect(formatCurrency()).toBe(currency);
        expect(formatLocale()).toBe(locale);
        expect(env.service.confirmed().theme).toBe("LIGHT");
    });
});

describe("PreferencesService: qué tema gana (R2)", () => {
    it("updatedAt no nulo con DARK sobre un tema local claro: oscuro, zx.theme y theme-color", async () => {
        const meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.append(meta);
        const env = setup({ localTheme: "light" });
        await loaded(env, body({ theme: "DARK", updatedAt: SAVED_AT }));
        expect(env.theme.isDark()).toBe(true);
        expect(env.themeStorage.getItem(THEME_KEY)).toBe("dark");
        expect(meta.getAttribute("content")).toBe("#121412");
        meta.remove();
    });

    it("updatedAt no nulo con LIGHT sobre un tema local oscuro: claro", async () => {
        const env = setup({ localTheme: "dark" });
        expect(env.theme.isDark()).toBe(true);
        await loaded(env, body({ theme: "LIGHT", updatedAt: SAVED_AT }));
        expect(env.theme.isDark()).toBe(false);
        expect(env.themeStorage.getItem(THEME_KEY)).toBe("light");
    });

    it("updatedAt nulo conserva el tema local oscuro y no hay PATCH", async () => {
        const env = setup({ localTheme: "dark" });
        await loaded(env, body({ theme: "LIGHT", updatedAt: null }));
        expect(env.theme.isDark()).toBe(true);
        expect(patches(env)).toHaveLength(0);
        env.http.verify();
    });

    it.each([
        [true, "dark"],
        [false, "light"],
    ])("SYSTEM con el sistema oscuro=%s resuelve %s y escribe solo el resuelto", async (dark, resolved) => {
        const env = setup({ dark, localTheme: dark ? "light" : "dark" });
        await loaded(env, body({ theme: "SYSTEM", updatedAt: SAVED_AT }));
        expect(env.theme.theme()).toBe(resolved);
        expect(env.themeStorage.getItem(THEME_KEY)).toBe(resolved);
        expect(env.service.confirmed().theme).toBe("SYSTEM");
    });

    it("SYSTEM sigue los cambios del sistema y deja de seguirlos cuando el servidor fija otro tema", async () => {
        const env = setup({ dark: false });
        await loaded(env, body({ theme: "SYSTEM", updatedAt: SAVED_AT }));
        env.scheme.change(true);
        expect(env.theme.isDark()).toBe(true);
        env.scheme.change(false);
        expect(env.theme.isDark()).toBe(false);
        const saving = env.service.saveFormat({ currency: "USD" });
        expectPatch(env).flush(body({ currency: "USD", theme: "LIGHT", updatedAt: SAVED_AT }));
        await saving;
        env.scheme.change(true);
        expect(env.theme.isDark()).toBe(false);
    });

    it("el primer guardado con updatedAt nulo incluye el tema vigente y el segundo no", async () => {
        const env = setup({ localTheme: "dark" });
        await loaded(env, body({ updatedAt: null }));
        const first = env.service.saveFormat({ currency: "USD" });
        const firstRequest = expectPatch(env);
        expect(firstRequest.request.body).toEqual({ currency: "USD", theme: "DARK" });
        firstRequest.flush(body({ currency: "USD", theme: "DARK", updatedAt: SAVED_AT }));
        await first;
        const second = env.service.saveFormat({ locale: "en-US" });
        const secondRequest = expectPatch(env);
        expect(secondRequest.request.body).toEqual({ locale: "en-US" });
        secondRequest.flush(body({ currency: "USD", locale: "en-US", theme: "DARK", updatedAt: SAVED_AT }));
        await second;
    });
});

describe("PreferencesService: interruptor de tema (R3)", () => {
    it("un clic aplica el tema antes de la respuesta y envía un solo PATCH", async () => {
        const env = setup();
        await loaded(env);
        env.service.setDark(true);
        expect(env.theme.isDark()).toBe(true);
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ theme: "DARK" });
        request.flush(body({ theme: "DARK", updatedAt: SAVED_AT }));
        await tick();
        expect(env.service.confirmed().theme).toBe("DARK");
        expect(env.service.confirmed().updatedAt).toBe(SAVED_AT);
        expect(env.toasts.toasts()).toHaveLength(0);
    });

    it("tres cambios con uno en vuelo dejan una sola petición pendiente con el último valor", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(true);
        const first = expectPatch(env);
        env.service.setDark(false);
        env.service.setDark(true);
        env.service.setDark(false);
        expect(patches(env)).toHaveLength(0);
        first.flush(body({ theme: "DARK", updatedAt: SAVED_AT }));
        await tick();
        const second = expectPatch(env);
        expect(second.request.body).toEqual({ theme: "LIGHT" });
        second.flush(body({ theme: "LIGHT", updatedAt: SAVED_AT }));
        await tick();
        expect(env.theme.isDark()).toBe(false);
        expect(env.service.saving()).toBe(false);
    });

    it("si el último valor pedido iguala al confirmado no hay segunda petición", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(true);
        const first = expectPatch(env);
        env.service.setDark(false);
        env.service.setDark(true);
        first.flush(body({ theme: "DARK", updatedAt: SAVED_AT }));
        await tick();
        expect(env.service.saving()).toBe(false);
        env.http.verify();
        expect(env.theme.isDark()).toBe(true);
    });

    it("sin cambio efectivo respecto de lo confirmado no envía nada", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(false);
        await tick();
        expect(env.service.saving()).toBe(false);
        env.http.verify();
    });

    it("un 500 devuelve el tema confirmado, zx.theme y avisa con el texto exacto", async () => {
        const env = setup({ localTheme: "light" });
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(true);
        fail(expectPatch(env), 500);
        await tick();
        expect(env.theme.isDark()).toBe(false);
        expect(env.themeStorage.getItem(THEME_KEY)).toBe("light");
        expect(env.toasts.toasts()[0]?.variant).toBe("error");
        expect(env.toasts.toasts()[0]?.message.startsWith(THEME_SAVE_ERROR)).toBe(true);
        expect(THEME_SAVE_ERROR).toBe("No se pudo guardar el tema en tu cuenta.");
    });

    it("el fallo de un valor ya reemplazado no revierte el nuevo", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(true);
        const first = expectPatch(env);
        env.service.setDark(false);
        env.service.setDark(true);
        fail(first, 500);
        await tick();
        expect(env.theme.isDark()).toBe(true);
        expect(env.toasts.toasts()).toHaveLength(0);
        const next = env.http.match((request) => request.method === "PATCH");
        expect(next).toHaveLength(1);
        expect(next[0]?.request.body).toEqual({ theme: "DARK" });
        next[0]?.flush(body({ theme: "DARK", updatedAt: SAVED_AT }));
    });

    it("un 400 con detalle theme revierte y avisa", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(true);
        fail(expectPatch(env), 400, "invalid_request", [{ field: "theme", message: "Invalid value." }]);
        await tick();
        expect(env.theme.isDark()).toBe(false);
        expect(env.toasts.toasts()).toHaveLength(1);
    });

    it("un 401 definitivo revierte sin aviso propio", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setDark(true);
        fail(expectPatch(env), 401, "unauthorized");
        await tick();
        expect(env.theme.isDark()).toBe(false);
        expect(env.toasts.toasts()).toHaveLength(0);
    });
});

describe("PreferencesService: guardar moneda y formato (R6)", () => {
    it.each([
        [{ currency: "USD" }, { currency: "USD", theme: "LIGHT" }],
        [{ locale: "en-US" }, { locale: "en-US", theme: "LIGHT" }],
        [
            { currency: "USD", locale: "en-US" },
            { currency: "USD", locale: "en-US", theme: "LIGHT" },
        ],
    ])("cuerpo exacto de %j en el primer guardado", async (changes, expected) => {
        const env = setup();
        await loaded(env);
        const result = env.service.saveFormat(changes);
        const request = expectPatch(env);
        expect(request.request.body).toEqual(expected);
        request.flush(body({ ...changes, updatedAt: SAVED_AT }));
        expect(await result).toEqual({ ok: true });
    });

    it("la respuesta manda: si el servidor devuelve otro valor se muestra ese", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ currency: "USD" });
        expect(formatCurrency()).toBe("MXN");
        expectPatch(env).flush(body({ currency: "EUR", updatedAt: "2026-12-16T00:00:00.000Z" }));
        await result;
        expect(env.service.confirmed().currency).toBe("EUR");
        expect(formatCurrency()).toBe("EUR");
        expect(env.service.confirmed().updatedAt).toBe("2026-12-16T00:00:00.000Z");
    });

    it("sin cambios efectivos no envía nada y el resultado es correcto", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        expect(await env.service.saveFormat({ currency: "MXN", locale: "es-MX" })).toEqual({ ok: true });
        env.http.verify();
    });

    it("un doble envío seguido coalesce en una sola petición y ambos reciben el resultado", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const first = env.service.saveFormat({ currency: "USD" });
        const second = env.service.saveFormat({ currency: "USD" });
        expectPatch(env).flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        expect(await first).toEqual({ ok: true });
        expect(await second).toEqual({ ok: true });
        expect(env.service.saving()).toBe(false);
        env.http.verify();
    });

    it("FormatSettings y la caché cambian con la respuesta y no antes", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ currency: "USD", locale: "en-US" });
        expect(formatCurrency()).toBe("MXN");
        expect(env.service.saving()).toBe(true);
        expectPatch(env).flush(body({ currency: "USD", locale: "en-US", updatedAt: SAVED_AT }));
        await result;
        expect(formatCurrency()).toBe("USD");
        expect(formatLocale()).toBe("en-US");
        expect((JSON.parse(env.prefsStorage.data.get(PREFERENCES_KEY) ?? "") as { currency: string }).currency).toBe(
            "USD",
        );
        expect(env.service.saving()).toBe(false);
    });

    it("un 400 por campo devuelve el ApiError y conserva lo confirmado", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ currency: "USD" });
        fail(expectPatch(env), 400, "invalid_request", [{ field: "currency", message: "Invalid value." }]);
        const outcome = await result;
        expect(outcome.ok).toBe(false);
        expect(!outcome.ok && outcome.error instanceof ApiError && outcome.error.details[0]?.field).toBe("currency");
        expect(formatCurrency()).toBe("MXN");
        expect(env.service.saving()).toBe(false);
    });

    it.each([500, 429, 404])("un %s resuelve con error y el servicio queda libre", async (status) => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ currency: "USD" });
        fail(expectPatch(env), status, status === 404 ? "not_found" : "internal_server_error");
        expect((await result).ok).toBe(false);
        expect(env.service.saving()).toBe(false);
    });

    it("un fallo de red resuelve con error", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ currency: "USD" });
        expectPatch(env).error(new ProgressEvent("error"));
        const outcome = await result;
        expect(!outcome.ok && outcome.error instanceof ApiError && outcome.error.code).toBe("network_error");
    });
});

describe("PreferencesService: restablecer (R8)", () => {
    it("envía cuatro null y aplica la respuesta, incluido el tema claro", async () => {
        const env = setup();
        await loaded(env, body({ currency: "USD", locale: "en-US", theme: "DARK", updatedAt: SAVED_AT }));
        expect(env.theme.isDark()).toBe(true);
        const result = env.service.reset();
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ currency: null, locale: null, theme: null, palette: null });
        request.flush(body({ updatedAt: "2026-12-16T00:00:00.000Z" }));
        expect(await result).toEqual({ ok: true });
        expect(formatCurrency()).toBe("MXN");
        expect(formatLocale()).toBe("es-MX");
        expect(env.theme.isDark()).toBe(false);
        expect(env.service.confirmed()).toEqual({
            currency: "MXN",
            locale: "es-MX",
            theme: "LIGHT",
            palette: "bosque",
            timeZone: "America/Mexico_City",
            ...DEFAULT_REMINDERS,
            updatedAt: "2026-12-16T00:00:00.000Z",
        });
    });

    it("un error conserva el estado confirmado", async () => {
        const env = setup();
        await loaded(env, body({ currency: "USD", locale: "en-US", theme: "DARK", updatedAt: SAVED_AT }));
        const result = env.service.reset();
        fail(expectPatch(env), 500);
        expect((await result).ok).toBe(false);
        expect(formatCurrency()).toBe("USD");
        expect(env.theme.isDark()).toBe(true);
        expect(env.toasts.toasts()).toHaveLength(0);
    });
});

describe("PreferencesService: zona horaria (F31)", () => {
    const MAZATLAN = "America/Mazatlan";

    it("la carga adopta la zona del servidor y la fija en el estado de formato", async () => {
        const env = setup();
        await loaded(env, body({ timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        expect(env.service.confirmed().timeZone).toBe(MAZATLAN);
        expect(formatTimeZone()).toBe(MAZATLAN);
        expect((JSON.parse(env.prefsStorage.data.get(PREFERENCES_KEY) ?? "") as { timeZone: string }).timeZone).toBe(
            MAZATLAN,
        );
    });

    it("una zona inválida del servidor cae al defecto sin descartar la moneda", async () => {
        const env = setup();
        await loaded(env, body({ timeZone: "Marte/Olympus", currency: "USD", updatedAt: SAVED_AT }));
        expect(formatTimeZone()).toBe("America/Mexico_City");
        expect(formatCurrency()).toBe("USD");
    });

    it("el PATCH lleva solo { timeZone } y la zona cambia con la respuesta, no antes", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ timeZone: MAZATLAN });
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ timeZone: MAZATLAN });
        expect(formatTimeZone()).toBe("America/Mexico_City");
        request.flush(body({ timeZone: MAZATLAN, updatedAt: "2026-12-16T00:00:00.000Z" }));
        expect(await result).toEqual({ ok: true });
        expect(formatTimeZone()).toBe(MAZATLAN);
        expect(env.service.confirmed().timeZone).toBe(MAZATLAN);
    });

    it("el primer guardado de la cuenta con solo la zona añade el tema vigente", async () => {
        const env = setup();
        await loaded(env);
        const result = env.service.saveFormat({ timeZone: MAZATLAN });
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ timeZone: MAZATLAN, theme: "LIGHT" });
        request.flush(body({ timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        await result;
    });

    it("{ timeZone: null } reinicia al defecto y siempre se envía", async () => {
        const env = setup();
        await loaded(env, body({ timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ timeZone: null });
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ timeZone: null });
        request.flush(body({ updatedAt: "2026-12-16T00:00:00.000Z" }));
        await result;
        expect(formatTimeZone()).toBe("America/Mexico_City");
    });

    it("la misma zona que la confirmada no envía nada", async () => {
        const env = setup();
        await loaded(env, body({ timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        expect(await env.service.saveFormat({ timeZone: MAZATLAN })).toEqual({ ok: true });
        env.http.verify();
    });

    it("un 400 por timeZone devuelve el error y deja la zona confirmada y la de formato", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const result = env.service.saveFormat({ timeZone: MAZATLAN });
        fail(expectPatch(env), 400, "validation_error", [{ field: "timeZone", code: "invalid_value" }]);
        const outcome = await result;
        expect(outcome.ok).toBe(false);
        expect((outcome as { error: unknown }).error).toBeInstanceOf(ApiError);
        expect(env.service.confirmed().timeZone).toBe("America/Mexico_City");
        expect(formatTimeZone()).toBe("America/Mexico_City");
    });

    it("un guardado en vuelo y otro pendiente salen en dos PATCH, cada uno con sus llaves", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const first = env.service.saveFormat({ currency: "USD" });
        const second = env.service.saveFormat({ timeZone: MAZATLAN });
        const sent = patches(env);
        expect(sent).toHaveLength(1);
        sent[0]?.flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        await Promise.resolve();
        await tick();
        const rest = expectPatch(env);
        expect(rest.request.body).toEqual({ timeZone: MAZATLAN });
        rest.flush(body({ currency: "USD", timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        await Promise.all([first, second]);
    });

    it("Restablecer general no envía la zona", async () => {
        const env = setup();
        await loaded(env, body({ currency: "USD", timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        void env.service.reset();
        expect(expectPatch(env).request.body).toEqual({ currency: null, locale: null, theme: null, palette: null });
    });

    it("carga fallida sin caché usa el defecto del servidor", async () => {
        const env = setup();
        const promise = env.service.load();
        fail(env.http.expectOne(URL), 500);
        await promise;
        expect(env.service.status()).toBe("failed");
        expect(formatTimeZone()).toBe("America/Mexico_City");
    });

    it("carga fallida con caché usa la zona de la caché del mismo usuario", async () => {
        const env = setup();
        env.prefsStorage.data.set(
            PREFERENCES_KEY,
            JSON.stringify({ userId: USER.id, currency: "EUR", locale: "es-ES", timeZone: MAZATLAN }),
        );
        const promise = env.service.load();
        fail(env.http.expectOne(URL), 500);
        await promise;
        expect(formatTimeZone()).toBe(MAZATLAN);
        expect(env.service.confirmed().timeZone).toBe(MAZATLAN);
    });

    it("clear devuelve la zona al defecto y una sesión nueva no la hereda", async () => {
        const env = setup();
        await loaded(env, body({ timeZone: MAZATLAN, updatedAt: SAVED_AT }));
        env.service.clear();
        expect(formatTimeZone()).toBe("America/Mexico_City");
        expect(env.service.confirmed().timeZone).toBe("America/Mexico_City");
        expect(env.prefsStorage.data.has(PREFERENCES_KEY)).toBe(false);
    });

    it("el evento storage de otra pestaña actualiza la zona", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        window.dispatchEvent(
            new StorageEvent("storage", {
                key: PREFERENCES_KEY,
                newValue: JSON.stringify({ userId: USER.id, currency: "MXN", locale: "es-MX", timeZone: MAZATLAN }),
            }),
        );
        expect(formatTimeZone()).toBe(MAZATLAN);
        expect(env.service.confirmed().timeZone).toBe(MAZATLAN);
    });

    it("el evento storage de otro usuario no cambia la zona", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        window.dispatchEvent(
            new StorageEvent("storage", {
                key: PREFERENCES_KEY,
                newValue: JSON.stringify({ userId: "otro", currency: "MXN", locale: "es-MX", timeZone: MAZATLAN }),
            }),
        );
        expect(formatTimeZone()).toBe("America/Mexico_City");
    });
});

describe("PreferencesService: ciclo de vida (R12)", () => {
    it("clear borra zx.prefs, devuelve el formato al defecto y conserva zx.theme", async () => {
        const env = setup({ localTheme: "dark" });
        await loaded(env, body({ currency: "USD", locale: "en-US", updatedAt: SAVED_AT, theme: "DARK" }));
        env.service.clear();
        expect(env.prefsStorage.data.has(PREFERENCES_KEY)).toBe(false);
        expect(formatCurrency()).toBe("MXN");
        expect(formatLocale()).toBe("es-MX");
        expect(env.themeStorage.getItem(THEME_KEY)).toBe("dark");
        expect(env.service.status()).toBe("idle");
    });

    it("clear durante una carga en vuelo ignora su respuesta", async () => {
        const env = setup();
        const promise = env.service.load();
        env.service.clear();
        env.http.expectOne(URL).flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        await promise;
        expect(formatCurrency()).toBe("MXN");
        expect(env.prefsStorage.data.has(PREFERENCES_KEY)).toBe(false);
    });

    it("clear con un guardado pendiente lo descarta sin dejar la promesa colgada", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        const first = env.service.saveFormat({ currency: "USD" });
        const second = env.service.saveFormat({ locale: "en-US" });
        env.service.clear();
        expectPatch(env).flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        expect((await first).ok).toBe(true);
        expect((await second).ok).toBe(false);
        expect(formatCurrency()).toBe("MXN");
    });

    it("storage con el mismo usuario aplica moneda y locale", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        window.dispatchEvent(
            new StorageEvent("storage", {
                key: PREFERENCES_KEY,
                newValue: JSON.stringify({ userId: USER.id, currency: "EUR", locale: "es-ES" }),
            }),
        );
        expect(formatCurrency()).toBe("EUR");
        expect(formatLocale()).toBe("es-ES");
        expect(env.service.confirmed().currency).toBe("EUR");
        env.http.verify();
    });

    it.each([
        ["otro usuario", JSON.stringify({ userId: "otro", currency: "EUR", locale: "es-ES" })],
        ["moneda inválida", JSON.stringify({ userId: USER.id, currency: "XXX", locale: "es-ES" })],
        ["locale inválido", JSON.stringify({ userId: USER.id, currency: "EUR", locale: "zz-ZZ" })],
        ["JSON roto", "{roto"],
        ["borrado", null],
    ])("storage con %s se ignora", async (_name, newValue) => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        window.dispatchEvent(new StorageEvent("storage", { key: PREFERENCES_KEY, newValue }));
        expect(formatCurrency()).toBe("MXN");
        expect(formatLocale()).toBe("es-MX");
    });

    it("storage de otra clave se ignora", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        window.dispatchEvent(
            new StorageEvent("storage", {
                key: "otra",
                newValue: JSON.stringify({ userId: USER.id, currency: "EUR", locale: "es-ES" }),
            }),
        );
        expect(formatCurrency()).toBe("MXN");
    });

    it("el estado de módulo se restablece entre pruebas", () => {
        setFormat({ currency: "USD", locale: "en-US" });
        expect(formatCurrency()).toBe("USD");
    });
});

describe("PreferencesService: fundido de colores (F61 R21)", () => {
    const faded = () => document.documentElement.classList.contains("zx-theme-fade");

    beforeEach(() => {
        document.documentElement.classList.remove("zx-theme-fade");
    });

    afterEach(() => {
        document.documentElement.classList.remove("zx-theme-fade");
    });

    it("la carga de la sesión aplica el tema sin fundido y la elección posterior sí funde", async () => {
        const env = setup({ localTheme: "light" });
        await loaded(env, body({ theme: "DARK", updatedAt: SAVED_AT }));
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
        expect(faded()).toBe(false);
        env.service.setDark(false);
        expect(faded()).toBe(true);
        expectPatch(env).flush(body({ theme: "LIGHT", updatedAt: SAVED_AT }));
    });

    it("la carga con SYSTEM tampoco funde y el cambio posterior del sistema sí", async () => {
        const env = setup({ localTheme: "light", dark: true });
        await loaded(env, body({ theme: "SYSTEM", updatedAt: SAVED_AT }));
        expect(env.theme.isDark()).toBe(true);
        expect(faded()).toBe(false);
        env.scheme.change(false);
        expect(env.theme.isDark()).toBe(false);
        expect(faded()).toBe(true);
    });
});

describe("PreferencesService: paleta al cargar (F61 R14, R15)", () => {
    it("con updatedAt no nulo manda la del servidor", async () => {
        const env = setup({ localPalette: "marino" });
        await loaded(env, body({ palette: "CIRUELA", updatedAt: SAVED_AT }));
        expect(env.theme.palette()).toBe("ciruela");
        expect(env.themeStorage.getItem(PALETTE_KEY)).toBe("ciruela");
        expect(env.service.confirmed().palette).toBe("ciruela");
    });

    it("si el servidor no la trae, manda la base", async () => {
        const env = setup({ localPalette: "marino" });
        const { palette: _omitted, ...legacy } = body({ updatedAt: SAVED_AT });
        await loaded(env, legacy);
        expect(env.theme.palette()).toBe("bosque");
    });

    it("con updatedAt nulo conserva la local y viaja en el primer guardado, no en el segundo", async () => {
        const env = setup({ localPalette: "marino" });
        await loaded(env);
        expect(env.theme.palette()).toBe("marino");
        expect(env.service.confirmed().palette).toBe("marino");
        expect(patches(env)).toHaveLength(0);
        const first = env.service.saveFormat({ currency: "USD" });
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ currency: "USD", theme: "LIGHT", palette: "MARINO" });
        request.flush(body({ currency: "USD", palette: "MARINO", updatedAt: SAVED_AT }));
        await first;
        const second = env.service.saveFormat({ locale: "en-US" });
        const next = expectPatch(env);
        expect(next.request.body).toEqual({ locale: "en-US" });
        next.flush(body({ currency: "USD", locale: "en-US", palette: "MARINO", updatedAt: SAVED_AT }));
        await second;
        expect(env.theme.palette()).toBe("marino");
    });

    it("elegir la base sin preferencias guardadas y con otra paleta local también se guarda", async () => {
        const env = setup({ localPalette: "marino" });
        await loaded(env);
        env.service.setPalette("bosque");
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ palette: "BOSQUE", theme: "LIGHT" });
        request.flush(body({ updatedAt: SAVED_AT }));
        await tick();
    });

    it("si la carga falla conserva la local, deja elegir y revierte a ella", async () => {
        const env = setup({ localPalette: "arcilla" });
        const promise = env.service.load();
        fail(env.http.expectOne(URL), 500);
        await promise;
        expect(env.theme.palette()).toBe("arcilla");
        env.service.setPalette("ciruela");
        fail(expectPatch(env), 500);
        await tick();
        expect(env.theme.palette()).toBe("arcilla");
    });
});

describe("PreferencesService: elegir paleta (F61 R13, R14, R21)", () => {
    it("aplica al instante, con fundido, y envía un solo PATCH con la clave", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        document.documentElement.classList.remove("zx-theme-fade");
        env.service.setPalette("marino");
        expect(env.theme.palette()).toBe("marino");
        expect(document.documentElement.getAttribute("data-palette")).toBe("marino");
        expect(document.documentElement.classList.contains("zx-theme-fade")).toBe(true);
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ palette: "MARINO" });
        request.flush(body({ palette: "MARINO", updatedAt: SAVED_AT }));
        await tick();
        expect(env.service.confirmed().palette).toBe("marino");
        expect(env.toasts.toasts()).toHaveLength(0);
    });

    it("elecciones rápidas seguidas terminan con la última, sin parpadear con las respuestas viejas", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setPalette("marino");
        const first = expectPatch(env);
        env.service.setPalette("arcilla");
        env.service.setPalette("ciruela");
        first.flush(body({ palette: "MARINO", updatedAt: SAVED_AT }));
        await tick();
        expect(env.theme.palette()).toBe("ciruela");
        const second = expectPatch(env);
        expect(second.request.body).toEqual({ palette: "CIRUELA" });
        second.flush(body({ palette: "CIRUELA", updatedAt: SAVED_AT }));
        await tick();
        expect(env.theme.palette()).toBe("ciruela");
        expect(env.service.saving()).toBe(false);
    });

    it("si falla vuelve a la confirmada y avisa con el texto y el detalle", async () => {
        const env = setup();
        await loaded(env, body({ palette: "ARCILLA", updatedAt: SAVED_AT }));
        env.service.setPalette("marino");
        fail(expectPatch(env), 500);
        await tick();
        expect(env.theme.palette()).toBe("arcilla");
        expect(env.themeStorage.getItem(PALETTE_KEY)).toBe("arcilla");
        expect(env.toasts.toasts()).toHaveLength(1);
        expect(env.toasts.toasts()[0]?.variant).toBe("error");
        expect(env.toasts.toasts()[0]?.message.startsWith(`${PALETTE_SAVE_ERROR} `)).toBe(true);
        expect(PALETTE_SAVE_ERROR).toBe("No se pudo guardar la paleta en tu cuenta.");
    });

    it("un fallo ante 401 revierte sin aviso", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setPalette("marino");
        fail(expectPatch(env), 401, "unauthorized");
        await tick();
        expect(env.theme.palette()).toBe("bosque");
        expect(env.toasts.toasts()).toHaveLength(0);
    });

    it("el fallo de una paleta ya reemplazada no revierte la nueva", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setPalette("marino");
        const first = expectPatch(env);
        env.service.setPalette("ciruela");
        fail(first, 500);
        await tick();
        expect(env.theme.palette()).toBe("ciruela");
        expect(env.toasts.toasts()).toHaveLength(0);
        expectPatch(env).flush(body({ palette: "CIRUELA", updatedAt: SAVED_AT }));
    });

    it("restablecer vuelve a la base y al tema claro en un solo cambio", async () => {
        const env = setup();
        await loaded(env, body({ palette: "MARINO", theme: "DARK", updatedAt: SAVED_AT }));
        const applied = vi.spyOn(env.theme, "apply");
        const result = env.service.reset();
        expectPatch(env).flush(body({ updatedAt: SAVED_AT }));
        expect(await result).toEqual({ ok: true });
        expect(applied.mock.calls).toEqual([[{ theme: "light", palette: "bosque" }, true]]);
        expect(env.theme.palette()).toBe("bosque");
        expect(env.theme.isDark()).toBe(false);
    });
});

describe("PreferencesService: lo confirmado en otra pestaña (F61 R14, R15)", () => {
    // La otra pestaña publica con la misma caché lo que el servidor le confirmó.
    function otherTabConfirms(env: Env, theme: "LIGHT" | "DARK" | "SYSTEM", palette: Palette): void {
        TestBed.inject(PreferencesCache).write(USER.id, { ...env.service.confirmed(), theme, palette });
        window.dispatchEvent(
            new StorageEvent("storage", {
                key: PREFERENCES_KEY,
                newValue: env.prefsStorage.data.get(PREFERENCES_KEY) ?? null,
            }),
        );
    }

    it("la confirmada sigue a la otra pestaña y un fallo vuelve a ella, no a la atrasada", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        otherTabConfirms(env, "DARK", "marino");
        expect(env.service.confirmed()).toMatchObject({ theme: "DARK", palette: "marino", updatedAt: SAVED_AT });

        env.service.setPalette("arcilla");
        fail(expectPatch(env), 500);
        await tick();
        expect(env.theme.palette()).toBe("marino");
        expect(env.themeStorage.getItem(PALETTE_KEY)).toBe("marino");

        env.service.setDark(false);
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ theme: "LIGHT" });
        fail(request, 500);
        await tick();
        expect(env.theme.isDark()).toBe(true);
        expect(env.themeStorage.getItem(THEME_KEY)).toBe("dark");
    });

    it("sigue o deja de seguir al sistema según el tema que confirmó la otra pestaña", async () => {
        const env = setup();
        await loaded(env, body({ theme: "SYSTEM", updatedAt: SAVED_AT }));
        otherTabConfirms(env, "LIGHT", "bosque");
        env.scheme.change(true);
        expect(env.theme.isDark()).toBe(false);
        otherTabConfirms(env, "SYSTEM", "bosque");
        env.scheme.change(false);
        env.scheme.change(true);
        expect(env.theme.isDark()).toBe(true);
    });

    it("la paleta se envía aunque iguale a la confirmada: otra pestaña la muestra antes de confirmarla", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT }));
        env.service.setPalette("bosque");
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ palette: "BOSQUE" });
        request.flush(body({ updatedAt: SAVED_AT }));
        await tick();
    });
});

describe("PreferencesService: recordatorios (F68 R11)", () => {
    const saved = body({ updatedAt: SAVED_AT });

    it("envía solo la clave cambiada y adopta la respuesta, sin guardarla en la caché local", async () => {
        const env = setup();
        await loaded(env, saved);
        const result = env.service.saveReminder({ debtReminders: false });
        const request = expectPatch(env);
        expect(request.request.body).toEqual({ debtReminders: false });
        request.flush({ ...saved, debtReminders: false });
        expect(await result).toEqual({ ok: true });
        expect(env.service.confirmed().debtReminders).toBe(false);
        expect(env.prefsStorage.getItem(PREFERENCES_KEY)).not.toContain("debtReminders");
    });

    it("cambios seguidos se fusionan en la cola y el valor repetido no se envía", async () => {
        const env = setup();
        await loaded(env, saved);
        void env.service.saveReminder({ reminderLeadDays: 7 });
        const first = expectPatch(env);
        void env.service.saveReminder({ cardCutOffReminders: false });
        const last = env.service.saveReminder({ recurringPaymentReminders: false });
        first.flush({ ...saved, reminderLeadDays: 7 });
        await tick();
        const second = expectPatch(env);
        expect(second.request.body).toEqual({ cardCutOffReminders: false, recurringPaymentReminders: false });
        second.flush({ ...saved, reminderLeadDays: 7 });
        await last;
        expect(await env.service.saveReminder({ reminderLeadDays: 7 })).toEqual({ ok: true });
        expect(patches(env)).toHaveLength(0);
    });

    it("si falla conserva lo confirmado y no toca el tema", async () => {
        const env = setup();
        await loaded(env, saved);
        const result = env.service.saveReminder({ debtReminders: false });
        fail(expectPatch(env), 500);
        expect((await result).ok).toBe(false);
        expect(env.service.confirmed().debtReminders).toBe(true);
    });

    it("«Restablecer» no toca los recordatorios", async () => {
        const env = setup();
        await loaded(env, body({ updatedAt: SAVED_AT, currency: "USD", debtReminders: false }));
        void env.service.reset();
        expect(Object.keys(expectPatch(env).request.body as object).sort()).toEqual([
            "currency",
            "locale",
            "palette",
            "theme",
        ]);
    });
});
