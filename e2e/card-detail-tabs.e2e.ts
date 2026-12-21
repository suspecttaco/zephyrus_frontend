import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const visa = await api.create({
        name: "Visa",
        type: "CREDIT",
        creditLimitInCents: 2_000_000,
        cutOffDay: dayOfMonth(civilToday(1)),
        paymentDueDays: 20,
    });
    const nomina = await api.create({ name: "Nomina", type: "DEBIT" });
    await api.move(nomina.id, "INCOME", 500_000);
    return { user, api, visa, nomina };
}

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function spend(api: AccountsApiSession, cardId: string, amountInCents: number, description = "Super") {
    await api.addMovement(cardId, { type: "EXPENSE", amountInCents, description });
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tab = (page: Page, name: RegExp | string) => page.getByRole("tab", { name });

test.describe("detalle unificado de tarjeta", () => {
    test("muestra las tres pestañas, el ciclo con sus totales y los movimientos, sin desbordar", async ({
        page,
        request,
    }) => {
        const { user, api, visa, nomina } = await start(page, request);
        await spend(api, visa.id, 120_000);
        await api.payCard(visa.id, { sourceAccountId: nomina.id, amountInCents: 50_000 });
        await open(page, user, `/cuentas/${visa.id}`);
        await expect(page.getByRole("heading", { name: "Visa", level: 1 })).toHaveCount(1);
        await expect(tab(page, "Ciclo y movimientos")).toHaveAttribute("aria-selected", "true");
        await expect(tab(page, /^Compras a plazos/)).toBeVisible();
        await expect(tab(page, "Historial de pagos")).toBeVisible();
        await expect(page.getByTestId("total-charges")).toHaveText("$1,200.00");
        await expect(page.locator("zx-card-cycle-movements zx-account-movement-row")).toHaveCount(2);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("cambiar de pestaña deja la vista en la URL y recargar la conserva", async ({ page, request }) => {
        const { user, api, visa, nomina } = await start(page, request);
        await spend(api, visa.id, 120_000);
        await api.payCard(visa.id, { sourceAccountId: nomina.id, amountInCents: 50_000, description: "Parcial" });
        await open(page, user, `/cuentas/${visa.id}`);
        await tab(page, "Historial de pagos").click();
        await expect(page).toHaveURL(/vista=pagos/);
        await expect(page.locator("zx-card-payments-tab ul > li")).toHaveCount(1);
        await expect(page.locator("zx-card-payments-tab ul > li").first()).toContainText("Parcial");
        await expect(page.locator("zx-card-cycle-tab")).toHaveCount(0);
        await page.reload();
        await expect(tab(page, "Historial de pagos")).toHaveAttribute("aria-selected", "true");
        await tab(page, "Ciclo y movimientos").click();
        await expect(page.locator("zx-card-cycle-tab")).toBeVisible();
    });

    test("con por pagar en cero pero deuda cargada del ciclo abierto «Pagar tarjeta» sigue visible; sin deuda se oculta", async ({
        page,
        request,
    }, testInfo) => {
        test.skip(testInfo.project.name === "mobile", "El botón de escritorio no se ve en móvil");
        const { user, api, visa } = await start(page, request);
        await open(page, user, `/cuentas/${visa.id}`);
        await expect(page.getByTestId("pay-card")).toHaveCount(0);
        await spend(api, visa.id, 50_000);
        await page.reload();
        await expect(page.getByTestId("pay-card")).toBeVisible();
    });

    test("el teclado recorre las pestañas con flechas y Fin", async ({ page, request }) => {
        const { user, visa } = await start(page, request);
        await open(page, user, `/cuentas/${visa.id}`);
        await tab(page, "Ciclo y movimientos").focus();
        await page.keyboard.press("ArrowRight");
        await expect(tab(page, /^Compras a plazos/)).toBeFocused();
        await page.keyboard.press("End");
        await expect(tab(page, "Historial de pagos")).toBeFocused();
        await expect(page).toHaveURL(/vista=pagos/);
    });

    test("la pestaña de compras a plazos lista las compras de la tarjeta y filtra por estado", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await api.createInstallment({
            accountId: visa.id,
            description: "Laptop",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        await open(page, user, `/cuentas/${visa.id}?vista=plazos`);
        if ((page.viewportSize()?.width ?? 0) >= 768) {
            await expect(page.getByRole("heading", { name: "Compras a plazos de Visa" })).toBeVisible();
        }
        await expect(page.locator("zx-card-installment-item").first()).toContainText("Laptop");
        await page.getByTestId("filter-terminadas").click();
        await expect(page).toHaveURL(/estado=terminadas/);
        await expect(page.getByText("Aún no hay compras terminadas en esta tarjeta")).toBeVisible();
    });

    test("navega al ciclo anterior con un movimiento de fecha pasada y vuelve al actual", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await api.addMovement(visa.id, {
            type: "EXPENSE",
            amountInCents: 45_000,
            description: "Viejo",
            date: civilNoon(-40),
        });
        await spend(api, visa.id, 10_000, "Reciente");
        await open(page, user, `/cuentas/${visa.id}`);
        await expect(page.locator("zx-card-cycle-movements")).toContainText("Reciente");
        await page.getByTestId("previous-cycle").click();
        await expect(page).toHaveURL(/corte=\d{4}-\d{2}-\d{2}/);
        await expect(page.locator("zx-card-cycle-movements")).toContainText("Viejo");
        await page.getByTestId("next-cycle").click();
        await expect(page.locator("zx-card-cycle-movements")).toContainText("Reciente");
    });

    test("un corte inválido en la URL se explica con «Ir al ciclo actual»", async ({ page, request }) => {
        const { user, visa } = await start(page, request);
        await open(page, user, `/cuentas/${visa.id}?corte=2020-01-15`);
        await page.getByRole("button", { name: "Ir al ciclo actual" }).click();
        await expect(page).not.toHaveURL(/corte=/);
        await expect(page.getByTestId("total-charges")).toBeVisible();
    });

    test("/cortes/:id redirige al detalle conservando vista, corte y página", async ({ page, request }) => {
        const { user, visa } = await start(page, request);
        await open(page, user, `/cortes/${visa.id}?vista=pagos&pagina=1`);
        await expect(page).toHaveURL(new RegExp(`/cuentas/${visa.id}\\?vista=pagos`));
        await expect(tab(page, "Historial de pagos")).toHaveAttribute("aria-selected", "true");
    });

    test("en móvil la vista cabe sin desbordar y las pestañas siguen disponibles", async ({ page, request }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 120_000);
        await open(page, user, `/cuentas/${visa.id}`);
        await expect(tab(page, "Ciclo y movimientos")).toBeVisible();
        await expect(page.getByTestId("details-toggle")).toBeVisible();
        await expect(page.getByTestId("cycle-shortcut")).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});
