import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { isDesktop, mockUnreadCount, openMoreSheet, signIn } from "./support/access";
import { registerViaApi } from "./support/users";

const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

async function loggedIn(page: Page, request: APIRequestContext): Promise<void> {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
}

// El menú de cuenta en escritorio y la hoja «Más» en móvil, donde vive «Enviar comentario».
async function openAccountActions(page: Page) {
    if (!isDesktop(page)) {
        return openMoreSheet(page);
    }
    await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
    const menu = page.getByRole("dialog", { name: "Menú de cuenta" });
    await expect(menu).toBeVisible();
    return menu;
}

const emitInstallPrompt = (page: Page) =>
    page.evaluate(() => {
        const store = window as unknown as { prompted: number };
        store.prompted = 0;
        const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
            prompt: () => {
                store.prompted += 1;
                return Promise.resolve({ outcome: "dismissed" });
            },
        });
        window.dispatchEvent(event);
        return event.defaultPrevented;
    });

const entry = (scope: ReturnType<Page["getByRole"]>) =>
    scope.getByRole("button", { name: "Instalar la app" }).or(scope.getByRole("link", { name: "Instalar la app" }));

test.describe("manifiesto e iconos", () => {
    test("index.html enlaza un manifiesto sin dominios y sus iconos miden lo que declaran (R1, R2)", async ({
        page,
    }) => {
        const index = await (await page.request.get("/")).text();
        expect(index).toContain('<link rel="manifest" href="manifest.webmanifest"');
        expect(index).toContain('<link rel="apple-touch-icon" href="icons/apple-touch-icon.png"');

        const text = await (await page.request.get("/manifest.webmanifest")).text();
        expect(text).not.toMatch(/https?:/);
        const manifest = JSON.parse(text) as { icons: { src: string; sizes: string; purpose: string }[] };
        expect(manifest).toMatchObject({
            id: "/",
            name: "Zaldeo",
            short_name: "Zaldeo",
            lang: "es-MX",
            start_url: "/",
            scope: "/",
            display: "standalone",
            background_color: "#F8F6F1",
        });
        // Firefox para Android antepone este color al meta, que es el que sigue al tema.
        expect(manifest).not.toHaveProperty("theme_color");
        expect(manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual([
            "192x192 any",
            "512x512 any",
            "512x512 maskable",
        ]);

        const icons = [...manifest.icons, { src: "/icons/apple-touch-icon.png", sizes: "180x180", purpose: "apple" }];
        for (const icon of icons) {
            const response = await page.request.get(icon.src);
            expect(response.headers()["content-type"], icon.src).toContain("image/png");
            const png = await response.body();
            expect(`${String(png.readUInt32BE(16))}x${String(png.readUInt32BE(20))}`, icon.src).toBe(icon.sizes);
            if (icon.purpose !== "any") {
                // Sin canal alfa ni transparencia de paleta: el sistema recorta un fondo a sangre.
                expect([2, 3], icon.src).toContain(png.readUInt8(25));
                expect(png.includes("tRNS"), icon.src).toBe(false);
            }
        }
    });
});

test.describe("ofrecer la instalación", () => {
    test("sin evento del navegador no hay entrada; con él abre su diálogo una vez y desaparece (R3, R4, R6)", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        let actions = await openAccountActions(page);
        await expect(actions.getByRole("link", { name: "Enviar comentario" })).toBeVisible();
        await expect(entry(actions)).toHaveCount(0);

        expect(await emitInstallPrompt(page)).toBe(true);
        await entry(actions).click();
        expect(await page.evaluate(() => (window as unknown as { prompted: number }).prompted)).toBe(1);
        await expect(actions).toBeHidden();

        actions = await openAccountActions(page);
        await expect(actions.getByRole("link", { name: "Enviar comentario" })).toBeVisible();
        await expect(entry(actions)).toHaveCount(0);
    });

    test("ya instalada no hay entrada aunque llegue el evento (R6)", async ({ page, request }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, "standalone", { value: true });
        });
        await loggedIn(page, request);
        await emitInstallPrompt(page);
        const actions = await openAccountActions(page);
        await expect(actions.getByRole("link", { name: "Enviar comentario" })).toBeVisible();
        await expect(entry(actions)).toHaveCount(0);
    });
});

test.describe("pasos en iOS", () => {
    test.use({ userAgent: IPHONE });

    test("el diálogo trae los pasos y se cierra con «Entendido», Escape y Atrás (R5)", async ({ page, request }) => {
        await loggedIn(page, request);
        const dialog = page.getByRole("dialog", { name: "Instalar Zaldeo" });
        const open = async () => {
            const actions = await openAccountActions(page);
            await entry(actions).click();
            await expect(dialog).toBeVisible();
            await expect(page).toHaveURL(/\(modal:instalar\)$/);
            await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        };

        await open();
        await expect(dialog.getByRole("listitem")).toHaveText([
            "Toca Compartir en el navegador.",
            "Elige «Agregar a inicio».",
            "Toca «Agregar».",
        ]);
        await expect(dialog).toContainText("Después tendrás que iniciar sesión en la app instalada.");
        await dialog.getByRole("button", { name: "Entendido" }).click();
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL("/");

        await open();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();

        await open();
        await page.goBack();
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL("/");
    });
});

test.describe("service worker", () => {
    test("en desarrollo la app no lo registra (R7, R16)", async ({ page }) => {
        await page.goto("/acceso", { waitUntil: "load" });
        expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    });

    test("registrado, borra cachés viejas y solo guarda la página sin conexión, también tras navegar (R9, R10)", async ({
        page,
    }) => {
        await page.goto("/acceso");
        await page.evaluate(async () => {
            await caches.open("zx-offline-v0");
            await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
        });
        await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
        await page.goto("/privacidad.html");
        await page.goto("/acceso", { waitUntil: "networkidle" });
        const cached = () =>
            page.evaluate(async () => {
                const entries: Record<string, string[]> = {};
                for (const name of await caches.keys()) {
                    const requests = await (await caches.open(name)).keys();
                    entries[name] = requests.map((item) => new URL(item.url).pathname);
                }
                return entries;
            });
        await expect.poll(cached).toEqual({ "zx-offline-v1": ["/offline.html"] });
    });

    test("sin red una navegación muestra «Sin conexión» y «Reintentar» vuelve a la misma dirección (R8)", async ({
        page,
        context,
    }) => {
        await page.goto("/acceso");
        await page.evaluate(async () => {
            await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
        });
        await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
        await context.setOffline(true);
        await page.goto("/privacidad.html");
        await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
        await expect(page).toHaveURL(/\/privacidad\.html$/);
        await context.setOffline(false);
        await page.getByRole("link", { name: "Reintentar" }).click();
        await expect(page.getByRole("heading", { name: "Política de privacidad" })).toBeVisible();
    });
});
