import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { isDesktop, signIn } from "./support/access";
import { seedBudgetScenario, type BudgetScenario } from "./support/budgets";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { createInvestmentViaApi, createLoanViaApi } from "./support/loans";
import { shoppingApi } from "./support/shopping-lists";

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const monthName = (month: string) =>
    new Intl.DateTimeFormat("es-MX", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));

async function seed(page: Page, request: APIRequestContext): Promise<BudgetScenario> {
    const s = await seedBudgetScenario(request, page);
    const loan = await createLoanViaApi(request, s.ana, {
        groupId: s.group.id,
        lenderId: s.ana.id,
        borrowerId: s.luis.id,
        amountInCents: 40_000,
        description: "Préstamo del auto",
    });
    expect(loan.status).toBe(201);
    const lists = await shoppingApi(request, s.ana);
    const list = await lists.createList(s.group.id, "Despensa de la semana");
    await lists.addItem(list.id, { name: "Leche" });
    await lists.addItem(list.id, { name: "Huevo" });
    const investment = await createInvestmentViaApi(request, s.ana, {
        groupId: s.group.id,
        name: "Fondo familiar",
        expectedReturn: 8.4,
    });
    expect(investment.status).toBe(201);
    return s;
}

async function openDashboard(page: Page, s: BudgetScenario, user = s.ana, beforeVisit: () => void = () => undefined) {
    await signIn(page, user);
    beforeVisit();
    await page.goto(`/grupo/${s.group.id}`);
    await expect(page.getByRole("heading", { name: "Familia Gómez", level: 1 })).toBeVisible();
    await expect(page.getByTestId("expense-meta")).toHaveCount(3);
    await expect(page.getByTestId("budget-row")).toHaveCount(3);
    await expect(page.getByTestId("plan-row")).toHaveCount(2);
    await expect(page.getByTestId("tool-line")).toHaveCount(4);
}

const value = (page: Page, figure: string) => page.getByTestId(figure).getByTestId("figure-value");

