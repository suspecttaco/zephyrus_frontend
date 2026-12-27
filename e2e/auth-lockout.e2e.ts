import { expect, test } from "@playwright/test";
import { fillLogin, openLogin } from "./support/access";
import { registerViaApi } from "./support/users";

test.describe("demasiados intentos", () => {
    test("429 real tras 5 fallos del mismo correo: aviso, cuenta regresiva y botón deshabilitado", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        for (let attempt = 0; attempt < 5; attempt++) {
            const response = await request.post("/api/v1/auth/login", {
                data: { email: user.email, password: "otra-clave-9" },
            });
            expect(response.status()).toBe(401);
        }
        await openLogin(page);
        await fillLogin(page, user.email, user.password);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        const alert = page.getByRole("alert");
        await expect(alert).toContainText("Demasiados intentos, espera un momento antes de volver a intentar.");
        await expect(alert).toContainText(/Vuelve a intentarlo en (1[0-5]|0\d):\d\d/);
        await expect(alert.locator(".material-symbols-outlined")).toHaveText("lock_clock");
        const button = page.getByRole("button", { name: "Entrar a Zaldeo", exact: true });
        await expect(button).toHaveAttribute("aria-disabled", "true");
        await expect(page.getByLabel("Contraseña", { exact: true })).toHaveValue(user.password);
        await expect(page).toHaveURL("/acceso");
    });

    test("con respuesta simulada la cuenta baja y el botón se habilita al terminar", async ({ page }) => {
        await page.clock.install();
        let calls = 0;
        await page.route("**/api/v1/auth/login", async (route) => {
            calls += 1;
            await route.fulfill({
                status: 429,
                headers: { "Retry-After": "3" },
                json: { error: { code: "too_many_requests", message: "Too many" } },
            });
        });
        await openLogin(page);
        await fillLogin(page, "simulado@example.com", "clave-cualquiera-1");
        const button = page.getByRole("button", { name: "Entrar a Zaldeo", exact: true });
        await button.click();
        const alert = page.getByRole("alert");
        await expect(alert).toContainText("Vuelve a intentarlo en 00:03");
        await expect(button).toHaveAttribute("aria-disabled", "true");
        await button.click({ force: true });
        expect(calls).toBe(1);
        await page.clock.runFor(1000);
        await expect(alert).toContainText("Vuelve a intentarlo en 00:02");
        await page.clock.runFor(2500);
        await expect(alert).toHaveCount(0);
        await expect(button).not.toHaveAttribute("aria-disabled", "true");
        await expect(page.locator("p[aria-live=polite]")).toHaveText("Ya puedes intentarlo de nuevo.");
        await button.click();
        await expect(alert).toContainText("Vuelve a intentarlo en 00:03");
        expect(calls).toBe(2);
    });

    test("cambiar el correo levanta el bloqueo y el registro no se bloquea", async ({ page }) => {
        await page.route("**/api/v1/auth/login", async (route) => {
            await route.fulfill({
                status: 429,
                headers: { "Retry-After": "120" },
                json: { error: { code: "too_many_requests", message: "Too many" } },
            });
        });
        await openLogin(page);
        await fillLogin(page, "simulado@example.com", "clave-cualquiera-1");
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByRole("alert")).toContainText("02:00");
        await page.getByLabel("Correo electrónico").fill("otro@example.com");
        await expect(page.getByRole("alert")).toHaveCount(0);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByRole("alert")).toContainText("Demasiados intentos");
        await page.getByRole("tab", { name: "Crear cuenta" }).click();
        await expect(page.getByRole("alert")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Crear cuenta" })).not.toHaveAttribute("aria-disabled", "true");
    });
});
