import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { contrast } from "./support/contrast";
import { newUser, registerViaApi } from "./support/users";
import { controlMin, expectTouchTarget } from "./support/geometry";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    return { user, api };
}

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url: string) {
    await signIn(page, user);
    await page.goto(url);
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const rows = (page: Page) => page.locator("zx-account-movement-row");
const metrics = (page: Page) => page.getByTestId("balance-card");
const counter = (page: Page) => page.locator("zx-movements-section [aria-live='polite']").first();
const MOBILE_HIDES_ACTIONS =
    "En móvil (detalle_de_cuenta_d_bito_m_vil) las filas solo traen «Editar» y «Registrar deuda»; «Eliminar», «Más filtros» y el pie «Ver los N anteriores» son de escritorio";
const chip = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const moreFilters = (page: Page) => page.getByRole("button", { name: "Más filtros" });

async function registerMovement(page: Page, project: string, accountId: string) {
    if (project === "mobile") {
        await page.goto(`/movimientos/nuevo?cuenta=${accountId}`);
        return;
    }
    await page.getByRole("link", { name: "Registrar movimiento" }).first().click();
}

function recordAnimations(page: Page) {
    return page.addInitScript(() => {
        const names: string[] = [];
        (window as unknown as { __anim: string[] }).__anim = names;
        document.addEventListener("animationstart", (event) => {
            names.push(event.animationName);
        });
    });
}

const modalOf = (accountId: string, params = `;cuenta=${accountId}`) =>
    `/cuentas/${accountId}(modal:movimiento/nuevo${params})`;
const destinationGroup = (page: Page) => page.getByRole("radiogroup", { name: "Cuenta de destino" });
const destination = (page: Page, name: string) => destinationGroup(page).getByRole("radio", { name: new RegExp(name) });
const cancel = (page: Page) => page.getByRole("button", { name: "Cancelar" });

const animations = (page: Page) => page.evaluate(() => (window as unknown as { __anim: string[] }).__anim);

test.describe("movimientos", () => {
    test("el detalle sin movimientos muestra el vacío y «Registrar movimiento» abre el formulario con la cuenta elegida", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(page.getByRole("heading", { name: "Movimientos de Nómina", level: 2 })).toBeVisible();
        await expect(page.getByText("Esta cuenta aún no tiene movimientos")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("link", { name: "Registrar movimiento" }).click();
        await expect(page).toHaveURL(modalOf(nomina.id, `;cuenta=${nomina.id};fija=1`));
        await expect(page.getByRole("dialog", { name: "Nuevo movimiento" })).toBeVisible();
        await expect(page.getByTestId("locked-account")).toContainText("Nómina");
        await expect(page.getByRole("radio", { name: "Egreso", exact: true })).toHaveAttribute("aria-checked", "true");
        await expect(page.getByLabel("Fecha")).not.toHaveValue("");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("ingreso y egreso desde la interfaz actualizan el saldo y agregan su fila", async ({
        page,
        request,
    }, info) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}&tipo=INGRESO`);
        const bodies: unknown[] = [];
        page.on("request", (req) => {
            if (req.method() === "POST" && req.url().endsWith(`/cuentas/${nomina.id}/movimientos`)) {
                bodies.push(req.postDataJSON());
            }
        });

        await page.getByLabel("Monto").fill("1,000");
        await page.getByLabel("Descripción").fill("Quincena");
        await page.getByRole("button", { name: "Registrar ingreso" }).click();
        await expect(toast(page, "Movimiento registrado.")).toBeVisible();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$1,000.00");
        await expect(rows(page)).toHaveCount(1);
        await expect(rows(page).first()).toContainText("Quincena");
        await expect(rows(page).first()).toContainText("Ingreso de $1,000.00");
        await expect(rows(page).first()).toContainText("Hoy");

        await registerMovement(page, info.project.name, nomina.id);
        await page.getByLabel("Monto").fill("250.50");
        await page.getByLabel("Descripción").fill("Súper");
        await page.getByLabel("Categoría").selectOption({ label: "Supermercado" });
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$749.50");
        await expect(rows(page)).toHaveCount(2);
        await expect(rows(page).first()).toContainText("Egreso de $250.50");
        await expect(rows(page).first()).toContainText("Supermercado");
        expect(bodies).toEqual([
            { type: "INCOME", amountInCents: 100_000, description: "Quincena" },
            { type: "EXPENSE", amountInCents: 25_050, description: "Súper", category: "GROCERIES" },
        ]);
    });

    test("la transferencia aparece como enviada y como recibida y mueve ambos saldos", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        const ahorro = await api.create({ name: "Ahorro", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 500_000, description: "Fondeo" });
        await open(page, user, `/cuentas/${nomina.id}`);
        await page.getByRole("link", { name: "Transferir" }).click();
        await expect(page).toHaveURL(modalOf(nomina.id, `;cuenta=${nomina.id};fija=1;tipo=TRANSFERENCIA`));
        await expect(page.getByRole("radio", { name: "Transferencia", exact: true })).toHaveAttribute(
            "aria-checked",
            "true",
        );
        await expect(page.getByLabel("Categoría")).toHaveCount(0);
        await destination(page, "Ahorro").click();
        await page.getByLabel("Monto").fill("1,200");
        await page.getByRole("button", { name: "Registrar transferencia" }).click();
        await expect(toast(page, "Movimiento registrado.")).toBeVisible();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$3,800.00");
        await expect(rows(page).first()).toContainText("Transferencia a Ahorro");
        await expect(rows(page).first()).toContainText("Transferencia enviada de $1,200.00");

        await page.goto(`/cuentas/${ahorro.id}`);
        await expect(metrics(page)).toContainText("$1,200.00");
        await expect(rows(page)).toHaveCount(1);
        await expect(rows(page).first()).toContainText("Transferencia de Nómina");
        await expect(rows(page).first()).toContainText("Transferencia recibida de $1,200.00");
    });

    test("un egreso mayor que el saldo muestra el aviso, marca «Monto» y conserva lo escrito", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}`);
        await page.getByLabel("Monto").fill("5,000");
        await page.getByLabel("Descripción").fill("Compra grande");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByRole("alert")).toHaveText(/Saldo insuficiente en «Nómina». Disponible: \$1,000.00./);
        const amount = page.getByLabel("Monto");
        await expect(amount).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByText("El monto es mayor que el saldo disponible.")).toBeVisible();
        await expect(amount).toHaveValue("5,000");
        await expect(page.getByLabel("Descripción")).toHaveValue("Compra grande");
        await expect(page).toHaveURL(/\(modal:movimiento\/nuevo/);
        await amount.fill("500");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$500.00");
    });

    test("un egreso que excede el límite de crédito muestra el aviso de límite", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const oro = await api.create({ name: "Oro", type: "CREDIT", creditLimitInCents: 400_000, cutOffDay: 18 });
        await open(page, user, `/movimientos/nuevo?cuenta=${oro.id}`);
        await expect(page.getByRole("radio", { name: /Oro/ })).toContainText("$4,000.00");
        await page.getByLabel("Monto").fill("5,000");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByRole("alert")).toHaveText(
            /Excede el límite de crédito de «Oro». Crédito disponible: \$4,000.00./,
        );
        await expect(page.getByText("El monto es mayor que el crédito disponible.")).toBeVisible();
        await expect(page.getByLabel("Monto")).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByLabel("Monto")).toHaveValue("5,000");
    });

    test("una transferencia saliente mayor que el saldo muestra el aviso de saldo con el importe de la respuesta", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.create({ name: "Ahorro", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}&tipo=TRANSFERENCIA`);
        await destination(page, "Ahorro").click();
        await page.getByLabel("Monto").fill("5,000");
        await page.getByRole("button", { name: "Registrar transferencia" }).click();
        await expect(page.getByRole("alert")).toHaveText(/Saldo insuficiente en «Nómina». Disponible: \$1,000.00./);
        await expect(page.getByLabel("Monto")).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByText("El monto es mayor que el saldo disponible.")).toBeVisible();
        await expect(page.getByLabel("Monto")).toHaveValue("5,000");
    });

    test("la validación del cliente no llama a la API y enfoca el primer campo inválido", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await api.create({ name: "Ahorro", type: "DEBIT" });
        await open(page, user, "/movimientos/nuevo");
        let posts = 0;
        page.on("request", (req) => {
            if (req.method() === "POST") {
                posts += 1;
            }
        });
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByText("Escribe un monto mayor que cero, por ejemplo 1,250.50.")).toBeVisible();
        await expect(page.getByLabel("Monto")).toBeFocused();
        await page.getByLabel("Monto").fill("10");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByText("Elige la cuenta de origen.")).toBeVisible();
        await expect(page.getByRole("radio", { name: /Nómina/ })).toBeFocused();
        expect(posts).toBe(0);
    });

    test("sin cuentas el formulario invita a crear una", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user, "/movimientos/nuevo");
        await expect(page.getByRole("dialog").getByText("Primero crea una cuenta")).toBeVisible();
        await page.getByRole("link", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/movimientos(modal:cuenta/nueva)");
    });

    test("con una sola cuenta «Transferencia» no está disponible", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await open(page, user, "/movimientos/nuevo");
        await expect(page.getByRole("radio", { name: "Transferencia", exact: true })).toBeDisabled();
        await expect(page.getByText("Necesitas al menos dos cuentas para transferir.")).toBeVisible();
    });

    test("salir del formulario con datos escritos pide confirmar y respeta la respuesta", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}`);
        await page.getByLabel("Monto").fill("10");
        await cancel(page).click();
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toContainText("¿Descartar el movimiento?");
        await dialog.getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL(/\(modal:movimiento\/nuevo/);
        await expect(page.getByLabel("Monto")).toHaveValue("10");
        await cancel(page).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
    });
});

