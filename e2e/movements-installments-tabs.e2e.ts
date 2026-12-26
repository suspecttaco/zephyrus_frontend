import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
    const oro = await api.create({
        name: "Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: 10,
        paymentDueDays: 20,
    });
    await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 900_000, description: "Quincena" });
    await api.createInstallment({
        accountId: oro.id,
        description: "Refrigerador",
        totalAmountInCents: 300_000,
        totalInstallments: 6,
    });
    await signIn(page, user);
    return { api, nomina, oro };
}

const tab = (page: Page, name: RegExp) => page.getByRole("tab", { name });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("movimientos y compras a plazos: pestañas", () => {
    test("las dos vistas viven en /movimientos y la pestaña queda en la URL", async ({ page, request }) => {
        await start(page, request);
        await page.goto("/movimientos");
        await expect(page.getByRole("heading", { name: "Movimientos y compras a plazos", level: 1 })).toBeAttached();
        await expect(tab(page, /^Movimientos/)).toHaveAttribute("aria-selected", "true");
        await tab(page, /^Compras a plazos/).click();
        await expect(page).toHaveURL(/vista=plazos/);
        await expect(page.getByTestId("plans-debt")).toContainText("$2,500.00");
        await expect(page.locator("zx-installment-card")).toHaveCount(1);
        await expect(page.getByTestId("card-pill")).toContainText("Oro");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.reload();
        await expect(tab(page, /^Compras a plazos/)).toHaveAttribute("aria-selected", "true");
    });

    test("el teclado mueve entre pestañas y /tarjetas redirige a la de plazos", async ({ page, request }) => {
        await start(page, request);
        await page.goto("/movimientos");
        await tab(page, /^Movimientos/).focus();
        await page.keyboard.press("ArrowRight");
        await expect(tab(page, /^Compras a plazos/)).toHaveAttribute("aria-selected", "true");
        await page.keyboard.press("Home");
        await expect(tab(page, /^Movimientos/)).toHaveAttribute("aria-selected", "true");
        await page.goto("/tarjetas");
        await expect(page).toHaveURL("/movimientos?vista=plazos");
    });

    test("«Nueva compra a plazos» abre el modal sin salir de la pestaña", async ({ page, request }) => {
        await start(page, request);
        await page.goto("/movimientos?vista=plazos");
        await page.getByTestId("new-purchase").click();
        await expect(page.getByRole("dialog", { name: "Nueva compra a plazos" })).toBeVisible();
        await expect(page).toHaveURL(/modal:compras\/nueva/);
    });
});
