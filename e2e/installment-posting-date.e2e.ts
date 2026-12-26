import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth } from "./support/accounts";
import { nearMidnight } from "./support/cutoff-day";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const NEAR_MIDNIGHT = "faltan menos de 3 minutos para medianoche: las fechas relativas cambiarían durante la prueba";
const CLOSED = "Esto cambia los cargos de un estado de cuenta ya cerrado.";

async function start(page: Page, request: Request, cutOffOffset: number) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const card = await api.create({
        name: "Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: dayOfMonth(civilToday(cutOffOffset)),
        paymentDueDays: 20,
    });
    return { user, api, card };
}

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const calendarRows = (page: Page) => page.locator("zx-installment-calendar ol > li");
const covered = (page: Page, text: string) => page.getByRole("group", { name: "Datos de la compra" }).getByText(text);
const changes = (page: Page) => page.getByTestId("posting-changes").locator("li");

async function openForm(page: Page, description: string, posted: string) {
    await page
        .getByTestId(/^new-purchase(-compact)?$/)
        .filter({ visible: true })
        .first()
        .click();
    await page.getByLabel("Descripción").fill(description);
    await page.getByLabel("Monto total").fill("3,000");
    await page.getByLabel("Fecha de asiento").fill(posted);
}

async function correct(page: Page, date: string) {
    await page.getByTestId("change-posting").click();
    await page.getByLabel("Fecha de asiento").fill(date);
    await page.getByTestId("review-posting").click();
}

async function seed(api: Awaited<ReturnType<typeof accountsApi>>, accountId: string, patch: object = {}) {
    return api.createInstallment({
        accountId,
        description: "Refrigerador",
        totalAmountInCents: 300_000,
        totalInstallments: 6,
        ...patch,
    });
}

test.describe("compras a plazos: fecha de asiento", () => {
    test.beforeEach(() => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
    });

    test("un alta pasada sin cortes cerrados registra sin paso extra", async ({ page, request }) => {
        const { user, card } = await start(page, request, -10);
        await signIn(page, user);
        await page.goto(`/cuentas/${card.id}?vista=plazos`);
        await openForm(page, "Refrigerador", civilToday(-3));
        await expect(page.getByRole("dialog")).toContainText("Las mensualidades ya vencidas se cargan al registrar");
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(toast(page, "Compra a plazos registrada.")).toBeVisible();
    });

    test("un alta que toca un corte cerrado avisa y solo registra al confirmar", async ({ page, request }) => {
        const { user, card } = await start(page, request, -2);
        await signIn(page, user);
        await page.goto(`/cuentas/${card.id}?vista=plazos`);
        await openForm(page, "Refrigerador", civilToday(-10));
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(page.locator("zx-posting-warning")).toContainText(CLOSED);
        await page.getByRole("button", { name: "Registrar de todos modos" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const item = page.locator("zx-card-installment-item").filter({ hasText: "Refrigerador" });
        await expect(item.getByText(/Cubiertas 2 de 6|^2 \/ 6$/).filter({ visible: true })).toBeVisible();
    });

    test("un alta futura queda con 0 cubiertas y la primera fecha es el asiento", async ({ page, request }) => {
        const { user, api, card } = await start(page, request, -10);
        const purchase = await seed(api, card.id, { postedDate: civilToday(5) });
        await signIn(page, user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(covered(page, "Cubiertas 0 de 6")).toBeVisible();
        await expect(calendarRows(page).first()).toContainText("Próxima");
        await expect(calendarRows(page).first()).toContainText(new RegExp(`${String(dayOfMonth(civilToday(5)))} `));
        await expect(page.getByTestId("posting-date")).toContainText("Fecha de asiento:");
    });

    test("corregir deshace y vuelve a cargar, y la tarjeta queda al día al volver", async ({ page, request }) => {
        const { user, api, card } = await start(page, request, -2);
        const purchase = await seed(api, card.id, { postedDate: civilToday(-10) });
        await signIn(page, user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(covered(page, "Cubiertas 2 de 6")).toBeVisible();

        await correct(page, civilToday(3));
        await expect(changes(page).filter({ hasText: "se deshace el cargo" })).toHaveCount(2);
        await expect(page.locator("zx-posting-warning")).toContainText(CLOSED);
        await page.getByTestId("save-posting").click();
        await expect(toast(page, "Fecha de asiento actualizada.")).toBeVisible();
        await expect(covered(page, "Cubiertas 0 de 6")).toBeVisible();

        await correct(page, civilToday(-10));
        await expect(changes(page).filter({ hasText: "se carga con fecha" })).toHaveCount(2);
        await page.getByTestId("save-posting").click();
        await expect(covered(page, "Cubiertas 2 de 6")).toBeVisible();

        await page.getByRole("link", { name: "Ver movimientos de la tarjeta" }).click();
        await expect(page.getByText("$1,000.00").filter({ visible: true }).first()).toBeVisible();
    });

    test("una liquidada se corrige y vuelve a estar activa", async ({ page, request }) => {
        const { user, api, card } = await start(page, request, -10);
        const purchase = await seed(api, card.id, { totalInstallments: 1 });
        await signIn(page, user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(page.getByTestId("purchase-status")).toContainText("Liquidada");
        await correct(page, civilToday(4));
        await expect(changes(page).filter({ hasText: "La compra vuelve a estar activa." })).toBeVisible();
        await page.getByTestId("save-posting").click();
        await expect(page.getByTestId("purchase-status")).toContainText("Activa");
    });

    test("con un adelanto no se ofrece cambiar la fecha", async ({ page, request }) => {
        const { user, api, card } = await start(page, request, -10);
        const purchase = await seed(api, card.id);
        await api.advanceInstallments(purchase.id, { count: 1 });
        await signIn(page, user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(page.getByTestId("posting-date")).toBeVisible();
        await expect(page.getByTestId("change-posting")).toHaveCount(0);
    });

    test("a 375 px el formulario y el panel no desbordan", async ({ page, request }) => {
        await page.setViewportSize({ width: 375, height: 812 });
        const { user, api, card } = await start(page, request, -2);
        const purchase = await seed(api, card.id, { postedDate: civilToday(-10) });
        const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        await signIn(page, user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await correct(page, civilToday(3));
        await expect(page.getByTestId("save-posting")).toBeVisible();
        expect(await overflow()).toBeLessThanOrEqual(0);

        await page.goto(`/cuentas/${card.id}?vista=plazos`);
        await openForm(page, "Pantalla", civilToday(-10));
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(page.locator("zx-posting-warning")).toBeVisible();
        expect(await overflow()).toBeLessThanOrEqual(0);
        const dialog = page.getByRole("dialog");
        expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    });
});
