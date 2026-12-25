import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { controlMin, expectTouchTarget } from "./support/geometry";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const board = (page: Page) => page.getByRole("region", { name: "Resumen de tus finanzas" });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function seed(page: Page, request: Request, extra?: (session: AccountsApiSession) => Promise<void>) {
    const user = await registerViaApi(request, newUser());
    const session = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const nomina = await session.create({ name: "Nómina", type: "DEBIT" });
    const visa = await session.create({
        name: "Visa Oro",
        type: "CREDIT",
        creditLimitInCents: 4_000_000,
        cutOffDay: dayOfMonth(civilToday(3)),
        paymentDueDays: 20,
    });
    await session.move(nomina.id, "INCOME", 5_000_000);
    await session.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 125_000, description: "Súper" });
    await session.addMovement(visa.id, { type: "EXPENSE", amountInCents: 400_000, description: "Cena" });
    await session.createRecurring({
        name: "Internet",
        amountInCents: 59_900,
        accountId: visa.id,
        payDay: dayOfMonth(civilToday(2)),
        category: "UTILITIES",
        processingDays: 2,
    });
    await extra?.(session);
    return { user, session, visa, nomina };
}

test.describe("inicio rediseñado: apertura", () => {
    test("muestra el saldo total disponible, el flujo, el crédito y la barra de gasto con sus cifras", async ({
        page,
        request,
    }) => {
        const { user } = await seed(page, request);
        await signIn(page, user);
        await expect(board(page)).toBeVisible();
        const title = page.getByRole("heading", { level: 1 });
        await expect(title).toHaveCount(1);
        await expect(title).toContainText("Tu liquidez disponible hoy es");
        await expect(page.getByTestId("hero-total-label")).toHaveCount(0);
        await expect(page.getByTestId("assets")).toContainText("$48,750.00");
        await expect(page.getByTestId("type-box-CREDIT")).toContainText("Crédito disponible");
        await expect(page.getByTestId("credit-available")).toContainText("$36,000.00");
        await expect(page.getByTestId("credit-support")).toHaveCount(0);
        await expect(page.getByTestId("spent-bar")).toHaveAttribute("role", "img");
        await expect(page.getByTestId("total-expense")).toContainText("-$5,250.00");
        await expect(page.getByTestId("hero-kicker")).toContainText("Actualizado a las");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("los anillos solo existen en móvil y el botón de actualizar solo en la cabecera de escritorio", async ({
        page,
        request,
    }, info) => {
        const { user } = await seed(page, request);
        await signIn(page, user);
        await expect(board(page)).toBeVisible();
        const rings = page.getByTestId("balance-rings");
        const refresh = page.getByTestId("header-refresh");
        if (info.project.name === "mobile") {
            await expect(rings).toBeVisible();
            await expect(refresh.filter({ visible: true })).toHaveCount(0);
        } else {
            await expect(rings).toBeHidden();
            await expect(refresh).toBeVisible();
            await expectTouchTarget(refresh, { axis: "height" });
        }
    });
});

test.describe("inicio rediseñado: agenda y movimientos", () => {
    test("la agenda lista el pago recurrente y el corte, con «Confirmar» para quien escribe y el importe del ciclo", async ({
        page,
        request,
    }) => {
        const cycles: string[] = [];
        page.on("request", (req) => {
            const url = new URL(req.url());
            if (url.pathname.endsWith("/ciclos")) {
                cycles.push(url.pathname);
            }
        });
        const { user, visa } = await seed(page, request);
        await signIn(page, user);
        const agenda = page.locator("zx-dashboard-agenda");
        await expect(agenda).toBeVisible();
        await expect(agenda.locator("[data-kind='RECURRING_PAYMENT']").first()).toContainText("Internet");
        await expect(agenda.getByRole("link", { name: /Confirmar/ }).first()).toBeVisible();
        const cutoff = agenda.locator("[data-kind='CUTOFF']");
        await expect(cutoff).toContainText("Corte de tarjeta Visa Oro");
        await expect(cutoff.getByTestId("agenda-amount")).toBeVisible();
        await expect(cutoff.getByTestId("agenda-estimated")).toHaveText("estimado");
        expect(cycles).toContain(`/api/v1/cuentas/${visa.id}/ciclos`);
    });

    test("un fallo del ciclo deja la fila de corte sin importe y el tablero intacto", async ({ page, request }) => {
        await page.route("**/api/v1/cuentas/*/ciclos*", (route) =>
            route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "boom" } } }),
        );
        const { user } = await seed(page, request);
        await signIn(page, user);
        const cutoff = page.locator("zx-dashboard-agenda [data-kind='CUTOFF']");
        await expect(cutoff).toContainText("Corte de tarjeta");
        await expect(cutoff.getByTestId("agenda-amount")).toHaveCount(0);
        await expect(page.locator("zx-dashboard-accounts")).toBeVisible();
    });

    test("el horizonte de 7 días filtra sin pedir otra vez el tablero y cada chip mide lo del mockup (32 px, 44 px en móvil)", async ({
        page,
        request,
    }, info) => {
        const calls: string[] = [];
        page.on("request", (req) => {
            if (new URL(req.url()).pathname === "/api/v1/tablero") {
                calls.push(req.url());
            }
        });
        const { user } = await seed(page, request);
        await signIn(page, user);
        const group = page.getByRole("group", { name: "Horizonte de agenda" });
        await expect(group).toBeVisible();
        for (const button of await group.getByRole("button").all()) {
            await expectTouchTarget(button, { axis: "height", minimum: controlMin(info.project.name) });
        }
        await group.getByRole("button", { name: "7 días" }).click();
        await expect(group.getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
        expect(calls).toHaveLength(1);
    });

    test("el filtro de movimientos recientes deja solo ingresos y vuelve a todos", async ({ page, request }) => {
        const { user } = await seed(page, request);
        await signIn(page, user);
        const recent = page.locator("zx-dashboard-recent");
        const rows = recent.locator("zx-dashboard-movement-row");
        await expect(rows.first()).toBeVisible();
        const all = await rows.count();
        await recent.getByRole("button", { name: "Ingresos" }).click();
        await expect(recent.getByRole("button", { name: "Ingresos" })).toHaveAttribute("aria-pressed", "true");
        await expect.poll(() => rows.count()).toBeLessThan(all);
        await recent.getByRole("button", { name: "Todos" }).click();
        await expect.poll(() => rows.count()).toBe(all);
        await expect(recent.getByTestId("recent-view-all")).toHaveAttribute("href", "/movimientos");
    });

    test("«Ver balances» lleva a /balances y «Administrar» a /cuentas", async ({ page, request }) => {
        const { user } = await seed(page, request);
        await signIn(page, user);
        await expect(page.getByTestId("balances-link")).toHaveAttribute("href", "/balances");
        await page.getByTestId("manage-accounts").click();
        await expect(page).toHaveURL("/cuentas");
    });
});

