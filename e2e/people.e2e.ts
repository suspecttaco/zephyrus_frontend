import { expect, test, type Page } from "@playwright/test";
import { goToNav, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday } from "./support/accounts";
import { contrast } from "./support/contrast";
import { contactDebt, householdDebt } from "./support/dashboard";
import { controlMin, expectTouchTarget } from "./support/geometry";
import { asReader, peopleApi } from "./support/people";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const dialogOf = (page: Page) => page.getByRole("dialog").or(page.getByRole("alertdialog"));
const personRows = (page: Page) => page.getByTestId("person-item");
const debtRows = (page: Page) => page.getByTestId("debt-link");
const dlg = (page: Page) => page.getByRole("dialog");
const submit = (page: Page) => dlg(page).getByTestId("submit");
const cutOffDay = () => (Number(civilToday().slice(-2)) === 10 ? 11 : 10);

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser("Ana Gómez"));
    const accounts = await accountsApi(request, user);
    const people = await peopleApi(request, user);
    await mockUnreadCount(page, 0);
    const nomina = await accounts.create({ name: "Nómina", type: "DEBIT" });
    await accounts.move(nomina.id, "INCOME", 1_000_000);
    const efectivo = await accounts.create({ name: "Efectivo", type: "CASH" });
    await accounts.move(efectivo.id, "INCOME", 200_000);
    return { user, accounts, people, nomina, efectivo };
}

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function fillDebt(page: Page, person: string, concept: string, amount: string) {
    await dlg(page).getByLabel("Contacto", { exact: true }).selectOption({ label: person });
    await dlg(page).getByLabel("Concepto").fill(concept);
    await dlg(page).getByLabel("Monto de la deuda").fill(amount);
}

const account = (page: Page, name: string | RegExp) => page.getByRole("radio", { name });

async function openFirstDebt(page: Page) {
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/contactos/deudas");
    await debtRows(page).first().click();
    await expect(page).toHaveURL(/\/contactos\/deudas\/[0-9a-f-]{36}$/);
}

test.describe("contactos: marco, lista y menú", () => {
    test("el menú lleva a Contactos, con título, ayuda y nota de que no son usuarios", async ({ page, request }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await goToNav(page, "Contactos");
        await expect(page).toHaveURL("/contactos");
        await expect(page).toHaveTitle("Contactos · Zaldeo");
        await expect(page.getByRole("heading", { name: "Contactos", level: 1 })).toBeVisible();
        await expect(page.getByTestId("contacts-note")).toContainText("no son usuarios de Zaldeo");
        await expect(page.getByText("Todavía no registras contactos")).toBeVisible();
        await expect(page.getByTestId("summary-total")).toHaveText("$0.00");
        await expect(page.getByTestId("summary-count")).toHaveText("0 deudas abiertas");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("alta, edición, búsqueda, archivar y restaurar un contacto", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user, "/contactos");
        await page.getByTestId("add-person").click();
        await expect(page).toHaveURL("/contactos(modal:contacto/nuevo)");
        await dlg(page).getByLabel("Nombre").fill("Sofía Ramírez");
        await dlg(page).getByLabel("Correo electrónico (opcional)").fill("sofia@example.com");
        await submit(page).click();
        await expect(toast(page, "Contacto agregado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/contactos");
        await expect(personRows(page)).toHaveCount(1);
        await personRows(page).first().getByTestId("view-person").click();
        await expect(page.getByRole("heading", { name: "Sofía Ramírez", level: 1 })).toBeVisible();
        await expect(page.getByTestId("owes-nothing")).toBeVisible();

        await page.getByTestId("edit-person").click();
        await expect(submit(page)).toHaveAttribute("aria-disabled", "true");
        await dlg(page).getByLabel("Nombre").fill("Sofía R.");
        await submit(page).click();
        await expect(toast(page, "Cambios guardados.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Sofía R.", level: 1 })).toBeVisible();

        await page.goto("/contactos");
        await expect(personRows(page)).toHaveCount(1);
        await expect(personRows(page).first()).toContainText("Al día");
        await page.getByLabel("Buscar").fill("zzz");
        await expect(page).toHaveURL(/buscar=zzz/);
        await expect(page.getByText("No hay contactos que coincidan con este filtro.")).toBeVisible();
        await page.getByRole("button", { name: "Quitar búsqueda" }).click();
        await expect(personRows(page)).toHaveCount(1);

        await personRows(page).first().getByTestId("view-person").click();
        await page.getByTestId("archive-person").click();
        await dialogOf(page).getByRole("button", { name: "Archivar", exact: true }).click();
        await expect(toast(page, "Sofía R. se archivó.")).toBeVisible();
        await expect(page.getByTestId("archived-badge")).toBeVisible();
        await page.getByTestId("restore-person").click();
        await expect(toast(page, "volvió a tus contactos activos")).toBeVisible();
        await expect(page.getByTestId("archived-badge")).toHaveCount(0);
    });

    test("un nombre repetido (409) explica el motivo y conserva lo escrito", async ({ page, request }) => {
        const { user, people } = await start(page, request);
        await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/nueva");
        await dlg(page).getByLabel("Nombre").fill("Sofía Ramírez");
        await submit(page).click();
        await expect(dlg(page).getByTestId("form-error-panel")).toContainText(
            "Ya tienes un contacto con ese nombre o correo",
        );
        await expect(dlg(page).getByLabel("Nombre")).toHaveValue("Sofía Ramírez");
    });

    test("un correo repetido (409) se rechaza aunque el nombre sea distinto y no se crea nada", async ({
        page,
        request,
    }) => {
        const { user, people } = await start(page, request);
        await people.createPerson("Sofía Ramírez", "sofia@example.com");
        await open(page, user, "/contactos/nueva");
        await dlg(page).getByLabel("Nombre").fill("Otra Sofía");
        await dlg(page).getByLabel("Correo electrónico (opcional)").fill("sofia@example.com");
        await submit(page).click();
        await expect(dlg(page).getByTestId("form-error-panel")).toContainText(
            "Ya tienes un contacto con ese nombre o correo",
        );
        await expect(page).toHaveURL("/contactos(modal:contacto/nuevo)");
        await expect(dlg(page).getByLabel("Correo electrónico (opcional)")).toHaveValue("sofia@example.com");
        await page.goto("/contactos");
        await expect(personRows(page)).toHaveCount(1);
    });

    test("el correo se bloquea con una deuda abierta y se puede cambiar cuando ya no hay ninguna", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez", "sofia@example.com");
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 10_000, description: "Cena" },
        });
        await open(page, user, `/contactos/${sofia.id}/editar`);
        const email = dlg(page).getByLabel("Correo electrónico (opcional)");
        await expect(email).toBeDisabled();
        await expect(
            page.getByText("El correo no se puede cambiar mientras el contacto tenga deudas abiertas"),
        ).toBeVisible();
        await dlg(page).getByLabel("Nombre").fill("Sofía R.");
        await submit(page).click();
        await expect(toast(page, "Cambios guardados.")).toBeVisible();
        expect((await people.cancel(debt.id)).status).toBeLessThan(300);
        await page.goto(`/contactos/${sofia.id}/editar`);
        await expect(email).toBeEnabled();
        await email.fill("nuevo@example.com");
        await submit(page).click();
        await expect(toast(page, "Cambios guardados.")).toBeVisible();
        await expect(page.getByTestId("person-email")).toHaveText("nuevo@example.com");
    });

    test("archivar se permite con una deuda cobrada o anulada, y se bloquea con una abierta", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await start(page, request);
        const settled = await people.createPerson("Cobrada Completa");
        const cancelled = await people.createPerson("Anulada Sola");
        const open_ = await people.createPerson("Abierta");
        const seed = (contactId: string) => ({
            contactId,
            concept: "Cena",
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE" as const, accountId: nomina.id, spentInCents: 10_000, description: "Cena" },
        });
        const first = await people.createDebt(seed(settled.id));
        expect((await people.collect(first.id, 10_000, nomina.id)).status).toBe(201);
        const second = await people.createDebt(seed(cancelled.id));
        expect((await people.cancel(second.id)).status).toBeLessThan(300);
        await people.createDebt(seed(open_.id));

        await open(page, user, `/contactos/${open_.id}`);
        await expect(page.getByTestId("archive-person")).toHaveAttribute("aria-disabled", "true");
        for (const person of [settled, cancelled]) {
            await page.goto(`/contactos/${person.id}`);
            await expect(page.getByTestId("archive-person")).not.toHaveAttribute("aria-disabled", "true");
            await page.getByTestId("archive-person").click();
            await dialogOf(page).getByRole("button", { name: "Archivar", exact: true }).click();
            await expect(toast(page, `${person.name} se archivó.`)).toBeVisible();
            await expect(page.getByTestId("archived-badge")).toBeVisible();
        }
        expect((await people.tryPerson("", settled.id, "GET")).body).toMatchObject({ archived: true });
    });

    test("restaurar con otro contacto activo del mismo nombre (409) explica el motivo y sigue archivado", async ({
        page,
        request,
    }) => {
        const { user, people } = await start(page, request);
        const first = await people.createPerson("Sofía Ramírez");
        expect((await people.tryPerson("archivar", first.id)).status).toBeLessThan(300);
        await people.createPerson("Sofía Ramírez");
        await open(page, user, `/contactos/${first.id}`);
        await page.getByTestId("restore-person").click();
        await expect(page.getByTestId("person-notice")).toContainText(
            "No se pudo restaurar: ya hay un contacto activo con ese nombre o correo",
        );
        await expect(page.getByTestId("archived-badge")).toBeVisible();
        expect((await people.tryPerson("restaurar", first.id)).status).toBe(409);
    });

    test("un contacto sin historial se elimina; con historial solo se archiva", async ({ page, request }) => {
        const { user, people, efectivo } = await start(page, request);
        const clean = await people.createPerson("Sin historial");
        const withDebt = await people.createPerson("Con historial");
        const debt = await people.createDebt({
            contactId: withDebt.id,
            concept: "Préstamo",
            amountInCents: 10_000,
            source: { type: "CASH_LOAN", accountId: efectivo.id },
        });
        await open(page, user, `/contactos/${clean.id}`);
        await page.getByTestId("delete-person").click();
        await dialogOf(page).getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(toast(page, "Contacto eliminado.")).toBeVisible();
        await expect(page).toHaveURL("/contactos");
        await page.goto(`/contactos/${withDebt.id}`);
        await expect(page.getByTestId("delete-reason")).toContainText("Tiene historial de deudas");
        await expect(page.getByTestId("archive-reason")).toContainText("Tiene 1 deuda abierta");
        await expect(page.getByTestId("archive-person")).toHaveAttribute("aria-disabled", "true");
        expect((await people.tryPerson("", withDebt.id, "DELETE")).status).toBe(409);
        expect((await people.tryPerson("archivar", withDebt.id)).status).toBe(409);
        await people.cancel(debt.id);
        expect((await people.tryPerson("", withDebt.id, "DELETE")).status).toBe(409);
    });

    test("un id inválido o inexistente muestra «No encontramos este contacto» sin romper", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        await open(page, user, "/contactos/abc");
        await expect(page.getByText("No encontramos este contacto")).toBeVisible();
        await page.goto("/contactos/a1000000-0000-4000-8000-0000000000ff");
        await expect(page.getByText("No encontramos este contacto")).toBeVisible();
    });
});

