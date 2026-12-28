import { expect, test, type Page, type Route } from "@playwright/test";
import { greeting, openLogin, fillLogin, signIn, storedSession } from "./support/access";
import { HEALTH_OK, HEALTH_URL, LOGIN_URL, banner, settle } from "./support/connection";
import { LIVE_COOKIE, REFRESH_URL } from "./support/session";
import { registerViaApi } from "./support/users";

const HINT = "zx.refresh-hint";

const gate = (page: Page) => page.locator("zx-session-gate");

// Como Render dormido: la petición queda colgada hasta que la prueba decide contestarla.
async function holdHealth(page: Page): Promise<{ calls: () => number; wake: () => Promise<void> }> {
    let awake = false;
    let total = 0;
    const held: Route[] = [];
    await page.route(HEALTH_URL, async (route) => {
        total += 1;
        if (awake) {
            await route.fulfill({ json: HEALTH_OK });
        } else {
            held.push(route);
        }
    });
    return {
        calls: () => total,
        wake: async () => {
            awake = true;
            // Los intentos ya cancelados por el cliente no admiten respuesta.
            await Promise.allSettled(held.splice(0).map((route) => route.fulfill({ json: HEALTH_OK })));
        },
    };
}

function apiOrder(page: Page): string[] {
    const paths: string[] = [];
    page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/api/v1/")) {
            paths.push(pathname);
        }
    });
    return paths;
}

// Primer intento de 45 s, pausa de 2 s y lo que queda del presupuesto de 90 s.
async function exhaustWake(page: Page, calls: () => number): Promise<void> {
    await expect.poll(calls).toBe(1);
    await page.clock.runFor(45_000);
    await settle();
    await page.clock.runFor(2000);
    await expect.poll(calls).toBe(2);
    await page.clock.runFor(44_000);
}

async function expectNoOverflow(page: Page): Promise<void> {
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("despertar del servidor", () => {
    test("frío con sesión recordada: espera visible, /health antes de renovar y después la vista pedida", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { remember: true });

        const fresh = await context.newPage();
        await fresh.clock.install();
        const health = await holdHealth(fresh);
        const paths = apiOrder(fresh);
        await fresh.goto("/");
        await expect(gate(fresh)).toContainText("Zaldeo");
        await expect(gate(fresh).getByRole("progressbar")).toBeVisible();
        await fresh.clock.runFor(2000);
        await expect(gate(fresh)).toContainText("Despertando el servidor…");
        await expect(gate(fresh)).toContainText("La primera vez puede tardar hasta un minuto.");
        await expect(gate(fresh).getByRole("status")).toHaveAttribute("aria-live", "polite");
        await fresh.clock.runFor(30_000);
        expect(paths).not.toContain(REFRESH_URL);
        await expect(banner(fresh)).toHaveCount(0);
        await expectNoOverflow(fresh);

        await health.wake();
        await expect(greeting(fresh, user)).toBeVisible();
        await expect(gate(fresh)).toHaveCount(0);
        expect(paths.indexOf("/api/v1/health")).toBeLessThan(paths.indexOf(REFRESH_URL));
    });

    test("sin respuesta: «Reintentar» conserva la URL y la sesión, y al volver el servidor la abre", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await page.goto("/cuentas");
        await expect(page).toHaveURL("/cuentas");
        // El shell pide datos de la sesión al montarse: que ya lo haya hecho antes de contar peticiones.
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const before = await storedSession(page);

        await page.clock.install();
        const health = await holdHealth(page);
        const paths = apiOrder(page);
        await page.reload();
        await expect(gate(page)).toBeVisible();
        await exhaustWake(page, health.calls);

        await expect(gate(page)).toContainText("No pudimos conectar con el servidor");
        await expect(gate(page)).toContainText("Tu sesión sigue guardada. Revisa tu conexión e inténtalo de nuevo.");
        const retry = gate(page).getByRole("button", { name: "Reintentar" });
        await expect(retry).toBeFocused();
        await expect(page).toHaveURL("/cuentas");
        expect(await storedSession(page)).toEqual(before);
        expect(await page.evaluate((key) => localStorage.getItem(key), HINT)).toBe("browser");
        expect((await page.context().cookies()).some((cookie) => cookie.name === LIVE_COOKIE)).toBe(true);
        expect(paths.filter((path) => path.startsWith("/api/v1/auth/"))).toEqual([]);
        await expectNoOverflow(page);

        await retry.click();
        await expect(gate(page)).toContainText("Abriendo Zaldeo…");
        await health.wake();
        await expect(gate(page)).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("si la renovación responde 401 va al acceso sin pantalla de reintento", async ({ page, context, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { remember: true });
        await context.clearCookies();

        const fresh = await context.newPage();
        await fresh.goto("/cuentas");
        await expect(fresh).toHaveURL("/acceso?retorno=%2Fcuentas");
        await expect(gate(fresh)).toHaveCount(0);
        expect(await fresh.evaluate((key) => localStorage.getItem(key), HINT)).toBeNull();
    });

    test("quien nunca inició sesión llega al acceso sin pantalla de espera", async ({ page }) => {
        await holdHealth(page);
        await openLogin(page);
        await expect(gate(page)).toHaveCount(0);
    });

    test("inicio de sesión en frío: aviso sin botón a los 5 s que se retira al responder", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await page.clock.install();
        const health = await holdHealth(page);
        let answer: (() => Promise<void>) | null = null;
        await page.route(LOGIN_URL, (route) => {
            answer = () => route.continue();
        });
        await openLogin(page);
        await expect.poll(health.calls).toBe(1);
        await fillLogin(page, user.email, user.password);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect.poll(() => answer !== null).toBe(true);
        await page.clock.runFor(5000);
        await expect(banner(page)).toContainText("Despertando el servidor…");
        await expect(banner(page).getByRole("button")).toHaveCount(0);
        await expectNoOverflow(page);
        await health.wake();
        await (answer as unknown as () => Promise<void>)();
        await expect(greeting(page, user)).toBeVisible();
        await page.clock.runFor(1000);
        await expect(banner(page)).toHaveCount(0);
    });

    test("la pantalla de espera es legible en oscuro y no se mueve con movimiento reducido", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { remember: true });
        await page.evaluate(() => {
            localStorage.setItem("zx.theme", "dark");
        });

        const fresh = await context.newPage();
        await fresh.emulateMedia({ reducedMotion: "reduce" });
        await holdHealth(fresh);
        await fresh.goto("/");
        await expect(gate(fresh)).toBeVisible();
        await expect(fresh.locator("html")).toHaveAttribute("data-theme", "dark");
        await expect(gate(fresh).locator(".zx-indeterminate")).toHaveCSS("animation-name", "none");
        await expectNoOverflow(fresh);
    });
});
