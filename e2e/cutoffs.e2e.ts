import { expect, test, type Page } from "@playwright/test";
import { goToNav, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const cutOffDay = dayOfMonth(civilToday(1));
    const visa = await api.create({
        name: "Visa",
        type: "CREDIT",
        creditLimitInCents: 2_000_000,
        cutOffDay,
        paymentDueDays: 20,
    });
    const nomina = await api.create({ name: "Nomina", type: "DEBIT" });
    await api.move(nomina.id, "INCOME", 500_000);
    return { user, api, visa, nomina, cutOffDay };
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
const rows = (page: Page) => page.locator("zx-cutoff-timeline ol > li");
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

test.describe("cortes y pagos: lista", () => {
    test("el menú lleva a /cortes y sin tarjetas muestra el vacío con la acción de alta", async ({ page, request }) => {
        const user = await registerViaApi(request, newUser());
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        await goToNav(page, "Cortes y pagos");
        await expect(page).toHaveURL("/cortes");
        await expect(page).toHaveTitle("Cortes y pagos de tarjeta · Zephyrus");
        await expect(page.getByRole("heading", { name: "Cortes y pagos de tarjeta", level: 1 })).toBeVisible();
        await expect(page.getByText("Primero crea una tarjeta de crédito")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("link", { name: "Crear tarjeta de crédito" }).click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
    });

    test("muestra la tarjeta con su corte mañana, su deuda y sus mensualidades, y la tarjeta sin corte aparte", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 120_000);
        await api.createInstallment({
            accountId: visa.id,
            description: "Laptop",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
        });
        await api.create({ name: "Oro", type: "CREDIT", creditLimitInCents: 1_000_000 });
        await open(page, user, "/cortes");
        await expect(rows(page)).toHaveCount(1);
        const row = rows(page).first();
        await expect(row).toContainText("Visa");
        await expect(row).toContainText("Mañana");
        await expect(row).toContainText(/Corte \d{1,2} \p{L}+ · pago \d{1,2} \p{L}+/u);
        await expect(row).toContainText("$1,200.00");
        await expect(row).toContainText("Deuda cargada");
        await expect(row).toContainText("Mensualidades en el corte: $500.00");
        await expect(row.getByRole("progressbar")).toHaveAttribute("aria-label", /Uso del límite \(\d+ %\)/);
        const noCut = page.locator("section[aria-labelledby='cutoff-nocut-title']");
        await expect(noCut).toContainText("Tarjetas sin día de corte");
        await expect(noCut).toContainText("Oro");
        await expect(noCut.getByRole("link", { name: /^Configurar corte/ })).toBeVisible();
        const disabledPay = noCut.getByRole("link", { name: /^Pagar/ });
        await expect(disabledPay).toHaveAttribute("aria-disabled", "true");
        await expect(noCut).toContainText("Sin deuda cargada");
        await expect(noCut.getByRole("link", { name: /^Ver ciclo/ })).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("«Ver ciclo» y «Pagar» llevan a la tarjeta y al formulario", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 120_000);
        await open(page, user, "/cortes");
        await rows(page)
            .first()
            .getByRole("link", { name: /^Ver ciclo/ })
            .click();
        await expect(page).toHaveURL(new RegExp(`/cuentas/${visa.id}$`));
        await page.goBack();
        await rows(page)
            .first()
            .getByRole("link", { name: /^Pagar/ })
            .click();
        await expect(page).toHaveURL(new RegExp(`/cortes/${visa.id}/pagar$`));
        await expect(page).toHaveTitle("Pagar tarjeta · Zephyrus");
    });

    test("un error 500 simulado muestra el estado de error y «Reintentar» recupera la lista", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        let failing = true;
        await page.route("**/api/v1/cuentas/cortes", async (route) => {
            if (failing) {
                await route.fulfill({
                    status: 500,
                    contentType: "application/json",
                    body: JSON.stringify({ error: { code: "internal_server_error", message: "x" } }),
                });
            } else {
                await route.continue();
            }
        });
        await open(page, user, "/cortes");
        await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
        failing = false;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(rows(page)).toHaveCount(1);
    });
});

