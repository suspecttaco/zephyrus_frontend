import type { APIRequestContext, Page } from "@playwright/test";
import { loginViaApi, type TestUser } from "./users";

export interface PreferencesBody {
    currency?: string | null;
    locale?: string | null;
    theme?: string | null;
    palette?: string | null;
    timeZone?: string | null;
    reminderLeadDays?: number | null;
    cardCutOffReminders?: boolean | null;
    debtReminders?: boolean | null;
}

export interface PreferencesView {
    userId: string;
    currency: string;
    locale: string;
    theme: string;
    palette: string;
    timeZone: string;
    reminderLeadDays: number;
    cardCutOffReminders: boolean;
    debtReminders: boolean;
    updatedAt: string | null;
}

export interface PreferencesApiSession {
    token: string;
    userId: string;
    get(): Promise<PreferencesView>;
    set(body: PreferencesBody): Promise<PreferencesView>;
    raw(method: "GET" | "PATCH", data?: unknown, id?: string): Promise<{ status: number; body: unknown }>;
}

export async function preferencesApi(request: APIRequestContext, user: TestUser): Promise<PreferencesApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    const me = await request.get("/api/v1/auth/me", { headers });
    const userId = ((await me.json()) as { id: string }).id;
    const url = (id = userId) => `/api/v1/usuarios/${id}/preferencias`;
    return {
        token,
        userId,
        async get() {
            return (await (await request.get(url(), { headers })).json()) as PreferencesView;
        },
        async set(body) {
            const response = await request.patch(url(), { headers, data: body });
            if (response.status() !== 200) {
                throw new Error(`No se pudieron preparar las preferencias: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as PreferencesView;
        },
        async raw(method, data, id) {
            const response =
                method === "GET"
                    ? await request.get(url(id), { headers })
                    : await request.patch(url(id), { headers, data });
            return { status: response.status(), body: await response.json().catch(() => null) };
        },
    };
}

export async function setPreferencesViaApi(
    request: APIRequestContext,
    user: TestUser,
    body: PreferencesBody,
): Promise<PreferencesView> {
    return (await preferencesApi(request, user)).set(body);
}

export async function getPreferencesViaApi(request: APIRequestContext, user: TestUser): Promise<PreferencesView> {
    return (await preferencesApi(request, user)).get();
}

export interface PreferenceTraffic {
    gets: () => number;
    patches: () => unknown[];
}

// Cuenta solo las peticiones de la propia aplicación a las preferencias (no las de la prueba por API).
export function watchPreferences(page: Page): PreferenceTraffic {
    let gets = 0;
    const patches: unknown[] = [];
    page.on("request", (request) => {
        if (!/\/api\/v1\/usuarios\/[^/]+\/preferencias$/.test(new URL(request.url()).pathname)) {
            return;
        }
        if (request.method() === "GET") {
            gets += 1;
        } else if (request.method() === "PATCH") {
            patches.push(request.postDataJSON());
        }
    });
    return { gets: () => gets, patches: () => patches };
}

export interface ThemeRecord {
    values: (string | null)[];
    helloAt: number | null;
    changedAt: number | null;
}

// Registra cada cambio de data-theme y cuándo aparece el saludo del tablero, para demostrar que el tema cambia antes.
export async function recordTheme(page: Page, options: { localTheme?: "dark" | "light" } = {}): Promise<void> {
    await page.addInitScript((localTheme: string | null) => {
        if (localTheme && localStorage.getItem("zx.theme") === null) {
            localStorage.setItem("zx.theme", localTheme);
        }
        const record = {
            values: [] as (string | null)[],
            helloAt: null as number | null,
            changedAt: null as number | null,
        };
        (window as unknown as { __themeRecord: typeof record }).__themeRecord = record;
        new MutationObserver((entries) => {
            if (!entries.some((entry) => entry.target === document.documentElement)) {
                return;
            }
            const value = document.documentElement.getAttribute("data-theme");
            if (record.values.at(-1) !== value) {
                record.values.push(value);
                record.changedAt = performance.now();
            }
        }).observe(document, { attributes: true, attributeFilter: ["data-theme"], subtree: true });
        new MutationObserver(() => {
            if (record.helloAt === null && document.body.textContent.includes("Hola, ")) {
                record.helloAt = performance.now();
            }
        }).observe(document, { childList: true, subtree: true, characterData: true });
    }, options.localTheme ?? null);
}

export function readThemeRecord(page: Page): Promise<ThemeRecord> {
    return page.evaluate(() => (window as unknown as { __themeRecord: ThemeRecord }).__themeRecord);
}

export const MONEY_123456 = {
    "es-MX/MXN": /\$1,234\.56/,
    "en-US/USD": /\$1,234\.56/,
    "en-US/COP": /COP\s1,234\.56/,
    "es-ES/EUR": /1234,56\s€/,
} as const;
