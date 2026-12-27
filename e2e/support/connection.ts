import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { openLogin } from "./access";

export const HEALTH_URL = "**/api/v1/health";
export const LOGIN_URL = "**/api/v1/auth/login";

export const HEALTH_OK = { status: "ok", timestamp: "2026-12-18T10:00:00.000Z", services: { database: "up" } };
export const HEALTH_DEGRADED = {
    status: "degraded",
    timestamp: "2026-12-18T10:00:00.000Z",
    services: { database: "down" },
};

export type HealthAnswer = "abort" | "ok" | "degraded" | "html" | "limited" | "gateway";

// Sin variación aleatoria las esperas son exactas: 2, 4, 8, 16 y 30 s.
export async function fixRandomness(page: Page): Promise<void> {
    await page.addInitScript(() => {
        Math.random = () => 0.5;
    });
}

export function banner(page: Page): Locator {
    return page.getByTestId("connection-banner");
}

export async function answerHealth(route: Route, answer: HealthAnswer): Promise<void> {
    switch (answer) {
        case "abort":
            await route.abort("failed");
            return;
        case "ok":
            await route.fulfill({ json: HEALTH_OK });
            return;
        case "degraded":
            await route.fulfill({ json: HEALTH_DEGRADED });
            return;
        case "html":
            await route.fulfill({ status: 200, contentType: "text/html", body: "<html>Service waking up</html>" });
            return;
        case "gateway":
            await route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" });
            return;
        case "limited":
            await route.fulfill({
                status: 429,
                headers: { "Retry-After": "5" },
                json: { error: { code: "too_many_requests", message: "Too many" } },
            });
            return;
    }
}

export interface HealthControl {
    answer: HealthAnswer;
    calls: () => number;
}

export async function controlHealth(page: Page, initial: HealthAnswer = "abort"): Promise<HealthControl> {
    let total = 0;
    const control: HealthControl = { answer: initial, calls: () => total };
    await page.route(HEALTH_URL, async (route) => {
        total += 1;
        await answerHealth(route, control.answer);
    });
    return control;
}

export async function breakLogin(page: Page, mode: "abort" | "gateway" | "alive-error" = "abort"): Promise<void> {
    await page.route(LOGIN_URL, async (route) => {
        if (mode === "abort") {
            await route.abort("failed");
        } else if (mode === "gateway") {
            await route.fulfill({ status: 503, contentType: "text/html", body: "<html>Service Unavailable</html>" });
        } else {
            await route.fulfill({
                status: 503,
                json: { error: { code: "service_unavailable", message: "Service unavailable" } },
            });
        }
    });
}

// /acceso despierta el servidor al abrirse: se espera esa respuesta antes de interceptar o contar /health.
export async function openLoginAwake(page: Page): Promise<void> {
    const warm = page.waitForResponse(HEALTH_URL);
    await openLogin(page);
    await (await warm).finished();
}

export async function submitLogin(page: Page): Promise<void> {
    await page.getByLabel("Correo electrónico").fill("simulado@example.com");
    await page.getByLabel("Contraseña", { exact: true }).fill("clave-cualquiera-1");
    await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
}

// Playwright no ve cuándo la página termina de procesar un fallo de red: una pausa real corta evita adelantar el reloj antes.
export async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 150));
}

export async function expectCalls(control: HealthControl, expected: number): Promise<void> {
    await expect.poll(() => control.calls()).toBe(expected);
    await settle();
}

interface Stamped {
    url: string;
    at: number;
}

// El reloj de Playwright sigue corriendo al instalarlo: las esperas se miden con la hora de la página, no con la cuenta de llamadas.
export async function recordRequestTimes(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const stamped: Stamped[] = [];
        (window as unknown as { __apiTimes: Stamped[] }).__apiTimes = stamped;
        const original = window.fetch.bind(window);
        window.fetch = (input, init) => {
            const url = input instanceof Request ? input.url : String(input);
            stamped.push({ url: new URL(url, location.href).pathname, at: Date.now() });
            return original(input, init);
        };
    });
}

export async function requestTimes(page: Page, pathname: string): Promise<number[]> {
    const all = await page.evaluate(() => (window as unknown as { __apiTimes: Stamped[] }).__apiTimes);
    return all.filter((entry) => entry.url === pathname).map((entry) => entry.at);
}