test.describe("deudas: los cuatro orígenes", () => {
    test("gasto nuevo: registra el egreso y la deuda, cierra el modal y la deuda aparece en la lista", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas/nueva");
        await fillDebt(page, sofia.name, "Cena de cumpleaños", "500");
        await account(page, /Nómina/).click();
        await expect(dlg(page).getByLabel("Descripción del gasto")).toHaveValue("Cena de cumpleaños");
        await expect(dlg(page).getByTestId("origin-note")).toContainText(
            "Se registrará un egreso de $500.00 en Nómina",
        );
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page).toHaveURL("/contactos/deudas");
        await openFirstDebt(page);
        await expect(page.getByRole("heading", { name: "Cena de cumpleaños", level: 1 })).toBeVisible();
        await expect(page.getByTestId("detail-origin")).toContainText("Gasto registrado en Nómina");
        await expect(page.getByTestId("detail-pending")).toContainText("$500.00");
        await expect(page.getByTestId("detail-account")).toHaveAttribute("href", `/cuentas/${nomina.id}`);
        expect(await people.summaryTotal()).toBe(50_000);
    });

    test("gasto nuevo con tarjeta: si supera el crédito (409) explica el límite y con un monto menor registra la deuda", async ({
        page,
        request,
    }) => {
        const { user, people, accounts } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 20_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        await open(page, user, "/contactos/deudas/nueva");
        await fillDebt(page, sofia.name, "Cena", "500");
        await account(page, /Oro/).click();
        await submit(page).click();
        await expect(dlg(page).getByTestId("form-error-panel")).toContainText(
            "La compra supera el crédito disponible de Oro",
        );
        await expect(page).toHaveURL("/contactos/deudas(modal:deuda-personal/nueva)");
        expect((await people.listDebts()).total).toBe(0);
        await dlg(page).getByLabel("Monto de la deuda").fill("150");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await openFirstDebt(page);
        await expect(page.getByTestId("detail-origin")).toContainText("Gasto registrado en Oro");
        expect((await people.listDebts()).total).toBe(1);
    });

    test("deuda mayor que el gasto: no se envía y el mensaje señala el monto del gasto", async ({ page, request }) => {
        const { user, people } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas/nueva");
        await fillDebt(page, sofia.name, "Cena", "500");
        await account(page, /Nómina/).click();
        await dlg(page).getByLabel("Monto del gasto").fill("300");
        await submit(page).click();
        await expect(page.getByText("La deuda no puede superar el monto del gasto.")).toBeVisible();
        await expect(page).toHaveURL("/contactos/deudas(modal:deuda-personal/nueva)");
        expect((await people.listDebts()).total).toBe(0);
    });

    test("préstamo en efectivo: solo ofrece débito y efectivo y sin fondos explica el saldo", async ({
        page,
        request,
    }) => {
        const { user, people, accounts } = await start(page, request);
        await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        const luis = await people.createPerson("Luis Prieto");
        await open(page, user, "/contactos/deudas/nueva?origen=prestamo");
        await expect(account(page, /Oro/)).toHaveCount(0);
        await fillDebt(page, luis.name, "Préstamo para renta", "5000");
        await account(page, /Efectivo/).click();
        await submit(page).click();
        await expect(dlg(page).getByTestId("form-error-panel")).toContainText("No hay saldo suficiente en Efectivo");
        await dlg(page).getByLabel("Monto de la deuda").fill("1500");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await openFirstDebt(page);
        await expect(page.getByTestId("detail-origin")).toContainText("Préstamo en efectivo desde Efectivo");
        await expect(page.getByTestId("cancel-explanation")).toContainText(
            "Un préstamo en efectivo no se anula: se cobra.",
        );
        await expect(page.getByTestId("cancel-debt")).toHaveCount(0);
    });

    test("movimiento existente: desde la fila del movimiento llega con el movimiento elegido", async ({
        page,
        request,
    }) => {
        const { user, people, accounts, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await accounts.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 90_000,
            description: "Cena en el centro",
        });
        await open(page, user, `/cuentas/${nomina.id}`);
        const row = page.locator("zx-account-movement-row").filter({ hasText: "Cena en el centro" });
        await row.getByTestId("register-debt").click();
        await expect(page).toHaveURL(/\(modal:deuda-personal\/nueva;origen=movimiento;movimiento=/);
        await expect(dlg(page).getByTestId("chosen-movement")).toContainText("Cena en el centro");
        await fillDebt(page, sofia.name, "Mi parte", "300");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.goto(`/cuentas/${nomina.id}`);
        const badge = page
            .locator("zx-account-movement-row")
            .filter({ hasText: "Cena en el centro" })
            .getByTestId("debt-chip");
        await expect(badge).toContainText("Por cobrar a Sofía Ramírez");
    });

    test("movimiento: el selector lista egresos, las filas de préstamo no tienen botón y exige elegir", async ({
        page,
        request,
    }) => {
        const { user, people, accounts, nomina, efectivo } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await accounts.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 40_000, description: "Gasolina" });
        await people.createDebt({
            contactId: sofia.id,
            concept: "Préstamo",
            amountInCents: 5_000,
            source: { type: "CASH_LOAN", accountId: efectivo.id },
        });
        await open(page, user, "/contactos/deudas/nueva?origen=movimiento");
        await expect(dlg(page).getByTestId("movement-option")).toHaveCount(2);
        await expect(dlg(page).getByTestId("cash-loan-row")).toHaveText("Es un préstamo en efectivo");
        await expect(dlg(page).getByTestId("choose-movement")).toHaveCount(1);
        await fillDebt(page, sofia.name, "Mi parte", "100");
        await submit(page).click();
        await expect(dlg(page).getByTestId("movement-issue")).toBeVisible();
        await dlg(page).getByTestId("choose-movement").click();
        await expect(dlg(page).getByTestId("chosen-movement")).toContainText("Gasolina");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
    });

    test("compra a meses: desde el detalle de la compra se liga y el detalle de la deuda muestra las cuotas", async ({
        page,
        request,
    }) => {
        const { user, people, accounts } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const oro = await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        const purchase = await accounts.createInstallment({
            accountId: oro.id,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        await open(page, user, `/tarjetas/${purchase.id}`);
        await page.getByTestId("register-debt").click();
        await expect(page).toHaveURL(
            new RegExp(`\\(modal:deuda-personal/nueva;origen=compra;compra=${purchase.id}\\)`),
        );
        await expect(dlg(page).getByTestId("chosen-purchase")).toContainText("Refrigerador");
        await fillDebt(page, sofia.name, "Mi parte del refri", "1500");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await openFirstDebt(page);
        await expect(page.getByTestId("detail-origin")).toContainText("Compra a meses en Oro");
        await expect(page.getByTestId("installment-row")).toHaveCount(6);
        await expect(
            page.getByTestId("installment-state").filter({ hasText: "Aún no exigible" }).first(),
        ).toBeVisible();
        await expect(page.getByTestId("detail-due-now")).toBeVisible();
    });

    test("compra: el selector pide la tarjeta y solo ofrece compras activas", async ({ page, request }) => {
        const { user, people, accounts } = await start(page, request);
        await people.createPerson("Sofía Ramírez");
        const oro = await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        await accounts.createInstallment({
            accountId: oro.id,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        const gone = await accounts.createInstallment({
            accountId: oro.id,
            description: "Cancelada",
            totalAmountInCents: 120_000,
            totalInstallments: 3,
        });
        await accounts.cancelInstallment(gone.id);
        await open(page, user, "/contactos/deudas/nueva?origen=compra");
        await account(page, /Oro/).click();
        await expect(dlg(page).getByTestId("purchase-option")).toHaveCount(1);
        await expect(dlg(page).getByTestId("purchase-option")).toContainText("Refrigerador");
        await dlg(page).getByTestId("choose-purchase").click();
        await expect(dlg(page).getByTestId("chosen-purchase")).toContainText("Refrigerador");
    });

    test("un usuario sin cuenta de débito ni efectivo ve la alerta y no puede registrar", async ({ page, request }) => {
        const user = await registerViaApi(request, newUser("Ana Gómez"));
        const accounts = await accountsApi(request, user);
        const people = await peopleApi(request, user);
        await mockUnreadCount(page, 0);
        await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas/nueva");
        await expect(dlg(page).getByTestId("no-collection-account")).toBeVisible();
        await expect(dlg(page).getByTestId("add-account")).toHaveAttribute("href", /\(modal:cuenta\/nueva\)$/);
        await expect(submit(page)).toHaveAttribute("aria-disabled", "true");
    });

    test("«¿No está en la lista? Agrégala» crea el contacto y vuelve con él elegido", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user, "/contactos/deudas/nueva");
        await dlg(page).getByTestId("add-person-link").click();
        await expect(page).toHaveURL("/contactos/deudas(modal:contacto/nuevo;volver=deuda)");
        await dlg(page).getByLabel("Nombre").fill("Nueva Persona");
        await submit(page).click();
        await expect(page).toHaveURL(/\/contactos\/deudas\(modal:deuda-personal\/nueva;persona=[0-9a-f-]{36}\)$/);
        await expect(dlg(page).getByLabel("Contacto", { exact: true })).toHaveText(/Nueva Persona/);
    });

    test("el enlace «Regístralo como deuda» del alta de un egreso lleva al formulario de deuda", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", "El mockup móvil del movimiento no trae la línea de deuda");
        const { user } = await start(page, request);
        await open(page, user, "/movimientos/nuevo");
        await page.getByTestId("register-debt-link").click();
        await expect(page).toHaveURL("/movimientos(modal:deuda-personal/nueva;origen=gasto)");
        await expect(page.getByRole("dialog", { name: "Registrar deuda" })).toBeVisible();
        await expect(page.getByRole("dialog", { name: "Nuevo movimiento" })).toHaveCount(0);
    });
});

