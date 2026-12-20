import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { expectTouchTarget } from "./support/geometry";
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
        await expect(page.getByTestId("hero-total-label")).toHaveText("Saldo Total Disponible");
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

    test("el horizonte de 7 días filtra sin pedir otra vez el tablero y cada chip mide 44 px", async ({
        page,
        request,
    }) => {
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
            await expectTouchTarget(button, { axis: "height" });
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
    test("cada tarjeta lleva un solo botón: «Pagar» con deuda y «Cortes» sin ella", async ({ page, request }) => {
        const { user } = await seed(page, request, async (session) => {
            await session.create({
                name: "Tarjeta Nueva",
                type: "CREDIT",
                creditLimitInCents: 1_000_000,
                cutOffDay: dayOfMonth(civilToday(5)),
                paymentDueDays: 20,
            });
        });
        await signIn(page, user);
        const rows = page.locator("zx-dashboard-credit-card-row");
        const withDebt = rows.filter({ hasText: "Visa Oro" });
        const without = rows.filter({ hasText: "Tarjeta Nueva" });
        await expect(withDebt.getByTestId("card-pay-link")).toBeVisible();
        await expect(withDebt.getByTestId("card-cutoffs-link")).toHaveCount(0);
        await expect(without.getByTestId("card-cutoffs-link")).toBeVisible();
        await expect(without.getByTestId("card-pay-link")).toHaveCount(0);
        await expect(withDebt.getByTestId("card-tiles")).toHaveCount(0);
        await expectTouchTarget(without.getByTestId("card-cutoffs-link"), { axis: "height" });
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
        await expect(page.getByTestId("register-movement")).toHaveAttribute("href", "/movimientos/nuevo?origen=inicio");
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
