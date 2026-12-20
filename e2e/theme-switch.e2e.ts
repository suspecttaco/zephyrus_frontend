import { expect, test, type Page } from "@playwright/test";
import { goToProfile, mockUnreadCount, signIn } from "./support/access";
import { registerViaApi } from "./support/users";
import { expectTouchTarget } from "./support/geometry";

async function toProfile(page: Page, request: Parameters<typeof registerViaApi>[0]) {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    await goToProfile(page);
    return user;
}

const savedTheme = (page: Page) =>
    page.waitForResponse(
        (response) =>
            response.request().method() === "PATCH" && /\/usuarios\/[^/]+\/preferencias$/.test(response.url()),
    );

const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));
const themeColor = (page: Page) =>
    page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"));

test.describe("interruptor de tema", () => {
    test("abre en claro sin data-theme y con el theme-color del tema claro", async ({ page, request }) => {
        await toProfile(page, request);
        expect(await theme(page)).toBeNull();
        expect(await themeColor(page)).toBe("#F8F6F1");
        const toggle = page.getByRole("switch", { name: "Modo oscuro" });
        await expect(toggle).toHaveAttribute("aria-checked", "false");
        await expectTouchTarget(toggle, { axis: "height" });
    });

    test("cambia de inmediato, persiste en localStorage y sobrevive a la recarga", async ({ page, request }) => {
        await toProfile(page, request);
        const toggle = page.getByRole("switch", { name: "Modo oscuro" });
        const saved = savedTheme(page);
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(await theme(page)).toBe("dark");
        expect(await themeColor(page)).toBe("#121412");
        expect((await saved).status()).toBe(200);
        expect(await page.evaluate(() => localStorage.getItem("zx.theme"))).toBe("dark");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(18, 20, 18)");

        await page.reload();
        await expect(page.getByRole("switch", { name: "Modo oscuro" })).toHaveAttribute("aria-checked", "true");
        expect(await theme(page)).toBe("dark");

        await page.getByRole("switch", { name: "Modo oscuro" }).click();
        expect(await theme(page)).toBeNull();
        expect(await page.evaluate(() => localStorage.getItem("zx.theme"))).toBe("light");
        expect(await themeColor(page)).toBe("#F8F6F1");
    });

    test("con el tema oscuro guardado el atributo y el fondo oscuro están antes del primer pintado", async ({
        page,
        request,
    }) => {
        await toProfile(page, request);
        const saved = savedTheme(page);
        await page.getByRole("switch", { name: "Modo oscuro" }).click();
        await saved;
        await page.addInitScript(() => {
            const record = { darkAt: null as number | null, paintAt: null as number | null, background: "" };
            (window as unknown as { __theme: typeof record }).__theme = record;
            new MutationObserver(() => {
                if (record.darkAt === null && document.documentElement.getAttribute("data-theme") === "dark") {
                    record.darkAt = performance.now();
                }
            }).observe(document, { attributes: true, attributeFilter: ["data-theme"], subtree: true });
            new PerformanceObserver((list) => {
                const paint = list.getEntries().find((entry) => entry.name === "first-paint");
                if (paint && record.paintAt === null) {
                    record.paintAt = paint.startTime;
                    record.background = getComputedStyle(document.body).backgroundColor;
                }
            }).observe({ type: "paint", buffered: true });
        });
        await page.reload();
        await expect(page.getByRole("switch", { name: "Modo oscuro" })).toBeVisible();
        const result = await page.evaluate(
            () =>
                (
                    window as unknown as {
                        __theme: { darkAt: number | null; paintAt: number | null; background: string };
                    }
                ).__theme,
        );
        expect(result.darkAt).not.toBeNull();
        expect(result.paintAt).not.toBeNull();
        expect(result.darkAt ?? Infinity).toBeLessThanOrEqual(result.paintAt ?? 0);
        expect(result.background).toBe("rgb(18, 20, 18)");
    });

    test("otra pestaña que cambia zx.theme se refleja sin recargar; claves ajenas o valores inválidos se ignoran", async ({
        page,
        request,
        context,
    }) => {
        await toProfile(page, request);
        const other = await context.newPage();
        await other.goto("/acceso");
        await other.evaluate(() => {
            localStorage.setItem("zx.theme", "dark");
        });
        await expect.poll(() => theme(page)).toBe("dark");
        await expect(page.getByRole("switch", { name: "Modo oscuro" })).toHaveAttribute("aria-checked", "true");
        await other.evaluate(() => {
            localStorage.setItem("zx.theme", "rojo");
            localStorage.setItem("otra", "light");
        });
        await page.waitForTimeout(200);
        expect(await theme(page)).toBe("dark");
        await other.evaluate(() => {
            localStorage.setItem("zx.theme", "light");
        });
        await expect.poll(() => theme(page)).toBeNull();
    });

    test("un valor inválido guardado se trata como claro", async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem("zx.theme", "azul");
        });
        await page.goto("/acceso");
        expect(await theme(page)).toBeNull();
        expect(await themeColor(page)).toBe("#F8F6F1");
    });
});