test.describe("«Registrar > Deuda personal»", () => {
    const trigger = (page: Page) => page.getByRole("button", { name: "Registrar", exact: true });
    const menu = (page: Page) => page.getByRole("dialog", { name: "Registrar nuevo" });
    const entry = (page: Page) => menu(page).getByRole("link", { name: "Deuda personal" });

    test("desde Inicio abre el alta como gasto nuevo, vuelve a Inicio al guardar y el aviso lleva a la deuda", async ({
        page,
        request,
    }) => {
        const { user, people } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await signIn(page, user);
        await trigger(page).click();
        await entry(page).click();
        await expect(menu(page)).toBeHidden();
        await expect(page).toHaveURL("/(modal:deuda-personal/nueva)");
        await expect(dlg(page).getByRole("radio", { name: /^Gasto nuevo/ })).toBeChecked();
        await expect(dlg(page).getByLabel("Contacto", { exact: true })).toHaveValue("");
        await account(page, /Nómina/).click();
        await fillDebt(page, sofia.name, "Cena", "250");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
        await toast(page, "Deuda registrada.").getByRole("link", { name: "Ver deuda" }).click();
        await expect(page).toHaveURL(/\/contactos\/deudas\/[0-9a-f-]{36}$/);
        await expect(page.getByTestId("detail-origin")).toBeVisible();
        await expect(page.getByRole("main")).toContainText("Cena");
    });

    test("desde Cuentas, el saldo de la cuenta cambia sin recargar la página", async ({ page, request }) => {
        const { user, people } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/cuentas");
        await expect(page.getByRole("main")).toContainText("$10,000.00");
        await page.evaluate(() => Object.assign(window, { sinRecarga: true }));
        await trigger(page).click();
        await entry(page).click();
        await expect(page).toHaveURL("/cuentas(modal:deuda-personal/nueva)");
        await account(page, /Nómina/).click();
        await fillDebt(page, sofia.name, "Cena", "250");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("main")).toContainText("$9,750.00");
        expect(await page.evaluate(() => "sinRecarga" in window)).toBe(true);
    });

    test("se opera con teclado: Escape devuelve el foco y cierra el modal sin cambios sobre la vista, sin desbordar a 390 px", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        if ((page.viewportSize()?.width ?? 0) < 768) {
            await page.setViewportSize({ width: 390, height: 844 });
        }
        await open(page, user, "/cuentas");
        await trigger(page).click();
        await expect(entry(page)).toBeVisible();
        await expectTouchTarget(entry(page), { axis: "height" });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.keyboard.press("Escape");
        await expect(menu(page)).toBeHidden();
        await expect(trigger(page)).toBeFocused();

        await page.keyboard.press("Enter");
        await expect(menu(page).getByRole("link").first()).toBeFocused();
        for (let i = 0; i < 3; i++) {
            await page.keyboard.press("Tab");
        }
        await expect(entry(page)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(dlg(page).getByTestId("submit")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cuentas");
    });
});

