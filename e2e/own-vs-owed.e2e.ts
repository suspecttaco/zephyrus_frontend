import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { OWED, money, seedOwed } from "./support/own-vs-owed";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const TOTAL_OWED = OWED.currentOwed + OWED.closedOwed;
const TOTAL_DEBT = OWED.currentSpent + OWED.closedSpent;
const OWN = TOTAL_DEBT - TOTAL_OWED;

async function start(page: Page, request: Request, withDebts = true) {
    const user = await registerViaApi(request, newUser());
    await mockUnreadCount(page, 0);
    const world = await seedOwed(request, user, withDebts);
    await signIn(page, user);
    return { user, world };
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const metric = (page: Page, label: string) =>
    page.locator("section[aria-labelledby='account-metrics'] article").filter({ hasText: label });
const plainMetric = (page: Page, testId: string) => page.getByTestId(testId);

test.describe("lo propio y lo que te deben: detalle de cuenta", () => {
    test("la tarjeta muestra lo que te deben y tu parte, y el enlace abre las deudas de esa cuenta con su chip", async ({
        page,
        request,
    }) => {
        const { world } = await start(page, request);
        await page.goto(`/cuentas/${world.visa.id}`);
        await expect(metric(page, "Te deben de esto")).toContainText(money(TOTAL_OWED));
        await expect(metric(page, "Tu parte")).toContainText(money(OWN));
        await expect(metric(page, "Tu parte")).toContainText("Deuda total menos lo que te deben");
        await expect(metric(page, "Deuda total").first()).toContainText(money(TOTAL_DEBT));
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        const link = page.getByTestId("owed-debts-link");
        await expect(link).toHaveAccessibleName("Ver las deudas de esta cuenta (Visa Oro)");
        const box = await link.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        await link.click();
        await expect(page).toHaveURL(`/personas/deudas?cuenta=${world.visa.id}`);
        await expect(page.getByTestId("account-filter")).toContainText("Cuenta: Visa Oro");
        await expect(page.getByTestId("debt-item")).toHaveCount(2);
        await expect(page.getByTestId("debt-item").first()).toContainText("Sofía Prueba");

        await page.getByTestId("remove-account-filter").click();
        await expect(page).toHaveURL("/personas/deudas");
        await expect(page.getByTestId("account-filter")).toHaveCount(0);
        await expect(page.getByTestId("debt-item")).toHaveCount(3);
    });

    test("efectivo con préstamo muestra solo «Te deben de esta cuenta»; débito sin deudas no muestra nada nuevo", async ({
        page,
        request,
    }) => {
        const { world } = await start(page, request);
        await page.goto(`/cuentas/${world.efectivo.id}`);
        await expect(plainMetric(page, "owed-card")).toContainText("Te deben de esta cuenta");
        await expect(plainMetric(page, "owed-card")).toContainText(money(OWED.loan));
        await expect(plainMetric(page, "owed-card")).toContainText("Préstamos y deudas activas ligadas a esta cuenta.");
        await expect(page.getByText("Tu parte")).toHaveCount(0);
        await page.goto(`/cuentas/${world.nomina.id}`);
        await expect(plainMetric(page, "balance-card")).toContainText("Saldo disponible");
        await expect(plainMetric(page, "owed-card")).toHaveCount(0);
        await expect(page.getByText("Te deben")).toHaveCount(0);
        await expect(page.getByText("Nadie te debe")).toHaveCount(0);
    });

    test("sin deudas ligadas la tarjeta dice «Nadie te debe de esta tarjeta»", async ({ page, request }) => {
        const { world } = await start(page, request, false);
        await page.goto(`/cuentas/${world.visa.id}`);
        await expect(page.getByTestId("nobody-owes")).toHaveText("Nadie te debe de esta tarjeta");
        await expect(page.getByText("Tu parte")).toHaveCount(0);
        await expect(page.getByTestId("owed-debts-link")).toHaveCount(0);
    });

    test("una cuenta que no existe en el filtro se resuelve con la lista vacía o el error estándar", async ({
        page,
        request,
    }) => {
        await start(page, request);
        await page.goto("/personas/deudas?cuenta=0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8cff");
        await expect(page.getByTestId("account-filter")).toContainText("Cuenta filtrada");
        await expect(
            page.getByText("No hay deudas activas ligadas a esta cuenta").or(page.getByText("No pudimos cargar")),
        ).toBeVisible();
    });
});

test.describe("lo propio y lo que te deben: ciclo", () => {
    test("el ciclo en curso desglosa lo que te deben y tu parte; el cerrado dice «Aún te deben» sin tu parte", async ({
        page,
        request,
    }) => {
        const { world } = await start(page, request);
        await page.goto(`/cortes/${world.visa.id}`);
        const block = page.getByTestId("cycle-owed");
        await expect(block).toContainText("Te deben de este ciclo");
        await expect(page.getByTestId("total-owed")).toHaveText(money(OWED.currentOwed));
        await expect(page.getByTestId("owed-charges")).toHaveText(money(OWED.currentOwed));
        await expect(page.getByTestId("owed-projected")).toHaveText(money(0));
        await expect(page.getByTestId("own-share-cycle")).toContainText(money(OWED.currentSpent - OWED.currentOwed));
        await expect(page.getByTestId("own-share-cycle")).toContainText("Total del ciclo menos lo que te deben");
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await page.goto(`/cortes/${world.visa.id}?corte=${world.previousCutOff}`);
        await expect(page.getByTestId("cycle-owed")).toContainText("Aún te deben de este ciclo");
        await expect(page.getByTestId("total-owed")).toHaveText(money(OWED.closedOwed));
        await expect(page.getByTestId("own-share-cycle")).toHaveCount(0);
        await expect(page.getByText("Tu parte del ciclo")).toHaveCount(0);
    });

    test("sin deudas no aparece el bloque del ciclo", async ({ page, request }) => {
        const { world } = await start(page, request, false);
        await page.goto(`/cortes/${world.visa.id}`);
        await expect(page.getByTestId("total-cycle")).toBeVisible();
        await expect(page.getByTestId("cycle-owed")).toHaveCount(0);
    });
});

test.describe("lo propio y lo que te deben: tablero", () => {
    test("el tablero pinta la tarjeta con la barra de tres tramos y su leyenda, con «Pagar» por el estado vencido y sin «Te deben» por cuenta ni «Tus tarjetas»", async ({
        page,
        request,
    }) => {
        await start(page, request);
        const cards = page.locator("zx-dashboard-credit-card-row");
        await expect(cards.locator("zx-split-bar")).toBeVisible();
        await expect(cards.locator("zx-progress-bar")).toHaveCount(0);
        await expect(cards.getByTestId("card-owed")).toHaveText(money(TOTAL_OWED));
        await expect(cards.getByTestId("card-own")).toHaveText(money(OWN));
        await expect(cards.getByTestId("card-pay-link")).toBeVisible();
        await expect(page.getByTestId("your-cards")).toHaveCount(0);
        await expect(page.getByTestId("account-owed")).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});
