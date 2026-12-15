import { expect, test, type Page } from "@playwright/test";
import { fillLogin, openBell, openLogin, SESSION_KEY, signIn, storedSession } from "./support/access";
import { advanceToRenewal, REFRESH_COOKIE, renewalCalls } from "./support/session";
import { registerViaApi } from "./support/users";

test.describe("guardas y URL de retorno", () => {
    test("/ sin sesión redirige a /acceso", async ({ page }) => {
        await page.goto("/");
        await expect(page).toHaveURL("/acceso");
    });

    test("una ruta desconocida sin sesión termina en /acceso con su URL como retorno", async ({ page }) => {
        await page.goto("/no-existe?x=1");
        await expect(page).toHaveURL(/\/acceso\?retorno=%2Fno-existe%3Fx%3D1$/);
    });

    test("tras iniciar sesión, el retorno a una ruta desconocida muestra la 404 dentro del shell", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await page.goto("/no-existe?x=1");
        await fillLogin(page, user.email, user.password);
        await page.getByRole("button", { name: "Entrar", exact: true }).click();
        await expect(page).toHaveURL("/no-existe?x=1");
        await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
        await expect(page.getByRole("main")).toContainText("La dirección no existe o ya no está disponible.");
        await expect(page).toHaveTitle("No encontrada · Zephyrus");
    });

    test("con un retorno interno vuelve a él tras iniciar sesión", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await openLogin(page, "?retorno=%2F%3Fseccion%3Dprueba");
        await fillLogin(page, user.email, user.password);
        await page.getByRole("button", { name: "Entrar", exact: true }).click();
        await expect(page).toHaveURL("/?seccion=prueba");
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
    });

    for (const retorno of ["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)"]) {
        test(`un retorno externo (${retorno}) termina en /`, async ({ page, request }) => {
            const user = await registerViaApi(request);
            await openLogin(page, `?retorno=${encodeURIComponent(retorno)}`);
            await fillLogin(page, user.email, user.password);
            await page.getByRole("button", { name: "Entrar", exact: true }).click();
            await expect(page).toHaveURL("/");
            expect(new URL(page.url()).hostname).toBe("localhost");
        });
    }

    test("/acceso con sesión redirige a /", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await page.goto("/acceso");
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
    });
});

async function rejectUnreadCount(page: Page): Promise<void> {
    await page.route("**/api/v1/notificaciones/unread-count", async (route) => {
        await route.fulfill({
            status: 401,
            json: { error: { code: "unauthorized", message: "Unauthorized" } },
        });
    });
}

test.describe("expiración simulada", () => {
    test("(a) un 401 que sigue vigente tras renovar lleva a /acceso?motivo=expirada con aviso y una sola renovación", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const renewals = renewalCalls(page);
        await rejectUnreadCount(page);
        await openBell(page);
        await expect(page).toHaveURL("/acceso?motivo=expirada");
        await expect(page.getByRole("status")).toContainText("Tu sesión expiró. Inicia sesión de nuevo.");
        expect(await storedSession(page)).toBeNull();
        expect(renewals.count()).toBe(1);
    });

    test("(b) una sesión vencida en sessionStorage con cookie vigente se restaura por renovación sin /auth/me", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const session = await storedSession(page);
        await page.evaluate(
            ([key, accessToken]) => {
                sessionStorage.setItem(key, JSON.stringify({ accessToken, expiresAt: Date.now() - 1000 }));
            },
            [SESSION_KEY, session?.accessToken ?? ""],
        );
        const meCalls: string[] = [];
        page.on("request", (req) => {
            if (req.url().includes("/auth/me")) {
                meCalls.push(req.url());
            }
        });
        const renewals = renewalCalls(page);
        await page.reload();
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
        await expect(page).toHaveURL("/");
        expect(meCalls).toEqual([]);
        expect(renewals.count()).toBe(1);
        expect((await storedSession(page))?.accessToken).not.toBe(session?.accessToken);
    });

    test("(b2) una sesión vencida y sin cookie termina en /acceso sin llamar a /auth/me", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { remember: true });
        const session = await storedSession(page);
        await page.evaluate(
            ([key, accessToken]) => {
                sessionStorage.setItem(key, JSON.stringify({ accessToken, expiresAt: Date.now() - 1000 }));
            },
            [SESSION_KEY, session?.accessToken ?? ""],
        );
        await context.clearCookies({ name: REFRESH_COOKIE });
        const meCalls: string[] = [];
        page.on("request", (req) => {
            if (req.url().includes("/auth/me")) {
                meCalls.push(req.url());
            }
        });
        await page.reload();
        await expect(page).toHaveURL("/acceso");
        expect(meCalls).toEqual([]);
        expect(await storedSession(page)).toBeNull();
    });

    test("(c) adelantar el reloj más allá de expiresIn renueva la sesión sin cerrarla", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await page.clock.install();
        await signIn(page, user);
        const renewals = renewalCalls(page);
        await advanceToRenewal(page);
        await expect.poll(() => renewals.count()).toBe(1);
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
        expect((await storedSession(page))?.accessToken).toBeTruthy();
    });

    test("tras expirar se puede iniciar sesión de nuevo y el aviso desaparece de la vista", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await rejectUnreadCount(page);
        await openBell(page);
        await expect(page).toHaveURL("/acceso?motivo=expirada");
        await page.unroute("**/api/v1/notificaciones/unread-count");
        await fillLogin(page, user.email, user.password);
        await page.getByRole("button", { name: "Entrar", exact: true }).click();
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
    });
});
