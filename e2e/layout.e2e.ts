import { expect, test, type Page } from "@playwright/test";
import {
    goHome,
    goToProfile,
    isDesktop,
    mockUnreadCount,
    openUserMenu,
    openBell,
    signIn,
    trackConsole,
} from "./support/access";
import { actAsGlobalAdmin } from "./support/admin";
import { registerViaApi, type TestUser } from "./support/users";
import { expectTouchTarget } from "./support/geometry";

async function loggedIn(page: Page, request: Parameters<typeof registerViaApi>[0], unread = 0): Promise<TestUser> {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, unread);
    await signIn(page, user);
    return user;
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("estructura del shell", () => {
    test("barra lateral de 240 px en escritorio; en móvil no hay barra inferior ni lateral fija", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const main = page.getByRole("navigation", { name: "Navegación principal" });
        await expect(page.locator("zx-bottom-nav")).toHaveCount(0);
        if (isDesktop(page)) {
            const box = await page.locator("zx-sidebar").boundingBox();
            expect(Math.abs((box?.width ?? 0) - 240)).toBeLessThanOrEqual(1);
            await expect(main).toBeVisible();
            await expect(page.getByRole("navigation")).toHaveCount(1);
        } else {
            await expect(page.locator("zx-sidebar")).toBeHidden();
            await expect(main).toBeHidden();
            await expect(page.getByRole("navigation")).toHaveCount(0);
            const last = await page.getByRole("main").boundingBox();
            expect((last?.y ?? 0) + (last?.height ?? 0)).toBeGreaterThan(0);
            const gap = await page.evaluate(() => {
                const el = document.querySelector("main");
                return el ? getComputedStyle(el).paddingBottom : "";
            });
            expect(Number.parseFloat(gap)).toBeLessThanOrEqual(16);
        }
    });

    test("la lista contiene Inicio y Cuentas y no Perfil; en escritorio el bloque del pie abre el menú de cuenta", async ({
        page,
        request,
    }) => {
        const user = await loggedIn(page, request);
        const current = page.getByRole("navigation", { name: "Navegación principal" });
        if (isDesktop(page)) {
            await expect(current.getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
            await expect(current.getByRole("link")).toHaveText([
                /Inicio$/,
                /Cuentas$/,
                /Movimientos$/,
                /Tarjetas y plazos$/,
                /Cortes y pagos$/,
                /Pagos recurrentes$/,
                /Grupo familiar$/,
                /Gastos del grupo$/,
                /Balances$/,
                /Liquidaciones$/,
                /Deudas del hogar$/,
                /Listas compartidas$/,
                /Personas$/,
                /Préstamos e inversiones$/,
                /Presupuestos y reportes$/,
                /Actividad$/,
                /Notificaciones$/,
            ]);
            await expect(current.getByRole("link", { name: "Perfil" })).toHaveCount(0);
            const block = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
            await expect(block).toHaveAttribute("aria-haspopup", "dialog");
            await expect(block).toHaveAttribute("aria-expanded", "false");
            await expectTouchTarget(block, { axis: "height" });
            await expect(block).toContainText("Miembro");
            for (let i = 0; i < 20 && !(await block.evaluate((el) => el === document.activeElement)); i++) {
                await page.keyboard.press("Tab");
            }
            expect(await block.evaluate((el) => getComputedStyle(el).boxShadow)).toContain("rgb(0, 55, 176)");
        } else {
            await goToProfile(page);
            await expect(page).toHaveURL("/perfil");
        }
    });

    test("el administrador simulado ve «Administración» al final del menú y el miembro real no", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await mockUnreadCount(page, 0);
        await actAsGlobalAdmin(page);
        await signIn(page, user);
        const links = isDesktop(page)
            ? page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link")
            : await (async () => {
                  await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
                  return page
                      .getByRole("dialog", { name: "Menú de navegación" })
                      .getByRole("navigation")
                      .getByRole("link");
              })();
        await expect(links).toHaveCount(18);
        await expect(links.last()).toHaveText(/Administración$/);
        await expect(links.nth(16)).toHaveText(/Notificaciones$/);
    });

    test("accesos a la cuenta: escritorio solo el menú del pie; móvil solo el bloque del panel lateral", async ({
        page,
        request,
    }) => {
        const user = await loggedIn(page, request);
        const visibleProfileLinks = page.locator("a[href='/perfil']:visible");
        const accountMenus = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
        if (isDesktop(page)) {
            await expect(page.locator("header zx-avatar:visible")).toHaveCount(0);
            await expect(page.locator("header a[href='/perfil']:visible")).toHaveCount(0);
            await expect(visibleProfileLinks).toHaveCount(0);
            await expect(accountMenus).toHaveCount(1);
            await expect(page.getByRole("button", { name: "Notificaciones" })).toBeVisible();
        } else {
            await expect(accountMenus).toHaveCount(0);
            await expect(visibleProfileLinks).toHaveCount(0);
            await expect(page.locator("zx-app-header zx-avatar")).toHaveCount(0);
            await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
            const drawer = page.getByRole("dialog", { name: "Menú de navegación" });
            await expect(drawer.locator("a[href='/perfil']")).toHaveCount(1);
            await expect(visibleProfileLinks).toHaveCount(1);
            await expect(drawer.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
            await expect(drawer.getByText("Zephyrus")).toBeVisible();
            await expect(drawer.getByRole("navigation").getByRole("link")).toHaveText([
                /Inicio$/,
                /Cuentas$/,
                /Movimientos$/,
                /Tarjetas y plazos$/,
                /Cortes y pagos$/,
                /Pagos recurrentes$/,
                /Grupo familiar$/,
                /Gastos del grupo$/,
                /Balances$/,
                /Liquidaciones$/,
                /Deudas del hogar$/,
                /Listas compartidas$/,
                /Personas$/,
                /Préstamos e inversiones$/,
                /Presupuestos y reportes$/,
                /Actividad$/,
                /Notificaciones$/,
            ]);
        }
    });

    test("en móvil no hay cabecera ni barra inferior: dos botones flotantes de 44 px dentro del viewport y sin tapar el título", async ({
        page,
        request,
    }) => {
        test.skip(isDesktop(page), "solo móvil");
        const user = await loggedIn(page, request);
        await expect(page.locator("zx-bottom-nav")).toHaveCount(0);
        expect(await page.locator("zx-app-header header").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
            "rgba(0, 0, 0, 0)",
        );
        expect(
            await page.locator("zx-app-header header").evaluate((el) => getComputedStyle(el).borderBottomWidth),
        ).toBe("0px");
        const menu = page.getByRole("button", { name: "Abrir menú de navegación" });
        const bell = page.getByRole("button", { name: /^Notificaciones/ });
        const viewport = page.viewportSize();
        const menuBox = await menu.boundingBox();
        const bellBox = await bell.boundingBox();
        await expectTouchTarget(menu);
        await expectTouchTarget(bell);
        for (const box of [menuBox, bellBox]) {
            expect(box?.y ?? 0).toBeGreaterThanOrEqual(8);
            expect(box?.x ?? 0).toBeGreaterThanOrEqual(8);
            expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((viewport?.width ?? 0) - 8);
        }
        expect(menuBox?.x ?? 0).toBeLessThan(60);
        expect((bellBox?.x ?? 0) + (bellBox?.width ?? 0)).toBeGreaterThan((viewport?.width ?? 0) - 60);
        expect(await menu.evaluate((el) => getComputedStyle(el).position)).not.toBe("static");
        expect(await page.locator("zx-app-header header").evaluate((el) => getComputedStyle(el).position)).toBe(
            "fixed",
        );
        for (const url of ["/", "/perfil", "/no-existe"]) {
            await page.goto(url);
            await page.waitForTimeout(400);
            const title = await page.getByRole("main").getByRole("heading").first().boundingBox();
            const bottoms = Math.max(
                (menuBox?.y ?? 0) + (menuBox?.height ?? 0),
                (bellBox?.y ?? 0) + (bellBox?.height ?? 0),
            );
            expect(title?.y ?? 0, url).toBeGreaterThanOrEqual(bottoms);
        }
        expect(user.name).toBeTruthy();
    });

    test("sin desbordamiento horizontal en inicio, perfil y 404", async ({ page, request }) => {
        await loggedIn(page, request);
        for (const url of ["/", "/perfil", "/no-existe"]) {
            await page.goto(url);
            await expect(page.getByRole("main")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        }
    });

    test("main se limita a 1280 px y queda centrado en una ventana de 1920×1080, salvo el tablero que llega a 1680 px", async ({
        page,
        request,
    }) => {
        test.skip(!isDesktop(page), "solo escritorio");
        await loggedIn(page, request);
        await page.setViewportSize({ width: 1920, height: 1080 });
        const home = await page.getByRole("main").boundingBox();
        expect(home?.width ?? 0).toBeLessThanOrEqual(1680);
        expect(home?.width ?? 0).toBeGreaterThan(1280);
        await page.goto("/perfil");
        const box = await page.getByRole("main").boundingBox();
        expect(box?.width ?? 0).toBeLessThanOrEqual(1280);
        const right = 1920 - ((box?.x ?? 0) + (box?.width ?? 0));
        const left = (box?.x ?? 0) - 240;
        expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
    });

    test("el título cambia con la ruta y un usuario nuevo ve la bienvenida sin cifras", async ({ page, request }) => {
        const user = await loggedIn(page, request);
        await expect(page).toHaveTitle("Inicio · Zephyrus");
        await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Empieza creando una cuenta" })).toBeVisible();
        expect(await page.getByRole("main").innerText()).not.toMatch(/\$|\d{1,3}(,\d{3})+\.\d{2}/);
        await goToProfile(page);
        await expect(page).toHaveTitle("Perfil · Zephyrus");
    });

    test("404 dentro del shell con enlace al inicio", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.goto("/no-existe");
        await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
        await expect(page.getByRole("main")).toContainText("La dirección no existe o ya no está disponible.");
        await expect(
            isDesktop(page)
                ? page.locator("zx-sidebar")
                : page.getByRole("button", { name: "Abrir menú de navegación" }),
        ).toBeVisible();
        await page.getByRole("link", { name: "Ir al inicio" }).click();
        await expect(page).toHaveURL("/");
    });

    test("«Saltar al contenido» es el primer enfocable y el foco pasa a main al navegar", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.keyboard.press("Tab");
        const skip = page.getByRole("link", { name: "Saltar al contenido" });
        await expect(skip).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("main")).toBeFocused();
        await expect(page).toHaveURL("/");
        await goToProfile(page);
        await expect(page.getByRole("main")).toBeFocused();
        await goHome(page);
        await expect(page.getByRole("main")).toBeFocused();
    });

    test("sin errores de consola al navegar", async ({ page, request }) => {
        const messages = trackConsole(page);
        await loggedIn(page, request);
        await goToProfile(page);
        await goHome(page);
        expect(messages.filter((text) => /error|warn/i.test(text))).toEqual([]);
    });
});

