import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth } from "./support/accounts";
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
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const background = (page: Page) => page.locator("zx-account-movement-row");

async function seed(page: Page, request: Request) {
    const { api } = await start(page, request);
    const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
    const ahorro = await api.create({ name: "Ahorro", type: "DEBIT" });
    await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
    await api.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 20_000, description: "Súper" });
    return { api, nomina, ahorro };
}

test.describe("movimientos como modal: orígenes", () => {
    test("desde Inicio: «Registrar > Movimiento» abre el modal sobre el tablero, que sigue montado, y «Cancelar» vuelve a «/»", async ({
        page,
        request,
    }) => {
        await seed(page, request);
        await page.goto("/");
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByTestId("register-menu").filter({ visible: true }).click();
        await page.getByRole("link", { name: "Movimiento", exact: true }).click();
        await expect(page).toHaveURL("/(modal:movimiento/nuevo)");
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await expect(page.getByRole("radio", { name: "Egreso", exact: true })).toBeFocused();
        await expect(page.locator("zx-dashboard-accounts")).toBeAttached();
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("desde /movimientos: «Editar» abre el modal con los datos y al guardar la lista se actualiza sin salir de la página", async ({
        page,
        request,
    }) => {
        await seed(page, request);
        await page.goto("/movimientos");
        await expect(background(page)).toHaveCount(2);
        await background(page)
            .filter({ hasText: "Súper" })
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await expect(page).toHaveURL(/\/movimientos\(modal:movimiento\/[0-9a-f-]{36}\/editar;cuenta=[0-9a-f-]{36}\)$/);
        await expect(dialog(page, "Editar movimiento")).toBeVisible();
        await expect(dialog(page, "Editar movimiento").getByLabel("Descripción")).toHaveValue("Súper");
        await page.getByLabel("Monto").fill("350");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Movimiento actualizado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/movimientos");
        await expect(background(page).filter({ hasText: "Súper" })).toContainText("Egreso de $350.00");
    });

    test("desde el detalle de una cuenta: «Registrar movimiento» abre el modal con la cuenta elegida y al guardar el saldo cambia", async ({
        page,
        request,
    }) => {
        const { nomina } = await seed(page, request);
        await page.goto(`/cuentas/${nomina.id}`);
        if (isMobile(page)) {
            await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id};fija=1)`);
        } else {
            await page.getByRole("link", { name: "Registrar movimiento" }).first().click();
        }
        await expect(page).toHaveURL(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id};fija=1)`);
        await expect(page.getByTestId("locked-account")).toContainText("Nómina");
        await expect(page.getByRole("radio", { name: /Nómina/ })).toHaveCount(0);
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(page.getByTestId("balance-card")).toContainText("$700.00");
    });

    test("desde la pestaña Ciclo de una tarjeta: «Transferir» abre el modal con Transferencia y la tarjeta de origen", async ({
        page,
        request,
    }) => {
        const { api } = await seed(page, request);
        const visa = await api.create({ name: "Visa Oro", type: "CREDIT", creditLimitInCents: 500_000, cutOffDay: 18 });
        await page.goto(`/cuentas/${visa.id}`);
        const transfer = page.getByTestId("transfer-movement");
        test.skip(isMobile(page), "«Transferir» de la pestaña Ciclo no se dibuja bajo 768 px");
        await transfer.click();
        await expect(page).toHaveURL(
            new RegExp(`/cuentas/${visa.id}\\(modal:movimiento/nuevo;cuenta=${visa.id};fija=1;tipo=TRANSFERENCIA\\)`),
        );
        await expect(page.getByRole("radio", { name: "Transferencia", exact: true })).toHaveAttribute(
            "aria-checked",
            "true",
        );
        await expect(page.getByLabel("Cuenta de destino")).toBeVisible();
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page).toHaveURL(`/cuentas/${visa.id}`);
    });
});