test.describe("panel del hogar", () => {
    test("muestra las cifras, gastos, plan y presupuestos con datos del servidor y sin pedir nada personal", async ({
        page,
        request,
    }) => {
        const s = await seed(page, request);
        const personal: string[] = [];
        // El inicio al que lleva el acceso sí pide lo personal: se mira desde que se abre el panel.
        await openDashboard(page, s, s.ana, () => {
            page.on("request", (r) => {
                if (/\/api\/v1\/(accounts|cuentas|movimientos|movements|tablero)/.test(r.url())) {
                    personal.push(r.url());
                }
            });
        });

        await expect(page).toHaveTitle("Familia Gómez · Zaldeo");
        await expect(page.getByTestId("dashboard-header")).toContainText("Activo");
        await expect(page.getByTestId("header-meta")).toHaveText("4 miembros · División equitativa por defecto");
        await expect(value(page, "figure-expense")).toHaveText("$206.00");
        await expect(page.getByTestId("figure-expense")).toContainText(`3 gastos en ${monthName(s.month)}`);
        await expect(value(page, "figure-net")).toHaveText("+$508.00");
        await expect(page.getByTestId("figure-net")).toContainText("A tu favor por cobrar");
        await expect(value(page, "figure-budget")).toHaveText("$324.00");
        await expect(page.getByTestId("budget-percent")).toHaveText("63%");
        await expect(value(page, "figure-commitments")).toHaveText("1 activo");
        await expect(page.getByTestId("commitments-link")).toContainText("0 deudas hogar · 1 préstamo");
        await expect(page.getByTestId("dashboard-expenses")).toContainText("Pagó Ana Gómez");
        await expect(page.getByTestId("budget-row").first()).toContainText("Alimentos");
        await expect(page.getByTestId("budget-row").first()).toContainText("$56 / $50");
        await expect(page.getByTestId("plan-pair")).toHaveText(["Luis Pérez → Ana Gómez", "Mariana Ruiz → Ana Gómez"]);
        await expect(page.getByTestId("plan-settle")).toHaveCount(2);
        expect(personal).toEqual([]);
    });

    test("registrar un gasto y saldar desde el panel recargan las cifras sin salir de él", async ({
        page,
        request,
    }) => {
        const s = await seed(page, request);
        await openDashboard(page, s);

        await page.getByTestId("register-expense").click();
        const dialog = page.getByRole("dialog", { name: "Registrar gasto compartido" });
        await expect(dialog).toBeVisible();
        await page.getByLabel("Descripción", { exact: true }).fill("Gasolina");
        await page.getByLabel("Monto total").fill("40.00");
        await dialog.getByLabel("Categoría", { exact: true }).selectOption({ label: "Alimentos" });
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(value(page, "figure-expense")).toHaveText("$246.00");
        await expect(page.getByTestId("expense-meta")).toHaveCount(4);
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
        await expect(page).toHaveTitle("Familia Gómez · Zaldeo");

        await expect(page.getByTestId("plan-pair")).toHaveCount(3);
        await page.getByTestId("plan-row").filter({ hasText: "Rea Díaz" }).getByTestId("plan-settle").click();
        const form = page.getByRole("dialog", { name: "Registrar pago" });
        await form.getByRole("button", { name: "Saldar ahora" }).click();
        await page
            .getByRole("dialog", { name: /^¿Saldar/ })
            .getByRole("button", { name: "Saldar", exact: true })
            .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByTestId("plan-row")).toHaveCount(2);
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
    });

    test("el mes elegido queda en la dirección y lleva a los gastos y reportes de ese mes", async ({
        page,
        request,
    }) => {
        const s = await seed(page, request);
        await openDashboard(page, s);
        const select = page.getByTestId("household-period");
        await expect(select.locator("option")).toHaveCount(12);
        const previous = await select.locator("option").nth(1).getAttribute("value");
        await select.selectOption(previous);
        await expect(page).toHaveURL(`/grupo/${s.group.id}?mes=${previous ?? ""}`);
        await expect(page.getByTestId("expenses-empty")).toHaveText(`Sin gastos en ${monthName(previous ?? "")}`);
        await expect(value(page, "figure-expense")).toHaveText("$0.00");
        await expect(value(page, "figure-net")).toHaveText("+$508.00");
        await expect(page.getByTestId("view-expenses")).toHaveAttribute("href", `/gastos-grupo?mes=${previous ?? ""}`);
        await page.getByTestId("figure-expense").click();
        await expect(page).toHaveURL(`/reportes-hogar?vista=distribucion&mes=${previous ?? ""}`);
    });

    test("los cuatro accesos muestran su dato vivo y llevan a cada herramienta", async ({ page, request }) => {
        const s = await seed(page, request);
        await openDashboard(page, s);
        await expect(page.getByTestId("tool-lists")).toContainText("1 lista activa · 2 pendientes");
        await expect(page.getByTestId("tool-loans")).toContainText("1 activo · $400.00");
        await expect(page.getByTestId("tool-investments")).toContainText("Fondo familiar");
        await expect(page.getByTestId("tool-investments")).toContainText("$0.00 · +8.4% anual esperado");
        await expect(page.getByTestId("tool-activity")).toContainText(/\d+ movimientos hoy · (ahora|hace \d+ min)/);
        await expect(page.getByTestId("tool-lists")).toHaveAttribute("href", "/listas");
        await expect(page.getByTestId("tool-activity")).toHaveAttribute("href", "/actividad");
        await expect(page.getByTestId("tool-investments")).toHaveAttribute("href", `/inversiones?hogar=${s.group.id}`);
        await expect(page.getByTestId("tool-loans")).toHaveAttribute("href", `/prestamos?hogar=${s.group.id}`);
        await page.getByTestId("tool-loans").click();
        // La vista de préstamos consume `hogar` y deja la dirección limpia.
        await expect(page).toHaveURL("/prestamos");
        await expect(page.getByTestId("loan-link")).toHaveCount(1);
    });

    test("un bloque que falla avisa y se reintenta sin ocultar los demás", async ({ page, request }) => {
        const s = await seed(page, request);
        const lists = /\/api\/v1\/listas-compras/;
        const direct = /\/api\/v1\/grupos\/[^/]+\/balance(\?|$)/;
        const down = {
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ error: { code: "service_unavailable", message: "x" } }),
        };
        await signIn(page, s.ana);
        await page.route(lists, (route) => route.fulfill(down));
        await page.route(direct, (route) => route.fulfill(down));
        await page.goto(`/grupo/${s.group.id}`);

        const card = page.getByTestId("tool-lists");
        await expect(card.getByRole("alert")).toContainText("El servicio no está disponible");
        await expect(card).not.toContainText("Sin listas");
        await expect(card.getByRole("link")).toHaveAttribute("href", "/listas");
        await expect(page.getByTestId("tool-loans")).toContainText("1 activo");
        await expect(page.getByTestId("plan-direct-error")).toContainText("El servicio no está disponible");
        await expect(page.getByTestId("plan-detail")).toHaveCount(2);
        await expect(value(page, "figure-expense")).toHaveText("$206.00");

        await page.unroute(lists);
        await page.unroute(direct);
        await card.getByRole("button", { name: "Reintentar" }).click();
        await expect(card).toContainText("1 lista activa · 2 pendientes");
        await page.getByTestId("plan-direct-error").getByRole("button", { name: "Reintentar" }).click();
        await expect(page.getByTestId("plan-settle")).toHaveCount(2);
        await expect(page.getByTestId("plan-direct-error")).toHaveCount(0);
    });

    test("«Miembros y ajustes» y los enlaces anteriores llevan a la gestión", async ({ page, request }) => {
        const s = await seed(page, request);
        await openDashboard(page, s);
        await page.getByTestId("household-settings").click();
        await expect(page).toHaveURL(`/grupo/${s.group.id}/ajustes`);
        await expect(page.getByRole("article", { name: "Luis Pérez" })).toBeVisible();
        await page.goto(`/grupo/${s.group.id}/invitar`);
        await expect(page).toHaveURL(`/grupo/${s.group.id}/ajustes(modal:grupo/${s.group.id}/invitar)`);
        await page.goto("/categorias");
        await expect(page).toHaveURL(`/grupo/${s.group.id}/ajustes#categorias`);
    });

    test("un lector ve las cifras sin acciones de escritura", async ({ page, request }) => {
        const s = await seed(page, request);
        await openDashboard(page, s, s.rea);
        await expect(page.getByTestId("register-expense")).toHaveCount(0);
        await expect(page.getByTestId("plan-settle")).toHaveCount(0);
        await expect(page.getByTestId("plan-detail")).toHaveCount(2);
        await expect(page.getByTestId("figure-net")).toContainText("Estás al corriente");
        await page.getByTestId("settle-balance").click();
        await expect(page).toHaveURL("/liquidaciones");
    });

    for (const dark of [false, true]) {
        test(`no desborda ni corta controles en tema ${dark ? "oscuro" : "claro"}`, async ({ page, request }) => {
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const s = await seed(page, request);
            await openDashboard(page, s);
            const texts = [
                page.getByTestId("tool-line"),
                page.getByTestId("expense-meta"),
                page.getByTestId("expense-share"),
                page.getByTestId("header-meta"),
            ];
            for (const text of await Promise.all(texts.map((item) => item.all())).then((all) => all.flat())) {
                const colors = await text.evaluate((el) => {
                    let node: Element | null = el;
                    while (node && getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)") {
                        node = node.parentElement;
                    }
                    return {
                        color: getComputedStyle(el).color,
                        background: node ? getComputedStyle(node).backgroundColor : "rgb(255, 255, 255)",
                    };
                });
                expect(contrast(colors.color, colors.background)).toBeGreaterThanOrEqual(4.5);
            }
            const widths = isDesktop(page) ? [768, 1280] : [360, 412];
            for (const width of widths) {
                await page.setViewportSize({ width, height: 900 });
                await expect.poll(() => overflow(page), { message: String(width) }).toBeLessThanOrEqual(0);
            }
            if (!isDesktop(page)) {
                for (const control of [
                    page.getByTestId("household-settings"),
                    page.getByTestId("settle-balance"),
                    page.getByTestId("register-expense"),
                    page.getByTestId("household-period"),
                    page.getByTestId("view-expenses"),
                    page.getByTestId("plan-settle").first(),
                    page.getByRole("link", { name: "Ver balances", exact: true }),
                    page.getByRole("link", { name: "Ajustar" }),
                    page.getByTestId("commitments-link"),
                    page.getByTestId("tool-lists"),
                    page.getByTestId("tool-activity"),
                ]) {
                    await expectTouchTarget(control, { axis: "height" });
                }
                await expect(page.getByTestId("header-context-title")).toHaveText("Familia Gómez");
                await expect(page.getByTestId("back-to-groups")).toBeHidden();
            } else {
                await expect(page.getByTestId("back-to-groups")).toBeVisible();
            }
        });
    }
});
