import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { expectTouchTarget } from "./support/geometry";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return { user, api };
}

const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

test.describe("alta y edición de cuentas como modales", () => {
    test("«Nueva cuenta» abre el alta sobre la lista, que sigue montada, y la «x» vuelve sin recargar", async ({
        page,
        request,
    }) => {
        const { api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await page.goto("/cuentas");
        await expect(page.getByRole("heading", { name: "Nómina", level: 3 })).toBeVisible();
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByTestId("new-account").click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
        const modal = dialog(page, "Agregar nueva cuenta");
        await expect(modal).toBeVisible();
        await expect(page.getByLabel("Nombre de la cuenta")).toBeFocused();
        await expect(page.getByRole("heading", { name: "Nómina", level: 3, includeHidden: true })).toBeVisible();
        await modal.getByRole("button", { name: "Cerrar" }).click();
        await expect(modal).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
        await expect(page.getByTestId("new-account")).toBeFocused();
    });

    test("Escape y el velo cierran sin preguntar cuando no hay cambios, y Atrás cierra el modal sin salir de la lista", async ({
        page,
        request,
    }) => {
        await start(page, request);
        await page.goto("/cuentas");
        await page.getByTestId("new-account").click();
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");

        await page.getByTestId("new-account").click();
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.mouse.click(4, 4);
        await expect(page.getByRole("dialog")).toHaveCount(0);

        await page.getByTestId("new-account").click();
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.goBack();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByTestId("new-account")).toBeVisible();
    });

    test("recargar con el modal abierto lo conserva sobre su origen", async ({ page, request }) => {
        await start(page, request);
        await page.goto("/cuentas");
        await page.getByTestId("new-account").click();
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.reload();
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
        await expect(
            page.getByRole("heading", { name: "Mis cuentas privadas", level: 1, includeHidden: true }),
        ).toBeVisible();
    });

    test("un enlace directo sin origen abre el modal sobre Inicio y al cerrar queda en Inicio", async ({
        page,
        request,
    }) => {
        await start(page, request);
        await page.goto("/(modal:cuenta/nueva)");
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
    });

    test("los enlaces anteriores /cuentas/nueva y /cuentas/:id/editar abren los modales", async ({ page, request }) => {
        const { api } = await start(page, request);
        const card = await api.create({ name: "Nómina", type: "DEBIT" });
        await page.goto("/cuentas/nueva");
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.goto(`/cuentas/${card.id}/editar`);
        await expect(page).toHaveURL(`/cuentas/${card.id}(modal:cuenta/${card.id}/editar)`);
        await expect(dialog(page, "Editar cuenta")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Nómina", level: 1, includeHidden: true })).toBeVisible();
    });

    test("crear desde la lista: el modal se cierra, la lista se actualiza sin esqueleto y la cuenta nueva recibe el foco", async ({
        page,
        request,
    }) => {
        const { api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await page.goto("/cuentas");
        await page.getByTestId("new-account").click();
        await page.getByLabel("Nombre de la cuenta").fill("Ahorro viaje");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(toast(page, "Cuenta creada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("heading", { name: "Ahorro viaje", level: 3 })).toBeFocused();
    });

    test("«+ Agregar efectivo» abre el alta con Efectivo preseleccionado", async ({ page, request }) => {
        const { api } = await start(page, request);
        await api.create({ name: "Cartera", type: "CASH" });
        await page.goto("/cuentas");
        await page.getByTestId("add-cash").click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva;tipo=CASH)");
        await expect(page.getByRole("radio", { name: "Efectivo" })).toHaveAttribute("aria-checked", "true");
    });

    test("editar desde el detalle: el detalle se refresca por detrás y el modal se cierra", async ({
        page,
        request,
    }) => {
        const { api } = await start(page, request);
        const card = await api.create({ name: "Nómina", type: "DEBIT" });
        await page.goto(`/cuentas/${card.id}`);
        await page.getByRole("link", { name: "Editar Nómina" }).click();
        await expect(dialog(page, "Editar cuenta")).toBeVisible();
        await page.getByLabel("Nombre de la cuenta").fill("Nómina BBVA");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Cuenta actualizada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/cuentas/${card.id}`);
        await expect(page.getByRole("heading", { name: "Nómina BBVA", level: 1 })).toBeVisible();
    });

    test("crear desde Inicio actualiza Inicio por detrás", async ({ page, request }) => {
        await start(page, request);
        await page.getByRole("link", { name: "Crear cuenta" }).first().click();
        await expect(page).toHaveURL("/(modal:cuenta/nueva)");
        await page.getByLabel("Nombre de la cuenta").fill("Nómina");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("heading", { name: "Empieza creando una cuenta" })).toHaveCount(0);
    });

    test("cancelar o cerrar con cambios pide confirmación y respeta «Seguir editando»", async ({ page, request }) => {
        await start(page, request);
        await page.goto("/cuentas(modal:cuenta/nueva)");
        await page.getByLabel("Nombre de la cuenta").fill("Algo");
        await page.keyboard.press("Escape");
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Seguir editando" }).click();
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await expect(page.getByLabel("Nombre de la cuenta")).toHaveValue("Algo");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");
    });

    test("Atrás con cambios pregunta y «Seguir editando» conserva el modal y el historial", async ({
        page,
        request,
    }) => {
        await start(page, request);
        await page.goto("/cuentas");
        await page.getByTestId("new-account").click();
        await page.getByLabel("Nombre de la cuenta").fill("Algo");
        await page.goBack();
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
        await expect(page.getByLabel("Nombre de la cuenta")).toHaveValue("Algo");
        await page.goBack();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("el foco queda atrapado en el modal y el fondo no se lee como contenido activo", async ({ page, request }) => {
        await start(page, request);
        await page.goto("/cuentas");
        await page.getByTestId("new-account").click();
        const modal = dialog(page, "Agregar nueva cuenta");
        await expect(modal).toBeVisible();
        for (let index = 0; index < 12; index += 1) {
            await page.keyboard.press("Tab");
            expect(await page.evaluate(() => document.activeElement?.closest("[role='dialog']") !== null)).toBe(true);
        }
    });

    test("un lector no abre los modales", async ({ page, request }) => {
        await start(page, request);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto("/cuentas(modal:cuenta/nueva)");
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("forma del modal: hoja inferior bajo 640 px y diálogo centrado de escritorio, con objetivos táctiles", async ({
        page,
        request,
    }) => {
        await start(page, request);
        await page.goto("/cuentas(modal:cuenta/nueva)");
        const modal = page.getByRole("dialog");
        await expect(modal).toBeVisible();
        await page.waitForTimeout(600);
        const box = await modal.boundingBox();
        const viewport = page.viewportSize();
        expect(box).not.toBeNull();
        if (!box || !viewport) {
            return;
        }
        if (isMobile(page)) {
            expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
        } else {
            expect(box.width).toBeLessThanOrEqual(36 * 16 + 1);
            expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(10);
            expect(box.y).toBeGreaterThan(8);
        }
        // El «Cerrar» del mockup mide 40 px en escritorio y 44 en la hoja móvil.
        await expectTouchTarget(modal.getByRole("button", { name: "Cerrar" }), { minimum: isMobile(page) ? 44 : 40 });
        await expectTouchTarget(page.getByRole("button", { name: "Crear cuenta" }), { axis: "height" });
        await expectTouchTarget(page.getByRole("button", { name: "Cancelar" }), { axis: "height" });
    });

    test("en móvil la hoja se adapta al contenido: Débito más baja que Crédito, nunca más de 92 % y con desplazamiento interno cuando no cabe", async ({
        page,
        request,
    }) => {
        test.skip(!isMobile(page), "La hoja inferior solo existe bajo 640 px");
        await start(page, request);
        const viewport = page.viewportSize();
        const limit = (viewport?.height ?? 0) * 0.92 + 1;
        await page.goto("/cuentas(modal:cuenta/nueva)");
        const modal = page.getByRole("dialog");
        await expect(modal).toBeVisible();
        await page.waitForTimeout(600);
        await page.getByLabel("Nombre de la cuenta").fill("Cuenta de prueba");
        await page.waitForTimeout(600);
        const debit = await modal.boundingBox();
        await page.getByRole("radio", { name: "Crédito" }).click();
        await expect(page.getByLabel("Límite de crédito")).toBeVisible();
        await page.waitForTimeout(600);
        const credit = await modal.boundingBox();
        expect(debit).not.toBeNull();
        expect(credit).not.toBeNull();
        expect(debit?.height ?? 0).toBeLessThan(credit?.height ?? 0);
        expect(credit?.height ?? 0).toBeLessThanOrEqual(limit);
        expect(Math.abs((debit?.y ?? 0) + (debit?.height ?? 0) - (viewport?.height ?? 0))).toBeLessThanOrEqual(1);
        await page.getByRole("radio", { name: "Efectivo" }).click();
        await page.waitForTimeout(600);
        const cash = await modal.boundingBox();
        expect(Math.abs((cash?.height ?? 0) - (debit?.height ?? 0))).toBeLessThanOrEqual(1);

        await page.setViewportSize({ width: viewport?.width ?? 412, height: 420 });
        await page.getByRole("radio", { name: "Crédito" }).click();
        await page.waitForTimeout(600);
        const small = await modal.boundingBox();
        expect(small?.height ?? 0).toBeLessThanOrEqual(420 * 0.92 + 1);
        const scrolls = await modal.evaluate((el) => {
            const body = el.querySelector<HTMLElement>(".overflow-y-auto");
            return body !== null && body.scrollHeight > body.clientHeight;
        });
        expect(scrolls).toBe(true);
        await expect(modal.getByRole("button", { name: "Crear cuenta" })).toBeVisible();
    });

    test("el modal respeta el tema oscuro: el fondo del diálogo no es el del fondo de la página", async ({
        page,
        request,
    }) => {
        await page.addInitScript(() => {
            localStorage.setItem("zx.theme", "dark");
        });
        await start(page, request);
        await page.goto("/cuentas(modal:cuenta/nueva)");
        const modal = page.getByRole("dialog");
        await expect(modal).toBeVisible();
        const colors = await modal.evaluate((element) => ({
            dialog: getComputedStyle(element.querySelector("zx-modal-frame") ?? element).backgroundColor,
            page: getComputedStyle(document.body).backgroundColor,
        }));
        expect(colors.dialog).not.toBe("rgba(0, 0, 0, 0)");
        expect(colors.dialog).not.toBe(colors.page);
    });
});

test.describe("nueva compra a plazos como modal", () => {
    test("un enlace directo sin origen abre el modal con la lista de tarjetas sobre Inicio y recargar lo conserva", async ({
        page,
        request,
    }) => {
        const { api } = await start(page, request);
        await api.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: 10,
            paymentDueDays: 20,
        });
        await page.goto("/(modal:compras/nueva)");
        await expect(dialog(page, "Nueva compra a plazos")).toBeVisible();
        await expect(page.getByRole("radio", { name: /Oro/ })).toHaveAttribute("aria-checked", "true");
        await page.reload();
        await expect(dialog(page, "Nueva compra a plazos")).toBeVisible();
        await expect(page).toHaveURL("/(modal:compras/nueva)");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
    });

    test("un lector no abre el modal de compra", async ({ page, request }) => {
        await start(page, request);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto("/cuentas(modal:compras/nueva)");
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });
});

test.describe("el fondo no se mueve con los modales", () => {
    test("abrir y cerrar el modal conserva el scroll de la lista de cuentas", async ({ page, request }) => {
        const { api } = await start(page, request);
        for (let index = 0; index < 14; index += 1) {
            await api.create({ name: `Cuenta ${String(index + 1).padStart(2, "0")}`, type: "DEBIT" });
        }
        await page.goto("/cuentas");
        await expect(page.getByRole("heading", { name: "Cuenta 14", level: 3 })).toBeVisible();
        const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
        await page.evaluate(() => {
            window.scrollTo(0, Math.floor((document.documentElement.scrollHeight - window.innerHeight) / 2));
        });
        await page.waitForTimeout(200);
        const before = await scrollY();
        expect(before).toBeGreaterThan(100);
        await page
            .locator("[data-testid='add-cash'], [data-testid='new-account']")
            .first()
            .evaluate((el) => {
                (el as HTMLElement).click();
            });
        await expect(dialog(page, "Agregar nueva cuenta")).toBeVisible();
        await page.waitForTimeout(400);
        // Con el modal abierto el bloqueo de scroll fija el html y guarda la posición en `top`.
        const during = await page.evaluate(
            () => window.scrollY || -parseFloat(document.documentElement.style.top || "0"),
        );
        expect(Math.abs(during - before)).toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.waitForTimeout(400);
        expect(Math.abs((await scrollY()) - before)).toBeLessThanOrEqual(1);
    });
});
