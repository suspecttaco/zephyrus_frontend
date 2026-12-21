import { expect, test, type Page } from "@playwright/test";
import { goHome, goToProfile, mockUnreadCount, openBell, signIn } from "./support/access";
import { registerViaApi } from "./support/users";

async function loggedIn(page: Page, request: Parameters<typeof registerViaApi>[0], unread = 3) {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, unread);
    await signIn(page, user);
    return user;
}

test.describe("iconos, velo y campana", () => {
    test("los iconos de cabecera, navegación y estado vacío miden 18 px o más, según su clase", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await page.waitForFunction(() => document.fonts.status === "loaded");
        const sizes = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>(".material-symbols-outlined.text-title-lg")]
                .filter((el) => el.offsetParent !== null)
                .map((el) => ({ size: getComputedStyle(el).fontSize, width: el.getBoundingClientRect().width })),
        );
        expect(sizes.length).toBeGreaterThanOrEqual(3);
        for (const icon of sizes) {
            expect(Number.parseFloat(icon.size)).toBeGreaterThanOrEqual(18);
            expect(icon.width).toBe(Number.parseFloat(icon.size));
        }
    });

    for (const theme of ["claro", "oscuro"]) {
        test(`el velo del panel de confirmación oscurece la página en el tema ${theme}`, async ({ page, request }) => {
            await loggedIn(page, request);
            await goToProfile(page);
            if (theme === "oscuro") {
                await page.getByRole("switch", { name: "Modo oscuro" }).click();
            }
            await page.getByLabel("Nombre completo").fill("Cambio");
            await goHome(page);
            await expect(page.getByRole("alertdialog")).toBeVisible();
            await page.waitForTimeout(400);
            const scrim = await page
                .locator(".cdk-overlay-backdrop:not(.zx-scrim-out)")
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            const [r = 255, g = 255, b = 255, a = 1] = (/rgba?\(([^)]+)\)/.exec(scrim)?.[1] ?? "")
                .split(/[ ,/]+/)
                .map(Number);
            expect(Math.max(r, g, b)).toBeLessThan(40);
            expect(a).toBeGreaterThanOrEqual(0.4);
        });
    }

    test("tras un refresco fallido la campana pierde la insignia y el sufijo", async ({ page, request }) => {
        await loggedIn(page, request, 3);
        const bell = page.getByRole("button", { name: "Notificaciones, 3 sin leer" });
        await expect(bell).toBeVisible();
        await page.unroute("**/api/v1/notificaciones/unread-count");
        await page.route("**/api/v1/notificaciones/unread-count", async (route) => {
            await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
        });
        await openBell(page);
        await expect(page.getByRole("dialog", { name: "Notificaciones" })).toContainText("Reintentar");
        const plain = page.getByRole("button", { name: "Notificaciones", exact: true });
        await expect(plain).toBeVisible();
        expect(await plain.locator(".bg-error").count()).toBe(0);
    });

    test("el panel de la campana deja al menos 8 px a cada lado del viewport", async ({ page, request }) => {
        await loggedIn(page, request, 3);
        await openBell(page);
        const panel = page.getByRole("dialog", { name: "Notificaciones" });
        await expect(panel).toBeVisible();
        await page.waitForTimeout(400);
        const box = await panel.boundingBox();
        const width = page.viewportSize()?.width ?? 0;
        expect(box?.x ?? 0).toBeGreaterThanOrEqual(8);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width - 8);
    });
});