test.describe("movimientos: filtros y paginación", () => {
    async function seed(page: Page, request: Request) {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        const ahorro = await api.create({ name: "Ahorro", type: "DEBIT" });
        const at = (day: string) => `${day}T12:00:00-06:00`;
        await api.addMovement(nomina.id, {
            type: "INCOME",
            amountInCents: 100_000,
            description: "Quincena",
            date: at("2026-10-02"),
        });
        await api.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 5000,
            description: "Súper",
            category: "GROCERIES",
            date: at("2026-10-05"),
        });
        await api.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 7000,
            description: "Alquiler",
            category: "RENT",
            date: at("2026-10-20"),
        });
        await api.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 1000,
            description: "Café",
            date: at("2026-11-15"),
        });
        await api.addMovement(nomina.id, {
            type: "TRANSFER",
            amountInCents: 10_000,
            destinationAccountId: ahorro.id,
            date: at("2026-10-10"),
        });
        return { user, nomina };
    }

    test("filtra por tipo, categoría y rango, y «Todos» restablece", async ({ page, request }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(rows(page)).toHaveCount(5);
        await expect(counter(page)).toHaveText("5 movimientos");

        await chip(page, "Ingresos").click();
        await expect(rows(page)).toHaveCount(1);
        await expect(counter(page)).toHaveText("1 resultado");
        await expect(chip(page, "Ingresos")).toHaveAttribute("aria-pressed", "true");
        await expect(page).toHaveURL(`/cuentas/${nomina.id}?tipo=INGRESO`);

        await chip(page, "Egresos").click();
        await expect(rows(page)).toHaveCount(3);
        await moreFilters(page).click();
        await page.getByLabel("Categoría").selectOption({ label: "Renta" });
        await expect(rows(page)).toHaveCount(1);
        await expect(rows(page).first()).toContainText("Alquiler");
        await expect(page).toHaveURL(`/cuentas/${nomina.id}?tipo=EGRESO&categoria=RENT`);

        await chip(page, "Transferencias").click();
        await expect(page.getByLabel("Categoría")).toBeDisabled();
        await expect(rows(page)).toHaveCount(1);
        await expect(rows(page).first()).toContainText("Transferencia a Ahorro");

        await chip(page, "Todos").click();
        await expect(rows(page)).toHaveCount(5);
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);

        await page.getByLabel("Desde").fill("2026-10-01");
        await page.getByLabel("Hasta").fill("2026-10-05");
        await expect(rows(page)).toHaveCount(2);
        await expect(rows(page).filter({ hasText: "Súper" })).toHaveCount(1);
        await expect(rows(page).filter({ hasText: "Quincena" })).toHaveCount(1);
    });

    test("un rango invertido muestra el error y no pide la lista", async ({ page, request }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(rows(page)).toHaveCount(5);
        await moreFilters(page).click();
        let lists = 0;
        page.on("request", (req) => {
            if (req.method() === "GET" && /\/api\/v1\/cuentas\/[^/]+\/movimientos/.test(req.url())) {
                lists += 1;
            }
        });
        await page.getByLabel("Desde").fill("2026-10-10");
        await page.getByLabel("Hasta").fill("2026-10-01");
        await expect(page.getByText("La fecha inicial no puede ser posterior a la final.")).toBeVisible();
        await expect(page.getByLabel("Hasta")).toHaveAttribute("aria-invalid", "true");
        expect(lists).toBe(1);
    });

    test("recargar la página conserva los filtros de la URL", async ({ page, request }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}?tipo=EGRESO&categoria=RENT`);
        await expect(rows(page)).toHaveCount(1);
        await page.reload();
        await expect(rows(page)).toHaveCount(1);
        await expect(chip(page, "Egresos")).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByLabel("Categoría")).toHaveValue("RENT");
        await expect(moreFilters(page)).toHaveAttribute("aria-expanded", "true");
    });

    test("sin resultados con filtros ofrece «Limpiar filtros»", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100, description: "Uno" });
        await open(page, user, `/cuentas/${nomina.id}`);
        await chip(page, "Transferencias").click();
        await expect(page.getByText("Ningún movimiento coincide con los filtros")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("button", { name: "Limpiar filtros" }).click();
        await expect(rows(page)).toHaveCount(1);
    });

    test("más de 20 movimientos se paginan de 20 en 20 con el paginador y sin «pagina» en la URL", async ({
        page,
        request,
    }, info) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        for (let index = 1; index <= 45; index++) {
            await api.addMovement(nomina.id, {
                type: "INCOME",
                amountInCents: 100,
                description: `Ingreso ${String(index)}`,
            });
        }
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(rows(page)).toHaveCount(20);
        await expect(counter(page)).toHaveText("45 movimientos");
        await expect(page.getByRole("navigation", { name: "Paginación de movimientos" })).toBeVisible();
        await expect(page.getByText(/Ver los \d+ anteriores/)).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Anterior" })).toBeDisabled();
        await expectTouchTarget(page.getByRole("button", { name: "Siguiente" }), {
            axis: "height",
            minimum: controlMin(info.project.name),
        });

        await page.getByRole("button", { name: "Siguiente" }).click();
        await expect(rows(page)).toHaveCount(20);
        await expect(page.getByRole("heading", { name: "Movimientos de Nómina", level: 2 })).toBeFocused();
        await page.getByRole("button", { name: "Siguiente" }).click();
        await expect(rows(page)).toHaveCount(5);
        await expect(page.getByRole("button", { name: "Siguiente" })).toBeDisabled();
        const texts = await rows(page).allTextContents();
        expect(new Set(texts).size).toBe(5);
        await expect(page).not.toHaveURL(/pagina=/);

        await page.getByRole("button", { name: "Anterior" }).click();
        await expect(rows(page)).toHaveCount(20);
        await chip(page, "Ingresos").click();
        await expect(rows(page)).toHaveCount(20);
        await expect(page.getByRole("button", { name: "Anterior" })).toBeDisabled();
        await page.reload();
        await expect(rows(page)).toHaveCount(20);
    });

    test("un error 500 de la lista no oculta las métricas y «Reintentar» recupera", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Uno" });
        let failures = 1;
        await page.route(`**/api/v1/cuentas/${nomina.id}/movimientos*`, (route) => {
            if (failures > 0) {
                failures -= 1;
                return route.fulfill({
                    status: 500,
                    contentType: "application/json",
                    body: JSON.stringify({ error: { code: "internal_server_error", message: "x" } }),
                });
            }
            return route.continue();
        });
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(page.locator("zx-movements-section").getByRole("button", { name: "Reintentar" })).toBeVisible();
        await expect(metrics(page)).toContainText("$1,000.00");
        await page.locator("zx-movements-section").getByRole("button", { name: "Reintentar" }).click();
        await expect(rows(page)).toHaveCount(1);
    });
});

test.describe("movimientos: movimiento y temas", () => {
    test("al volver al detalle la cifra que cambió se resalta con zx-value-flash", async ({ page, request }, info) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await recordAnimations(page);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$0.00");
        await registerMovement(page, info.project.name, nomina.id);
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByRole("alert")).toBeVisible();
        await cancel(page).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(metrics(page)).toContainText("$0.00");
        expect(await animations(page)).not.toContain("zx-value-flash");

        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 50_000, description: "Fondeo" });
        await page.goto(`/movimientos/nuevo?cuenta=${nomina.id}&tipo=INGRESO`);
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Registrar ingreso" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$600.00");
        await expect.poll(() => animations(page)).toContain("zx-value-flash");
    });

    test("el bloque «Más filtros» entra y sale con el movimiento de paneles", async ({ page, request }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await recordAnimations(page);
        await open(page, user, `/cuentas/${nomina.id}`);
        await moreFilters(page).click();
        await expect(page.getByLabel("Categoría")).toBeVisible();
        await expect.poll(() => animations(page)).toContain("zx-pane-grow");
        await moreFilters(page).click();
        await expect.poll(() => animations(page)).toContain("zx-pane-shrink");
        await expect(page.getByLabel("Categoría")).toHaveCount(0);
    });

    test("los campos exclusivos del formulario entran y salen al cambiar de tipo", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.create({ name: "Ahorro", type: "DEBIT" });
        await recordAnimations(page);
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}`);
        expect(await animations(page)).not.toContain("zx-pane-grow");
        await page.getByRole("radio", { name: "Transferencia", exact: true }).click();
        await expect(page.getByLabel("Cuenta de destino")).toBeVisible();
        await expect.poll(() => animations(page)).toContain("zx-pane-grow");
        await expect(page.getByLabel("Categoría")).toHaveCount(0);
        await page.getByRole("radio", { name: "Ingreso", exact: true }).click();
        await expect(page.getByLabel("Categoría")).toBeVisible();
        await expect(page.getByLabel("Cuenta de destino")).toHaveCount(0);
    });

    test("con movimiento reducido la lista, los filtros, el formulario y las cifras siguen operables sin traslación", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.create({ name: "Ahorro", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Quincena" });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await recordAnimations(page);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(rows(page)).toHaveCount(1);
        expect(
            await rows(page)
                .first()
                .evaluate((el) => getComputedStyle(el).animationName),
        ).toBe("zx-fade-in");
        expect(
            await rows(page)
                .first()
                .evaluate((el) => getComputedStyle(el).transform),
        ).toBe("none");

        await moreFilters(page).click();
        await expect(page.getByLabel("Categoría")).toBeVisible();
        const pane = page.locator("zx-movement-filters .zx-pane");
        expect(await pane.evaluate((el) => getComputedStyle(el).animationName)).toBe("zx-fade-in");
        await chip(page, "Egresos").click();
        await expect(page.getByText("Ningún movimiento coincide con los filtros")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("button", { name: "Limpiar filtros" }).click();
        await expect(rows(page)).toHaveCount(1);

        await page.getByRole("link", { name: "Transferir" }).click();
        await destination(page, "Ahorro").click();
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Registrar transferencia" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$900.00");
        await expect.poll(() => animations(page)).toContain("zx-value-flash");
        const names = await animations(page);
        expect(names.some((name) => /zx-pane-(grow|in-left)/.test(name))).toBe(false);
    });

    for (const dark of [false, true]) {
        test(`la lista, los filtros y el formulario no desbordan y se leen en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }, info) => {
            const mobile = info.project.name === "mobile";
            const { user, api } = await start(page, request);
            const nomina = await api.create({
                name: "Nómina con un nombre bastante largo para probar el ajuste de la lista",
                type: "DEBIT",
            });
            const oro = await api.create({
                name: "Tarjeta Oro",
                type: "CREDIT",
                creditLimitInCents: 4_000_000,
                cutOffDay: 18,
            });
            await api.addMovement(nomina.id, {
                type: "INCOME",
                amountInCents: 5_000_000,
                description:
                    "Una descripción muy larga que debería partirse en varias líneas sin desbordar la pantalla",
                category: "OTHER",
            });
            await api.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 125_000, description: "Súper" });
            await api.addMovement(nomina.id, {
                type: "TRANSFER",
                amountInCents: 10_000,
                destinationAccountId: oro.id,
            });
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user, `/cuentas/${nomina.id}`);
            await expect(rows(page)).toHaveCount(3);
            if (!mobile) {
                await moreFilters(page).click();
                await expect(page.getByLabel("Categoría")).toBeVisible();
            }
            expect(await overflow(page)).toBeLessThanOrEqual(0);

            const income = rows(page).filter({ hasText: "Ingreso de" }).locator("span.font-mono");
            const expense = rows(page).filter({ hasText: "Egreso de" }).locator("span.font-mono");
            const surface = await page
                .locator("zx-movements-section section")
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            for (const amount of [income, expense]) {
                const color = await amount.evaluate((el) => getComputedStyle(el).color);
                expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
            }
            const active = chip(page, "Todos");
            const pill = await active.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(pill.color, pill.background)).toBeGreaterThanOrEqual(4.5);
            for (const control of mobile ? [chip(page, "Egresos")] : [chip(page, "Egresos"), moreFilters(page)]) {
                await expectTouchTarget(control, { axis: "height", minimum: controlMin(info.project.name) });
            }

            await page.goto(`/movimientos/nuevo?cuenta=${nomina.id}&tipo=TRANSFERENCIA`);
            await expect(page.getByLabel("Cuenta de destino")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const card = page
                .getByRole("radiogroup", { name: /^Cuenta( de origen)?$/ })
                .getByRole("radio", { name: /Tarjeta Oro/ });
            const cardColors = await card.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(cardColors.color, cardColors.background)).toBeGreaterThanOrEqual(4.5);
            await expectTouchTarget(card, { axis: "height" });
        });
    }
});

test.describe("movimientos: contrato de errores", () => {
    test("la API responde 409 con código e importe disponibles y 400 con el campo de la combinación inválida", async ({
        page,
        request,
    }) => {
        const { api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        const ahorro = await api.create({ name: "Ahorro", type: "DEBIT" });
        const oro = await api.create({ name: "Oro", type: "CREDIT", creditLimitInCents: 400_000, cutOffDay: 18 });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
        const base = { description: "Prueba" };

        const noBalance = await api.tryMovement(nomina.id, { ...base, type: "EXPENSE", amountInCents: 500_000 });
        expect(noBalance.status).toBe(409);
        expect(noBalance.body.error?.code).toBe("insufficient_funds");
        expect(noBalance.body.error?.details?.[0]).toMatchObject({ field: "amountInCents", availableInCents: 100_000 });

        const outgoing = await api.tryMovement(nomina.id, {
            ...base,
            type: "TRANSFER",
            amountInCents: 500_000,
            destinationAccountId: ahorro.id,
        });
        expect([outgoing.status, outgoing.body.error?.code]).toEqual([409, "insufficient_funds"]);
        expect(outgoing.body.error?.details?.[0]?.availableInCents).toBe(100_000);

        const noCredit = await api.tryMovement(oro.id, { ...base, type: "EXPENSE", amountInCents: 500_000 });
        expect(noCredit.status).toBe(409);
        expect(noCredit.body.error?.code).toBe("credit_limit_exceeded");
        expect(noCredit.body.error?.details?.[0]).toMatchObject({ field: "amountInCents", availableInCents: 400_000 });

        const invalid: [string, object, string][] = [
            ["transferencia sin destino", { type: "TRANSFER", amountInCents: 100 }, "destinationAccountId"],
            [
                "transferencia a la misma cuenta",
                { type: "TRANSFER", amountInCents: 100, destinationAccountId: nomina.id },
                "destinationAccountId",
            ],
            [
                "transferencia con categoría",
                { type: "TRANSFER", amountInCents: 100, destinationAccountId: ahorro.id, category: "RENT" },
                "category",
            ],
            [
                "egreso con destino",
                { type: "EXPENSE", amountInCents: 100, destinationAccountId: ahorro.id },
                "destinationAccountId",
            ],
        ];
        for (const [name, data, field] of invalid) {
            const response = await api.tryMovement(nomina.id, { ...base, ...data });
            expect([
                name,
                response.status,
                response.body.error?.code,
                response.body.error?.details?.[0]?.field,
            ]).toEqual([name, 400, "invalid_request", field]);
        }
    });

    test("un 400 simulado en un campo visible lo marca y en un campo oculto va al aviso", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.create({ name: "Ahorro", type: "DEBIT" });
        await api.create({ name: "Reserva", type: "DEBIT" });
        const reply = (field: string, message: string) =>
            page.route(`**/api/v1/cuentas/${nomina.id}/movimientos`, (route) =>
                route.request().method() === "POST"
                    ? route.fulfill({
                          status: 400,
                          contentType: "application/json",
                          body: JSON.stringify({
                              error: { code: "invalid_request", message: "x", details: [{ field, message }] },
                          }),
                      })
                    : route.fallback(),
            );
        await reply("destinationAccountId", "The destination account is not valid for this movement.");
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}&tipo=TRANSFERENCIA`);
        await destination(page, "Ahorro").click();
        await page.getByLabel("Monto").fill("10");
        await page.getByRole("button", { name: "Registrar transferencia" }).click();
        await expect(page.getByText("Elige una cuenta de destino distinta de la de origen.")).toBeVisible();
        await expect(destinationGroup(page)).toHaveAttribute("aria-invalid", "true");
        await expect(destination(page, "Ahorro")).toBeFocused();

        await page.unroute(`**/api/v1/cuentas/${nomina.id}/movimientos`);
        await reply("category", "A transfer cannot have a category.");
        await destination(page, "Reserva").click();
        await page.getByRole("button", { name: "Registrar transferencia" }).click();
        await expect(page.getByRole("alert")).toHaveText(/Una transferencia no puede llevar categoría\./);
        await expect(page.locator("[aria-invalid='true']")).toHaveCount(0);
        await expect(page.getByLabel("Monto")).toHaveValue("10");
    });

    test("un 409 simulado sin details muestra el aviso sin importe y un conflict el aviso genérico", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        const reply = (code: string) =>
            page.route(`**/api/v1/cuentas/${nomina.id}/movimientos`, (route) =>
                route.request().method() === "POST"
                    ? route.fulfill({
                          status: 409,
                          contentType: "application/json",
                          body: JSON.stringify({ error: { code, message: "x" } }),
                      })
                    : route.fallback(),
            );
        await reply("insufficient_funds");
        await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}`);
        await page.getByLabel("Monto").fill("10");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByRole("alert")).toHaveText(/Saldo insuficiente en «Nómina»\.$/);
        await expect(page.getByLabel("Monto")).toHaveAttribute("aria-invalid", "true");

        await page.unroute(`**/api/v1/cuentas/${nomina.id}/movimientos`);
        await reply("conflict");
        await page.getByLabel("Monto").fill("11");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByRole("alert")).toHaveText(
            /La acción choca con el estado actual\. Actualiza e inténtalo de nuevo\./,
        );
        await expect(page.getByLabel("Monto")).not.toHaveAttribute("aria-invalid", "true");
    });

    for (const dark of [false, true]) {
        test(`el aviso de saldo insuficiente no desborda, se lee en tema ${dark ? "oscuro" : "claro"} y sigue operable con movimiento reducido`, async ({
            page,
            request,
        }) => {
            const { user, api } = await start(page, request);
            const nomina = await api.create({
                name: "Nómina con un nombre bastante largo para el aviso",
                type: "DEBIT",
            });
            await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user, `/movimientos/nuevo?cuenta=${nomina.id}`);
            await page.getByLabel("Monto").fill("5,000");
            await page.getByRole("button", { name: "Registrar egreso" }).click();
            const notice = page.getByRole("alert");
            await expect(notice).toContainText("Saldo insuficiente en «Nómina con un nombre");
            await expect(notice).toContainText("Disponible: $1,000.00.");
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const colors = await notice.evaluate((el) => {
                const text = el.querySelector(".font-label") ?? el;
                return { color: getComputedStyle(text).color, background: getComputedStyle(el).backgroundColor };
            });
            expect(contrast(colors.color, colors.background)).toBeGreaterThanOrEqual(4.5);
            await page.getByLabel("Monto").fill("500");
            await page.getByRole("button", { name: "Registrar egreso" }).click();
            await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        });
    }
});

test.describe("movimientos: edición y eliminación", () => {
    const rowOf = (page: Page, text: string) => rows(page).filter({ hasText: text });
    const dialog = (page: Page) => page.getByRole("alertdialog", { name: "¿Eliminar este movimiento?" });

    async function seed(page: Page, request: Request) {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        const ahorro = await api.create({ name: "Ahorro", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
        await api.addMovement(ahorro.id, { type: "INCOME", amountInCents: 50_000, description: "Colchón" });
        await api.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 20_000, description: "Súper" });
        return { user, api, nomina, ahorro };
    }

    test("editar un egreso desde la lista actualiza el registro y el saldo", async ({ page, request }) => {
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$800.00");
        await rowOf(page, "Súper")
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await expect(page).toHaveURL(
            new RegExp(`/cuentas/${nomina.id}\\(modal:movimiento/[0-9a-f-]{36}/editar;cuenta=${nomina.id}\\)$`),
        );
        await expect(page.getByRole("dialog", { name: "Editar movimiento" })).toBeVisible();
        await expect(page.getByLabel("Monto")).toHaveValue("200.00");
        await expect(page.getByLabel("Descripción")).toHaveValue("Súper");
        await page.getByLabel("Monto").fill("300");
        await page.getByLabel("Descripción").fill("Súper grande");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Movimiento actualizado.")).toBeVisible();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
        await expect(metrics(page)).toContainText("$700.00");
        await expect(rowOf(page, "Súper grande")).toContainText("Egreso de $300.00");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("cambiar la cuenta de origen mueve el saldo y ambas cuentas quedan al día", async ({ page, request }) => {
        const { user, nomina, ahorro } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await rowOf(page, "Súper")
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await page.getByRole("radio", { name: /Ahorro/ }).click();
        const puts: string[] = [];
        page.on("request", (req) => {
            if (req.method() === "PUT") {
                puts.push(req.url());
            }
        });
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Movimiento actualizado.")).toBeVisible();
        expect(puts).toHaveLength(1);
        expect(puts[0]).toContain(`/cuentas/${nomina.id}/movimientos/`);
        await expect(metrics(page)).toContainText("$1,000.00");
        await expect(rowOf(page, "Súper")).toHaveCount(0);
        await page.goto(`/cuentas/${ahorro.id}`);
        await expect(metrics(page)).toContainText("$300.00");
        await expect(rowOf(page, "Súper")).toHaveCount(1);
    });

    test("un monto sin fondos se explica con el disponible y conserva lo escrito", async ({ page, request }) => {
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await rowOf(page, "Súper")
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await page.getByLabel("Monto").fill("5,000");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        const notice = page.getByRole("alert");
        await expect(notice).toContainText("Saldo insuficiente en «Nómina»");
        await expect(notice).toContainText("Disponible: $1,000.00.");
        await expect(page.getByLabel("Monto")).toHaveValue("5,000");
        await expect(page).toHaveURL(/\(modal:movimiento\/[0-9a-f-]{36}\/editar;cuenta=/);
    });

    test("eliminar confirma, actualiza la lista y el saldo; cancelar no borra", async ({ page, request }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(rows(page)).toHaveCount(2);
        const row = rowOf(page, "Súper");
        await row.getByRole("button", { name: /^Eliminar movimiento/ }).click();
        await expect(dialog(page)).toContainText("«Súper» por $200.00");
        await expect(dialog(page)).toContainText("actualiza el saldo");
        await dialog(page).getByRole("button", { name: "Conservar" }).click();
        await expect(dialog(page)).toHaveCount(0);
        await expect(rows(page)).toHaveCount(2);

        await row.getByRole("button", { name: /^Eliminar movimiento/ }).click();
        await dialog(page).getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(toast(page, "Movimiento eliminado.")).toBeVisible();
        await expect(rows(page)).toHaveCount(1);
        await expect(rowOf(page, "Súper")).toHaveCount(0);
        await expect(metrics(page)).toContainText("$1,000.00");
    });

    test("una transferencia se edita pero su «Eliminar» está deshabilitado con el motivo", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, api, nomina, ahorro } = await seed(page, request);
        await api.addMovement(nomina.id, {
            type: "TRANSFER",
            amountInCents: 10_000,
            description: "Ahorro mensual",
            destinationAccountId: ahorro.id,
        });
        await open(page, user, `/cuentas/${nomina.id}`);
        const row = rowOf(page, "Ahorro mensual");
        const remove = row.getByRole("button", { name: /^Eliminar movimiento/ });
        await expect(remove).toBeDisabled();
        await expect(remove).toHaveAccessibleDescription(/Una transferencia no se puede eliminar/);
        await expect(row.getByTestId("delete-reason")).toBeVisible();
        await row.getByRole("link", { name: /^Editar movimiento/ }).click();
        await expect(page.getByRole("radio", { name: "Transferencia", exact: true })).toHaveAttribute(
            "aria-checked",
            "true",
        );
        await page.getByLabel("Monto").fill("150");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Movimiento actualizado.")).toBeVisible();
        await expect(metrics(page)).toContainText("$650.00");
    });

    test("un préstamo en efectivo solo deja editar la descripción y un cobro de deuda no se edita", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await page.route(`**/api/v1/cuentas/${nomina.id}/movimientos**`, async (route) => {
            if (route.request().method() !== "GET") {
                await route.fallback();
                return;
            }
            const response = await route.fetch();
            const body = (await response.json()) as { data?: Record<string, unknown>[] } & Record<string, unknown>;
            for (const item of body.data ?? [body]) {
                if (item["description"] === "Súper") {
                    item["cashLoan"] = { debtId: "11111111-1111-4111-8111-111111111111" };
                }
                if (item["description"] === "Fondeo") {
                    item["reimbursement"] = {
                        debtId: "11111111-1111-4111-8111-111111111111",
                        collectionId: "22222222-2222-4222-8222-222222222222",
                        kind: "CASH_LOAN",
                    };
                }
            }
            await route.fulfill({ response, json: body });
        });
        await page.reload();
        const loan = rowOf(page, "Súper");
        await expect(loan.getByRole("button", { name: /^Eliminar movimiento/ })).toBeDisabled();
        const collection = rowOf(page, "Fondeo");
        await expect(collection.getByRole("link", { name: /^Editar movimiento/ })).toHaveCount(0);
        await expect(collection.getByRole("button", { name: /^Eliminar movimiento/ })).toBeDisabled();
        await loan.getByRole("link", { name: /^Editar movimiento/ }).click();
        await expect(page.getByText("Solo la descripción de un préstamo en efectivo se puede editar.")).toBeVisible();
        await expect(page.getByLabel("Monto")).toBeDisabled();
        await expect(page.getByLabel("Fecha")).toBeDisabled();
        await expect(page.getByLabel("Descripción")).toBeEnabled();
        await page.getByLabel("Descripción").fill("Préstamo a Rea");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Movimiento actualizado.")).toBeVisible();
        await expect(rowOf(page, "Préstamo a Rea")).toContainText("Egreso de $200.00");
    });

    test("un 409 de regla de negocio al eliminar o editar se muestra sin tocar la lista", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", MOBILE_HIDES_ACTIONS);
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await page.route(`**/api/v1/cuentas/${nomina.id}/movimientos/*`, async (route) => {
            if (!["DELETE", "PUT"].includes(route.request().method())) {
                await route.fallback();
                return;
            }
            await route.fulfill({
                status: 409,
                json: { error: { code: "conflict", message: "installment purchase" } },
            });
        });
        await rowOf(page, "Súper")
            .getByRole("button", { name: /^Eliminar movimiento/ })
            .click();
        await dialog(page).getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(
            page.getByRole("alert").filter({ hasText: "no se puede eliminar por una regla del negocio" }),
        ).toBeVisible();
        await expect(rows(page)).toHaveCount(2);
        await rowOf(page, "Súper")
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await page.getByLabel("Descripción").fill("Otro");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByTestId("form-error-panel")).toContainText(
            "no se puede modificar por una regla del negocio",
        );
        await expect(page.getByLabel("Descripción")).toHaveValue("Otro");
    });

    test("recargar la edición recupera el movimiento y un id ajeno muestra el estado de no encontrado", async ({
        page,
        request,
    }) => {
        const { user, nomina } = await seed(page, request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await rowOf(page, "Súper")
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await expect(page.getByLabel("Descripción")).toHaveValue("Súper");
        await page.reload();
        await expect(page.getByLabel("Descripción")).toHaveValue("Súper");
        await page.goto(`/movimientos/00000000-0000-4000-8000-000000000000/editar?cuenta=${nomina.id}`);
        await expect(page.getByText("No encontramos este movimiento")).toBeVisible();
        await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
    });
});
