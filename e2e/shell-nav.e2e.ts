import { expect, test, type Page } from "@playwright/test";
import {
    expectNavCurrent,
    goToNav,
    goToProfile,
    isDesktop,
    mainNav,
    mobileNav,
    mockUnreadCount,
    signIn,
} from "./support/access";
import { expectTouchTarget } from "./support/geometry";
import { registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function loggedIn(page: Page, request: Request) {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 2);
    await signIn(page, user);
    return user;
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Cada destino del catálogo de navegación con su ruta, alcanzable en ambos tamaños por la navegación real.
const DESTINATIONS: [string, string][] = [
    ["Inicio", "/"],
    ["Cuentas", "/cuentas"],
    ["Movimientos", "/movimientos"],
    ["Cortes y pagos", "/cortes"],
    ["Pagos recurrentes", "/pagos-recurrentes"],
    ["Grupo familiar", "/grupo"],
    ["Gastos del grupo", "/gastos-grupo"],
    ["Balances", "/balances"],
    ["Liquidaciones", "/liquidaciones"],
    ["Deudas del hogar", "/deudas"],
    ["Listas compartidas", "/listas"],
    ["Préstamos", "/prestamos"],
    ["Inversiones", "/inversiones"],
    ["Presupuestos", "/presupuestos"],
    ["Reportes", "/reportes"],
    ["Categorías", "/categorias"],
    ["Actividad", "/actividad"],
    ["Contactos", "/contactos"],
    ["Perfil", "/perfil"],
];

test.describe("shell: navegación", () => {
    test("un solo nav visible por tamaño: «Navegación principal» en escritorio y «Navegación móvil» en móvil", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await expect(page.getByRole("navigation")).toHaveCount(1);
        await expect(isDesktop(page) ? mainNav(page) : mobileNav(page)).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("los 20 destinos se alcanzan por la navegación real y la 404 sigue dentro del shell", async ({
        page,
        request,
    }) => {
        test.setTimeout(180_000);
        await loggedIn(page, request);
        for (const [label, url] of DESTINATIONS) {
            await goToNav(page, label);
            await expect(page, label).toHaveURL(url);
            await expect(page.getByRole("main"), label).toBeVisible();
            await expect(page.getByRole("heading", { name: "No encontramos esta página" }), label).toHaveCount(0);
        }
        await page.goto("/no-existe");
        await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
        await expect(isDesktop(page) ? mainNav(page) : mobileNav(page)).toBeVisible();
    });

    test("los enlaces anteriores /personas/** redirigen a /contactos/** y conservan consulta y fragmento", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await page.goto("/personas/deudas?estado=todas#lista");
        await expect(page).toHaveURL("/contactos/deudas?estado=todas#lista");
        await page.goto("/personas");
        await expect(page).toHaveURL("/contactos");
        await expect(page.getByRole("heading", { name: "Contactos", level: 1 })).toBeVisible();
    });

    test("en móvil la hoja «Más» dice «Contactos» y no «Personas»", async ({ page, request }) => {
        test.skip(isDesktop(page), "La hoja «Más» solo existe en móvil");
        await loggedIn(page, request);
        await mobileNav(page).getByRole("button", { name: "Más" }).click();
        const sheet = page.locator("zx-more-sheet");
        await expect(sheet.getByRole("link", { name: "Contactos" })).toBeVisible();
        await expect(sheet.getByRole("link", { name: "Personas" })).toHaveCount(0);
    });

    test("«Contactos» abre /contactos y la ruta no cambia", async ({ page, request }) => {
        await loggedIn(page, request);
        await goToNav(page, "Contactos");
        await expect(page).toHaveURL("/contactos");
        await expect(page).toHaveTitle("Contactos · Zephyrus");
    });

    test("en la pestaña de plazos se ilumina Movimientos y el enlace Pagos no", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.goto("/movimientos?vista=plazos");
        if (isDesktop(page)) {
            await expect(mainNav(page).getByRole("link", { name: "Movimientos", exact: true })).toHaveAttribute(
                "aria-current",
                "page",
            );
            await expect(mainNav(page).getByRole("link", { name: "Pagos", exact: true })).not.toHaveAttribute(
                "aria-current",
                "page",
            );
        } else {
            await expect(mobileNav(page).getByRole("link", { name: "Movimientos" })).toHaveAttribute(
                "aria-current",
                "page",
            );
        }
    });

    test("el destino activo lleva aria-current en la cabecera o la barra y un modal de movimiento sobre Inicio no activa Movimientos", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await expectNavCurrent(page, "Inicio");
        await goToNav(page, "Movimientos");
        await expectNavCurrent(page, "Movimientos");
        await page.goto("/(modal:movimiento/nuevo)");
        // Con el modal abierto el fondo queda aria-hidden y no se encuentra por rol: se localiza por CSS.
        const label = isDesktop(page) ? "Navegación principal" : "Navegación móvil";
        await expect(page.locator(`nav[aria-label="${label}"] a[href^="/movimientos"]`).first()).not.toHaveAttribute(
            "aria-current",
            "page",
        );
    });

    test("el botón de la cabecera solo aparece en Inicio de escritorio, de 44 px, y vuelve a pedir el tablero; en móvil no hay", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const refresh = page.getByTestId("header-refresh");
        if (!isDesktop(page)) {
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            await expect(refresh.filter({ visible: true })).toHaveCount(0);
            return;
        }
        await expect(refresh).toBeVisible();
        await expect(refresh).toHaveAccessibleName("Actualizar");
        await expectTouchTarget(refresh);
        const calls: string[] = [];
        page.on("request", (req) => {
            const url = new URL(req.url());
            if (url.pathname === "/api/v1/tablero") {
                calls.push(url.search);
            }
        });
        await refresh.click();
        await expect.poll(() => calls.length).toBeGreaterThanOrEqual(1);
        await goToNav(page, "Cuentas");
        await expect(page.getByTestId("header-refresh").filter({ visible: true })).toHaveCount(0);
    });

    test("el tema oscuro del menú cambia el tema, persiste y se refleja en el perfil", async ({ page, request }) => {
        const user = await loggedIn(page, request);
        const saved = page.waitForResponse((response) => response.request().method() === "PATCH");
        if (isDesktop(page)) {
            await page.getByRole("button", { name: `Menú de cuenta de ${user.name}` }).click();
            await page
                .getByRole("dialog", { name: "Menú de cuenta" })
                .getByRole("switch", { name: "Tema oscuro" })
                .click();
            await page.keyboard.press("Escape");
        } else {
            await goToProfile(page);
            await page.getByRole("switch", { name: "Modo oscuro" }).click();
        }
        expect((await saved).status()).toBe(200);
        expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("dark");
        expect(await page.evaluate(() => localStorage.getItem("zx.theme"))).toBe("dark");
        await goToProfile(page);
        await expect(page.getByRole("switch", { name: "Modo oscuro" })).toHaveAttribute("aria-checked", "true");
    });

    test("«Cerrar sesión» del menú de cuenta o del perfil avisa y vuelve al acceso", async ({ page, request }) => {
        const user = await loggedIn(page, request);
        if (isDesktop(page)) {
            await page.getByRole("button", { name: `Menú de cuenta de ${user.name}` }).click();
            await page
                .getByRole("dialog", { name: "Menú de cuenta" })
                .getByRole("button", { name: "Cerrar sesión" })
                .click();
        } else {
            await goToProfile(page);
            await page.getByRole("main").getByRole("button", { name: "Cerrar sesión" }).last().click();
        }
        await expect(page).toHaveURL(/\/acceso/);
    });
});

