import { expect, test, type Page } from "@playwright/test";
import { fillLogin, openBell, openLogin, SESSION_KEY, signIn, storedSession } from "./support/access";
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
    test("(a) un 401 en una petición autenticada lleva a /acceso?motivo=expirada con aviso", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        await rejectUnreadCount(page);
        await openBell(page);
        await expect(page).toHaveURL("/acceso?motivo=expirada");
        await expect(page.getByRole("status")).toContainText("Tu sesión expiró. Inicia sesión de nuevo.");
        expect(await storedSession(page)).toBeNull();
    });

    test("(b) una sesión vencida en sessionStorage no llama a /auth/me al recargar", async ({ page, request }) => {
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
        await page.reload();
        await expect(page).toHaveURL("/acceso");
        expect(meCalls).toEqual([]);
        expect(await storedSession(page)).toBeNull();
    });

    test("(c) adelantar el reloj más allá de expiresIn redirige con el aviso", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await page.clock.install();
        await signIn(page, user);
        await page.clock.fastForward("01:00:01");
        await expect(page).toHaveURL("/acceso?motivo=expirada");
        await expect(page.getByRole("status")).toContainText("Tu sesión expiró. Inicia sesión de nuevo.");
        expect(await storedSession(page)).toBeNull();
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
