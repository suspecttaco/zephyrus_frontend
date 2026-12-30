import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth } from "./support/accounts";
import { nearMidnight } from "./support/cutoff-day";
import { peopleApi } from "./support/people";
import { newUser, registerViaApi } from "./support/users";

// El corte nunca cae hoy: el alta en el día del corte tiene su propio archivo.
const cutOffDay = () => (Number(civilToday().slice(-2)) === 10 ? 11 : 10);

async function start(page: Page, request: APIRequestContext, cutOff = cutOffDay(), limitInCents = 5_000_000) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const card = await api.create({
        name: "Oro",
        type: "CREDIT",
        creditLimitInCents: limitInCents,
        cutOffDay: cutOff,
        paymentDueDays: 20,
    });
    const headers = { Authorization: `Bearer ${api.token}` };
    return {
        user,
        api,
        card,
        async category(name: string): Promise<string> {
            const response = await request.post("/api/v1/categorias", { headers, data: { name } });
            expect(response.status()).toBe(201);
            return ((await response.json()) as { id: string }).id;
        },
        async removeCategory(id: string): Promise<void> {
            const response = await request.delete(`/api/v1/categorias/${id}`, { headers });
            expect(response.status()).toBe(204);
        },
        async edit(purchaseId: string, data: object): Promise<void> {
            const response = await request.patch(`/api/v1/compras-plazos/${purchaseId}`, { headers, data });
            expect(response.status()).toBe(200);
        },
        seed: () =>
            api.createInstallment({
                accountId: card.id,
                description: "Refrigerador",
                totalAmountInCents: 300_000,
                totalInstallments: 6,
            }),
    };
}

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const editDialog = (page: Page) => page.getByRole("dialog", { name: "Editar compra a plazos" });
const description = (page: Page) => editDialog(page).getByLabel("Descripción");
const category = (page: Page) => editDialog(page).getByLabel("Categoría");
const categoryLine = (page: Page) => page.getByTestId("purchase-category");
const save = (page: Page) => editDialog(page).getByRole("button", { name: "Guardar cambios" });

const total = (page: Page) => editDialog(page).getByLabel("Monto total");
const months = (page: Page) => editDialog(page).getByLabel("Número de mensualidades");
const reviewButton = (page: Page) => editDialog(page).getByRole("button", { name: "Revisar cambios" });
const reviewRegion = (page: Page) => editDialog(page).getByRole("region", { name: "Cambios al guardar la compra" });
const saveAnyway = (page: Page) => editDialog(page).getByRole("button", { name: "Guardar de todos modos" });
const calendarRows = (page: Page) => page.locator("zx-installment-calendar ol > li");
const metrics = (page: Page) => page.getByRole("group", { name: "Datos de la compra" });

async function openEdit(page: Page) {
    await page.getByTestId("edit-purchase").click();
    await expect(description(page)).toBeVisible();
}