test.describe("movimientos como modal: navegación y cierre", () => {
    test("Atrás cierra el modal, recargar lo conserva y un enlace directo sin origen abre sobre Inicio", async ({
        page,
        request,
    }) => {
        await seed(page, request);
        await page.goto("/movimientos");
        await page.goto("/movimientos(modal:movimiento/nuevo)");
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await page.reload();
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await expect(page).toHaveURL("/movimientos(modal:movimiento/nuevo)");
        await page.goBack();
        await expect(page.getByRole("dialog")).toHaveCount(0);

        await page.goto("/(modal:movimiento/nuevo)");
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await page.getByRole("button", { name: "Cerrar" }).click();
        await expect(page).toHaveURL("/");
    });

    test("los enlaces anteriores abren el modal sobre su origen", async ({ page, request }) => {
        const { nomina } = await seed(page, request);
        await page.goto(`/movimientos/nuevo?cuenta=${nomina.id}&tipo=INGRESO`);
        await expect(page).toHaveURL(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id};tipo=INGRESO)`);
        await expect(page.getByRole("radio", { name: "Ingreso", exact: true })).toHaveAttribute("aria-checked", "true");

        await page.goto("/movimientos/nuevo?origen=movimientos&volver=tipo%3DEGRESO");
        await expect(page).toHaveURL("/movimientos(modal:movimiento/nuevo)?tipo=EGRESO");

        await page.goto("/movimientos/nuevo?origen=inicio");
        await expect(page).toHaveURL("/(modal:movimiento/nuevo)");

        await page.goto("/movimientos/nuevo");
        await expect(page).toHaveURL("/movimientos(modal:movimiento/nuevo)");
    });

    test("Escape y el velo cierran sin preguntar si no hay cambios; con datos escritos preguntan y respetan «Seguir editando»", async ({
        page,
        request,
    }) => {
        const { nomina } = await seed(page, request);
        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);

        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        await page.mouse.click(4, 4);
        await expect(page.getByRole("dialog")).toHaveCount(0);

        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        await page.getByLabel("Monto").fill("10");
        await page.keyboard.press("Escape");
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar el movimiento?" });
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Seguir editando" }).click();
        await expect(page.getByLabel("Monto")).toHaveValue("10");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
    });

    test("el foco queda atrapado en el modal y el fondo no se lee como contenido activo", async ({ page, request }) => {
        const { nomina } = await seed(page, request);
        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        for (let index = 0; index < 40; index += 1) {
            await page.keyboard.press("Tab");
            const inside = await page.evaluate(() => document.activeElement?.closest("[role='dialog']") !== null);
            expect(inside).toBe(true);
        }
        await expect(page.getByRole("heading", { name: "Nómina", level: 1 })).toHaveCount(0);
    });

    test("abrir y cerrar el modal no mueve el fondo", async ({ page, request }) => {
        const { api, nomina } = await seed(page, request);
        for (let index = 0; index < 24; index += 1) {
            await api.addMovement(nomina.id, {
                type: "EXPENSE",
                amountInCents: 100,
                description: `Gasto ${String(index + 1).padStart(2, "0")}`,
            });
        }
        await page.goto("/movimientos");
        await expect(background(page).first()).toBeVisible();
        await page.evaluate(() => {
            window.scrollTo(0, Math.floor((document.documentElement.scrollHeight - window.innerHeight) / 2));
        });
        await page.waitForTimeout(200);
        const before = await scrollY(page);
        expect(before).toBeGreaterThan(100);
        await background(page)
            .first()
            .getByRole("link", { name: /^Editar movimiento/ })
            .evaluate((el) => {
                (el as HTMLElement).click();
            });
        await expect(dialog(page, "Editar movimiento")).toBeVisible();
        await page.waitForTimeout(400);
        const during = await page.evaluate(
            () => window.scrollY || -parseFloat(document.documentElement.style.top || "0"),
        );
        expect(Math.abs(during - before)).toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.waitForTimeout(400);
        expect(Math.abs((await scrollY(page)) - before)).toBeLessThanOrEqual(1);
    });
});

test.describe("movimientos como modal: actualización del origen", () => {
    test("crear un movimiento desde el detalle de una tarjeta actualiza la deuda cargada sin recargar", async ({
        page,
        request,
    }, info) => {
        test.skip(
            info.project.name === "mobile",
            "La cabecera de tarjeta móvil no trae la tarjeta de crédito disponible",
        );
        const { api } = await seed(page, request);
        const visa = await api.create({ name: "Visa Oro", type: "CREDIT", creditLimitInCents: 500_000, cutOffDay: 18 });
        await page.goto(`/cuentas/${visa.id}(modal:movimiento/nuevo;cuenta=${visa.id})`);
        await page.getByLabel("Monto").fill("1,000");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(toast(page, "Movimiento registrado.")).toBeVisible();
        await expect(page).toHaveURL(`/cuentas/${visa.id}`);
        await expect(page.getByTestId("available-card")).toContainText("$4,000.00");
    });

    test("con la fecha de asiento un gasto del estado cerrado pasa al ciclo en curso", async ({ page, request }) => {
        const cutOffDay = dayOfMonth(civilToday(-1));
        test.skip(cutOffDay > 28, "El día de corte máximo es 28");
        const { api } = await start(page, request);
        const visa = await api.create({
            name: "Visa Oro",
            type: "CREDIT",
            creditLimitInCents: 500_000,
            cutOffDay,
            paymentDueDays: 20,
        });
        await api.addMovement(visa.id, {
            type: "EXPENSE",
            amountInCents: 50_000,
            description: "Cena",
            date: civilNoon(-5),
        });
        if (isMobile(page)) {
            await page.setViewportSize({ width: 360, height: 800 });
        }
        await page.goto(`/cuentas/${visa.id}`);
        await expect(page.getByTestId("statement-payable")).toContainText("$500.00");
        const [movement] = await api.movements(visa.id);
        await page.goto(`/cuentas/${visa.id}(modal:movimiento/${movement.id}/editar;cuenta=${visa.id})`);
        const posted = page.getByLabel("Fecha de asiento");
        await expect(posted).toBeVisible();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        ).toBeLessThanOrEqual(0);
        const form = dialog(page, "Editar movimiento");
        expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
        await posted.fill(civilToday());
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Movimiento actualizado.")).toBeVisible();
        await expect(page).toHaveURL(`/cuentas/${visa.id}`);
        await expect(page.getByTestId("statement-payable")).toContainText("$0.00");
        await expect(page.getByTestId("statement-unbilled")).toContainText("$500.00");
    });

    test("crear desde /cuentas actualiza los saldos de la lista", async ({ page, request }) => {
        const { nomina } = await seed(page, request);
        await page.goto(`/cuentas(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("heading", { name: "Nómina", level: 3 })).toBeVisible();
        await expect(page.locator("main")).toContainText("$700.00");
    });
});

