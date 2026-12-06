import { expect, test, type Page } from "@playwright/test";
import { DARK_TOKENS, LIGHT_TOKENS } from "./tokens";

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
        expect(await readTokens(page, Object.keys(LIGHT_TOKENS))).toEqual(LIGHT_TOKENS);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(247, 248, 250)");
    });

    test("con data-theme=dark los tokens cambian a los del oscuro", async ({ page }) => {
        await page.goto("/acceso");
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        expect(await readTokens(page, Object.keys(DARK_TOKENS))).toEqual(DARK_TOKENS);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(17, 19, 27)");
    });

    test("la pantalla de acceso usa utilidades de Tailwind sobre los tokens", async ({ page, viewport }) => {
        await page.goto("/acceso");
        const root = page.locator("zx-access-page > div");
        await expect(root).toHaveClass(/bg-background/);
        await expect(root).toHaveClass(/text-on-background/);
        await expect(root).toHaveClass(/text-body-md/);
        const card = page.locator("zx-access-page main > div");
        for (const name of [/bg-surface/, /border-outline-variant/, /max-w-md/, /rounded/]) {
            await expect(card).toHaveClass(name);
        }
        const padding = await card.evaluate((el) => getComputedStyle(el).paddingTop);
        expect(padding).toBe((viewport?.width ?? 0) >= 1024 ? "32px" : "24px");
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
        expect(light).toEqual({ background: "rgb(247, 248, 250)", card: "rgb(255, 255, 255)" });
        expect(dark).toEqual({ background: "rgb(17, 19, 27)", card: "rgb(26, 27, 35)" });
    });

    test("sin desbordamiento horizontal y con el marcado igual en oscuro", async ({ page }) => {
        await page.goto("/acceso");
        await expect(page.getByRole("heading", { name: "Zephyrus" })).toBeVisible();
        const light = await page.evaluate(() => document.querySelector("zx-access-page")?.innerHTML);
        expect(light).toContain("brand-icon");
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