test.describe("inicio rediseñado: tarjeta de crédito", () => {
    test("cada tarjeta lleva un solo botón: «Pagar» con un estado por pagar o con deuda cargada y «Cortes» sin ninguno", async ({
        page,
        request,
    }, info) => {
        const { user } = await seed(page, request, async (session) => {
            await session.create({
                name: "Tarjeta Nueva",
                type: "CREDIT",
                creditLimitInCents: 1_000_000,
                cutOffDay: dayOfMonth(civilToday(5)),
                paymentDueDays: 20,
            });
            const withStatement = await session.create({
                name: "Tarjeta Estado",
                type: "CREDIT",
                creditLimitInCents: 1_000_000,
                cutOffDay: dayOfMonth(civilToday(5)),
                paymentDueDays: 28,
            });
            await session.addMovement(withStatement.id, {
                type: "EXPENSE",
                amountInCents: 80_000,
                description: "Antes del corte",
                date: civilNoon(-40),
            });
        });
        await signIn(page, user);
        const rows = page.locator("zx-dashboard-credit-card-row");
        const afterCutoff = rows.filter({ hasText: "Visa Oro" });
        const without = rows.filter({ hasText: "Tarjeta Nueva" });
        const owing = rows.filter({ hasText: "Tarjeta Estado" });
        await expect(owing.getByTestId("card-pay-link")).toBeVisible();
        await expect(owing.getByTestId("card-cutoffs-link")).toHaveCount(0);
        await expect(afterCutoff.getByTestId("card-pay-link")).toBeVisible();
        await expect(afterCutoff.getByTestId("card-cutoffs-link")).toHaveCount(0);
        await expect(without.getByTestId("card-cutoffs-link")).toBeVisible();
        await expect(without.getByTestId("card-pay-link")).toHaveCount(0);
        await expect(owing.getByTestId("card-tiles")).toHaveCount(0);
        await expectTouchTarget(without.getByTestId("card-cutoffs-link"), {
            axis: "height",
            minimum: controlMin(info.project.name),
        });
    });
});

const cents = (text: string | null) => Math.round(Number((text ?? "").replace(/[^0-9.-]/g, "")) * 100);