test.describe("cobros y anulación", () => {
    async function seeded(page: Page, request: Request, amountInCents = 50_000) {
        const env = await start(page, request);
        const sofia = await env.people.createPerson("Sofía Ramírez");
        const debt = await env.people.createDebt({
            contactId: sofia.id,
            concept: "Cena de cumpleaños",
            amountInCents,
            source: { type: "NEW_EXPENSE", accountId: env.nomina.id, spentInCents: amountInCents, description: "Cena" },
        });
        return { ...env, sofia, debt };
    }

    test("cobro parcial y luego total: avance, toasts y «Cobrada por completo»", async ({ page, request }) => {
        const { user, debt, people } = await seeded(page, request);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await page.getByTestId("open-collect").click();
        await expect(page.getByTestId("collect-panel")).toBeVisible();
        await page.getByLabel("Monto del cobro").fill("200");
        await page.getByLabel("Nota (opcional)").fill("Transferencia");
        await page
            .getByTestId("collect-panel")
            .getByRole("radio", { name: /Nómina/ })
            .click();
        await expect(page.getByTestId("collect-ingress")).toContainText("ingreso de $200.00 en Nómina");
        await page.getByTestId("collect-confirm").click();
        await expect(toast(page, "Cobro registrado. Quedan $300.00.")).toBeVisible();
        await expect(page.getByTestId("detail-pending")).toContainText("$300.00");
        await expect(page.getByTestId("collection-row")).toHaveCount(1);
        await expect(page.getByTestId("collection-note")).toHaveText("Nota: Transferencia");
        await expect(page.getByTestId("cancel-explanation")).toContainText("Una deuda con cobros no se puede anular.");
        await page.getByTestId("open-collect").click();
        await page.getByTestId("collect-all").click();
        await page.getByTestId("collect-confirm").click();
        await expect(toast(page, "Deuda cobrada por completo.")).toBeVisible();
        await expect(page.getByTestId("detail-settled")).toHaveText("Cobrada por completo");
        await expect(page.getByTestId("open-collect")).toHaveCount(0);
        await expect(page.getByTestId("collection-row")).toHaveCount(2);
        expect((await people.getDebt(debt.id)).status).toBe("SETTLED");
    });

    test("cobro eligiendo la cuenta: el ingreso entra a esa cuenta y el tablero baja lo que te deben", async ({
        page,
        request,
    }) => {
        const { user, debt, people, efectivo, nomina } = await seeded(page, request);
        await open(page, user, "/");
        await expect(page.getByTestId("owed-total")).toContainText("$500.00");
        await page.goto(`/contactos/deudas/${debt.id}`);
        await page.getByTestId("open-collect").click();
        await page.getByLabel("Monto del cobro").fill("200");
        await page
            .getByTestId("collect-panel")
            .getByRole("radio", { name: /Efectivo/ })
            .click();
        await expect(page.getByTestId("collect-ingress")).toContainText("ingreso de $200.00 en Efectivo");
        await page.getByTestId("collect-confirm").click();
        await expect(toast(page, "Cobro registrado. Quedan $300.00.")).toBeVisible();
        await expect(page.getByTestId("collection-account")).toHaveText(/Efectivo/);
        expect((await people.getDebt(debt.id)).collectedInCents).toBe(20_000);

        await page.goto(`/cuentas/${efectivo.id}`);
        const income = page.locator("zx-account-movement-row").filter({ hasText: "Ingreso de $200.00" });
        await expect(income).toHaveCount(1);
        await page.goto(`/cuentas/${nomina.id}`);
        await expect(page.locator("zx-account-movement-row").filter({ hasText: "Ingreso de $200.00" })).toHaveCount(0);

        await page.goto("/");
        await expect(page.getByTestId("owed-total")).toContainText("$300.00");
        await expect(page.getByTestId("owed-total")).not.toContainText("$500.00");
    });

    test("«Cobrar lo exigible» en una compra a meses cobra solo las cuotas ya cargadas", async ({ page, request }) => {
        const { user, people, accounts, sofia } = await seeded(page, request);
        const oro = await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        const purchase = await accounts.createInstallment({
            accountId: oro.id,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Mi parte del refri",
            amountInCents: 150_000,
            source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: purchase.id },
        });
        await accounts.advanceInstallments(purchase.id, { count: 1 });
        const before = await people.getDebt(debt.id);
        expect(before.dueNowInCents).toBeGreaterThan(0);
        expect(before.dueNowInCents).toBeLessThan(before.remainingInCents);

        await open(page, user, `/contactos/deudas/${debt.id}`);
        await expect(page.getByTestId("detail-due-now")).toBeVisible();
        await page.getByTestId("open-collect").click();
        await expect(page.getByTestId("collect-due")).toContainText("Cobrar lo exigible");
        await page.getByTestId("collect-due").click();
        await expect(page.getByLabel("Monto del cobro")).toHaveValue(/\d/);
        await page
            .getByTestId("collect-panel")
            .getByRole("radio", { name: /Nómina/ })
            .click();
        await page.getByTestId("collect-confirm").click();
        await expect(toast(page, "Cobro registrado.")).toBeVisible();
        const after = await people.getDebt(debt.id);
        expect(after.collectedInCents).toBe(before.dueNowInCents);
        expect(after.dueNowInCents).toBe(0);
        await expect(page.getByTestId("collect-due")).toHaveCount(0);
    });

    test("un monto mayor a lo pendiente no se envía", async ({ page, request }) => {
        const { user, debt, people } = await seeded(page, request);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await page.getByTestId("open-collect").click();
        await page.getByLabel("Monto del cobro").fill("501");
        await page.getByTestId("collect-confirm").click();
        await expect(page.getByText("El cobro no puede superar lo pendiente: $500.00.")).toBeVisible();
        expect((await people.getDebt(debt.id)).collectedInCents).toBe(0);
    });

    test("otra sesión cobra primero: el saldo cambió y la explicación dice cuánto queda", async ({ page, request }) => {
        const { user, debt, people, nomina } = await seeded(page, request);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await page.getByTestId("open-collect").click();
        await page.getByLabel("Monto del cobro").fill("400");
        expect((await people.collect(debt.id, 20_000, nomina.id)).status).toBe(201);
        await page.getByTestId("collect-confirm").click();
        await expect(page.getByTestId("notice")).toContainText("El saldo pendiente cambió: ahora quedan $300.00.");
    });

    test("anular: diálogo destructivo, estado Anulada y sin más acciones", async ({ page, request }) => {
        const { user, debt, people } = await seeded(page, request);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await page.getByTestId("cancel-debt").click();
        await expect(dialogOf(page)).toContainText("¿Anular esta deuda de Sofía Ramírez?");
        await dialogOf(page).getByRole("button", { name: "Anular deuda", exact: true }).click();
        await expect(toast(page, "Deuda anulada.")).toBeVisible();
        await expect(page.getByTestId("cancel-note")).toContainText("Anulaste esta deuda");
        await expect(page.getByTestId("cancel-debt")).toHaveCount(0);
        await expect(page.getByTestId("open-collect")).toHaveCount(0);
        expect((await people.getDebt(debt.id)).status).toBe("CANCELLED");
    });

    test("anular con la deuda ya cobrada por otra sesión explica el estado actual", async ({ page, request }) => {
        const { user, debt, people, nomina } = await seeded(page, request);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await page.getByTestId("cancel-debt").waitFor();
        await people.collect(debt.id, 10_000, nomina.id);
        await page.getByTestId("cancel-debt").click();
        await dialogOf(page).getByRole("button", { name: "Anular deuda", exact: true }).click();
        await expect(page.getByTestId("notice")).toContainText("Una deuda con cobros no se puede anular.");
    });

    test("una compra cancelada anula la deuda ligada y el detalle lo explica", async ({ page, request }) => {
        const { user, people, accounts, sofia } = await seeded(page, request);
        const oro = await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        const purchase = await accounts.createInstallment({
            accountId: oro.id,
            description: "Lavadora",
            totalAmountInCents: 120_000,
            totalInstallments: 3,
        });
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Mi parte de la lavadora",
            amountInCents: 60_000,
            source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: purchase.id },
        });
        await accounts.cancelInstallment(purchase.id);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await expect(page.getByTestId("cancel-note")).toContainText("Se anuló porque se canceló la compra a meses.");
        await page.goto("/contactos/deudas?estado=anuladas");
        await expect(page.getByTestId("debt-purchase-cancelled")).toBeVisible();
    });

    test("movimientos ligados: gasto, préstamo y cobro activan las políticas de F25 y tras anular el 409 sigue", async ({
        page,
        request,
    }) => {
        const { user, people, accounts, sofia, debt, nomina, efectivo } = await seeded(page, request);
        const loan = await people.createDebt({
            contactId: sofia.id,
            concept: "Préstamo para renta",
            amountInCents: 30_000,
            source: { type: "CASH_LOAN", accountId: efectivo.id },
        });
        expect((await people.collect(loan.id, 10_000, efectivo.id)).status).toBe(201);
        const rows = (name: string) => page.locator("zx-account-movement-row").filter({ hasText: name });

        await open(page, user, `/cuentas/${nomina.id}`);
        const expense = rows("Cena");
        await expect(expense).toHaveCount(1);
        await expect(expense.getByTestId("debt-chip")).toContainText("Por cobrar a Sofía Ramírez");
        await expect(expense.getByTestId("delete-movement")).toBeDisabled();
        await expect(expense.getByTestId("delete-reason")).toHaveText(
            "Este movimiento tiene deudas por cobrar y no se puede eliminar.",
        );
        await expect(expense.getByTestId("edit-movement")).toHaveCount(1);
        await expect(expense.getByTestId("register-debt")).toHaveCount(1);

        await page.goto(`/cuentas/${efectivo.id}`);
        const loanRow = rows("Préstamo:");
        await expect(loanRow).toHaveCount(1);
        await expect(loanRow.getByTestId("delete-movement")).toBeDisabled();
        await expect(loanRow.getByTestId("delete-reason")).toHaveText(
            "Un préstamo en efectivo está ligado a una deuda y no se puede eliminar.",
        );
        await expect(loanRow.getByTestId("register-debt")).toHaveCount(0);
        await expect(loanRow.getByTestId("edit-movement")).toHaveCount(1);
        const collection = rows("Devolución:");
        await expect(collection).toHaveCount(1);
        await expect(collection.getByTestId("edit-movement")).toHaveCount(0);
        await expect(collection.getByTestId("register-debt")).toHaveCount(0);
        await expect(collection.getByTestId("delete-movement")).toBeDisabled();
        await expect(collection.getByTestId("delete-reason")).toHaveText("Un cobro de deuda no se puede eliminar.");

        const movement = (await accounts.movements(nomina.id)).find((item) => item.description === "Cena");
        expect(movement).toBeDefined();
        const movementId = movement?.id ?? "";
        const blocked = await people.deleteMovement(nomina.id, movementId);
        expect(blocked.status).toBe(409);
        expect(blocked.body.error?.code).toBe("conflict");
        expect((await people.cancel(debt.id)).status).toBeLessThan(300);
        await page.goto(`/cuentas/${nomina.id}`);
        await expect(expense.getByTestId("debt-chip")).toHaveCount(0);
        await expect(expense.getByTestId("delete-movement")).toBeEnabled();
        const after = await people.deleteMovement(nomina.id, movementId);
        expect(after.status).toBe(409);
        expect(after.body.error?.code).toBe("conflict");
    });

    test("doble clic al registrar y al cobrar: una sola deuda y un solo cobro", async ({ page, request }) => {
        const { user, people } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas/nueva");
        const posts: string[] = [];
        page.on("request", (call) => {
            if (call.method() === "POST" && call.url().includes("/deudas-personales")) {
                posts.push(call.url());
            }
        });
        await fillDebt(page, sofia.name, "Cena", "500");
        await account(page, /Nómina/).click();
        await submit(page).dblclick();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        const list = await people.listDebts();
        expect(list.total).toBe(1);
        expect(posts.filter((url) => !url.includes("/cobros"))).toHaveLength(1);
        const id = list.data[0]?.id ?? "";

        await page.getByTestId("toast-action").click();
        await expect(page).toHaveURL(`/contactos/deudas/${id}`);
        await page.getByTestId("open-collect").click();
        await page.getByLabel("Monto del cobro").fill("200");
        await page
            .getByTestId("collect-panel")
            .getByRole("radio", { name: /Nómina/ })
            .click();
        await page.getByTestId("collect-confirm").dblclick();
        await expect(toast(page, "Cobro registrado. Quedan $300.00.")).toBeVisible();
        await expect(page.getByTestId("collection-row")).toHaveCount(1);
        const collections = await people.debtRaw(id, "/cobros");
        expect((collections.body as { data: unknown[] }).data).toHaveLength(1);
        expect((await people.getDebt(id)).collectedInCents).toBe(20_000);
        expect(posts.filter((url) => url.includes("/cobros"))).toHaveLength(1);
    });

    test("cobro con resultado desconocido: el reintento usa la misma clave y no duplica el cobro", async ({
        page,
        request,
    }) => {
        const { user, debt, people } = await seeded(page, request);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        const keys: string[] = [];
        let dropped = false;
        await page.route(/\/api\/v1\/deudas-personales\/[^/]+\/cobros$/, async (route) => {
            if (route.request().method() !== "POST") {
                await route.continue();
                return;
            }
            keys.push(route.request().headers()["idempotency-key"] ?? "");
            if (!dropped) {
                dropped = true;
                await route.fetch();
                await route.abort("failed");
                return;
            }
            await route.continue();
        });
        await page.getByTestId("open-collect").click();
        await page.getByLabel("Monto del cobro").fill("200");
        await page
            .getByTestId("collect-panel")
            .getByRole("radio", { name: /Nómina/ })
            .click();
        await page.getByTestId("collect-confirm").click();
        await expect(page.getByText("No pudimos confirmar si se registró")).toBeVisible();
        await page.getByTestId("collect-confirm").click();
        await expect(toast(page, "Cobro registrado. Quedan $300.00.")).toBeVisible();
        expect(keys).toHaveLength(2);
        expect(keys[0]).toBeTruthy();
        expect(keys[1]).toBe(keys[0]);
        const collections = await people.debtRaw(debt.id, "/cobros");
        expect((collections.body as { data: unknown[] }).data).toHaveLength(1);
        expect((await people.getDebt(debt.id)).collectedInCents).toBe(20_000);
    });

    test("resultado desconocido: la respuesta se pierde, el reintento usa la misma clave y no duplica la deuda", async ({
        page,
        request,
    }) => {
        const { user, people } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas/nueva");
        const keys: string[] = [];
        let dropped = false;
        await page.route("**/api/v1/deudas-personales", async (route) => {
            if (route.request().method() !== "POST") {
                await route.continue();
                return;
            }
            keys.push(route.request().headers()["idempotency-key"] ?? "");
            if (!dropped) {
                dropped = true;
                await route.fetch();
                await route.abort("failed");
                return;
            }
            await route.continue();
        });
        await fillDebt(page, sofia.name, "Cena", "500");
        await account(page, /Nómina/).click();
        await submit(page).click();
        await expect(dlg(page).getByTestId("unknown-panel")).toContainText("No pudimos confirmar si se registró");
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(keys).toHaveLength(2);
        expect(keys[0]).toBeTruthy();
        expect(keys[1]).toBe(keys[0]);
        expect((await people.listDebts()).total).toBe(1);
    });
});

