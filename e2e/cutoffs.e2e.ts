import { expect, test, type Page } from "@playwright/test";
import { goToNav, isDesktop, mockUnreadCount, signIn } from "./support/access";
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
const rows = (page: Page) => page.locator("zx-cutoffs-page ol > li");
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

test.describe("cortes y pagos: lista", () => {
    test("«Pagos» de la barra lleva a /cortes y sin tarjetas muestra el vacío con la acción de alta", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request, newUser());
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        await goToNav(page, isDesktop(page) ? "Pagos" : "Cortes y pagos");
        await expect(page).toHaveURL("/cortes");
        await expect(page).toHaveTitle("Cortes y pagos de tarjeta · Zephyrus");
        await expect(page.getByRole("heading", { name: "Cortes y pagos de tarjeta", level: 1 })).toBeVisible();
        await expect(page.getByText("Primero crea una tarjeta de crédito")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("link", { name: "Crear tarjeta de crédito" }).click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
    });

    test("muestra la tarjeta con su corte mañana, su deuda y sus mensualidades; la tarjeta sin corte no se lista", async ({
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
        await expect(row).toContainText("$1,700.00");
        await expect(row).toContainText("Deuda cargada");
        await expect(row).toContainText("Mensualidades próximo corte: $500.00");
        await expect(row.getByRole("progressbar")).toHaveAttribute("aria-label", /Uso del límite \(\d+ %\)/);
        await expect(page.getByText("Pagos · Fechas de corte")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Próximos cortes por tarjeta", level: 2 })).toBeVisible();
        await expect(page.locator("zx-cutoffs-page")).not.toContainText("Oro");
        await expect(page.getByText("Tarjetas sin día de corte")).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("«Ver ciclo» lleva a la tarjeta y «Pagar» abre el modal de pago sobre la lista", async ({ page, request }) => {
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
        await expect(page).toHaveURL(`/cortes(modal:tarjeta/${visa.id}/pagar)`);
        await expect(page.getByRole("dialog", { name: "Pagar tarjeta" })).toBeVisible();
        await expect(rows(page)).toHaveCount(1);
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

test.describe("cortes y pagos: barra de pagos", () => {
    test("la barra «Subsecciones de pagos» lleva a Pagos recurrentes y de vuelta, con la pestaña activa marcada", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        await open(page, user, "/cortes");
        const bar = page.getByRole("tablist", { name: "Subsecciones de pagos" }).filter({ visible: true });
        await expect(bar.getByRole("tab", { name: "Cortes y pagos" })).toHaveAttribute("aria-selected", "true");
        await bar.getByRole("tab", { name: "Pagos recurrentes" }).click();
        await expect(page).toHaveURL("/pagos-recurrentes");
        const next = page.getByRole("tablist", { name: "Subsecciones de pagos" }).filter({ visible: true });
        await expect(next.getByRole("tab", { name: "Pagos recurrentes" })).toHaveAttribute("aria-selected", "true");
        await next.getByRole("tab", { name: "Cortes y pagos" }).click();
        await expect(page).toHaveURL("/cortes");
    });
});

test.describe("cortes y pagos: estado cerrado de la tarjeta", () => {
    test("con cargos solo del ciclo abierto el estado queda en cero: sin par cerrado y «Pagar» sigue con la deuda cargada", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/cortes");
        const row = rows(page).first();
        await expect(row).not.toContainText("Estado cerrado");
        await expect(row.getByRole("link", { name: /^Pagar/ })).not.toHaveAttribute("aria-disabled", "true");
    });

    test("con cargos anteriores al corte el par cerrado lleva el corte del estado y, si ya pasó la fecha límite, dice cuánto", async ({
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
        await open(page, user, "/cortes");
        const row = rows(page).first();
        await expect(row).toContainText("Estado cerrado el");
        await expect(row).toContainText(/hace \d+ días/);
        await expect(row.getByRole("link", { name: /^Pagar/ })).toHaveAttribute("href", /modal:tarjeta/);
    });
});

test.describe("cortes y pagos: pagar en modal", () => {
    const modal = (page: Page) => page.getByRole("dialog", { name: "Pagar tarjeta" });
    const field = (page: Page, label: string) => modal(page).getByLabel(label);
    const confirm = (page: Page) => modal(page).getByRole("button", { name: "Confirmar pago" });
    const openFromList = async (page: Page) => {
        await rows(page)
            .first()
            .getByRole("link", { name: /^Pagar/ })
            .click();
        await expect(modal(page)).toBeVisible();
    };

    test("un pago parcial, avisa con las cifras, cierra el modal sobre la lista y baja la deuda", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/cortes");
        await openFromList(page);
        await expect(modal(page).getByText("Visa · Deuda cargada: $880.00")).toBeVisible();
        await expect(modal(page).getByText("Máximo: $880.00")).toBeVisible();
        await field(page, "Monto").fill("500");
        await expect(page.getByTestId("preview-panel")).toHaveCount(0);
        await field(page, "Descripción").fill("Parcial");
        await confirm(page).click();
        await expect(toast(page, "Pago de $500.00 registrado. Deuda cargada de «Visa»: $380.00.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cortes");
        await expect(rows(page).first()).toContainText("$380.00");
    });

    test("el atajo paga toda la deuda y la tarjeta queda sin deuda: «Pagar» se deshabilita y el modal avisa que no hay nada que pagar", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/cortes");
        await openFromList(page);
        await expect(field(page, "Monto")).toHaveValue("");
        await modal(page).getByRole("button", { name: "Pagar toda la deuda cargada" }).click();
        await expect(field(page, "Monto")).toHaveValue("880.00");
        await confirm(page).click();
        await expect(toast(page, "Deuda cargada de «Visa»: $0.00.")).toBeVisible();
        await expect(
            rows(page)
                .first()
                .getByRole("link", { name: /^Pagar/ }),
        ).toHaveAttribute("aria-disabled", "true");
        await expect(rows(page).first()).toContainText("Sin deuda cargada");
        await page.goto(`/(modal:tarjeta/${visa.id}/pagar)`);
        await expect(page.getByText("Esta tarjeta no tiene deuda cargada")).toBeVisible();
        await expect(modal(page).locator("form")).toHaveCount(0);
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
        await expect(modal(page)).toBeVisible();
        await field(page, "Monto").fill("880.01");
        await confirm(page).click();
        await expect(page.getByText("El monto es mayor que la deuda cargada ($880.00).")).toBeVisible();
        expect(posts).toHaveLength(0);
        await expect(field(page, "Monto")).toBeFocused();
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
        await modal(page).getByRole("radio", { name: /Poca/ }).click();
        await field(page, "Monto").fill("500");
        await confirm(page).click();
        await expect(page.getByText("Saldo insuficiente en «Poca». Disponible: $100.00.")).toBeVisible();
        await expect(page.getByText("El monto es mayor que el saldo disponible.")).toBeVisible();
        await expect(field(page, "Monto")).toHaveValue("500");
        await expect(modal(page).getByText("Deuda cargada: $880.00")).toBeVisible();
        await expect(page.getByText("No se pudo registrar el pago")).toHaveCount(0);
    });

    test("conflict cuando la deuda baja entre la carga y el envío: mensaje fijo sin «saldo insuficiente» y tope nuevo", async ({
        page,
        request,
    }) => {
        const { user, api, visa, nomina } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await expect(modal(page).getByText("Máximo: $880.00")).toBeVisible();
        await api.payCard(visa.id, { sourceAccountId: nomina.id, amountInCents: 60_000 });
        await field(page, "Monto").fill("500");
        await confirm(page).click();
        await expect(
            page.getByText(
                "No se pudo registrar el pago: la tarjeta ya no tiene deuda cargada o el monto supera lo que debe. Revisa la deuda e inténtalo de nuevo.",
            ),
        ).toBeVisible();
        await expect(page.getByText("El monto supera la deuda cargada.")).toBeVisible();
        await expect(page.getByText(/saldo insuficiente/i)).toHaveCount(0);
        await expect(modal(page).getByText("Máximo: $280.00")).toBeVisible();
        await expect(field(page, "Monto")).toHaveValue("500");
    });

    test("Escape y Atrás cierran sin preguntar si no hay cambios; con datos escritos preguntan y «Seguir editando» conserva el modal", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/cortes");
        await openFromList(page);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cortes");
        await openFromList(page);
        await page.goBack();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cortes");
        await openFromList(page);
        await field(page, "Monto").fill("100");
        await page.keyboard.press("Escape");
        const alert = page.getByRole("alertdialog", { name: "¿Descartar el pago?" });
        await expect(alert).toBeVisible();
        await alert.getByRole("button", { name: "Seguir editando" }).click();
        await expect(modal(page)).toBeVisible();
        await expect(field(page, "Monto")).toHaveValue("100");
        await modal(page).getByRole("button", { name: "Cancelar" }).click();
        await page
            .getByRole("alertdialog", { name: "¿Descartar el pago?" })
            .getByRole("button", { name: "Descartar" })
            .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/cortes");
    });

    test("con dos tarjetas cada «Pagar» de /cortes abre el modal con la tarjeta de su fila y sin lista de tarjetas", async ({
        page,
        request,
    }) => {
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
        await open(page, user, "/cortes");
        await rows(page)
            .filter({ hasText: "Oro" })
            .getByRole("link", { name: /^Pagar/ })
            .click();
        await expect(page).toHaveURL(`/cortes(modal:tarjeta/${oro.id}/pagar)`);
        await expect(modal(page).getByText("Oro · Deuda cargada: $310.00")).toBeVisible();
        await expect(modal(page).getByText("Máximo: $310.00")).toBeVisible();
        await expect(modal(page).getByLabel("Tarjeta a pagar")).toHaveCount(0);
    });

    test("con un monto mayor que el saldo de una cuenta, su casilla dice «Saldo insuficiente» y sigue pudiéndose elegir", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        const poca = await api.create({ name: "Poca", type: "DEBIT" });
        await api.move(poca.id, "INCOME", 10_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await field(page, "Monto").fill("500");
        const tile = modal(page).getByRole("radio", { name: /Poca/ });
        await expect(tile).toContainText("Saldo insuficiente");
        await tile.click();
        await expect(tile).toHaveAttribute("aria-checked", "true");
        await field(page, "Monto").fill("50");
        await expect(tile).not.toContainText("Saldo insuficiente");
    });

    test("el enlace anterior /cortes/:id/pagar abre el modal sobre el detalle y con origen=inicio sobre Inicio", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await expect(page).toHaveURL(`/cuentas/${visa.id}(modal:tarjeta/${visa.id}/pagar)`);
        await expect(modal(page)).toBeVisible();
        await page.goto(`/cortes/${visa.id}/pagar?origen=inicio`);
        await expect(page).toHaveURL(`/(modal:tarjeta/${visa.id}/pagar)`);
        await expect(modal(page)).toBeVisible();
        await modal(page).getByRole("button", { name: "Cancelar" }).click();
        await expect(page).toHaveURL("/");
    });

    test("un lector no abre el modal de pago", async ({ page, request }) => {
        const { user, visa } = await start(page, request);
        await signIn(page, user);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto(`/cuentas(modal:tarjeta/${visa.id}/pagar)`);
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });
});

test.describe("cortes y pagos: pagar desde otras pantallas", () => {
    const modal = (page: Page) => page.getByRole("dialog", { name: "Pagar tarjeta" });

    test("el tablero abre el modal sobre sí mismo, paga y se actualiza sin navegar", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await api.addMovement(visa.id, {
            type: "EXPENSE",
            amountInCents: 88_000,
            description: "Antes del corte",
            date: civilNoon(-40),
        });
        await open(page, user, "/");
        const card = page.locator("zx-dashboard-credit-card-row").filter({ hasText: "Visa" });
        await expect(card.getByRole("link", { name: /^Cortes/ })).toHaveCount(0);
        const cutoff = page
            .locator("zx-dashboard-agenda [data-kind='CUTOFF']")
            .filter({ hasText: "Corte de tarjeta Visa" });
        await expect(cutoff.getByRole("link", { name: /^Ver ciclo/ })).toHaveAttribute("href", `/cuentas/${visa.id}`);
        await card.getByRole("link", { name: /^Pagar/ }).click();
        await expect(page).toHaveURL(`/(modal:tarjeta/${visa.id}/pagar)`);
        // Con el diálogo abierto el fondo queda aria-hidden y no sale por rol: se busca por su etiqueta.
        await expect(page.locator("[role='region'][aria-label='Resumen de tus finanzas']")).toBeVisible();
        await modal(page).getByLabel("Monto").fill("100");
        await modal(page).getByRole("button", { name: "Confirmar pago" }).click();
        await expect(toast(page, "Pago de $100.00 registrado")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
        await expect(card.getByTestId("card-used")).toContainText(/\$780(\.00)?/);
    });

    test("con el estado cerrado en cero y cargos del ciclo siguiente el tablero ofrece «Pagar» (deuda cargada) y no «Cortes»", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, "/");
        const card = page.locator("zx-dashboard-credit-card-row").filter({ hasText: "Visa" });
        await expect(card.getByRole("link", { name: /^Pagar/ })).toHaveAttribute("href", /modal:tarjeta/);
        await expect(card.getByRole("link", { name: /^Cortes/ })).toHaveCount(0);
        await expect(page.locator("zx-dashboard-agenda [data-kind='CARD_PAYMENT']")).toHaveCount(0);
    });

    test("la cabecera del detalle abre el modal sobre el detalle y, al pagar toda la deuda, «Pagar tarjeta» desaparece", async ({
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
        await open(page, user, `/cuentas/${visa.id}`);
        await page
            .getByTestId(/^pay-card(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(page).toHaveURL(`/cuentas/${visa.id}(modal:tarjeta/${visa.id}/pagar)`);
        await modal(page).getByRole("button", { name: "Pagar toda la deuda cargada" }).click();
        await modal(page).getByRole("button", { name: "Confirmar pago" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/cuentas/${visa.id}`);
        await expect(page.getByTestId(/^pay-card(-compact)?$/)).toHaveCount(0);
    });

    test("el historial de pagos abre el modal sobre la pestaña y muestra el pago nuevo al cerrarse", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cuentas/${visa.id}?vista=pagos`);
        await expect(page.getByText("Todavía no hay pagos en esta tarjeta")).toBeVisible();
        await page.getByRole("link", { name: "Pagar tarjeta" }).first().click();
        await expect(page).toHaveURL(`/cuentas/${visa.id}(modal:tarjeta/${visa.id}/pagar)?vista=pagos`);
        await modal(page).getByLabel("Monto").fill("100");
        await modal(page).getByLabel("Descripción").fill("Pago del historial");
        await modal(page).getByRole("button", { name: "Confirmar pago" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/cuentas/${visa.id}?vista=pagos`);
        await expect(page.locator("zx-card-payments-tab ul > li").first()).toContainText("Pago del historial");
    });

    test("en móvil el modal es una hoja inferior y en escritorio un diálogo centrado", async ({ page, request }) => {
        const { user, api, visa } = await start(page, request);
        await spend(api, visa.id, 88_000);
        await open(page, user, `/cortes/${visa.id}/pagar`);
        await expect(modal(page)).toBeVisible();
        await page.waitForTimeout(600);
        const box = await modal(page).boundingBox();
        const viewport = page.viewportSize();
        expect(box).not.toBeNull();
        if (!box || !viewport) {
            return;
        }
        if (viewport.width < 640) {
            expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
        } else {
            expect(box.width).toBeLessThanOrEqual(42 * 16 + 1);
            expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(10);
        }
    });
});
