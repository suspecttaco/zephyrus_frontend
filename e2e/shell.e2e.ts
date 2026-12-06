import { expect, test } from "@playwright/test";

test.describe("carga de /", () => {
    test("muestra el título y la pantalla de bienvenida sin errores de consola", async ({ page }) => {
        const errors: string[] = [];
        page.on("console", (message) => {
            if (message.type() === "error") {
                errors.push(message.text());
            }
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto("/");
        await expect(page).toHaveTitle("Zephyrus");
        await expect(page.getByRole("heading", { name: "Zephyrus" })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.lang)).toBe("es-MX");
        expect(errors).toEqual([]);
    });
});