test.describe("compras a plazos: categoría y edición de textos (F70)", () => {
    test("registrar con categoría y cambiar descripción y categoría se ve en el detalle y en los movimientos", async ({
        page,
        request,
    }) => {
        const s = await start(page, request);
        await s.category("Electrodomésticos");
        await signIn(page, s.user);
        await page.goto(`/movimientos(modal:tarjeta/${s.card.id}/nueva-compra)?vista=plazos`);
        const create = page.getByRole("dialog", { name: "Nueva compra a plazos" });
        await create.getByLabel("Descripción").fill("Refrigerador");
        await create.getByLabel("Monto total").fill("3,000");
        await create.getByLabel("Categoría").selectOption({ label: "Electrodomésticos" });
        await create.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(toast(page, "Compra a plazos registrada.")).toBeVisible();

        await page.getByRole("link", { name: /Ver detalle/ }).click();
        await expect(categoryLine(page)).toContainText("Electrodomésticos");

        await openEdit(page);
        await expect(description(page)).toBeFocused();
        await expect(save(page)).toHaveAttribute("aria-disabled", "true");
        await description(page).fill("Lavadora");
        await category(page).selectOption({ label: "Supermercado" });
        await expect(editDialog(page)).toContainText("El nombre cambia también en sus movimientos.");
        await expect(editDialog(page)).toContainText("La categoría cambia también en los cargos ya hechos.");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await save(page).click();
        await expect(toast(page, "Compra actualizada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Lavadora", level: 1 })).toBeVisible();
        await expect(categoryLine(page)).toContainText("Supermercado");

        await page.goto(`/cuentas/${s.card.id}`);
        await expect(page.getByText(/Lavadora/).first()).toBeVisible();
        await expect(page.getByText(/Refrigerador/)).toHaveCount(0);
    });

    test("cerrar con cambios pide confirmación y descartarlos deja la compra como estaba", async ({
        page,
        request,
    }) => {
        const s = await start(page, request);
        const purchase = await s.seed();
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(categoryLine(page)).toContainText("Sin categoría");

        await openEdit(page);
        await description(page).fill("Estufa");
        await editDialog(page).getByRole("button", { name: "Cancelar" }).click();
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await confirm.getByRole("button", { name: "Seguir editando" }).click();
        await expect(confirm).toHaveCount(0);
        await expect(description(page)).toHaveValue("Estufa");
        await page.keyboard.press("Escape");
        await confirm.getByRole("button", { name: "Descartar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/tarjetas/${purchase.id}`);
        await expect(page.getByRole("heading", { name: "Refrigerador", level: 1 })).toBeVisible();
    });

    test("una cancelada con categoría archivada la conserva al cambiar la descripción", async ({ page, request }) => {
        const s = await start(page, request);
        const id = await s.category("Jardín");
        const purchase = await s.seed();
        await s.edit(purchase.id, { category: id });
        await s.api.cancelInstallment(purchase.id);
        await s.removeCategory(id);
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(categoryLine(page)).toContainText("Jardín (archivada)");

        await openEdit(page);
        await expect(editDialog(page)).toContainText(
            "La compra está cancelada: solo puedes cambiar la descripción y la categoría.",
        );
        await expect(category(page)).toHaveValue(id);
        await expect(total(page)).toBeDisabled();
        await expect(months(page)).toBeDisabled();
        await expect(editDialog(page).getByRole("button", { name: "12 meses" })).toBeDisabled();
        await description(page).fill("Manguera");
        await save(page).click();
        await expect(toast(page, "Compra actualizada.")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Manguera", level: 1 })).toBeVisible();
        await expect(categoryLine(page)).toContainText("Jardín (archivada)");
    });
});

test.describe("compras a plazos: edición de importes (F70)", () => {
    test.beforeEach(() => {
        test.skip(nearMidnight(), "el cambio de día caería dentro de la prueba");
    });

    test("subir monto y meses con un corte cerrado avisa, y bajar los meses actualiza el calendario", async ({
        page,
        request,
    }) => {
        const s = await start(page, request, dayOfMonth(civilToday(-2)));
        const purchase = await s.api.createInstallment({
            accountId: s.card.id,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
            postedDate: civilToday(-3),
        });
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);

        await openEdit(page);
        await total(page).fill("3,600");
        await editDialog(page).getByRole("button", { name: "12 meses" }).click();
        await expect(page.getByTestId("edit-monthly")).toHaveText("12 mensualidades de $300.00");
        await reviewButton(page).click();
        await expect(reviewRegion(page)).toBeFocused();
        await expect(reviewRegion(page)).toContainText(
            "Mensualidades: de 6 mensualidades de $500.00 a 12 mensualidades de $300.00.",
        );
        await expect(reviewRegion(page)).toContainText("Monto total: de $3,000.00 a $3,600.00.");
        await expect(reviewRegion(page)).toContainText("La deuda de la tarjeta sube $600.00.");
        await expect(reviewRegion(page)).toContainText("Mensualidad 1: de $500.00 a $300.00");
        await expect(reviewRegion(page)).toContainText("Esto cambia los cargos de un estado de cuenta ya cerrado.");
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await editDialog(page).getByRole("button", { name: "Volver a editar" }).click();
        await expect(total(page)).toBeFocused();
        await expect(total(page)).toHaveValue("3,600");
        await reviewButton(page).click();
        await saveAnyway(page).click();
        await expect(toast(page, "Compra actualizada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(metrics(page)).toContainText("$3,600.00");
        await expect(metrics(page)).toContainText("$300.00");
        await expect(page.getByText("Cubiertas 2 de 12")).toBeVisible();

        await openEdit(page);
        await months(page).fill("3");
        await reviewButton(page).click();
        await expect(reviewRegion(page)).toContainText("La deuda de la tarjeta no cambia.");
        await expect(reviewRegion(page)).toContainText("Mensualidad 1: de $300.00 a $1,200.00");
        await saveAnyway(page).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(calendarRows(page)).toHaveCount(3);
    });

    test("subir meses tras pagar deja el crédito en negativo, lo avisa y la tarjeta lo explica", async ({
        page,
        request,
    }) => {
        const s = await start(page, request, cutOffDay(), 300_000);
        const bank = await s.api.create({ name: "Nómina", type: "DEBIT" });
        await s.api.move(bank.id, "INCOME", 1_000_000);
        const purchase = await s.seed();
        await s.api.payCard(s.card.id, { sourceAccountId: bank.id, amountInCents: 50_000 });
        await s.api.createInstallment({
            accountId: s.card.id,
            description: "Seguro",
            totalAmountInCents: 50_000,
            totalInstallments: 100,
        });
        await s.api.payCard(s.card.id, { sourceAccountId: bank.id, amountInCents: 500 });
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);

        await openEdit(page);
        await editDialog(page).getByRole("button", { name: "12 meses" }).click();
        await reviewButton(page).click();
        await expect(reviewRegion(page)).toContainText(
            "Tu crédito disponible quedará en -$245.00: la tarjeta no admitirá gastos nuevos hasta que los cargos consuman lo reservado. El saldo a favor no amplía el límite.",
        );
        await saveAnyway(page).click();
        await expect(toast(page, "Compra actualizada.")).toBeVisible();

        await page.goto(`/cuentas/${s.card.id}`);
        const note = page.getByTestId("no-credit").filter({ visible: true });
        await expect(note).toHaveText("Sin crédito para gastos nuevos hasta que los cargos consuman lo reservado.");
        await expect(page.getByText("-$245.00").filter({ visible: true }).first()).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("lo adelantado impide bajar el total y se explica en el monto", async ({ page, request }) => {
        const s = await start(page, request);
        const purchase = await s.seed();
        await s.api.advanceInstallments(purchase.id, { count: 3 });
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);

        await openEdit(page);
        await total(page).fill("1,000");
        await reviewButton(page).click();
        await expect(editDialog(page)).toContainText(
            "Con lo que ya adelantaste, el total no puede bajar de $1,500.01.",
        );
        await expect(total(page)).toHaveValue("1,000");
        await expect(reviewRegion(page)).toHaveCount(0);
    });

    test("una deuda con cobro se ajusta y, bajo lo cobrado, se explica por qué no se puede", async ({
        page,
        request,
    }) => {
        const s = await start(page, request);
        const bank = await s.api.create({ name: "Nómina", type: "DEBIT" });
        const purchase = await s.seed();
        const people = await peopleApi(request, s.user);
        const ana = await people.createPerson("Ana Torres");
        const debt = await people.createDebt({
            contactId: ana.id,
            concept: "Mitad",
            amountInCents: 200_000,
            source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: purchase.id },
        });
        expect((await people.collect(debt.id, 30_000, bank.id)).status).toBeLessThan(300);
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);

        await openEdit(page);
        await total(page).fill("1,500");
        await reviewButton(page).click();
        await expect(editDialog(page)).toContainText(
            "Las deudas de esta compra suman $500.00 más que el nuevo total. Ajústalas para guardar.",
        );
        await expect(editDialog(page)).toContainText("Importe actual: $2,000.00 · Cobrado: $300.00 · Activa");
        const amount = editDialog(page).getByLabel("Nuevo importe de Ana Torres · Mitad");
        await amount.fill("200");
        await expect(editDialog(page)).toContainText("No puede ser menor que lo que ya te pagaron: $300.00.");
        await amount.fill("1,500");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await reviewButton(page).click();
        await editDialog(page)
            .getByRole("button", { name: /^Guardar/ })
            .click();
        await expect(toast(page, "Compra actualizada.")).toBeVisible();
        expect((await people.getDebt(debt.id)).amountInCents).toBe(150_000);

        await openEdit(page);
        await total(page).fill("200");
        await reviewButton(page).click();
        await expect(editDialog(page)).toContainText(
            "El total no puede bajar de $300.00: ya cobraste o liquidaste deudas de esta compra.",
        );
        await expect(editDialog(page)).toContainText("Ana Torres · Mitad: ya cobraste $300.00.");
        await expect(editDialog(page).getByRole("button", { name: "Ajustar deudas" })).toHaveCount(0);
        await expect(editDialog(page).getByRole("button", { name: "Guardar cambios" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });

    test("reactivar una liquidada con categoría archivada se explica al editar y al mover la fecha", async ({
        page,
        request,
    }) => {
        const s = await start(page, request);
        const id = await s.category("Jardín");
        const purchase = await s.api.createInstallment({
            accountId: s.card.id,
            description: "Manguera",
            totalAmountInCents: 30_000,
            totalInstallments: 1,
        });
        await s.edit(purchase.id, { category: id });
        await s.removeCategory(id);
        await signIn(page, s.user);
        await page.goto(`/tarjetas/${purchase.id}`);

        await page.getByTestId("change-posting").click();
        await page.getByLabel("Fecha de asiento").fill(civilToday(5));
        await page.getByTestId("review-posting").click();
        await expect(page.getByText(/La compra volvería a estar activa y su categoría está archivada/)).toBeVisible();
        await page.getByTestId("edit-from-posting").click();
        await expect(description(page)).toBeVisible();

        await months(page).fill("2");
        await total(page).fill("600");
        await reviewButton(page).click();
        await expect(editDialog(page)).toContainText(
            "Esta compra volvería a estar activa y su categoría está archivada. Elige otra o quítala.",
        );
        await category(page).selectOption({ label: "Sin categoría" });
        await reviewButton(page).click();
        await expect(reviewRegion(page)).toContainText("La compra vuelve a estar activa.");
        await editDialog(page)
            .getByRole("button", { name: /^Guardar/ })
            .click();
        await expect(toast(page, "Compra actualizada.")).toBeVisible();
        await expect(categoryLine(page)).toContainText("Sin categoría");
    });

    test("una cuenta Lectora no ve «Editar compra» ni abre el modal", async ({ page, request }) => {
        const s = await start(page, request);
        const purchase = await s.seed();
        await signIn(page, s.user);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(page.getByRole("heading", { name: "Refrigerador", level: 1 })).toBeVisible();
        await expect(page.getByTestId("edit-purchase")).toHaveCount(0);
        await page.goto(`/tarjetas/${purchase.id}(modal:compras/${purchase.id}/editar)`);
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });
});
