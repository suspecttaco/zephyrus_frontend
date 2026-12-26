import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth } from "./support/accounts";
import { cutOffToday, nearMidnight } from "./support/cutoff-day";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const NEAR_MIDNIGHT = "faltan menos de 3 minutos para medianoche: el día del corte cambiaría durante la prueba";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept?", "oct", "nov", "dic"];

// Mismo día del mes `offset` meses después de hoy, ajustado al largo de ese mes.
function monthsAhead(day: number, offset: number): string {
    const [year, month] = civilToday().split("-").map(Number) as [number, number, number];
    const last = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - 1 + offset, Math.min(day, last))).toISOString().slice(0, 10);
}

const dayAfter = (civil: string) => new Date(Date.parse(`${civil}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

const shown = (civil: string) => new RegExp(`${String(dayOfMonth(civil))} ${MONTHS[Number(civil.slice(5, 7)) - 1]}`);

async function start(page: Page, request: Request, cutOffDayPurchaseCycle: "NEXT" | "CLOSING" = "NEXT") {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const card = await api.create({
        name: "Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: cutOffToday(),
        paymentDueDays: 20,
        cutOffDayPurchaseCycle,
    });
    return { user, api, card };
}

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const calendarRows = (page: Page) => page.locator("zx-installment-calendar ol > li");
const listItem = (page: Page, description: string) =>
    page.locator("zx-installment-card").filter({ hasText: description });
const noPayment = async (page: Page) => {
    await expect(page.getByRole("button", { name: /^Pagar mensualidad/ })).toHaveCount(0);
    await expect(page.getByTestId("cycle-legend")).toHaveCount(0);
};

async function register(page: Page, description: string, total: string, months?: string) {
    await page
        .getByTestId(/^new-purchase(-compact)?$/)
        .filter({ visible: true })
        .first()
        .click();
    await page.getByLabel("Descripción").fill(description);
    await page.getByLabel("Monto total").fill(total);
    if (months !== undefined) {
        await page.getByLabel("Número de mensualidades").fill(months);
    }
    await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.describe("compras a plazos: la mensualidad se carga al abrir el ciclo", () => {
    test("registrar en el día de corte carga la primera sin recargar la página y agenda la siguiente apertura", async ({
        page,
        request,
    }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, card } = await start(page, request);
        await signIn(page, user);
        await page.goto(`/cuentas/${card.id}?vista=plazos`);
        await expect(page.getByText("No tienes compras a plazos activas en esta tarjeta")).toBeVisible();
        await register(page, "Refrigerador", "3,000");
        await expect(toast(page, "Compra a plazos registrada.")).toBeVisible();
        const item = page.locator("zx-card-installment-item").filter({ hasText: "Refrigerador" });
        await expect(item.getByText(/Cubiertas 1 de 6|^1 \/ 6$/).filter({ visible: true })).toBeVisible();
        await expect(page.getByText("$500.00").filter({ visible: true }).first()).toBeVisible();
        await noPayment(page);

        await page.getByRole("tab", { name: "Ciclo y movimientos" }).click();
        await expect(page.locator("zx-card-cycle-movements")).toContainText("Refrigerador");
        await expect(page.locator("zx-card-cycle-movements")).toContainText("$500.00");

        await page.getByRole("tab", { name: /^Compras a plazos/ }).click();
        await page
            .getByTestId(/^purchase-detail(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(calendarRows(page).first()).toContainText("Cargada");
        await expect(calendarRows(page).nth(1)).toContainText("Próxima");
        await expect(calendarRows(page).nth(1)).toContainText(shown(monthsAhead(cutOffToday(), 1)));
        await expect(calendarRows(page).nth(2)).toContainText(shown(monthsAhead(cutOffToday(), 2)));
        await expect(page.getByText("Próximo cargo:")).toBeVisible();
        await noPayment(page);
    });

    test("con «Ciclo que cierra» las aperturas caen al día siguiente de cada corte", async ({ page, request }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card } = await start(page, request, "CLOSING");
        const purchase = await api.createInstallment({
            accountId: card.id,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        await signIn(page, user);
        await page.goto(`/tarjetas/${purchase.id}`);
        await expect(calendarRows(page).first()).toContainText("Cargada");
        await expect(calendarRows(page).nth(1)).toContainText(shown(civilToday(1)));
        await expect(calendarRows(page).nth(2)).toContainText(shown(dayAfter(monthsAhead(cutOffToday(), 1))));
        await noPayment(page);
    });

    test("se puede adelantar desde la lista y una compra de una mensualidad queda liquidada", async ({
        page,
        request,
    }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card } = await start(page, request);
        await api.createInstallment({
            accountId: card.id,
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        await signIn(page, user);
        await page.goto("/movimientos?vista=plazos");
        const item = listItem(page, "Refrigerador");
        await noPayment(page);
        await item.getByRole("button", { name: /^Adelantar/ }).click();
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantó 1 mensualidad: $500.00.")).toBeVisible();
        await expect(item).toContainText("Cubiertas 2 de 6");

        await register(page, "Licuadora", "900", "1");
        await expect(listItem(page, "Licuadora")).toHaveCount(0);
        await page.getByTestId("plan-filter-terminadas").click();
        await expect(listItem(page, "Licuadora")).toContainText("Liquidada");
    });

    test("desde /movimientos el alta actualiza el resumen de plazos y la lista de movimientos", async ({
        page,
        request,
    }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user } = await start(page, request);
        await signIn(page, user);
        await page.goto("/movimientos?vista=plazos");
        await register(page, "Pantalla", "1,200");
        await expect(listItem(page, "Pantalla")).toContainText("Cubiertas 1 de 6");
        await expect(page.getByTestId("plans-debt")).toContainText("$1,000.00");
        await page.getByRole("tab", { name: /^Movimientos/ }).click();
        await expect(page.locator("zx-account-movement-row").filter({ hasText: "Pantalla" })).toContainText("$200.00");
    });
});