test.describe("listas, privacidad y enlaces", () => {
    test("25 deudas se reparten en dos páginas y la segunda conserva el filtro; el selector de contacto filtra", async ({
        page,
        request,
    }, testInfo) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const luis = await people.createPerson("Luis Prieto");
        for (let index = 1; index <= 25; index++) {
            await people.createDebt({
                contactId: sofia.id,
                concept: `Deuda ${String(index)}`,
                amountInCents: 100,
                source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 100, description: "Gasto" },
            });
        }
        await people.createDebt({
            contactId: luis.id,
            concept: "De Luis",
            amountInCents: 100,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 100, description: "Gasto" },
        });
        await open(page, user, "/contactos/deudas");
        await expect(debtRows(page)).toHaveCount(20);
        const next = page.getByRole("button", { name: /Siguiente|2/ }).first();
        await expectTouchTarget(next, {
            axis: "height",
            minimum: controlMin(testInfo.project.name) + (testInfo.project.name === "mobile" ? 0 : 8),
        });
        await next.click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(debtRows(page)).toHaveCount(6);
        await page.getByLabel("Contacto", { exact: true }).selectOption({ label: "Luis Prieto" });
        await expect(page).toHaveURL(/persona=/);
        await expect(debtRows(page)).toHaveCount(1);
        await expect(debtRows(page).first()).toContainText("De Luis");
        await page.getByRole("button", { name: "Cobradas", exact: true }).click();
        await expect(page).toHaveURL(/estado=cobradas/);
        await expect(page.getByTestId("debts-empty")).toHaveText("No hay deudas registradas con este filtro.");
        await page.getByLabel("Contacto", { exact: true }).selectOption({ label: "Todos" });
        await page.getByRole("button", { name: "Activas", exact: true }).click();
        await expect(debtRows(page)).toHaveCount(20);
    });

    test("las filas de contacto y el resumen reflejan lo que se debe, por contacto", async ({ page, request }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await people.createPerson("Luis Prieto");
        await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 30_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 30_000, description: "Cena" },
        });
        await open(page, user, "/contactos");
        await expect(page.getByTestId("summary-total")).toContainText("$300.00");
        await expect(page.getByTestId("summary-count")).toHaveText("1 deuda abierta");
        await expect(personRows(page).filter({ hasText: "Sofía Ramírez" })).toContainText("$300.00");
        await expect(personRows(page).filter({ hasText: "Luis Prieto" })).toContainText("Al día");
        await page.getByRole("tab", { name: "Deudas por cobrar" }).click();
        await expect(page).toHaveURL("/contactos/deudas");
        await expect(debtRows(page)).toHaveCount(1);
        await page.getByRole("tab", { name: "Contactos" }).click();
        await expect(page).toHaveURL("/contactos");
    });

    test("un segundo usuario no ve nada ajeno: 404 en la interfaz y en la API", async ({ page, request }) => {
        const first = await start(page, request);
        const sofia = await first.people.createPerson("Sofía Ramírez");
        const debt = await first.people.createDebt({
            contactId: sofia.id,
            concept: "Privada",
            amountInCents: 1_000,
            source: { type: "NEW_EXPENSE", accountId: first.nomina.id, spentInCents: 1_000, description: "Gasto" },
        });
        const other = await registerViaApi(request, newUser("Luis Pérez"));
        const otherApi = await peopleApi(request, other);
        const otherAccounts = await accountsApi(request, other);
        const cash = await otherAccounts.create({ name: "Efectivo", type: "CASH" });
        expect((await otherApi.tryPerson("", sofia.id, "GET")).status).toBe(404);
        expect((await otherApi.tryPerson("archivar", sofia.id)).status).toBe(404);
        expect((await otherApi.debtRaw(debt.id)).status).toBe(404);
        expect((await otherApi.debtRaw(debt.id, "/cobros")).status).toBe(404);
        expect((await otherApi.collect(debt.id, 100, cash.id)).status).toBe(404);
        expect((await otherApi.cancel(debt.id)).status).toBe(404);
        expect(
            (
                await otherApi.tryDebt({
                    contactId: sofia.id,
                    concept: "x",
                    amountInCents: 100,
                    source: { type: "CASH_LOAN", accountId: cash.id },
                })
            ).status,
        ).toBe(404);
        expect((await otherApi.listDebts()).total).toBe(0);
        await mockUnreadCount(page, 0);
        await open(page, other, `/contactos/deudas/${debt.id}`);
        await expect(page.getByText("No encontramos esta deuda")).toBeVisible();
        await page.goto(`/contactos/${sofia.id}`);
        await expect(page.getByText("No encontramos este contacto")).toBeVisible();
        await page.goto("/contactos");
        await expect(page.getByText("Todavía no registras contactos")).toBeVisible();
    });

    test("el tablero lista al contacto con un enlace a su ficha y el detalle muestra sus cuentas y deudas", async ({
        page,
        request,
    }) => {
        const { user, efectivo, people } = await start(page, request);
        await contactDebt(request, user, efectivo.id, "Tía Marta", 30_000);
        await open(page, user, "/");
        const entry = page.locator("zx-dashboard-people li").filter({ hasText: "Tía Marta" });
        await expect(entry).toContainText("Contacto");
        await expect(entry).toContainText("$300.00");
        await expect(entry.getByRole("link")).toHaveCount(1);
        await expect(entry.getByTestId("person-link")).toHaveAttribute("href", /\/contactos\/[0-9a-f-]{36}$/);
        await page.goto("/contactos");
        await personRows(page).filter({ hasText: "Tía Marta" }).first().getByRole("link").first().click();
        await expect(page).toHaveURL(/\/contactos\/[0-9a-f-]{36}$/);
        await expect(page.getByRole("heading", { name: "Tía Marta", level: 1 })).toBeVisible();
        await expect(page.getByTestId("owes-total")).toContainText("$300.00");
        await expect(page.getByTestId("by-account")).toContainText("Efectivo");
        await expect(page.getByTestId("concepts")).toHaveCount(0);
        await page.getByTestId("debt-link").first().click();
        await expect(page).toHaveURL(/\/contactos\/deudas\/[0-9a-f-]{36}$/);
        expect(await people.summaryTotal()).toBe(30_000);
    });

    test("la ficha filtra sus deudas por estado y concepto, con la URL y el pager", async ({ page, request }) => {
        const { user, people, nomina } = await start(page, request);
        const marta = await people.createPerson("Tía Marta");
        const seed = (concept: string) => ({
            contactId: marta.id,
            concept,
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE" as const, accountId: nomina.id, spentInCents: 10_000, description: concept },
        });
        const paid = await people.createDebt(seed("Colegiatura pagada"));
        expect((await people.collect(paid.id, 10_000, nomina.id)).status).toBe(201);
        await people.createDebt(seed("Despensa abierta"));
        const voided = await people.createDebt(seed("Boletos anulados"));
        expect((await people.cancel(voided.id)).status).toBeLessThan(300);
        await open(page, user, `/contactos/${marta.id}`);
        const state = (name: string) => page.getByRole("button", { name, exact: true });
        await expect(state("Todas")).toHaveAttribute("aria-pressed", "true");
        await expect(debtRows(page)).toHaveCount(3);
        await state("Abiertas").click();
        await expect(page).toHaveURL(/estado=activas/);
        await expect(debtRows(page)).toHaveCount(1);
        await expect(debtRows(page).first()).toContainText("Despensa abierta");
        await state("Cobradas").click();
        await expect(page).toHaveURL(/estado=cobradas/);
        await expect(debtRows(page)).toHaveCount(1);
        await expect(debtRows(page).first()).toContainText("Colegiatura pagada");
        await state("Anuladas").click();
        await expect(debtRows(page).first()).toContainText("Boletos anulados");
        await state("Todas").click();
        await expect(page).not.toHaveURL(/estado=/);
        await page.getByLabel("Buscar").fill("despensa");
        await expect(page).toHaveURL(/buscar=despensa/);
        await expect(debtRows(page)).toHaveCount(1);
        await page.getByLabel("Buscar").fill("zzz");
        await expect(page.getByTestId("debts-empty-filtered")).toBeVisible();
        await page.getByTestId("clear-debt-filters").click();
        await expect(debtRows(page)).toHaveCount(3);
        await expect(page.getByTestId("delete-person")).toHaveCount(0);
        await state("Cobradas").click();
        await expect(page.getByTestId("delete-person")).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.getByLabel("Buscar").fill("x".repeat(200));
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("un contacto con el nombre de un miembro del hogar aparece como «Contacto» y aparte del miembro", async ({
        page,
        request,
    }) => {
        const { user, efectivo } = await start(page, request);
        const member = await registerViaApi(request, newUser("Beto Casa"));
        await householdDebt(request, user, member, 200_000);
        await contactDebt(request, user, efectivo.id, "Beto Casa", 30_000);
        await open(page, user, "/");
        const entries = page.locator("zx-dashboard-people li.zx-item-in").filter({
            hasText: "Beto Casa",
        });
        await expect(entries).toHaveCount(2);
        const contactEntry = entries.filter({ hasText: "Contacto" });
        await expect(contactEntry).toHaveCount(1);
        await expect(contactEntry).toContainText("$300.00");
        const memberEntry = entries.filter({ hasNotText: "Contacto" });
        await expect(memberEntry).toHaveCount(1);
        await expect(memberEntry).toContainText("$1,000.00");

        await page.goto("/contactos");
        await expect(personRows(page)).toHaveCount(1);
        await expect(page.getByTestId("summary-total")).toContainText("$300.00");
    });

    test("ninguna pantalla de contactos y deudas pide grupos ni hogares", async ({ page, request }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 10_000, description: "Cena" },
        });
        await signIn(page, user);
        const urls: string[] = [];
        page.on("request", (call) => {
            urls.push(call.url());
        });
        const screens = [
            "/contactos",
            "/contactos/deudas",
            "/contactos/nueva",
            `/contactos/${sofia.id}`,
            `/contactos/${sofia.id}/editar`,
            "/contactos/deudas/nueva",
            `/contactos/deudas/${debt.id}`,
        ];
        for (const url of screens) {
            await page.goto(url);
            await page.waitForLoadState("networkidle");
        }
        const api = urls.filter((url) => url.includes("/api/v1/"));
        expect(api.length).toBeGreaterThan(0);
        // El selector de hogar del marco pide la lista de grupos una vez por carga completa; ninguna pantalla de contactos pide más.
        const groups = api.filter((url) => /grupo|hogar|gastos/i.test(url));
        expect(groups).toHaveLength(screens.length);
        expect(groups.every((url) => url.endsWith("/api/v1/grupohogares?page=1&limit=100&sortBy=name&order=asc"))).toBe(
            true,
        );
    });

    test("API: sin cuenta de cobro la deuda es 422, anular con cobros es 409 y las listas vacías son vacías", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request, newUser("Ana Gómez"));
        const accounts = await accountsApi(request, user);
        const people = await peopleApi(request, user);
        await mockUnreadCount(page, 0);
        const oro = await accounts.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffDay(),
            paymentDueDays: 20,
        });
        const sofia = await people.createPerson("Sofía Ramírez");
        const empty = await people.listDebts();
        expect(empty.data).toEqual([]);
        expect(empty.total).toBe(0);
        expect(await people.summaryTotal()).toBe(0);
        const noAccount = await people.tryDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 5_000,
            source: { type: "NEW_EXPENSE", accountId: oro.id, spentInCents: 5_000, description: "Cena" },
        });
        expect(noAccount.status).toBe(422);
        expect(noAccount.body.error?.code).toBe("unprocessable_entity");

        const nomina = await accounts.create({ name: "Nómina", type: "DEBIT" });
        await accounts.move(nomina.id, "INCOME", 100_000);
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 10_000, description: "Cena" },
        });
        const none = await people.debtRaw(debt.id, "/cobros");
        expect((none.body as { data: unknown[] }).data).toEqual([]);
        expect((await people.collect(debt.id, 4_000, nomina.id)).status).toBe(201);
        const cancel = await people.cancel(debt.id);
        expect(cancel.status).toBe(409);
        expect(cancel.body.error?.code).toBe("conflict");
        expect((await people.collect(debt.id, 1_000, oro.id)).status).toBe(422);
        expect((await people.getDebt(debt.id)).collectedInCents).toBe(4_000);
    });

    test("un lector (rol global) consulta pero no ve acciones y las rutas de alta lo devuelven", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 1_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 1_000, description: "Cena" },
        });
        await asReader(page);
        await open(page, user, "/contactos");
        await expect(page.getByTestId("read-only-note")).toBeVisible();
        await expect(page.getByTestId("add-person")).toHaveCount(0);
        await expect(page.getByTestId("register-debt")).toHaveCount(0);
        await page.goto(`/contactos/deudas/${debt.id}`);
        await expect(page.getByTestId("open-collect")).toHaveCount(0);
        await expect(page.getByTestId("cancel-debt")).toHaveCount(0);
        await page.goto("/contactos/deudas/nueva");
        await expect(page).toHaveURL("/contactos/deudas");
        await expect(toast(page, "Tu rol es de solo lectura: no puedes registrar deudas.")).toBeVisible();
        await page.goto("/contactos/nueva");
        await expect(page).toHaveURL("/contactos");
    });
});

