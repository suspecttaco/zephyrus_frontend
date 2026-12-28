import { expect, test } from "@playwright/test";
import { signIn, greeting } from "./support/access";
import {
    banner,
    breakLogin,
    controlHealth,
    expectCalls,
    fixRandomness,
    openLoginAwake,
    recordRequestTimes,
    requestTimes,
    settle,
    submitLogin,
} from "./support/connection";
import { expectTouchTarget } from "./support/geometry";
import { newUser, registerViaApi } from "./support/users";

const SAVE_WARNING =
    "Si estabas guardando algo, puede haberse guardado aunque no veas la respuesta: revisa antes de repetirlo.";

test.describe("aviso de conexión", () => {
    test("red caída: «Reconectando con el servidor» con el texto de guardado, también en /acceso", async ({ page }) => {
        await openLoginAwake(page);
        await controlHealth(page, "abort");
        await breakLogin(page, "abort");
        await submitLogin(page);
        const region = banner(page);
        await expect(region).toContainText("Reconectando con el servidor");
        await expect(region).toContainText("hasta un minuto");
        await expect(region).toContainText(SAVE_WARNING);
        await expect(region).toHaveAttribute("role", "status");
        await expect(region).toHaveAttribute("aria-live", "polite");
        await expect(region.getByRole("button", { name: "Reintentar" })).toBeVisible();
    });

    test("503 sin cuerpo del backend (página de un intermediario) también muestra «Reconectando»", async ({ page }) => {
        await openLoginAwake(page);
        await controlHealth(page, "gateway");
        await breakLogin(page, "gateway");
        await submitLogin(page);
        await expect(banner(page)).toContainText("Reconectando con el servidor");
    });

    test("503 con cuerpo del backend lanza un sondeo silencioso y, si /health responde ok, no muestra aviso", async ({
        page,
    }) => {
        await openLoginAwake(page);
        const health = await controlHealth(page, "ok");
        await breakLogin(page, "alive-error");
        await submitLogin(page);
        await expectCalls(health, 1);
        await expect(banner(page)).toHaveCount(0);
    });

    test("base caída: alerta sin «datos temporales»; al volver «Conexión restablecida» y se oculta a los 6 s", async ({
        page,
    }) => {
        await fixRandomness(page);
        await page.clock.install();
        await openLoginAwake(page);
        const health = await controlHealth(page, "degraded");
        await breakLogin(page, "abort");
        await submitLogin(page);
        await expect(banner(page)).toContainText("Reconectando con el servidor");
        await page.clock.runFor(2000);
        await expect(banner(page)).toContainText("Sin conexión con la base de datos");
        await expect(banner(page)).toContainText("Los cambios no se guardarán hasta que se recupere.");
        await expect(banner(page)).not.toContainText(/temporal/i);
        await expectCalls(health, 1);
        health.answer = "ok";
        await page.clock.runFor(4000);
        await expect(banner(page)).toContainText("Conexión restablecida");
        await expect(banner(page).getByRole("button", { name: "Actualizar vista" })).toBeVisible();
        await page.clock.runFor(5900);
        await expect(banner(page)).toBeVisible();
        await page.clock.runFor(200);
        await expect(banner(page)).toHaveCount(0);
        const before = health.calls();
        await page.clock.runFor(120_000);
        await settle();
        expect(health.calls()).toBe(before);
    });

    test("espera creciente 2, 4, 8, 16 y 30 s observada en la hora de las peticiones a /health", async ({ page }) => {
        await fixRandomness(page);
        await page.clock.install();
        await recordRequestTimes(page);
        await openLoginAwake(page);
        const health = await controlHealth(page, "abort");
        await breakLogin(page, "abort");
        await submitLogin(page);
        await expect(banner(page)).toBeVisible();
        const waits = [2000, 4000, 8000, 16000, 30000, 30000];
        for (const [index, wait] of waits.entries()) {
            await page.clock.runFor(wait);
            await expectCalls(health, index + 1);
        }
        const stamps = [
            ...(await requestTimes(page, "/api/v1/auth/login")),
            // La primera es la del calentamiento de /acceso.
            ...(await requestTimes(page, "/api/v1/health")).slice(1),
        ];
        expect(stamps).toHaveLength(waits.length + 1);
        for (const [index, wait] of waits.entries()) {
            const gap = (stamps[index + 1] ?? 0) - (stamps[index] ?? 0);
            expect(gap, `espera ${String(index + 1)}`).toBeGreaterThanOrEqual(wait);
            expect(gap, `espera ${String(index + 1)}`).toBeLessThan(wait + 600);
        }
    });

    test("«Reintentar» muestra «Despertando el servidor…», no duplica peticiones y recarga la vista al responder", async ({
        page,
    }) => {
        await page.clock.install();
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        let calls = 0;
        await openLoginAwake(page);
        await page.route("**/api/v1/health", async (route) => {
            calls += 1;
            await gate;
            await route.fulfill({
                json: { status: "ok", timestamp: "t", services: { database: "up" } },
            });
        });
        await breakLogin(page, "abort");
        await submitLogin(page);
        const region = banner(page);
        await expect(region).toContainText("Reconectando con el servidor");
        await page.evaluate(() => {
            (window as unknown as { marker: number }).marker = 1;
        });
        const button = region.getByRole("button", { name: "Reintentar" });
        await expectTouchTarget(button, { axis: "height" });
        await button.click();
        await expect(region).toContainText("Despertando el servidor…");
        await expect(button).toBeDisabled();
        await expect(button).toHaveAttribute("aria-busy", "true");
        await expect(region.getByRole("progressbar")).toBeVisible();
        await button.click({ force: true });
        await expect.poll(() => calls).toBe(1);
        await settle();
        expect(calls).toBe(1);
        const reloaded = page.waitForEvent("load");
        release();
        await reloaded;
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();
        expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBeUndefined();
    });

    test("«Reintentar» que falla devuelve el aviso con el botón activo y reanuda el sondeo desde 2 s", async ({
        page,
    }) => {
        await fixRandomness(page);
        await page.clock.install();
        await recordRequestTimes(page);
        await openLoginAwake(page);
        const health = await controlHealth(page, "abort");
        await breakLogin(page, "abort");
        await submitLogin(page);
        const region = banner(page);
        await expect(region).toContainText("Reconectando con el servidor");
        await region.getByRole("button", { name: "Reintentar" }).click();
        await expectCalls(health, 1);
        await expect(region).toContainText("Reconectando con el servidor");
        await expect(region.getByRole("button", { name: "Reintentar" })).toBeEnabled();
        await page.clock.runFor(2000);
        await expectCalls(health, 2);
        const times = (await requestTimes(page, "/api/v1/health")).slice(1);
        const gap = (times[1] ?? 0) - (times[0] ?? 0);
        expect(gap).toBeGreaterThanOrEqual(2000);
        expect(gap).toBeLessThan(2600);
    });

    test("ping único tras 10 min de inactividad, con tope entre pestañas y sin peticiones en reposo", async ({
        page,
    }) => {
        await page.clock.install();
        await openLoginAwake(page);
        const health = await controlHealth(page, "ok");
        const api: string[] = [];
        page.on("request", (request) => {
            if (new URL(request.url()).pathname.startsWith("/api/")) {
                api.push(request.url());
            }
        });
        await page.clock.runFor("30:00");
        await settle();
        expect(api).toEqual([]);
        await page.keyboard.press("Tab");
        await expectCalls(health, 1);
        await page.keyboard.press("Tab");
        await page.mouse.click(5, 5);
        await settle();
        expect(health.calls()).toBe(1);
        await expect(banner(page)).toHaveCount(0);
        await page.clock.fastForward("10:30");
        await page.evaluate(() => {
            localStorage.setItem("zx.health-ping", String(Date.now() - 1000));
        });
        await page.keyboard.press("Tab");
        await settle();
        expect(health.calls()).toBe(1);
        await page.clock.fastForward("10:30");
        await page.keyboard.press("Tab");
        await expectCalls(health, 2);
    });

    test("el ping que falla activa «Reconectando» y empieza el sondeo", async ({ page }) => {
        await page.clock.install();
        await openLoginAwake(page);
        const health = await controlHealth(page, "abort");
        await page.clock.fastForward("11:00");
        await page.keyboard.press("Tab");
        await expect(banner(page)).toContainText("Reconectando con el servidor");
        await expectCalls(health, 1);
    });

    test("un 429 de /health no mantiene «Reconectando»", async ({ page }) => {
        await openLoginAwake(page);
        await controlHealth(page, "limited");
        await breakLogin(page, "abort");
        await submitLogin(page);
        await expect(banner(page)).toContainText("Reconectando con el servidor");
        await expect(banner(page)).toContainText("Conexión restablecida", { timeout: 10_000 });
    });

    test("en /acceso con red caída el aviso empuja el formulario sin taparlo y sin mover el foco", async ({ page }) => {
        await openLoginAwake(page);
        await controlHealth(page, "abort");
        await breakLogin(page, "abort");
        const tab = page.getByRole("tab", { name: "Iniciar sesión" });
        // En móvil la tarjeta queda bajo la propuesta y enviar desplaza la página: se compara la posición en el documento.
        const documentTop = () => tab.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
        const before = await documentTop();
        await submitLogin(page);
        const region = banner(page);
        await expect(region).toBeVisible();
        const button = page.getByRole("button", { name: "Entrar a Zaldeo", exact: true });
        await expect(button).toBeFocused();
        await expect(page.getByLabel("Correo electrónico")).toBeVisible();
        await expect.poll(async () => (await region.boundingBox())?.height ?? 0).toBeGreaterThan(40);
        await expect
            .poll(async () => {
                // Enviar desplaza hasta el botón: arriba del todo se ve si el aviso tapa la tarjeta.
                await page.evaluate(() => {
                    window.scrollTo(0, 0);
                });
                const regionBox = await region.boundingBox();
                const tabBox = await tab.boundingBox();
                return (tabBox?.y ?? 0) - ((regionBox?.y ?? 0) + (regionBox?.height ?? 0));
            })
            .toBeGreaterThanOrEqual(-0.5);
        expect(await documentTop()).toBeGreaterThan(before);
        await page.getByLabel("Correo electrónico").click({ trial: true });
        await button.click({ trial: true });
    });

    test("en la aplicación el aviso no tapa el encabezado ni la navegación", async ({ page, request }) => {
        const user = await registerViaApi(request, newUser());
        await page.clock.install();
        await signIn(page, user);
        await controlHealth(page, "abort");
        await page.route("**/api/v1/notificaciones/no-leidas", (route) => route.abort("failed"));
        await page.clock.fastForward(61_000);
        const region = banner(page);
        await expect(region).toContainText("Reconectando con el servidor");
        await expect(greeting(page, user)).toBeVisible();
        const bell = page.getByRole("button", { name: /^Notificaciones/ });
        await expect(bell).toBeVisible();
        await expect
            .poll(async () => {
                const regionBox = await region.boundingBox();
                const bellBox = await bell.boundingBox();
                return (bellBox?.y ?? 0) - ((regionBox?.y ?? 0) + (regionBox?.height ?? 0));
            })
            .toBeGreaterThanOrEqual(-0.5);
        await bell.click({ trial: true });
        const offset = await page.evaluate(() =>
            document.documentElement.style.getPropertyValue("--zx-connection-offset"),
        );
        expect(Number.parseFloat(offset)).toBeGreaterThan(40);
    });
});