test.describe("cortes y pagos: pagar", () => {
    async function pay(page: Page, amount: string) {
        await page.getByLabel("Monto").fill(amount);
        await page.getByRole("button", { name: "Confirmar pago" }).click();
    }

    test("un pago parcial muestra la vista previa, avisa con las cifras, vuelve al historial y baja la deuda", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/cortes");
        await rows(page)
            .first()
            .getByRole("link", { name: /^Pagar/ })
            .click();
        await expect(page.getByRole("heading", { name: "Pagar tarjeta", level: 1 })).toBeVisible();
        await expect(page.getByText("Máximo: $880.00")).toBeVisible();
        await page.getByLabel("Monto").fill("500");
        await expect(page.getByTestId("preview-debt")).toHaveText("$380.00");
        await expect(page.getByTestId("preview-origin")).toHaveText("$4,500.00");
        await page.getByLabel("Descripción").fill("Parcial");
        await page.getByRole("button", { name: "Confirmar pago" }).click();
        await expect(page).toHaveURL(new RegExp(`/cuentas/${visa.id}\\?vista=pagos$`));
        await expect(toast(page, "Pago de $500.00 registrado. Deuda cargada de «Visa»: $380.00.")).toBeVisible();
        await expect(page.locator("zx-card-payments-tab ul > li").first()).toContainText("Parcial");
        await expect(page.locator("zx-card-payments-tab ul > li").first()).toContainText("Transferencia desde Nomina");
    });

    test("pagar toda la deuda con el atajo deja la tarjeta sin deuda y «Pagar» queda deshabilitado en la lista", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await page.getByRole("button", { name: "Pagar toda la deuda cargada" }).click();
        await expect(page.getByLabel("Monto")).toHaveValue("880.00");
        await page.getByRole("button", { name: "Confirmar pago" }).click();
        await expect(toast(page, "Deuda cargada de «Visa»: $0.00.")).toBeVisible();
        await page.goto("/cortes");
        await expect(
            rows(page)
                .first()
                .getByRole("link", { name: /^Pagar/ }),
        ).toHaveAttribute("aria-disabled", "true");
        await expect(rows(page).first()).toContainText("Sin deuda cargada");
        await page.goto(`/cortes/${visa.id}/pagar`);
        await expect(page.getByText("Esta tarjeta no tiene deuda cargada")).toBeVisible();
        await expect(page.locator("form")).toHaveCount(0);
    });

    test("un monto mayor que la deuda se bloquea en el cliente sin enviar nada", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        const posts: string[] = [];
        page.on("request", (req) => {
            if (req.method() === "POST" && req.url().includes("/pagos")) {
                posts.push(req.url());
            }
        });
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await pay(page, "880.01");
        await expect(page.getByText("El monto es mayor que la deuda cargada ($880.00).")).toBeVisible();
        expect(posts).toHaveLength(0);
        await expect(page.getByLabel("Monto")).toBeFocused();
    });

    test("insufficient_funds muestra el disponible del origen y conserva la deuda y lo escrito", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        const poca = await api.create({ name: "Poca", type: "DEBIT" });
        await api.move(poca.id, "INCOME", 10_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await page.getByRole("radio", { name: /Poca/ }).click();
        await pay(page, "500");
        await expect(page.getByText("Saldo insuficiente en «Poca». Disponible: $100.00.")).toBeVisible();
        await expect(page.getByText("El monto es mayor que el saldo disponible.")).toBeVisible();
        await expect(page.getByLabel("Monto")).toHaveValue("500");
        await expect(page.getByText("Deuda cargada: $880.00")).toBeVisible();
        await expect(page.getByText("No se pudo registrar el pago")).toHaveCount(0);
    });

    test("conflict cuando la deuda baja entre la carga y el envío: mensaje fijo sin «saldo insuficiente» y tope nuevo", async ({
        page,
        request,
    }) => {
        const { user, api, visa, nomina } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await expect(page.getByText("Máximo: $880.00")).toBeVisible();
        await api.payCard(visa.id, { sourceAccountId: nomina.id, amountInCents: 60_000 });
        await pay(page, "500");
        await expect(
            page.getByText(
                "No se pudo registrar el pago: la tarjeta ya no tiene deuda cargada o el monto supera lo que debe. Revisa la deuda e inténtalo de nuevo.",
            ),
        ).toBeVisible();
        await expect(page.getByText("El monto supera la deuda cargada.")).toBeVisible();
        await expect(page.getByText(/saldo insuficiente/i)).toHaveCount(0);
        await expect(page.getByText("Máximo: $280.00")).toBeVisible();
        await expect(page.getByLabel("Monto")).toHaveValue("500");
    });

    test("«Cancelar» y la salida con datos escritos piden confirmación", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cortes/${visa.id}/pagar?origen=inicio`);
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("link", { name: "Cancelar" }).click();
        const dialog = page.getByRole("alertdialog", { name: "¿Descartar el pago?" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL(/\/pagar\?origen=inicio$/);
        await page.getByRole("link", { name: "Cancelar" }).click();
        await page
            .getByRole("alertdialog", { name: "¿Descartar el pago?" })
            .getByRole("button", { name: "Descartar" })
            .click();
        await expect(page).toHaveURL("/");
    });

    test("el cambio entre tarjetas reemplaza la URL y reinicia el monto", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        const oro = await api.create({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 1_000_000,
            cutOffDay: 5,
            paymentDueDays: 20,
        });
        await spend(api, oro.id, 31_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await page.getByLabel("Monto").fill("100");
        await page.getByLabel("Tarjeta a pagar").selectOption(oro.id);
        await expect(page).toHaveURL(new RegExp(`/cortes/${oro.id}/pagar$`));
        await expect(page.getByText("Máximo: $310.00")).toBeVisible();
        await expect(page.getByLabel("Monto")).toHaveCount(1);
        await expect(page.getByLabel("Monto")).toHaveValue("");
    });
});

test.describe("cortes y pagos: enlaces desde otras pantallas", () => {
    test("el tablero enlaza la fila de corte de la agenda y «Pagar» (estado cerrado por pagar) con regreso a inicio", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await api.addMovement(visa.id, {
            type: "EXPENSE",
            amountInCents: 88_000,
            description: "Antes del corte",
            date: civilNoon(-40),
        });
        await open(page, user, "/");
        const cards = page.locator("zx-dashboard-credit-card-row").filter({ hasText: "Visa" });
        await expect(cards.getByRole("link", { name: /^Cortes/ })).toHaveCount(0);
        const cutoff = page
            .locator("zx-dashboard-agenda [data-kind='CUTOFF']")
            .filter({ hasText: "Corte de tarjeta Visa" });
        await expect(cutoff).toBeVisible();
        await expect(cutoff.getByRole("link", { name: /^Ver ciclo/ })).toHaveAttribute("href", `/cuentas/${visa.id}`);
        await cards.getByRole("link", { name: /^Pagar/ }).click();
        await expect(page).toHaveURL(new RegExp(`/cortes/${visa.id}/pagar\\?origen=inicio$`));
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Confirmar pago" }).click();
        await expect(page).toHaveURL("/");
        await expect(toast(page, "Pago de $100.00 registrado")).toBeVisible();
    });

    test("con el estado cerrado en cero y cargos del ciclo siguiente el tablero ofrece «Cortes» y no «Pagar»", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/");
        const card = page.locator("zx-dashboard-credit-card-row").filter({ hasText: "Visa" });
        await expect(card.getByRole("link", { name: /^Cortes/ })).toHaveAttribute("href", `/cuentas/${visa.id}`);
        await expect(card.getByRole("link", { name: /^Pagar/ })).toHaveCount(0);
        await expect(page.locator("zx-dashboard-agenda [data-kind='CARD_PAYMENT']")).toHaveCount(0);
    });

    test("la tarjeta y el detalle de cuenta enlazan al ciclo y al pago con regreso a la cuenta", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await api.addMovement(visa.id, {
            type: "EXPENSE",
            amountInCents: 88_000,
            description: "Antes del corte",
            date: civilNoon(-40),
        });
        await open(page, user, "/cuentas");
        await expect(page.getByRole("link", { name: /^Pagar Visa/ })).toHaveAttribute(
            "href",
            `/cortes/${visa.id}/pagar?origen=cuenta`,
        );
        await page.goto(`/cuentas/${visa.id}`);
        await page.getByTestId("pay-card").click();
        await expect(page).toHaveURL(new RegExp(`/cortes/${visa.id}/pagar\\?origen=cuenta$`));
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("button", { name: "Confirmar pago" }).click();
        await expect(page).toHaveURL(new RegExp(`/cuentas/${visa.id}$`));
    });

    test("el resumen de la tarjeta de «Tarjetas y plazos» enlaza «Cortes y pagos» y la mensualidad proyectada enlaza la compra", async ({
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
        await open(page, user, `/tarjetas?cuenta=${visa.id}`);
        await page
            .locator("zx-card-summary")
            .getByRole("link", { name: /^Cortes y pagos/ })
            .click();
        await expect(page).toHaveURL(new RegExp(`/cuentas/${visa.id}$`));
        await expect(page.getByRole("tab", { name: /^Compras a plazos/ })).toBeVisible();
    });
});