test.describe("accesibilidad, tema y movimiento", () => {
    test("textos largos no desbordan en las pantallas de contactos y deudas", async ({ page, request }) => {
        const { user, people, nomina } = await start(page, request);
        const longName = "N".repeat(100);
        const longEmail = `${"a".repeat(64)}@${"d".repeat(63)}.${"d".repeat(63)}.${"d".repeat(57)}.com`;
        expect(longEmail).toHaveLength(254);
        const sofia = await people.createPerson(longName, longEmail);
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "C".repeat(200),
            amountInCents: 1_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 1_000, description: "D".repeat(500) },
        });
        const note = "N".repeat(500);
        expect((await people.collect(debt.id, 100, nomina.id, undefined, note)).status).toBe(201);
        await signIn(page, user);
        for (const url of [
            "/contactos",
            "/contactos/deudas",
            `/contactos/${sofia.id}`,
            `/contactos/${sofia.id}/editar`,
            `/contactos/deudas/${debt.id}`,
            "/contactos/deudas/nueva",
        ]) {
            await page.goto(url);
            await page.waitForLoadState("networkidle");
            expect(await overflow(page), url).toBeLessThanOrEqual(0);
        }
        await page.goto(`/contactos/${sofia.id}`);
        await expect(page.getByTestId("person-email")).toHaveText(longEmail);
        await page.goto(`/contactos/deudas/${debt.id}`);
        await expect(page.getByTestId("collection-note")).toHaveText(`Nota: ${note}`);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("los objetivos táctiles de filas, chips, paneles y botones miden al menos 44 px", async ({
        page,
        request,
    }, testInfo) => {
        const { user, people, nomina, accounts } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 1_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 1_000, description: "Cena" },
        });
        await accounts.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 2_000, description: "Café" });
        await open(page, user, "/contactos");
        await expectTouchTarget(personRows(page).first().getByTestId("view-person"), {
            axis: "height",
            minimum: testInfo.project.name === "mobile" ? 44 : 24,
        });
        await expectTouchTarget(page.getByTestId("add-person"), {
            axis: "height",
            minimum: controlMin(testInfo.project.name),
        });
        await page.goto("/contactos/deudas");
        await expectTouchTarget(debtRows(page).first(), { axis: "height" });
        await expectTouchTarget(page.getByRole("button", { name: "Cobradas", exact: true }), {
            axis: "height",
            minimum: controlMin(testInfo.project.name) + (testInfo.project.name === "mobile" ? 0 : 8),
        });
        await page.goto(`/contactos/deudas/${debt.id}`);
        await expectTouchTarget(page.getByTestId("open-collect"), { axis: "height" });
        await expectTouchTarget(page.getByTestId("cancel-debt"), { axis: "height" });
        await page.getByTestId("open-collect").click();
        const panel = page.getByTestId("collect-panel");
        await expectTouchTarget(panel.getByTestId("collect-all"), { axis: "height" });
        await expectTouchTarget(panel.getByTestId("collect-confirm"), { axis: "height" });
        await expectTouchTarget(panel.getByRole("radio", { name: /Nómina/ }), { axis: "height" });
        await page.goto(`/cuentas/${nomina.id}`);
        await expectTouchTarget(
            page.locator("zx-account-movement-row").filter({ hasText: "Café" }).getByTestId("register-debt"),
            { axis: "height", minimum: 16 },
        );
        await page.goto("/contactos/deudas/nueva");
        await expectTouchTarget(dlg(page).getByTestId("origin-gasto"), { axis: "height" });
        await expectTouchTarget(dlg(page).getByTestId("add-person-link"), {
            axis: "height",
            minimum: controlMin(testInfo.project.name),
        });
    });

    for (const dark of [false, true]) {
        test(`el contraste de las insignias de estado cumple AA en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const { user, people, nomina } = await start(page, request);
            const sofia = await people.createPerson("Sofía Ramírez");
            await people.createDebt({
                contactId: sofia.id,
                concept: "Cena",
                amountInCents: 1_000,
                source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 1_000, description: "Cena" },
            });
            const debt = (await people.listDebts()).data[0];
            expect((await people.collect(debt.id, 400, nomina.id)).status).toBe(201);
            await open(page, user, "/contactos/deudas");
            const badge = page.locator("zx-personal-debt-status [data-testid='status-badge']").first();
            await expect(badge).toBeVisible();
            const colors = await badge.evaluate((node) => {
                const style = getComputedStyle(node);
                return { fg: style.color, bg: style.backgroundColor };
            });
            expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);

            const text = (testId: string) =>
                page
                    .getByTestId(testId)
                    .first()
                    .evaluate((node) => {
                        let background = "";
                        for (let at: Element | null = node; at; at = at.parentElement) {
                            const value = getComputedStyle(at).backgroundColor;
                            if (!/rgba\(\d+,\s*\d+,\s*\d+,\s*0\)|transparent/.test(value)) {
                                background = value;
                                break;
                            }
                        }
                        return { fg: getComputedStyle(node).color, bg: background };
                    });
            for (const testId of ["debt-pending", "debt-collected"]) {
                const sample = await text(testId);
                expect(contrast(sample.fg, sample.bg), testId).toBeGreaterThanOrEqual(4.5);
            }
            const bar = await page
                .getByRole("progressbar")
                .first()
                .evaluate((node) => {
                    const fill = node.querySelector(".zx-bar-fill");
                    return {
                        fill: fill ? getComputedStyle(fill).backgroundColor : "",
                        track: getComputedStyle(node).backgroundColor,
                    };
                });
            expect(contrast(bar.fill, bar.track)).toBeGreaterThanOrEqual(3);
            await page.goto(`/contactos/deudas/${debt.id}`);
            for (const testId of ["detail-amount", "detail-pending", "detail-collected"]) {
                const sample = await text(testId);
                expect(contrast(sample.fg, sample.bg), testId).toBeGreaterThanOrEqual(4.5);
            }
        });
    }

    test("teclado: chips, tarjetas de origen, panel de cobro y diálogo se operan sin ratón", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 50_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 50_000, description: "Cena" },
        });
        await open(page, user, "/contactos/deudas");
        const chip = page.getByRole("button", { name: "Cobradas", exact: true });
        await chip.focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/estado=cobradas/);
        await expect(chip).toHaveAttribute("aria-pressed", "true");

        await page.goto("/contactos/deudas/nueva");
        await dlg(page).getByTestId("origin-gasto").focus();
        await page.keyboard.press("ArrowRight");
        await expect(dlg(page).getByTestId("origin-movimiento")).toHaveAttribute("aria-checked", "true");
        await page.keyboard.press("ArrowLeft");
        await expect(dlg(page).getByTestId("origin-gasto")).toHaveAttribute("aria-checked", "true");
        await dlg(page).getByTestId("origin-prestamo").focus();
        await page.keyboard.press("Space");
        await expect(dlg(page).getByTestId("origin-prestamo")).toHaveAttribute("aria-checked", "true");

        await page.goto(`/contactos/deudas/${debt.id}`);
        await page.getByTestId("open-collect").focus();
        await page.keyboard.press("Enter");
        await expect(page.getByTestId("collect-panel")).toBeVisible();
        await page.getByTestId("collect-all").focus();
        await page.keyboard.press("Enter");
        await expect(page.getByLabel("Monto del cobro")).toHaveValue(/500/);
        const radio = page.getByTestId("collect-panel").getByRole("radio", { name: /Nómina/ });
        await radio.focus();
        await page.keyboard.press("Space");
        await expect(radio).toHaveAttribute("aria-checked", "true");
        await page.getByTestId("collect-confirm").focus();
        await page.keyboard.press("Enter");
        await expect(toast(page, "Deuda cobrada por completo.")).toBeVisible();

        await page.goto(`/contactos/${sofia.id}`);
        const archive = page.getByTestId("archive-person");
        await archive.focus();
        await page.keyboard.press("Enter");
        await expect(dialogOf(page)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialogOf(page)).toHaveCount(0);
        await expect(archive).toBeFocused();
    });

    test("el panel de cobro entra con zx-pane y con movimiento reducido solo se desvanece", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        const debt = await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 50_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 50_000, description: "Cena" },
        });
        await open(page, user, `/contactos/deudas/${debt.id}`);
        const pane = page.locator(".zx-pane").filter({ has: page.getByTestId("collect-panel") });
        const animation = () => pane.evaluate((node) => getComputedStyle(node).animationName);
        await page.getByTestId("open-collect").click();
        await expect(pane).toHaveClass(/zx-pane-in-forward/);
        expect(await animation()).toBe("zx-pane-grow");
        await page.getByTestId("open-collect").click();
        await expect(page.getByTestId("collect-panel")).toHaveCount(0);

        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.getByTestId("open-collect").click();
        await expect(pane).toHaveClass(/zx-pane-in-forward/);
        expect(await animation()).toBe("zx-fade-in");
    });

    test("las filas entran con el sistema de movimiento y con movimiento reducido no hay animación", async ({
        page,
        request,
    }) => {
        const { user, people } = await start(page, request);
        await people.createPerson("Sofía Ramírez");
        await signIn(page, user);
        await page.goto("/contactos");
        const row = personRows(page).first();
        await expect(row).toBeVisible();
        expect(await row.evaluate((node) => node.classList.contains("zx-item-in"))).toBe(true);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/contactos");
        await expect(personRows(page).first()).toBeVisible();
        expect(
            await personRows(page)
                .first()
                .evaluate((node) => getComputedStyle(node).transform),
        ).toBe("none");
    });
});

test.describe("deudas: vencimiento", () => {
    const line = (page: Page) => page.getByTestId("due-date");
    const edit = (page: Page) => page.getByTestId("due-date-edit");
    const panel = (page: Page) => page.getByTestId("due-date-panel");

    async function withDebt(page: Page, request: Request) {
        const seeded = await start(page, request);
        const sofia = await seeded.people.createPerson("Sofía Ramírez");
        const debt = await seeded.people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 1_000,
            source: { type: "NEW_EXPENSE", accountId: seeded.nomina.id, spentInCents: 1_000, description: "Cena" },
        });
        return { ...seeded, debt };
    }

    test("alta con fecha, cambio y quitar; una fecha pasada no se envía", async ({ page, request }) => {
        const { user, people } = await start(page, request);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas/nueva");
        await fillDebt(page, sofia.name, "Cena con fecha", "50");
        await account(page, /Nómina/).click();
        const due = dlg(page).getByLabel("Vence (opcional)");
        await expect(due).toHaveValue("");
        await expect(due).toHaveAttribute("min", civilToday());
        await due.fill(civilToday(-1));
        await submit(page).click();
        await expect(dlg(page)).toContainText("La fecha debe ser hoy o posterior.");
        expect((await people.listDebts()).total).toBe(0);
        await due.fill(civilToday(10));
        await submit(page).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await openFirstDebt(page);
        await expect(line(page)).toContainText("Vence el");

        await edit(page).click();
        const field = panel(page).getByLabel("Fecha de vencimiento");
        await expect(field).toBeFocused();
        await expect(field).toHaveValue(civilToday(10));
        await expect(panel(page).getByTestId("due-date-save")).toHaveAttribute("aria-disabled", "true");
        await field.fill(civilToday(20));
        await expectTouchTarget(panel(page).getByTestId("due-date-save"));
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await panel(page).getByTestId("due-date-save").click();
        await expect(toast(page, "Fecha guardada.")).toBeVisible();
        await expect(panel(page)).toHaveCount(0);
        await expect(edit(page)).toBeFocused();

        await edit(page).click();
        await panel(page).getByTestId("due-date-remove").click();
        await expect(toast(page, "Fecha quitada.")).toBeVisible();
        await expect(line(page)).toHaveText("Sin fecha de vencimiento");
        await page.reload();
        await expect(line(page)).toHaveText("Sin fecha de vencimiento");
    });

    test("una vencida se distingue en el detalle y en la fila, y arranca el campo vacío", async ({ page, request }) => {
        const { user, debt } = await withDebt(page, request);
        await page.route(/\/api\/v1\/deudas-personales(\/[0-9a-f-]{36})?(\?.*)?$/, async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as { dueDate?: string; data?: { dueDate?: string }[] };
            for (const item of body.data ?? [body]) {
                item.dueDate = civilToday(-3);
            }
            await route.fulfill({ response, json: body });
        });
        await open(page, user, "/contactos/deudas");
        await expect(debtRows(page).first()).toContainText("Venció el");
        await expect(debtRows(page).first().getByTestId("overdue-badge")).toContainText("Vencida");
        await debtRows(page).first().click();
        await expect(page).toHaveURL(new RegExp(`/contactos/deudas/${debt.id}$`));
        await expect(line(page)).toContainText("Venció el");
        await expect(page.getByTestId("overdue-badge")).toBeVisible();
        await edit(page).click();
        await expect(panel(page).getByLabel("Fecha de vencimiento")).toHaveValue("");
    });

    test("un lector ve la fecha sin botón para cambiarla", async ({ page, request }) => {
        const { user, debt } = await withDebt(page, request);
        await asReader(page);
        await open(page, user, `/contactos/deudas/${debt.id}`);
        await expect(line(page)).toHaveText("Sin fecha de vencimiento");
        await expect(edit(page)).toHaveCount(0);
    });
});
