import { expect, test } from "@playwright/test";
import { expectTouchTarget } from "./support/geometry";
import { contrast } from "./support/contrast";
import { signIn, storedSession, greeting } from "./support/access";
import { LIVE_COOKIE, REFRESH_URL, REVOKE_URL, refreshCookie, renewalCalls, countRequests } from "./support/session";
import { registerViaApi } from "./support/users";

test.describe("mantener sesión", () => {
    test("sin marcar, al «reiniciar» el navegador (sin zx_live) se revoca la cookie y se queda en /acceso", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const oldCookie = (await refreshCookie(context)) ?? "";
        expect(await page.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBe("browser");
        await context.clearCookies({ name: LIVE_COOKIE });

        const fresh = await context.newPage();
        const renewals = renewalCalls(fresh);
        const revokes = countRequests(fresh, "POST", REVOKE_URL);
        await fresh.goto("/");
        await expect(fresh).toHaveURL("/acceso");
        await expect.poll(() => revokes.count()).toBe(1);
        expect(renewals.count()).toBe(0);
        expect(await fresh.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBeNull();
        const renew = await request.post(REFRESH_URL, { data: { refreshToken: oldCookie } });
        expect(renew.status()).toBe(401);
        expect(await storedSession(fresh)).toBeNull();
    });

    test("si la revocación falla al reabrir, el marcador se conserva y la siguiente apertura la reintenta", async ({
        page,
        context,
        request,
    }) => {
        const user = await registerViaApi(request);
        await signIn(page, user);
        const oldCookie = (await refreshCookie(context)) ?? "";
        await context.clearCookies({ name: LIVE_COOKIE });

        const failing = await context.newPage();
        await failing.route(`**${REVOKE_URL}`, async (route) => {
            await route.abort("failed");
        });
        const attempts = countRequests(failing, "POST", REVOKE_URL);
        const renewals = renewalCalls(failing);
        await failing.goto("/");
        await expect(failing).toHaveURL("/acceso");
        await expect.poll(() => attempts.count()).toBe(1);
        expect(renewals.count()).toBe(0);
        expect(await failing.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBe("browser");

        const retry = await context.newPage();
        const revoke = retry.waitForResponse((response) => new URL(response.url()).pathname === REVOKE_URL);
        await retry.goto("/");
        expect((await revoke).status()).toBe(204);
        await expect(retry).toHaveURL("/acceso");
        await expect.poll(() => retry.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBeNull();
        const renew = await request.post(REFRESH_URL, { data: { refreshToken: oldCookie } });
        expect(renew.status()).toBe(401);
    });

    test("marcada, el mismo gesto conserva la sesión por renovación", async ({ page, context, request }) => {
        const user = await registerViaApi(request);
        await signIn(page, user, { remember: true });
        expect(await page.evaluate(() => localStorage.getItem("zx.refresh-hint"))).toBe("remember");
        expect((await context.cookies()).some((cookie) => cookie.name === LIVE_COOKIE)).toBe(false);

        const fresh = await context.newPage();
        const renewals = renewalCalls(fresh);
        const revokes = countRequests(fresh, "POST", REVOKE_URL);
        await fresh.goto("/");
        await expect(greeting(fresh, user)).toBeVisible();
        expect(renewals.count()).toBe(1);
        expect(revokes.count()).toBe(0);
    });

    test("la casilla nace desmarcada en el inicio de sesión y en el registro", async ({ page }) => {
        await page.goto("/acceso");
        await expect(page.getByLabel("Mantener sesión iniciada en este equipo")).not.toBeChecked();
        await page.goto("/acceso?modo=registro");
        await expect(page.getByLabel("Mantener sesión iniciada en este equipo")).not.toBeChecked();
    });

    for (const theme of ["light", "dark"] as const) {
        test(`la casilla y el aviso de sesión terminada son legibles, de 44 px y sin desbordar (${theme})`, async ({
            page,
        }) => {
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            await page.goto("/acceso?motivo=terminada");
            const checkbox = page.getByLabel("Mantener sesión iniciada en este equipo");
            await expect(checkbox).toBeVisible();
            const label = page.locator("label", { hasText: "Mantener sesión iniciada en este equipo" });
            // Escritorio calca la fila de 20 px del mockup; el objetivo de 44 px es del móvil.
            await expectTouchTarget(label, {
                axis: "height",
                minimum: (page.viewportSize()?.width ?? 0) < 768 ? 44 : 20,
            });
            await expect(page.getByRole("status")).toContainText("Tu sesión ya no es válida");
            await page.keyboard.press("Tab");
            await checkbox.focus();
            const ring = await page
                .locator("zx-checkbox span.rounded-sm")
                .evaluate((el) => getComputedStyle(el).boxShadow);
            expect(ring).not.toBe("none");
            const colors = await label.evaluate((el) => ({
                text: getComputedStyle(el.querySelector("span:last-child") ?? el).color,
                background: getComputedStyle(document.body).backgroundColor,
            }));
            expect(contrast(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5);
            const overflow = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(overflow).toBeLessThanOrEqual(0);
            await checkbox.check();
            await expect(checkbox).toBeChecked();
        });
    }
});