test.describe("shell: barra de escritorio sin menús", () => {
    test.beforeEach(({ page }) => {
        test.skip(!isDesktop(page), "solo escritorio");
    });

    test("«Pagos» y «Hogar» son enlaces simples a /cortes y /grupo, sin disparadores ni menús", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        const nav = mainNav(page);
        await expect(nav.locator("button")).toHaveCount(0);
        await expect(page.locator("[data-menu-trigger]")).toHaveCount(0);
        await expect(page.getByRole("menu")).toHaveCount(0);
        await expect(nav.getByRole("link", { name: "Pagos", exact: true })).toHaveAttribute("href", "/cortes");
        await expect(nav.getByRole("link", { name: "Hogar", exact: true })).toHaveAttribute("href", "/grupo");
        await expect(nav.locator(":scope > ul > li")).toHaveText([
            "Inicio",
            "Cuentas",
            "Movimientos",
            "Pagos",
            "Hogar",
            "Contactos",
        ]);
        await nav.getByRole("link", { name: "Pagos", exact: true }).click();
        await expect(page).toHaveURL("/cortes");
        await nav.getByRole("link", { name: "Hogar", exact: true }).click();
        await expect(page).toHaveURL("/grupo");
    });

    test("«Pagos» se ilumina en /cortes y /pagos-recurrentes y «Hogar» en cada ruta del hogar, y solo uno a la vez", async ({
        page,
        request,
    }) => {
        test.setTimeout(120_000);
        await loggedIn(page, request);
        const nav = mainNav(page);
        const pagos = nav.getByRole("link", { name: "Pagos", exact: true });
        const hogar = nav.getByRole("link", { name: "Hogar", exact: true });
        for (const url of ["/cortes", "/pagos-recurrentes"]) {
            await page.goto(url);
            await expect(pagos, url).toHaveAttribute("aria-current", "page");
            await expect(hogar, url).not.toHaveAttribute("aria-current", "page");
        }
        for (const url of [
            "/grupo",
            "/gastos-grupo",
            "/balances",
            "/liquidaciones",
            "/deudas",
            "/listas",
            "/prestamos",
            "/inversiones",
            "/presupuestos",
            "/reportes",
            "/categorias",
            "/actividad",
        ]) {
            await page.goto(url);
            await expect(hogar, url).toHaveAttribute("aria-current", "page");
            await expect(pagos, url).not.toHaveAttribute("aria-current", "page");
        }
    });

    test("a 1024, 1280 y 1920 px los seis destinos y las acciones caben sin desbordar ni partir línea", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        for (const width of [1024, 1280, 1920]) {
            await page.setViewportSize({ width, height: 800 });
            const nav = mainNav(page);
            await expect(nav).toBeVisible();
            for (const item of await nav.locator(":scope > ul > li").all()) {
                const box = await item.boundingBox();
                expect(box?.height ?? 0, `alto a ${String(width)}`).toBeLessThanOrEqual(46);
            }
            const right = page.getByRole("button", { name: /^Menú de cuenta de / });
            const box = await right.boundingBox();
            expect((box?.x ?? 0) + (box?.width ?? 0), `avatar dentro a ${String(width)}`).toBeLessThanOrEqual(width);
            const header = await page.locator("zx-app-header header").boundingBox();
            expect(Math.abs((header?.height ?? 0) - 65), `cabecera a ${String(width)}`).toBeLessThanOrEqual(1);
            expect(await overflow(page), `desborde a ${String(width)}`).toBeLessThanOrEqual(0);
        }
    });

    test("con el aviso de conexión la cabecera baja bajo su desplazamiento", async ({ page, request }) => {
        await loggedIn(page, request);
        await page.evaluate(() => {
            document.documentElement.style.setProperty("--zx-connection-offset", "40px");
        });
        await expect
            .poll(async () => (await page.locator("zx-app-header header").boundingBox())?.y ?? 0)
            .toBeGreaterThanOrEqual(39);
    });

    test("el menú de cuenta muestra nombre, rol y hogar y el miembro no ve «Administración»", async ({
        page,
        request,
    }) => {
        const user = await loggedIn(page, request);
        await page.getByRole("button", { name: `Menú de cuenta de ${user.name}` }).click();
        const panel = page.getByRole("dialog", { name: "Menú de cuenta" });
        await expect(panel).toContainText(user.name);
        await expect(panel).toContainText("Miembro");
        await expect(panel.getByRole("link", { name: "Administración" })).toHaveCount(0);
        await expect(panel.getByRole("switch", { name: "Tema oscuro" })).toBeVisible();
    });
});

