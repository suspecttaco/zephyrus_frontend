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
        await page.goto("/");
        expect(await page.evaluate(() => document.documentElement.dataset["theme"])).toBeUndefined();
        expect(await readTokens(page, Object.keys(LIGHT_TOKENS))).toEqual(LIGHT_TOKENS);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(247, 248, 250)");
    });

    test("con data-theme=dark los tokens cambian a los del oscuro", async ({ page }) => {
        await page.goto("/");
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        expect(await readTokens(page, Object.keys(DARK_TOKENS))).toEqual(DARK_TOKENS);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(17, 19, 27)");
    });

    test("el andamio usa utilidades de Tailwind sobre los tokens", async ({ page }) => {
        await page.goto("/");
        const main = page.locator("zx-welcome main");
        await expect(main).toHaveClass(/bg-background/);
        await expect(main).toHaveClass(/text-on-background/);
        await expect(main).toHaveClass(/text-body-md/);
        await expect(page.locator("zx-welcome main > div")).toHaveClass(/p-gutter-md/);
        const padding = await page.locator("zx-welcome main > div").evaluate((el) => getComputedStyle(el).paddingTop);
        expect(padding).toBe("16px");
        const light = await main.evaluate((el) => getComputedStyle(el).backgroundColor);
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        const dark = await main.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect([light, dark]).toEqual(["rgb(247, 248, 250)", "rgb(17, 19, 27)"]);
    });
});