test.describe("panel de navegación móvil", () => {
    test.beforeEach(({ page }) => {
        test.skip(isDesktop(page), "solo móvil");
    });

    test("abre con foco atrapado, Escape devuelve el foco, el velo y los ítems cierran", async ({ page, request }) => {
        await loggedIn(page, request);
        const menu = page.getByRole("button", { name: "Abrir menú de navegación" });
        await expectTouchTarget(menu, { axis: "height" });
        await menu.click();
        const drawer = page.getByRole("dialog", { name: "Menú de navegación" });
        await expect(drawer).toBeVisible();
        await expect(drawer.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
        const width = (await drawer.boundingBox())?.width ?? 0;
        expect(width).toBeLessThanOrEqual(280);
        await expect(drawer.getByRole("link", { name: "Inicio" })).toBeFocused();
        for (let i = 0; i < 6; i++) {
            await page.keyboard.press("Tab");
            expect(await drawer.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        }
        expect(await page.locator("body > zx-root").getAttribute("aria-hidden")).toBe("true");
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
        await expect(menu).toBeFocused();

        await menu.click();
        await page.locator(".cdk-overlay-backdrop").click({ position: { x: 380, y: 400 } });
        await expect(drawer).toBeHidden();

        await menu.click();
        await drawer.getByRole("link", { name: /^Perfil de / }).click();
        await expect(page).toHaveURL("/perfil");
        await expect(drawer).toBeHidden();

        await menu.click();
        await drawer.getByRole("button", { name: "Cerrar menú" }).click();
        await expect(drawer).toBeHidden();
    });

    test("al activar Inicio navega y cierra el panel", async ({ page, request }) => {
        await loggedIn(page, request);
        await goToProfile(page);
        await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
        const drawer = page.getByRole("dialog", { name: "Menú de navegación" });
        await drawer.getByRole("link", { name: "Inicio" }).click();
        await expect(page).toHaveURL("/");
        await expect(drawer).toBeHidden();
    });
});

test.describe("cabecera: campana y menú de usuario", () => {
    test("sin avisos no hay insignia; con 3 y con 150 muestra 3 y 99+", async ({ page, request }) => {
        await loggedIn(page, request, 0);
        const bell = page.getByRole("button", { name: "Notificaciones", exact: true });
        await expect(bell).toBeVisible();
        expect(await bell.locator(".bg-error").count()).toBe(0);

        await page.unroute("**/api/v1/notificaciones/unread-count");
        await mockUnreadCount(page, 3);
        await page.reload();
        const withThree = page.getByRole("button", { name: "Notificaciones, 3 sin leer" });
        await expect(withThree).toBeVisible();
        await expect(withThree.locator(".bg-error")).toHaveText("3");

        await page.unroute("**/api/v1/notificaciones/unread-count");
        await mockUnreadCount(page, 150);
        await page.reload();
        await expect(
            page.getByRole("button", { name: "Notificaciones, 150 sin leer" }).locator(".bg-error"),
        ).toHaveText("99+");
    });

    test("el panel de la campana muestra el estado real, se cierra con Escape y devuelve el foco", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request, 3);
        const bell = page.getByRole("button", { name: "Notificaciones, 3 sin leer" });
        await expectTouchTarget(bell, { axis: "width" });
        await bell.click();
        const panel = page.getByRole("dialog", { name: "Notificaciones" });
        await expect(panel).toContainText("Tienes 3 avisos sin leer.");
        await expect(panel.getByRole("link")).toHaveCount(1);
        await expect(panel.getByRole("link")).toHaveText("Ver todas las notificaciones");
        await expect(bell).toHaveAttribute("aria-expanded", "true");
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
        await expect(bell).toBeFocused();
        await expect(bell).toHaveAttribute("aria-expanded", "false");
    });

    test("abrir la campana vuelve a pedir el contador y un error muestra «Reintentar»", async ({ page, request }) => {
        await loggedIn(page, request, 0);
        await page.unroute("**/api/v1/notificaciones/unread-count");
        let calls = 0;
        await page.route("**/api/v1/notificaciones/unread-count", async (route) => {
            calls += 1;
            if (calls === 1) {
                await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
            } else {
                await route.fulfill({ json: { unreadCount: 0 } });
            }
        });
        await openBell(page);
        const panel = page.getByRole("dialog", { name: "Notificaciones" });
        await expect(panel).toContainText("Algo salió mal de nuestro lado. Inténtalo más tarde.");
        await panel.getByRole("button", { name: "Reintentar" }).click();
        await expect(panel).toContainText("No tienes avisos sin leer.");
        expect(calls).toBe(2);
    });

    test("menú de cuenta con teclado: Perfil y Cerrar sesión de 44 px, Escape devuelve el foco", async ({
        page,
        request,
    }) => {
        test.skip(!isDesktop(page), "el menú de cuenta del pie solo existe en escritorio");
        const user = await loggedIn(page, request);
        const trigger = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
        await trigger.focus();
        await page.keyboard.press("Enter");
        const panel = page.getByRole("dialog", { name: "Menú de cuenta" });
        const profile = panel.getByRole("link", { name: "Perfil" });
        await expect(profile).toBeFocused();
        for (const target of [profile, panel.getByRole("button", { name: "Cerrar sesión" })]) {
            await expectTouchTarget(target, { axis: "height" });
        }
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
        await expect(trigger).toBeFocused();
        await openUserMenu(page, user);
        await page.getByRole("dialog", { name: "Menú de cuenta" }).getByRole("link", { name: "Perfil" }).click();
        await expect(page).toHaveURL("/perfil");
    });
});

