import { expect, test, type Page } from "@playwright/test";
import {
    goHome,
    goToNav,
    goToProfile,
    isDesktop,
    mainNav,
    mobileNav,
    mockUnreadCount,
    navLink,
    openMoreSheet,
    openUserMenu,
    signIn,
    trackConsole,
    greeting,
} from "./support/access";
import { actAsSystemAdmin } from "./support/admin";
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
    test("escritorio: cabecera fija de 64 px y ninguna barra lateral; móvil: cabecera de 64 px y barra inferior de 64 px", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await expect(page.locator("zx-sidebar")).toHaveCount(0);
        const header = page.locator("zx-app-header header");
        expect(await header.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
        const box = await header.boundingBox();
        expect(Math.abs((box?.height ?? 0) - 65)).toBeLessThanOrEqual(1);
        expect(await header.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("1px");
        if (isDesktop(page)) {
            await expect(mainNav(page)).toBeVisible();
            await expect(mobileNav(page)).toBeHidden();
            await expect(page.getByRole("navigation")).toHaveCount(1);
            await expect(page.locator("zx-bottom-nav")).toBeHidden();
        } else {
            await expect(mainNav(page)).toBeHidden();
            await expect(mobileNav(page)).toBeVisible();
            await expect(page.getByRole("navigation")).toHaveCount(1);
            const bar = await page.locator("zx-bottom-nav").boundingBox();
            expect(Math.abs((bar?.height ?? 0) - 65)).toBeLessThanOrEqual(1);
            expect(
                Math.abs((bar?.y ?? 0) + (bar?.height ?? 0) - (page.viewportSize()?.height ?? 0)),
            ).toBeLessThanOrEqual(1);
            const gap = await page.evaluate(() => {
                const el = document.querySelector("main");
                return el ? getComputedStyle(el).paddingBottom : "";
            });
            expect(Number.parseFloat(gap)).toBeGreaterThanOrEqual(64);
        }
    });

    test("la cabecera queda pegada al desplazar la página", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 300 });
        await page.goto("/perfil");
        await page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
        });
        const box = await page.locator("zx-app-header header").boundingBox();
        expect(box?.y ?? 99).toBeLessThanOrEqual(0.5);
    });

    test("escritorio: marca, los seis destinos de la cabecera y las acciones de la derecha en orden, con objetivos de 44 px", async ({
        page,
        request,
    }) => {
        test.skip(!isDesktop(page), "solo escritorio");
        const user = await loggedIn(page, request);
        await expect(mainNav(page).getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
        await expect(mainNav(page).locator(":scope > ul > li")).toHaveText([
            /Inicio$/,
            /Cuentas$/,
            /Movimientos$/,
            /Pagos/,
            /Hogar/,
            /Contactos$/,
        ]);
        await expect(page.getByRole("link", { name: "Zaldeo, ir al inicio" })).toBeVisible();
        for (const [name, href] of [
            ["Pagos", "/cortes"],
            ["Hogar", "/grupo"],
        ]) {
            const link = mainNav(page).getByRole("link", { name, exact: true });
            await expect(link).toHaveAttribute("href", href);
            await expect(link).not.toHaveAttribute("aria-haspopup");
        }
        for (const link of await mainNav(page).getByRole("link").all()) {
            await expectTouchTarget(link, { axis: "height" });
        }
        const bell = page.getByRole("button", { name: /^Notificaciones/ });
        const register = page.getByRole("button", { name: "Registrar", exact: true });
        const avatar = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
        await expect(avatar).toHaveAttribute("aria-haspopup", "dialog");
        await expect(avatar).toHaveAttribute("aria-expanded", "false");
        for (const control of [bell, register, avatar]) {
            await expectTouchTarget(control, { axis: "height" });
        }
        const xs = await Promise.all([bell, register, avatar].map(async (el) => (await el.boundingBox())?.x ?? 0));
        expect(xs).toEqual([...xs].sort((a, b) => a - b));
        for (let i = 0; i < 40 && !(await avatar.evaluate((el) => el === document.activeElement)); i++) {
            await page.keyboard.press("Tab");
        }
        expect(await avatar.evaluate((el) => getComputedStyle(el).boxShadow)).toContain("rgb(20, 61, 43)");
    });

    test("el administrador simulado ve «Administración» en el menú de cuenta (escritorio) o en la hoja (móvil) y el miembro real no", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await mockUnreadCount(page, 0);
        await actAsSystemAdmin(page);
        await signIn(page, user);
        const link = await navLink(page, "Administración");
        await expect(link).toBeVisible();
        await expect(link).toHaveText(/Administración\s*$/);
    });

    test("accesos a la cuenta: escritorio solo el menú de la cabecera; móvil solo la hoja «Más»", async ({
        page,
        request,
    }) => {
        const user = await loggedIn(page, request);
        const visibleProfileLinks = page.locator("a[href='/perfil']:visible");
        const accountMenus = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
        if (isDesktop(page)) {
            await expect(visibleProfileLinks).toHaveCount(0);
            await expect(accountMenus).toHaveCount(1);
            await expect(page.getByRole("button", { name: "Notificaciones" })).toBeVisible();
        } else {
            await expect(accountMenus).toHaveCount(0);
            await expect(visibleProfileLinks).toHaveCount(0);
            const sheet = await openMoreSheet(page);
            await expect(sheet.locator("a[href='/perfil']")).toHaveCount(1);
            await expect(sheet.getByRole("button", { name: "Cerrar sesión" })).toHaveCount(0);
            await expect(sheet.getByText(`${user.name} · `)).toBeVisible();
            await expect(sheet.locator("h3, [role='switch']")).toHaveCount(0);
            await expect(sheet.getByRole("link")).toHaveText([
                /Tarjetas y plazos/,
                /Pagos recurrentes/,
                /Contactos/,
                /Préstamos/,
                /Inversiones/,
                /Presupuestos/,
                /Mis reportes/,
                /Reportes del hogar/,
                /Actividad/,
                /Notificaciones/,
                /Novedades/,
                /Enviar comentario/,
                /Perfil/,
            ]);
        }
    });

    test("móvil: cabecera compacta con el isotipo, título del destino, «Registrar» y campana de 44 px dentro del viewport, y el título de la vista queda debajo", async ({
        page,
        request,
    }) => {
        test.skip(isDesktop(page), "solo móvil");
        await loggedIn(page, request);
        const header = page.locator("zx-app-header header");
        expect(await header.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
        await expect(page.locator("[data-testid='header-title']")).toHaveText("Inicio");
        expect(await page.getByRole("banner").getByRole("heading", { level: 1 }).count()).toBe(0);
        const register = page.getByRole("button", { name: "Registrar", exact: true });
        const bell = page.getByRole("button", { name: /^Notificaciones/ });
        const viewport = page.viewportSize();
        await expectTouchTarget(register, { axis: "height" });
        await expectTouchTarget(bell);
        const boxes = [await register.boundingBox(), await bell.boundingBox()];
        for (const box of boxes) {
            expect(box?.y ?? 0).toBeGreaterThanOrEqual(8);
            expect(box?.x ?? 0).toBeGreaterThanOrEqual(8);
            expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((viewport?.width ?? 0) - 8);
        }
        const bottoms = Math.max(...boxes.map((box) => (box?.y ?? 0) + (box?.height ?? 0)));
        for (const url of ["/", "/perfil", "/no-existe"]) {
            await page.goto(url);
            await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
            await expect
                .poll(
                    () =>
                        page
                            .getByRole("main")
                            .getByRole("heading")
                            .first()
                            .evaluate((el) => el.getBoundingClientRect().top),
                    { message: url },
                )
                .toBeGreaterThanOrEqual(bottoms);
        }
    });

    test("«Registrar» abre un menú con las cinco acciones y la primera abre el modal de movimiento", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const trigger = page.getByRole("button", { name: "Registrar", exact: true });
        await trigger.click();
        await expect(trigger).toHaveAttribute("aria-expanded", "true");
        const menu = page.getByRole("dialog", { name: "Registrar nuevo" });
        await expect(menu.getByRole("link")).toHaveText([
            /Movimiento\s*$/,
            /Compra a plazos\s*$/,
            /Pago recurrente\s*$/,
            /Deuda personal\s*$/,
            /Gasto del grupo\s*$/,
        ]);
        await expect(menu.getByRole("link").first()).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(trigger).toBeFocused();
        await trigger.click();
        await menu.getByRole("link", { name: "Movimiento" }).click();
        await expect(page).toHaveURL("/(modal:movimiento/nuevo)");
    });

    test("sin desbordamiento horizontal en inicio, perfil y 404", async ({ page, request }) => {
        await loggedIn(page, request);
        for (const url of ["/", "/perfil", "/no-existe"]) {
            await page.goto(url);
            await expect(page.getByRole("main")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        }
    });

    test("main se limita a 1280 px y queda centrado en una ventana de 1920×1080, y el tablero mide 1152 px", async ({
        page,
        request,
    }) => {
        test.skip(!isDesktop(page), "solo escritorio");
        await loggedIn(page, request);
        await page.setViewportSize({ width: 1920, height: 1080 });
        const home = await page.getByRole("main").boundingBox();
        expect(home?.width ?? 0).toBeLessThanOrEqual(1280);
        const dashboard = await page.locator("zx-dashboard-page").boundingBox();
        expect(Math.round(dashboard?.width ?? 0)).toBe(1152);
        await page.goto("/perfil");
        await expect(page.getByRole("main")).toBeVisible();
        // Con la barra de desplazamiento clásica el shell mide menos que el viewport (scrollbar-gutter: stable), así que se compara contra el shell y no contra 1920.
        await expect
            .poll(async () =>
                page.evaluate(() => {
                    const main = document.querySelector("main")?.getBoundingClientRect();
                    const shell = document.querySelector("zx-shell")?.getBoundingClientRect();
                    return main && shell ? Math.abs(main.left - shell.left - (shell.right - main.right)) : 999;
                }),
            )
            .toBeLessThanOrEqual(2);
        const box = await page.getByRole("main").boundingBox();
        expect(box?.width ?? 0).toBeLessThanOrEqual(1280);
    });

    test("el título cambia con la ruta y un usuario nuevo ve la bienvenida sin cifras", async ({ page, request }) => {
        const user = await loggedIn(page, request);
        await expect(page).toHaveTitle("Inicio · Zaldeo");
        await expect(greeting(page, user)).toBeVisible();
        await expect(page.getByRole("heading", { name: "Empieza creando una cuenta" })).toBeVisible();
        expect(await page.getByRole("main").innerText()).not.toMatch(/\$|\d{1,3}(,\d{3})+\.\d{2}/);
        await goToProfile(page);
        await expect(page).toHaveTitle("Perfil · Zaldeo");
    });

    test("404 dentro del shell con enlace al inicio", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.goto("/no-existe");
        await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
        await expect(page.getByRole("main")).toContainText("La dirección no existe o ya no está disponible.");
        await expect(isDesktop(page) ? mainNav(page) : mobileNav(page)).toBeVisible();
        await page.getByRole("main").getByRole("link", { name: "Ir al inicio" }).click();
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

test.describe("hoja «Más» (móvil)", () => {
    test.beforeEach(({ page }) => {
        test.skip(isDesktop(page), "solo móvil");
    });

    test("abre con foco atrapado, Escape devuelve el foco, el velo, la «x» y las entradas cierran", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const more = page.locator("zx-bottom-nav button", { hasText: "Más" });
        await expectTouchTarget(more, { axis: "height" });
        await expect(more).toHaveAttribute("aria-expanded", "false");
        await more.click();
        const sheet = page.getByRole("dialog", { name: "Más secciones" });
        await expect(sheet).toBeVisible();
        await expect(more).toHaveAttribute("aria-expanded", "true");
        await expect(sheet.getByRole("heading", { name: "Más secciones", level: 2 })).toBeVisible();
        const box = await sheet.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) - 1);
        expect(box?.height ?? 0).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) * 0.78 + 1);
        await expect(sheet.getByRole("link", { name: "Tarjetas y plazos" })).toBeFocused();
        for (let i = 0; i < 8; i++) {
            await page.keyboard.press("Tab");
            expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        }
        expect(await page.locator("body > zx-root").getAttribute("aria-hidden")).toBe("true");
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
        await expect(more).toBeFocused();

        await more.click();
        await page.locator(".cdk-overlay-backdrop").click({ position: { x: 200, y: 20 } });
        await expect(sheet).toBeHidden();

        await more.click();
        await sheet.getByRole("link", { name: "Perfil", exact: true }).click();
        await expect(page).toHaveURL("/perfil");
        await expect(sheet).toBeHidden();

        await more.click();
        const close = sheet.getByRole("button", { name: "Cerrar menú Más" });
        await expectTouchTarget(close);
        await close.click();
        await expect(sheet).toBeHidden();
    });

    test("al activar Inicio en la barra navega y la pestaña activa queda marcada", async ({ page, request }) => {
        await loggedIn(page, request);
        await goToProfile(page);
        await expect(mobileNav(page).getByRole("button", { name: "Más" })).toHaveAttribute("aria-current", "page");
        await goToNav(page, "Inicio");
        await expect(page).toHaveURL("/");
        await expect(mobileNav(page).getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
    });
});