test.describe("shell: móvil", () => {
    test.beforeEach(({ page }) => {
        test.skip(isDesktop(page), "solo móvil");
    });

    test("la barra inferior tiene cinco destinos de 44 px, no tapa el último elemento y la hoja se cierra al ensanchar", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await goToProfile(page);
        const tabs = mobileNav(page).locator("a, button");
        await expect(tabs).toHaveCount(5);
        for (const tab of await tabs.all()) {
            await expectTouchTarget(tab, { axis: "height" });
        }
        await page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
        });
        const barTop = (await page.locator("zx-bottom-nav").boundingBox())?.y ?? 0;
        const last = await page.locator("main").evaluate((el) => {
            const nodes = [...el.querySelectorAll("*")].filter((node) => node.getBoundingClientRect().height > 0);
            return Math.max(...nodes.map((node) => node.getBoundingClientRect().bottom));
        });
        expect(last).toBeLessThanOrEqual(barTop + 0.5);
        await mobileNav(page).getByRole("button", { name: "Más" }).click();
        await expect(page.getByRole("dialog", { name: "Más secciones" })).toBeVisible();
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(page.getByRole("dialog", { name: "Más secciones" })).toBeHidden();
    });

    test("«Más» queda activo con un destino que solo vive en la hoja y Hogar con la sección Hogar", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await goToNav(page, "Inversiones");
        await expect(mobileNav(page).getByRole("button", { name: "Más" })).toHaveAttribute("aria-current", "page");
        await goToNav(page, "Liquidaciones");
        await expect(mobileNav(page).getByRole("link", { name: "Hogar" })).toHaveAttribute("aria-current", "page");
        await expect(mobileNav(page).getByRole("button", { name: "Más" })).not.toHaveAttribute("aria-current", "page");
    });

    test("la barra sigue visible en las rutas de formulario y un aviso queda por encima de ella", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await page.goto("/perfil");
        await expect(mobileNav(page)).toBeVisible();
        await page.getByLabel("Nombre completo").fill("Nombre con aviso");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        const toast = page.getByRole("status").filter({ hasText: "Perfil actualizado." });
        await expect(toast).toBeVisible();
        const toastBox = await toast.boundingBox();
        const barBox = await page.locator("zx-bottom-nav").boundingBox();
        expect((toastBox?.y ?? 0) + (toastBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 0.5);
    });

    test("con el aviso de conexión la barra inferior no se mueve y la cabecera baja", async ({ page, request }) => {
        await loggedIn(page, request);
        const before = await page.locator("zx-bottom-nav").boundingBox();
        await page.evaluate(() => {
            document.documentElement.style.setProperty("--zx-connection-offset", "40px");
        });
        await expect
            .poll(async () => (await page.locator("zx-app-header header").boundingBox())?.y ?? 0)
            .toBeGreaterThanOrEqual(39);
        const after = await page.locator("zx-bottom-nav").boundingBox();
        expect(after?.y).toBe(before?.y);
    });

    test("la barra queda a la vista bajo la hoja, «Más» la cierra y una pestaña navega", async ({ page, request }) => {
        await loggedIn(page, request);
        const more = page.locator("zx-bottom-nav button");
        await more.click();
        const sheet = page.locator("zx-more-sheet");
        await expect(sheet).toBeVisible();
        const barTop = async () => (await page.locator("zx-bottom-nav").boundingBox())?.y ?? 0;
        await expect
            .poll(async () => {
                const box = await sheet.boundingBox();
                return Math.abs((box?.y ?? 0) + (box?.height ?? 0) - (await barTop()));
            })
            .toBeLessThanOrEqual(1);
        await more.click();
        await expect(sheet).toBeHidden();
        await more.click();
        await page.locator("zx-bottom-nav a[href='/cuentas']").click();
        await expect(page).toHaveURL("/cuentas");
        await expect(sheet).toBeHidden();
    });

    test("cada destino retirado de la hoja sigue alcanzable en móvil", async ({ page, request }) => {
        await loggedIn(page, request);
        // Pasa por «Pagos recurrentes» de la hoja y su pestaña.
        await goToNav(page, "Cortes y pagos");
        await expect(page).toHaveURL("/cortes");
        await expect(mobileNav(page).getByRole("button", { name: "Más" })).toHaveAttribute("aria-current", "page");
        await mobileNav(page).getByRole("link", { name: "Hogar" }).click();
        for (const chip of ["household-expenses", "household-balances", "household-settlements"]) {
            await expect(page.getByTestId(chip), chip).toBeVisible();
        }
        await goToProfile(page);
        await expect(page.getByRole("switch", { name: "Modo oscuro" })).toBeVisible();
        await expect(page.getByRole("main").getByRole("button", { name: "Cerrar sesión" }).last()).toBeVisible();
    });

    test("la hoja entra desde abajo y con movimiento reducido es un fundido; el velo es el del sistema de diseño", async ({
        page,
        request,
    }) => {
        await loggedIn(page, request);
        await mobileNav(page).getByRole("button", { name: "Más" }).click();
        const sheet = page.locator("zx-more-sheet");
        await expect(sheet).toBeVisible();
        expect(await sheet.evaluate((el) => getComputedStyle(el).animationName)).toBe("zx-sheet-in");
        const scrim = await page
            .locator(".cdk-overlay-backdrop")
            .evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(scrim).toBe("rgba(24, 24, 27, 0.5)");
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
        await page.emulateMedia({ reducedMotion: "reduce" });
        await mobileNav(page).getByRole("button", { name: "Más" }).click();
        const reduced = await page.locator("zx-more-sheet").evaluate((el) => getComputedStyle(el).animationName);
        expect(["zx-fade-in", "none"]).toContain(reduced);
    });

    test("la barra inferior no lleva indicador: la pestaña activa se marca con color", async ({ page, request }) => {
        await loggedIn(page, request);
        await expect(page.getByTestId("bottom-nav-indicator")).toHaveCount(0);
        await goToNav(page, "Cuentas");
        await expect(mobileNav(page).locator("[aria-current='page']")).toHaveClass(/text-primary/);
    });
});