test.describe("foco y desplazamiento", () => {
    test("con la página desplazada, Mayús+Tab deja el foco bajo los botones flotantes en móvil y sin cambio en escritorio", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await goToProfile(page);
        // El panel que lanzó la navegación sigue en su animación de salida y también tiene un «Cerrar sesión»; enfocarlo pierde el foco al desmontarse.
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.setViewportSize({ width: isDesktop(page) ? 1280 : 412, height: 500 });
        const readPadding = () => page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingTop);
        if (isDesktop(page)) {
            await expect.poll(readPadding).toBe("auto");
        } else {
            await expect.poll(async () => Number.parseFloat(await readPadding())).toBeGreaterThanOrEqual(72);
        }
        const signOut = page.getByRole("main").getByRole("button", { name: "Cerrar sesión" }).last();
        await signOut.focus();
        await expect(signOut).toBeFocused();
        await page.getByRole("main").evaluate((el) => {
            el.scrollIntoView({ block: "end" });
        });
        await page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
        });
        const field = page.getByLabel("Correo electrónico");
        await expect
            .poll(
                async () => {
                    await page.keyboard.press("Shift+Tab");
                    return field.evaluate((el) => el === document.activeElement);
                },
                { timeout: 10_000, intervals: [50] },
            )
            .toBe(true);
        if (!isDesktop(page)) {
            let previous = Number.NaN;
            await expect
                .poll(
                    async () => {
                        const y = (await field.boundingBox())?.y ?? 0;
                        const settled = y === previous;
                        previous = y;
                        return settled ? y : -1;
                    },
                    { intervals: [100] },
                )
                .toBeGreaterThanOrEqual(56);
        }
    });
});