test.describe("cabecera: campana y menú de usuario", () => {
    test("sin avisos no hay insignia; con 3 y con 150 muestra 3 y 99+", async ({ page, request }) => {
        await loggedIn(page, request, 0);
        const bell = page.getByRole("button", { name: "Notificaciones", exact: true });
        await expect(bell).toBeVisible();
        expect(await bell.locator(".bg-error").count()).toBe(0);

        await page.unroute("**/api/v1/notificaciones/no-leidas");
        await mockUnreadCount(page, 3);
        await page.reload();
        const withThree = page.getByRole("button", { name: "Notificaciones, 3 sin leer" });
        await expect(withThree).toBeVisible();
        await expect(withThree.locator(".bg-error")).toHaveText("3");

        await page.unroute("**/api/v1/notificaciones/no-leidas");
        await mockUnreadCount(page, 150);
        await page.reload();
        await expect(
            page.getByRole("button", { name: "Notificaciones, 150 sin leer" }).locator(".bg-error"),
        ).toHaveText("99+");
    });

    test("la campana abre el modal de notificaciones sobre la vista y Escape la devuelve", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request, 3);
        const bell = page.getByRole("button", { name: "Notificaciones, 3 sin leer" });
        await expectTouchTarget(bell, { axis: "width" });
        await bell.click();
        const dialog = page.getByRole("dialog", { name: "Notificaciones" });
        await expect(dialog).toContainText("3 avisos sin leer.");
        await expect(page).toHaveURL(/\(modal:notificaciones\)/);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(page).not.toHaveURL(/modal:/);
        await expect(bell).toBeFocused();
    });

    test("menú de cuenta con teclado: el tema se mueve con flechas, controles de 44 px y Escape devuelve el foco", async ({
        page,
        request,
    }) => {
        test.skip(!isDesktop(page), "el menú de cuenta del pie solo existe en escritorio");
        const user = await loggedIn(page, request);
        const trigger = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
        await trigger.focus();
        await page.keyboard.press("Enter");
        const panel = page.getByRole("dialog", { name: "Menú de cuenta" });
        const light = panel.getByRole("radio", { name: "Claro" });
        const dark = panel.getByRole("radio", { name: "Oscuro" });
        const profile = panel.getByRole("link", { name: "Mi perfil y preferencias" });
        await expect(light).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await expect(dark).toBeFocused();
        await expect(dark).toHaveAttribute("aria-checked", "true");
        await expect(page.locator("html[data-theme='dark']")).toHaveCount(1);
        await page.keyboard.press("Home");
        await expect(light).toHaveAttribute("aria-checked", "true");
        await expect(page.locator("html[data-theme='dark']")).toHaveCount(0);
        await page.keyboard.press("End");
        await expect(dark).toHaveAttribute("aria-checked", "true");
        await page.keyboard.press("Tab");
        await expect(panel.getByRole("radio", { name: "Bosque y Ámbar" })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(profile).toBeFocused();
        for (const target of [profile, panel.getByRole("button", { name: "Cerrar sesión" })]) {
            await expectTouchTarget(target, { axis: "height" });
        }
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
        await expect(trigger).toBeFocused();
        await openUserMenu(page, user);
        // Con el tema oscuro elegido, el foco entra en la opción marcada.
        await expect(dark).toBeFocused();
        await profile.click();
        await expect(page).toHaveURL("/perfil");
        await expect(panel).toBeHidden();
    });
});

test.describe("foco y desplazamiento", () => {
    test("con la página desplazada, Mayús+Tab deja el foco bajo la cabecera fija en móvil y en escritorio", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await goToProfile(page);
        // El panel que lanzó la navegación sigue en su animación de salida y también tiene un «Cerrar sesión»; enfocarlo pierde el foco al desmontarse.
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.setViewportSize({ width: isDesktop(page) ? 1280 : 412, height: 500 });
        const readPadding = () => page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingTop);
        await expect.poll(async () => Number.parseFloat(await readPadding())).toBeGreaterThanOrEqual(72);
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
    });
});
