import { expect, test, type Page } from "@playwright/test";
import { computedTokens, DARK_TOKENS, LIGHT_TOKENS } from "./tokens";

function readTokens(page: Page, names: string[]) {
    return page.evaluate((list) => {
        const style = getComputedStyle(document.documentElement);
        return Object.fromEntries(list.map((name) => [name, style.getPropertyValue(name).trim()]));
    }, names);
}

test.describe("tokens de tema", () => {
    test("el tema claro es el predeterminado y coincide con el sistema de diseño", async ({ page }) => {
        await page.goto("/acceso");
        expect(await page.evaluate(() => document.documentElement.dataset["theme"])).toBeUndefined();
        expect(await readTokens(page, Object.keys(LIGHT_TOKENS))).toEqual(computedTokens(LIGHT_TOKENS));
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(248, 246, 241)");
    });

    test("con data-theme=dark los tokens cambian a los del oscuro", async ({ page }) => {
        await page.goto("/acceso");
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        expect(await readTokens(page, Object.keys(DARK_TOKENS))).toEqual(computedTokens(DARK_TOKENS));
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(18, 20, 18)");
    });

    test("la pantalla de acceso usa utilidades de Tailwind sobre los tokens", async ({ page, viewport }) => {
        await page.goto("/acceso");
        const root = page.locator("zx-access-page > div");
        await expect(root).toHaveClass(/bg-background/);
        await expect(root).toHaveClass(/text-on-background/);
        await expect(root).toHaveClass(/text-body-md/);
        const card = page.locator("#acceso-card");
        for (const name of [/bg-surface/, /border-outline-variant/, /rounded-lg/]) {
            await expect(card).toHaveClass(name);
        }
        const padding = await card.evaluate((el) => getComputedStyle(el).paddingTop);
        expect(padding).toBe((viewport?.width ?? 0) >= 640 ? "32px" : "24px");
        const light = {
            background: await root.evaluate((el) => getComputedStyle(el).backgroundColor),
            card: await card.evaluate((el) => getComputedStyle(el).backgroundColor),
        };
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        const dark = {
            background: await root.evaluate((el) => getComputedStyle(el).backgroundColor),
            card: await card.evaluate((el) => getComputedStyle(el).backgroundColor),
        };
        expect(light).toEqual({ background: "rgb(248, 246, 241)", card: "rgb(255, 255, 255)" });
        expect(dark).toEqual({ background: "rgb(18, 20, 18)", card: "rgb(26, 29, 26)" });
    });

    test("sin desbordamiento horizontal y con el marcado igual en oscuro", async ({ page }) => {
        await page.goto("/acceso");
        await expect(page.getByRole("heading", { name: "Bienvenido a Zaldeo" })).toBeVisible();
        // El botón de Google llega con la respuesta del servidor: antes, el marcado cambiaría entre lecturas.
        await expect(page.getByRole("button", { name: "Continuar con Google" })).toBeVisible();
        const light = await page.evaluate(() => document.querySelector("zx-access-page")?.innerHTML);
        expect(light).toContain("feature-icon");
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        const dark = await page.evaluate(() => document.querySelector("zx-access-page")?.innerHTML);
        expect(dark).toBe(light);
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
    });
});
