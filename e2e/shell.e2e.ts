import { expect, test } from "@playwright/test";

test.describe("carga de /acceso", () => {
    test("muestra el título y la pantalla de acceso sin errores de consola", async ({ page }) => {
        const errors: string[] = [];
        page.on("console", (message) => {
            if (message.type() === "error") {
                errors.push(message.text());
            }
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto("/acceso");
        await expect(page).toHaveTitle("Acceso · Zephyrus");
        await expect(page.getByRole("heading", { level: 1, name: /Claridad editorial/ })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.lang)).toBe("es-MX");
        expect(errors).toEqual([]);
    });

    test("sin sesión, / redirige a /acceso", async ({ page }) => {
        await page.goto("/");
        await expect(page).toHaveURL("/acceso");
        await expect(page).toHaveTitle("Acceso · Zephyrus");
    });
});
