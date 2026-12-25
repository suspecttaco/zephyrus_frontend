import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday } from "./support/accounts";
import { OWED, money, seedOwed } from "./support/own-vs-owed";
import { peopleApi } from "./support/people";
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
const plainMetric = (page: Page, testId: string) => page.getByTestId(testId);

test.describe("lo propio y lo que te deben: detalle de cuenta", () => {
    test("la tarjeta muestra lo que te deben y el enlace de la cuenta abre las deudas de esa cuenta con su chip", async ({
        page,
        request,
    }) => {
        const { user, world } = await start(page, request);
        const api = await accountsApi(request, user);
        // La compra a plazos sube la deuda total, pero sin mensualidad cargada no entra en «Tu parte» del ciclo.
        await api.createInstallment({
            accountId: world.visa.id,
            description: "Laptop",
            totalAmountInCents: 120_000,
            totalInstallments: 12,
        });
        await page.goto(`/cuentas/${world.visa.id}`);
        await expect(page.getByTestId("owed-amount")).toHaveText(money(TOTAL_OWED));
        if ((page.viewportSize()?.width ?? 0) >= 768) {
            await expect(page.getByTestId("charged-debt")).toBeVisible();
            await expect(page.getByTestId("own-card")).toContainText("Tu parte de este ciclo");
            await expect(page.getByTestId("own-amount")).toHaveText(money(OWN));
            await page.getByTestId("owed-debts-link").click();
            await expect(page).toHaveURL(`/contactos/deudas?cuenta=${world.visa.id}`);
            await page.goBack();
        }
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await page.goto(`/contactos/deudas?cuenta=${world.visa.id}`);
        await expect(page.getByTestId("account-filter")).toContainText("Cuenta: Visa Oro");
        await expect(page.getByTestId("debt-item")).toHaveCount(2);
        await expect(page.getByTestId("debt-item").first()).toContainText("Sofía Prueba");

        await page.getByTestId("remove-account-filter").click();
        await expect(page).toHaveURL("/contactos/deudas");
        await expect(page.getByTestId("account-filter")).toHaveCount(0);
        await expect(page.getByTestId("debt-item")).toHaveCount(3);
    });

    test("un cargo asentado en el ciclo siguiente ya resta de «Tu parte» lo que te deben de él", async ({
        page,
        request,
    }) => {
        test.skip((page.viewportSize()?.width ?? 0) < 768, "La vista móvil no muestra «Tu parte»");
        const { user, world } = await start(page, request);
        const api = await accountsApi(request, user);
        const people = await peopleApi(request, user);
        // El corte es mañana: asentado ese día ya cuenta al ciclo siguiente.
        await api.addMovement(world.visa.id, {
            type: "EXPENSE",
            amountInCents: 60_000,
            description: "Boletos",
            postedDate: civilToday(1),
        });
        const late = (await api.movements(world.visa.id)).find((item) => item.description === "Boletos");
        await people.createDebt({
            contactId: world.sofia.id,
            concept: "Boletos",
            amountInCents: 25_000,
            source: { type: "MOVEMENT", movementId: late?.id ?? "" },
        });
        await page.goto(`/cuentas/${world.visa.id}`);
        await expect(page.getByTestId("owed-amount")).toHaveText(money(TOTAL_OWED + 25_000));
        await expect(page.getByTestId("own-amount")).toHaveText(money(OWN + 60_000 - 25_000));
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

    test("sin deudas ligadas la tarjeta muestra «Te deben» en cero", async ({ page, request }) => {
        const { world } = await start(page, request, false);
        await page.goto(`/cuentas/${world.visa.id}`);
        await expect(page.getByTestId("owed-amount")).toHaveText(money(0));
        await expect(page.getByText("Tu parte")).toHaveCount(0);
    });

    test("una cuenta que no existe en el filtro se resuelve con la lista vacía o el error estándar", async ({
        page,
        request,
    }) => {
        await start(page, request);
        await page.goto("/contactos/deudas?cuenta=0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8cff");
        await expect(page.getByTestId("account-filter")).toContainText("Cuenta filtrada");
        await expect(
            page.getByText("No hay deudas activas ligadas a esta cuenta").or(page.getByText("No pudimos cargar")),
        ).toBeVisible();
    });
});

test.describe("lo propio y lo que te deben: ciclo", () => {
    test("el ciclo del detalle muestra sus totales y navega al cerrado sin el desglose de lo que te deben", async ({
        page,
        request,
    }) => {
        const { world } = await start(page, request);
        await page.goto(`/cuentas/${world.visa.id}`);
        await expect(page.getByTestId("total-cycle")).toBeVisible();
        await expect(page.getByTestId("cycle-owed")).toHaveCount(0);
        await expect(page.getByTestId("own-share-cycle")).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await page.goto(`/cuentas/${world.visa.id}?corte=${world.previousCutOff}`);
        await expect(page.getByTestId("total-cycle")).toBeVisible();
        await expect(page.getByText("Tu parte del ciclo")).toHaveCount(0);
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