test.describe("movimientos como modal: hoja en móvil", () => {
    test("la hoja se adapta al contenido: Transferencia es más alta que Egreso, nunca pasa del 92 % y queda pegada abajo", async ({
        page,
        request,
    }) => {
        test.skip(!isMobile(page), "La hoja inferior solo existe bajo 640 px");
        const { nomina } = await seed(page, request);
        const viewport = page.viewportSize();
        const limit = (viewport?.height ?? 0) * 0.92 + 1;
        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        const modal = page.getByRole("dialog");
        await expect(modal).toBeVisible();
        await page.waitForTimeout(600);
        const expense = await modal.boundingBox();
        await page.getByRole("radio", { name: "Transferencia", exact: true }).click();
        await expect(page.getByLabel("Cuenta de destino")).toBeVisible();
        await page.waitForTimeout(600);
        const transfer = await modal.boundingBox();
        expect(expense).not.toBeNull();
        expect(transfer).not.toBeNull();
        expect(transfer?.height ?? 0).toBeGreaterThan(expense?.height ?? 0);
        expect(transfer?.height ?? 0).toBeLessThanOrEqual(limit);
        expect(Math.abs((transfer?.y ?? 0) + (transfer?.height ?? 0) - (viewport?.height ?? 0))).toBeLessThanOrEqual(1);
        await expect(page.getByText("Tipo", { exact: true })).toBeVisible();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        ).toBeLessThanOrEqual(0);
    });

    test("en escritorio el modal es una tarjeta centrada con título y subtítulo del diseño", async ({
        page,
        request,
    }) => {
        test.skip(isMobile(page), "El modal centrado solo existe desde 640 px");
        const { nomina } = await seed(page, request);
        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id})`);
        const modal = dialog(page, "Nuevo movimiento");
        await expect(modal).toBeVisible();
        await expect(modal).toContainText("Registra un ingreso, un egreso o una transferencia entre tus cuentas.");
        await expect(modal.getByText("Tipo de movimiento", { exact: true })).toBeVisible();
        await expect(modal.getByText("Opcional.")).toBeVisible();
        const box = await modal.boundingBox();
        const overlay = await page.evaluate(() => {
            const rect = document.querySelector(".cdk-overlay-container")?.getBoundingClientRect();
            return rect ? { x: rect.x, width: rect.width } : null;
        });
        expect(box).not.toBeNull();
        expect(overlay).not.toBeNull();
        expect(
            Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - ((overlay?.x ?? 0) + (overlay?.width ?? 0) / 2)),
        ).toBeLessThanOrEqual(2);
    });
});

test.describe("movimientos y compras a plazos: cuenta fija", () => {
    const origin = (page: Page) => page.getByRole("radiogroup", { name: /^Cuenta( de origen)?$/ });

    test("desde el detalle de una cuenta la cuenta llega fija y solo en lectura; desde /movimientos hay que elegirla", async ({
        page,
        request,
    }) => {
        const { nomina } = await seed(page, request);
        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id};fija=1)`);
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await expect(page.getByTestId("locked-account")).toContainText("Nómina");
        await expect(origin(page)).toHaveCount(0);
        await expect(page.getByRole("radio", { name: /Ahorro/ })).toHaveCount(0);
        await page.getByLabel("Monto").fill("10");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);

        await page.goto("/movimientos(modal:movimiento/nuevo)");
        await expect(dialog(page, "Nuevo movimiento")).toBeVisible();
        await expect(page.getByTestId("locked-account")).toHaveCount(0);
        await expect(origin(page).getByRole("radio")).toHaveCount(2);
    });

    test("desde el detalle de una tarjeta: «Transferir» fija el origen y el destino sigue libre sin la tarjeta", async ({
        page,
        request,
    }) => {
        test.skip(isMobile(page), "«Transferir» de la pestaña Ciclo no se dibuja bajo 768 px");
        const { api } = await seed(page, request);
        const visa = await api.create({ name: "Visa Oro", type: "CREDIT", creditLimitInCents: 500_000, cutOffDay: 18 });
        await page.goto(`/cuentas/${visa.id}`);
        await page.getByTestId("transfer-movement").click();
        await expect(page.getByTestId("locked-account")).toContainText("Visa Oro");
        const destination = page.getByRole("radiogroup", { name: "Cuenta de destino" });
        await expect(destination.getByRole("radio")).toHaveCount(2);
        await expect(destination.getByRole("radio", { name: /Visa Oro/ })).toHaveCount(0);
        await destination.getByRole("radio", { name: /Ahorro/ }).click();
        await expect(destination.getByRole("radio", { name: /Ahorro/ })).toHaveAttribute("aria-checked", "true");
    });

    test("la compra a plazos llega con la tarjeta fija desde su detalle y sin fijar desde /movimientos", async ({
        page,
        request,
    }) => {
        const { api } = await seed(page, request);
        const visa = await api.create({ name: "Visa Oro", type: "CREDIT", creditLimitInCents: 500_000, cutOffDay: 18 });
        await api.create({ name: "Azul", type: "CREDIT", creditLimitInCents: 300_000, cutOffDay: 10 });
        await page.goto(`/cuentas/${visa.id}(modal:tarjeta/${visa.id}/nueva-compra)`);
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.getByTestId("locked-card")).toContainText("Visa Oro");
        await expect(page.getByRole("radio", { name: /Azul/ })).toHaveCount(0);

        await page.goto("/movimientos(modal:compras/nueva)?vista=plazos");
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.getByTestId("locked-card")).toHaveCount(0);
        await expect(page.getByRole("radiogroup", { name: "Tarjeta" }).getByRole("radio")).toHaveCount(2);
    });

    test("en móvil la hoja de transferencia con origen fijo no pasa del 92 %", async ({ page, request }) => {
        test.skip(!isMobile(page), "La hoja inferior solo existe bajo 640 px");
        const { nomina } = await seed(page, request);
        const limit = (page.viewportSize()?.height ?? 0) * 0.92 + 1;
        await page.goto(`/cuentas/${nomina.id}(modal:movimiento/nuevo;cuenta=${nomina.id};fija=1;tipo=TRANSFERENCIA)`);
        const modal = page.getByRole("dialog");
        await expect(page.getByTestId("locked-account")).toBeVisible();
        await page.waitForTimeout(600);
        const box = await modal.boundingBox();
        expect(box?.height ?? 0).toBeLessThanOrEqual(limit);
    });
});
