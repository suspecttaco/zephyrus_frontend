import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { contrast } from "./support/contrast";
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

async function useTheme(page: Page, dark: boolean) {
    await page.addInitScript(
        (theme) => {
            localStorage.setItem("zx.theme", theme);
        },
        dark ? "dark" : "light",
    );
}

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
        await expect(metric(page, "Te deben de esta cuenta")).toContainText(money(OWED.loan));
        await expect(metric(page, "Te deben de esta cuenta")).toContainText(
            "Préstamos y deudas activas ligadas a esta cuenta",
        );
        await expect(page.getByText("Tu parte")).toHaveCount(0);
        await page.goto(`/cuentas/${world.nomina.id}`);
        await expect(metric(page, "Saldo")).toBeVisible();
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
    test("tarjeta, «Mis cuentas» y «Tus tarjetas» muestran las cifras y la barra segmentada", async ({
        page,
        request,
    }) => {
        await start(page, request);
        const cards = page.locator("zx-dashboard-credit-card-row");
        await expect(cards.getByTestId("card-owed")).toHaveText(money(TOTAL_OWED));
        await expect(cards.getByTestId("card-own")).toHaveText(money(OWN));
        const bar = cards.locator("zx-split-bar");
        await expect(bar).toHaveAttribute(
            "aria-label",
            `Uso del límite: tu parte ${money(OWN)}, te deben ${money(TOTAL_OWED)}`,
        );
        await expect(bar).toHaveAttribute("role", "img");

        const accounts = page.locator("zx-dashboard-accounts");
        const visaRow = accounts.locator("zx-dashboard-credit-card-row").filter({ hasText: "Visa Oro" });
        await expect(visaRow.getByTestId("account-owed")).toHaveCount(0);
        const cashRow = accounts.locator("li").filter({ hasText: "Efectivo" });
        await expect(cashRow.getByTestId("account-owed")).toHaveText(`Te deben ${money(OWED.loan)}`);
        const debitRow = accounts.locator("li").filter({ hasText: "Nómina" });
        await expect(debitRow.getByTestId("account-owed")).toHaveCount(0);

        const mine = page.getByTestId("your-cards");
        await expect(mine).toContainText("Tus tarjetas");
        await expect(page.getByTestId("your-cards-own")).toHaveText(money(OWN));
        await expect(page.getByTestId("your-cards-owed")).toHaveText(money(TOTAL_OWED));
        await expect(mine.locator("zx-split-bar")).toHaveAttribute(
            "aria-label",
            `Deuda de tus tarjetas: tu parte ${money(OWN)}, te deben ${money(TOTAL_OWED)}`,
        );
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("sin deudas el tablero conserva la barra sencilla y no muestra «Tus tarjetas»", async ({ page, request }) => {
        await start(page, request, false);
        const cards = page.locator("zx-dashboard-credit-card-row");
        await cards.getByText("Detalle", { exact: true }).first().click();
        await expect(cards.getByTestId("card-nobody-owes")).toHaveText("Nadie te debe de esta tarjeta");
        await expect(cards.locator("zx-progress-bar")).toBeVisible();
        await expect(cards.locator("zx-split-bar")).toHaveCount(0);
        await expect(page.getByTestId("your-cards")).toHaveCount(0);
        await expect(page.getByTestId("account-owed")).toHaveCount(0);
    });

    for (const dark of [false, true]) {
        test(`${dark ? "oscuro" : "claro"}: los dos tramos contrastan con la pista y movimiento reducido no anima`, async ({
            page,
            request,
        }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await useTheme(page, dark);
            await start(page, request);
            const bar = page.locator("zx-dashboard-credit-card-row zx-split-bar");
            await expect(bar).toBeVisible();
            const track = await bar.evaluate((el) => getComputedStyle(el).backgroundColor);
            const own = await bar
                .locator("[data-segment='own']")
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            const stripe = await page.evaluate(() => {
                const probe = document.createElement("span");
                probe.style.color = "var(--color-outline)";
                document.body.append(probe);
                const color = getComputedStyle(probe).color;
                probe.remove();
                return color;
            });
            expect(contrast(own, track)).toBeGreaterThanOrEqual(3);
            expect(contrast(stripe, track)).toBeGreaterThanOrEqual(3);
            const owed = bar.locator("[data-segment='owed']");
            expect(await owed.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
                "repeating-linear-gradient",
            );
            expect(await owed.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
            const label = page.getByTestId("card-owed").locator("xpath=ancestor::li[1]");
            const labelColor = await label.evaluate((el) => getComputedStyle(el).color);
            const surface = await page
                .locator("zx-dashboard-accounts section")
                .first()
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(contrast(labelColor, surface)).toBeGreaterThanOrEqual(4.5);
        });
    }
});