// Las partes por corte y la vista «De tus tarjetas» suman, cada una con los hogares, la cabecera.
async function expectCuadra(month: Locator) {
    const amount = async (id: string) =>
        (await month.getByTestId(id).count()) > 0 ? cents(await month.getByTestId(id).textContent()) : 0;
    const total = await amount("month-total");
    const households = await amount("owes-households-total");
    const byCutOff =
        (await amount("owes-statement")) + (await amount("owes-unbilled")) + (await amount("owes-nocutoff"));
    expect(byCutOff + households).toBe(total);
    expect((await amount("owes-own")) + (await amount("owes-owed")) + households).toBe(total);
}

test.describe("inicio rediseñado: estado cerrado de la tarjeta", () => {
    test("estado cerrado en cero con cargos del ciclo siguiente: sin pago en la agenda, sin alerta, botón «Pagar» y el gasto posterior en «Debes este mes»", async ({
        page,
        request,
    }) => {
        const cutOffDay = dayOfMonth(civilToday(-3));
        test.skip(cutOffDay > 28, "El día de corte máximo es 28");
        const user = await registerViaApi(request, newUser());
        const session = await accountsApi(request, user);
        await mockUnreadCount(page, 0);
        const nomina = await session.create({ name: "Nómina", type: "DEBIT" });
        const azul = await session.create({
            name: "BBVA Azul",
            type: "CREDIT",
            creditLimitInCents: 2_000_000,
            cutOffDay,
            paymentDueDays: 20,
        });
        await session.move(nomina.id, "INCOME", 1_000_000);
        await session.addMovement(azul.id, {
            type: "EXPENSE",
            amountInCents: 182_483,
            description: "Compras del ciclo",
        });
        await signIn(page, user);
        await expect(board(page)).toBeVisible();
        const agenda = page.locator("zx-dashboard-agenda");
        await expect(agenda.locator("[data-kind='CARD_PAYMENT']")).toHaveCount(0);
        await expect(agenda).not.toContainText("Pago de BBVA Azul");
        await expect(agenda.getByTestId("agenda-notices")).toHaveCount(0);
        await expect(agenda.getByTestId("agenda-notice-overdue")).toHaveCount(0);
        const card = page.locator("zx-dashboard-credit-card-row").filter({ hasText: "BBVA Azul" });
        await expect(card.getByTestId("card-pay-link")).toBeVisible();
        await expect(card.getByTestId("card-cutoffs-link")).toHaveCount(0);
        await expect(card.getByTestId("card-open-dates")).toContainText("Mes: $1,824.83");
        await expect(card.getByTestId("card-used")).toContainText("$1,824.83");
        const month = page.locator("zx-dashboard-month-total");
        await expect(month.getByTestId("month-total")).toHaveText("$1,824.83");
        await expect(month.getByTestId("owes-unbilled")).toHaveText("$1,824.83");
        await expect(month.getByTestId("owes-statement-line")).toHaveCount(0);
        await expect(month.getByTestId("owes-own")).toHaveText("$1,824.83");
        await expect(month).not.toContainText("No tienes pagos pendientes este mes");
    });

    test("estado vencido con saldo por pagar: fila «Venció hace 5 días» con su importe, «Pagar» y Debes este mes cuadra", async ({
        page,
        request,
    }, info) => {
        const cutOffDay = dayOfMonth(civilToday(-10));
        test.skip(cutOffDay > 28, "El día de corte máximo es 28");
        const user = await registerViaApi(request, newUser());
        const session = await accountsApi(request, user);
        await mockUnreadCount(page, 0);
        const nomina = await session.create({ name: "Nómina", type: "DEBIT" });
        const liverpool = await session.create({
            name: "Liverpool",
            type: "CREDIT",
            creditLimitInCents: 2_000_000,
            cutOffDay,
            paymentDueDays: 5,
        });
        await session.move(nomina.id, "INCOME", 1_000_000);
        await session.addMovement(liverpool.id, {
            type: "EXPENSE",
            amountInCents: 150_000,
            description: "Antes del corte",
            date: civilNoon(-14),
        });
        await session.addMovement(liverpool.id, {
            type: "EXPENSE",
            amountInCents: 40_000,
            description: "Después del corte",
            date: civilNoon(-2),
        });
        await signIn(page, user);
        await expect(board(page)).toBeVisible();
        const payment = page.locator("zx-dashboard-agenda [data-kind='CARD_PAYMENT']");
        await expect(payment).toHaveCount(1);
        await expect(payment).toContainText("Liverpool");
        await expect(payment.getByTestId("agenda-amount")).toHaveText("$1,500.00");
        await expect(payment).toContainText("Venció hace 5 días");
        await expect(payment).toContainText("Estado cerrado el");
        await expect(page.getByTestId("agenda-notice-overdue")).toContainText("Tienes 1 pago vencido");
        const card = page.locator("zx-dashboard-credit-card-row").filter({ hasText: "Liverpool" });
        await expect(card.getByTestId("card-pay-link")).toBeVisible();
        await expect(card.getByTestId("card-cutoffs-link")).toHaveCount(0);
        await expect(card.getByTestId("card-used")).toHaveText(info.project.name === "mobile" ? "$1,900" : "$1,900.00");
        const month = page.locator("zx-dashboard-month-total");
        await expect(month.getByTestId("month-total")).toHaveText("$1,900.00");
        await expect(month.getByTestId("owes-statement")).toHaveText("$1,500.00");
        await expect(month.getByTestId("owes-unbilled")).toHaveText("$400.00");
        await expectCuadra(month);
    });

    test("estado cerrado con gasto posterior: cabecera con ambos, partes por corte y «De tus tarjetas», sin desbordes", async ({
        page,
        request,
    }) => {
        const cutOffDay = dayOfMonth(civilToday(-6));
        test.skip(cutOffDay > 28, "El día de corte máximo es 28");
        const user = await registerViaApi(request, newUser());
        const session = await accountsApi(request, user);
        await mockUnreadCount(page, 0);
        const nomina = await session.create({ name: "Nómina", type: "DEBIT" });
        const card = await session.create({
            name: "BBVA Azul",
            type: "CREDIT",
            creditLimitInCents: 2_000_000,
            cutOffDay,
            paymentDueDays: 20,
        });
        await session.move(nomina.id, "INCOME", 1_000_000);
        await session.addMovement(card.id, {
            type: "EXPENSE",
            amountInCents: 300_000,
            description: "Antes del corte",
            date: civilNoon(-10),
        });
        await session.addMovement(card.id, {
            type: "EXPENSE",
            amountInCents: 50_000,
            description: "Después del corte",
            date: civilNoon(-2),
        });
        await signIn(page, user);
        const month = page.locator("zx-dashboard-month-total");
        await expect(month.getByTestId("month-total")).toHaveText("$3,500.00");
        await expect(month.getByTestId("owes-statement-line")).toContainText("Del último corte");
        await expect(month.getByTestId("owes-statement")).toHaveText("$3,000.00");
        await expect(month.getByTestId("owes-unbilled-line")).toContainText("Gastado después del corte");
        await expect(month.getByTestId("owes-unbilled")).toHaveText("$500.00");
        const split = month.getByRole("group", { name: "De tus tarjetas" });
        await expect(split.getByTestId("owes-own")).toHaveText("$3,500.00");
        await expect(split.getByTestId("owes-owed-line")).toHaveCount(0);
        const payment = page.locator("zx-dashboard-agenda [data-kind='CARD_PAYMENT']");
        await expect(payment.getByTestId("agenda-amount")).toHaveText("$3,000.00");
        await expectCuadra(month);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("inicio rediseñado: estados", () => {
    test("vacío: un solo h1, tarjeta de bienvenida y botones «Actualizar», «Registrar movimiento» y «Crear cuenta»", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request, newUser());
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        const card = page.locator("zx-dashboard-state-card");
        await expect(card.getByRole("heading", { name: "Empieza creando una cuenta" })).toBeVisible();
        await expect(card.getByRole("link", { name: "Crear cuenta" })).toBeVisible();
        await expect(page.getByTestId("body-refresh")).toBeVisible();
        await expect(page.getByTestId("register-movement")).toHaveAttribute("href", "/(modal:movimiento/nuevo)");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("error 500: tarjeta de error con un solo h1 y «Reintentar» recupera el tablero", async ({ page, request }) => {
        const { user } = await seed(page, request);
        let fail = true;
        await page.route("**/api/v1/tablero*", (route) =>
            fail
                ? route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "boom" } } })
                : route.continue(),
        );
        await signIn(page, user);
        const card = page.locator("zx-dashboard-state-card");
        await expect(card.getByRole("heading", { name: "No pudimos cargar la información" })).toBeVisible();
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(page.getByTestId("body-refresh")).toBeVisible();
        await expect(page.getByTestId("register-movement")).toBeVisible();
        fail = false;
        await card.getByRole("button", { name: "Reintentar" }).click();
        await expect(page.locator("zx-dashboard-accounts")).toBeVisible();
    });
});

test.describe("inicio rediseñado: temas y movimiento reducido", () => {
    for (const dark of [false, true]) {
        test(`${dark ? "oscuro" : "claro"}: sin desbordes y sin animación con movimiento reducido`, async ({
            page,
            request,
        }) => {
            const { user } = await seed(page, request);
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await signIn(page, user);
            await expect(board(page)).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const animation = await board(page)
                .locator(".zx-item-in")
                .first()
                .evaluate((el) => getComputedStyle(el).animationName);
            expect(["none", "zx-fade-in"]).toContain(animation);
        });
    }
});
