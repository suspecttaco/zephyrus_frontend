import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { accountsApi } from "./support/accounts";
import { expectNavCurrent, isDesktop, mainNav, openMoreSheet, signIn } from "./support/access";
import { seedBalancesScenario } from "./support/balances";
import { seedBudgetScenario, currentMonthRange } from "./support/budgets";
import { contrast } from "./support/contrast";
import { expensesApi, mexicoToday } from "./support/expenses";
import { expectTouchTarget } from "./support/geometry";
import { registerViaApi, type TestUser } from "./support/users";

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const cards = (page: Page) => page.getByTestId("budget-card");
const form = (page: Page) => page.locator("zx-modal-frame");
const HOUSEHOLD_CATEGORIES = "**/api/v1/grupos/*/categorias";
const NEW_BUDGET = /\/presupuestos\(modal:presupuesto\/nuevo\)$/;
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// La sección queda bajo la cabecera o, si no hay contenido suficiente debajo, con la vista al final.
// El margen de 16 px absorbe el desplazamiento de las animaciones de entrada mientras se calcula el destino.
async function expectSectionRevealed(page: Page) {
    await expect
        .poll(() =>
            page.evaluate(() => {
                const top = document.getElementById("categorias")?.getBoundingClientRect().top ?? Number.NaN;
                const end = document.documentElement.scrollHeight - window.innerHeight;
                return window.scrollY > 0 && (Math.abs(top - 80) <= 16 || window.scrollY >= end - 16);
            }),
        )
        .toBe(true);
    await expect(page.getByRole("heading", { name: "Categorías", level: 2 })).toBeInViewport();
}

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

function previousMonth(): string {
    const [year = 0, month = 1] = mexicoToday().slice(0, 7).split("-").map(Number);
    return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

test.describe("navegación y presupuestos del mes", () => {
    test("R1: Presupuestos y Reportes quedan activos en su ruta y llevan al menú Hogar", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos");
        for (const url of ["/presupuestos", "/reportes-hogar"]) {
            await page.goto(url);
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            await expectNavCurrent(page, url === "/presupuestos" ? "Presupuestos" : "Reportes del hogar");
        }
        await expect(page.getByRole("tab")).toContainText(["Presupuestos", "Reportes del hogar"]);
        await expect(page.getByRole("tab", { name: "Categorías" })).toHaveCount(0);
    });

    test("R3, R20: tres tarjetas con estado en texto, icono y color; barra acotada; sin desbordes", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos");
        await expect(cards(page)).toHaveCount(3);
        const states = page.getByTestId("state");
        await expect(states).toHaveText([/Excedido/, /Cerca del límite/, /Dentro del presupuesto/]);
        await expect(cards(page).nth(0)).toContainText("$56.00 de $50.00");
        await expect(cards(page).nth(0)).toContainText("Excedido por $6.00");
        await expect(cards(page).nth(1)).toContainText("$30.00 de $34.00");
        await expect(cards(page).nth(2)).toContainText("$120.00 de $240.00");
        const bars = page.locator("zx-progress-bar");
        await expect(bars.nth(0)).toHaveAttribute("aria-valuenow", "100");
        const fills = await bars.evaluateAll((nodes) =>
            nodes.map((node) => getComputedStyle(node.firstElementChild ?? node).backgroundColor),
        );
        expect(new Set(fills).size).toBe(3);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await expectTouchTarget(page.getByRole("link", { name: "Nuevo presupuesto" }).first(), { axis: "height" });
    });

    test("las flechas cambian de pestaña de sección y el foco queda en la activa", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos");
        const tab = (name: string) => page.getByRole("tab", { name, exact: true });
        await tab("Presupuestos").focus();
        for (const [name, url] of [
            ["Reportes del hogar", "/reportes-hogar"],
            ["Presupuestos", "/presupuestos"],
        ] as const) {
            await page.keyboard.press("ArrowRight");
            await expect(page).toHaveURL(url);
            await expect(tab(name)).toHaveAttribute("aria-selected", "true");
            await expect(tab(name)).toBeFocused();
        }
    });

    test("R3: un mes sin presupuestos ofrece registrar a la administradora", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, `/presupuestos?mes=${previousMonth()}`);
        await expect(page.getByText("No hay presupuestos para este mes.")).toBeVisible();
        await expect(page.getByRole("link", { name: "Registrar presupuesto" }).first()).toBeVisible();
    });

    test("R4: «Todos los periodos» muestra la fase de cada presupuesto con enlace al mes", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        const past = previousMonth();
        const created = await s.budgets.create({
            groupId: s.group.id,
            categoryId: s.categories["Salud"] ?? "",
            limitAmountInCents: 1000,
            periodStart: `${past}-01T00:00:00-06:00`,
            periodEnd: `${currentMonthRange().month}-01T00:00:00-06:00`,
        });
        expect(created.status).toBe(201);
        await open(page, s.ana, "/presupuestos?mes=todos");
        await expect(page.getByTestId("budget-row")).toHaveCount(4);
        await expect(page.getByTestId("phase").filter({ hasText: "Vigente" })).toHaveCount(3);
        await expect(page.getByTestId("phase").filter({ hasText: "Terminado" })).toHaveCount(1);
        await page.getByTestId("budget-row").filter({ hasText: "Terminado" }).getByRole("link").click();
        await expect(page).toHaveURL(new RegExp(`mes=${past}`));
    });

    test("R17: un gasto nuevo actualiza la tarjeta al recargar", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos");
        await expect(cards(page).nth(1)).toContainText("$30.00 de $34.00");
        await s.expenses.luis.create({
            groupId: s.group.id,
            categoryId: s.categories["Entretenimiento"] ?? "",
            description: "Teatro",
            amountInCents: 500,
            participants: [s.luis.id, s.mariana.id],
        });
        await page.reload();
        await expect(cards(page).nth(1)).toContainText("$35.00 de $34.00");
        await expect(cards(page).nth(1)).toContainText("Excedido");
    });
});

test.describe("registrar presupuesto", () => {
    test("R5, R16: la administradora registra un mes; repetirlo da 409 con los datos intactos", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos/nuevo");
        await expect(page).toHaveURL(NEW_BUDGET);
        await form(page).getByLabel("Categoría").selectOption({ label: "Salud" });
        await form(page).getByLabel("Límite").fill("300.50");
        await page.getByTestId("submit").click();
        await expect(page).toHaveURL(/\/presupuestos$/);
        await expect(toast(page, "Presupuesto registrado.")).toBeVisible();
        await expect(cards(page)).toHaveCount(4);
        await expect(cards(page).filter({ hasText: "Salud" })).toContainText("$300.50");
        await page.getByTestId("register").click();
        await form(page).getByLabel("Categoría").selectOption({ label: "Salud" });
        await form(page).getByLabel("Límite").fill("10");
        await page.getByTestId("submit").click();
        await expect(
            page.getByText("Ya existe un presupuesto de esa categoría que se cruza con ese periodo."),
        ).toBeVisible();
        await expect(form(page).getByLabel("Límite")).toHaveValue("10");
    });

    test("R15: miembro y lectora no ven «Nuevo presupuesto» y por URL directa ven el aviso en el modal", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.luis, "/presupuestos");
        await expect(cards(page)).toHaveCount(3);
        await expect(page.getByRole("link", { name: "Nuevo presupuesto" })).toHaveCount(0);
        await expect(page.getByText("Tu rol en este hogar es de solo lectura.")).toBeVisible();
        await page.goto("/presupuestos/nuevo");
        await expect(page).toHaveURL(NEW_BUDGET);
        await expect(form(page).getByTestId("read-only")).toContainText(
            "Solo la administración del hogar puede registrar presupuestos.",
        );
        await expect(page.getByTestId("submit")).toHaveCount(0);
        await form(page).getByRole("button", { name: "Cerrar", exact: true }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/presupuestos$/);
    });

    test("R3: el enlace anterior abre el modal con la categoría, «atrás» no lo reabre y cerrar con cambios pide descartar", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        const salud = s.categories["Salud"] ?? "";
        await open(page, s.ana, `/presupuestos/nuevo?categoria=${salud}`);
        await expect(page).toHaveURL(new RegExp(`presupuesto/nuevo;categoria=${salud}\\)$`));
        await expect(form(page).getByLabel("Categoría")).toHaveValue(salud);
        await form(page).getByRole("button", { name: "Volver a presupuestos" }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/presupuestos$/);
        await page.getByTestId("register").click();
        await form(page).getByLabel("Límite").fill("10");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("alertdialog")).toContainText("¿Salir sin guardar?");
        await page.getByRole("alertdialog").getByRole("button", { name: "Salir", exact: true }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/presupuestos$/);
        await page.goBack();
        await expect(form(page)).toHaveCount(0);
    });

    test("R1: a 412 px el alta es hoja inferior y a 360 px una categoría de 200 caracteres no desborda", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        const long = "c".repeat(200);
        await page.route("**/api/v1/reportes/gasto-vs-presupuesto**", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as { data: { rows: { categoryName: string }[] } };
            for (const row of body.data.rows) {
                row.categoryName = long;
            }
            await route.fulfill({ response, json: body });
        });
        await page.route(HOUSEHOLD_CATEGORIES, async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as { data: { name: string }[] };
            for (const item of body.data) {
                item.name = long;
            }
            await route.fulfill({ response, json: body });
        });
        await page.setViewportSize({ width: 360, height: 800 });
        await open(page, s.ana, "/presupuestos");
        await expect(cards(page)).toHaveCount(3);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        for (const tab of await page.getByRole("tab").all()) {
            await expectTouchTarget(tab, { axis: "height" });
        }
        await page.setViewportSize({ width: 412, height: 900 });
        await page.goto("/presupuestos");
        await page.getByTestId("register").click();
        await expect(form(page).getByLabel("Límite")).toBeVisible();
        await expect
            .poll(async () => {
                const box = await form(page).boundingBox();
                return box ? [Math.round(box.width), Math.round(box.y + box.height)] : null;
            })
            .toEqual([412, 900]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await expectTouchTarget(form(page).getByRole("button", { name: "Mes anterior" }));
    });
});

test.describe("categorías", () => {
    test("R6: un miembro ve las categorías del hogar, busca «ali» y no tiene botones de gestión", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.luis, `/grupo/${s.group.id}/ajustes`);
        await expect(page.getByTestId("category-row")).toHaveCount(7);
        await page.getByLabel("Buscar categoría").fill("ali");
        await expect(page.getByTestId("category-row")).toHaveCount(1);
        await expect(page.getByTestId("category-row")).toContainText("Alimentos");
        await expect(page).toHaveURL(`/grupo/${s.group.id}/ajustes`);
        await expect(page.getByTestId("rename")).toHaveCount(0);
        await expect(page.getByTestId("new-category")).toHaveCount(0);
        await expect(page.getByTestId("archived")).toHaveCount(0);
        await expect(page.getByText("Solo quien administra el hogar puede cambiar las categorías.")).toBeVisible();
    });

    test("R7: quien administra el hogar crea, renombra, quita con archivo y restaura una categoría", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        const api = await expensesApi(request, s.ana);
        const row = (name: string) => page.getByTestId("category-row").filter({ hasText: name });
        const nameField = page.getByRole("dialog").getByRole("textbox");
        const confirmRemoval = () =>
            page.getByRole("alertdialog").getByRole("button", { name: "Quitar", exact: true }).click();
        await open(page, s.ana, `/grupo/${s.group.id}/ajustes`);
        await expect(page.getByTestId("category-row")).toHaveCount(7);

        await page.getByTestId("new-category").click();
        await nameField.fill("Mascotas");
        await page.getByTestId("category-save").click();
        await expect(toast(page, "Categoría creada.")).toBeVisible();
        await expect(page.getByTestId("category-row")).toHaveCount(8);

        await page.getByRole("button", { name: "Renombrar Mascotas" }).click();
        await nameField.fill("Veterinario");
        await page.getByTestId("category-save").click();
        await expect(toast(page, "Categoría renombrada.")).toBeVisible();
        await expect(row("Veterinario")).toBeVisible();

        const listed = await request.get(`/api/v1/grupos/${s.group.id}/categorias`, {
            headers: { Authorization: `Bearer ${api.token}` },
        });
        const { data } = (await listed.json()) as { data: { id: string; name: string }[] };
        await api.create({
            groupId: s.group.id,
            categoryId: data.find((item) => item.name === "Veterinario")?.id ?? "",
            description: "Vacuna",
            amountInCents: 5000,
            participants: [s.ana.id],
        });
        await page.getByRole("button", { name: "Quitar Veterinario" }).click();
        await confirmRemoval();
        await expect(toast(page, "Categoría quitada.")).toBeVisible();
        await expect(page.getByTestId("category-row")).toHaveCount(7);
        await page.getByText("Archivadas (1)").click();
        await page.getByRole("button", { name: "Restaurar Veterinario" }).click();
        await expect(toast(page, "Categoría restaurada.")).toBeVisible();
        await expect(page.getByTestId("category-row")).toHaveCount(8);
        await expect(page.getByTestId("archived")).toHaveCount(0);
    });

    test("R4: buscar no sube al inicio, no cambia la dirección ni vuelve a pedir el grupo", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, `/grupo/${s.group.id}/ajustes`);
        await expect(page.getByTestId("category-row")).toHaveCount(7);
        const search = page.getByLabel("Buscar categoría");
        await search.evaluate((input) => {
            input.scrollIntoView({ block: "center" });
        });
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
        const groupReads: string[] = [];
        page.on("request", (r) => {
            if (r.url().includes("/api/v1/grupohogares")) {
                groupReads.push(r.url());
            }
        });
        await search.fill("a");
        await expect(page.getByTestId("category-row")).not.toHaveCount(7);
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
        await expect(search).toBeInViewport();
        await expect(page).toHaveURL(`/grupo/${s.group.id}/ajustes`);
        expect(groupReads).toEqual([]);
    });

    test("R6: el enlace anterior abre el detalle en la sección y «atrás» no vuelve a él", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos");
        await expect(cards(page)).toHaveCount(3);
        await page.goto("/categorias?q=ali&pagina=2");
        await expect(page).toHaveURL(`/grupo/${s.group.id}/ajustes#categorias`);
        await expect(page.getByTestId("category-row")).toHaveCount(7);
        await expectSectionRevealed(page);
        await page.goBack();
        await expect(page).toHaveURL("/presupuestos");
    });

    for (const [name, members, categories] of [
        ["miembros", 1500, 0],
        ["categorías", 0, 1500],
        ["ambos", 2500, 1500],
    ] as const) {
        test(`R6: con retraso en ${name} el enlace anterior termina en la sección`, async ({ page, request }) => {
            const s = await seedBudgetScenario(request, page);
            await open(page, s.ana, "/presupuestos");
            await expect(cards(page)).toHaveCount(3);
            for (const [pattern, delay] of [
                ["**/api/v1/grupohogares/*/miembros", members],
                [HOUSEHOLD_CATEGORIES, categories],
            ] as const) {
                await page.route(pattern, async (route) => {
                    await new Promise((resolve) => setTimeout(resolve, delay));
                    await route.continue();
                });
            }
            await page.goto("/categorias");
            await expect(page.getByTestId("category-row")).toHaveCount(7);
            await expect(page.locator("zx-member-row")).toHaveCount(4);
            await expectSectionRevealed(page);
        });
    }

    test("R8: con nombres de 200 caracteres la sección no desborda a 360, 412 y 1280 px y los controles miden 44 px", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await page.route(HOUSEHOLD_CATEGORIES, async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as { data: { name: string }[] };
            for (const item of body.data) {
                item.name = "c".repeat(200);
            }
            await route.fulfill({ response, json: body });
        });
        await open(page, s.ana, `/grupo/${s.group.id}/ajustes`);
        await expect(page.getByTestId("category-row")).toHaveCount(7);
        for (const width of [360, 412, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await overflow(page), String(width)).toBeLessThanOrEqual(0);
            for (const control of [page.getByTestId("new-category"), page.getByLabel("Buscar categoría")]) {
                await expectTouchTarget(control, { axis: "height" });
            }
            for (const control of [page.getByTestId("rename").first(), page.getByTestId("remove").first()]) {
                await expectTouchTarget(control);
            }
        }
    });
});

test.describe("reportes", () => {
    test("R2, R14: los del hogar tienen tres vistas con cifras, gráficas con figura, nombre, descripción y tabla", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/reportes-hogar");
        await expect(page.getByRole("heading", { name: "Reportes del hogar", level: 1 })).toBeVisible();
        await expect(page.getByTestId("balance-household")).toContainText(/Gastos del periodo\s*\$206\.00/);
        await expect(page.getByTestId("balance-household")).toContainText(
            /Total que se debe entre miembros\s*\$108\.00/,
        );
        await expect(page.getByTestId("balance-household")).toContainText("Le deben");
        await expect(page.getByTestId("balance-household")).toContainText("Debe");
        await expect(page.getByTestId("balance-personal")).toHaveCount(0);
        await page.getByRole("tab", { name: "Distribución" }).click();
        await expect(page).toHaveURL(/vista=distribucion/);
        const donut = page.locator("zx-donut-chart").first();
        await expect(donut.locator("figure")).toBeVisible();
        await expect(donut.getByTestId("chart-svg")).toHaveAttribute("role", "img");
        await expect(donut.getByTestId("chart-description")).toContainText("Gráfica de dona");
        await expect(donut.getByRole("table")).toBeVisible();
        await expect(donut).toContainText("58.3 %");
        await expect(page.getByTestId("dist-personal")).toHaveCount(0);
        await page.getByRole("tab", { name: "Analítica" }).click();
        await expect(page.getByTestId("trend-label")).toContainText(
            "Datos insuficientes: se requieren 3 meses completos",
        );
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("R1, R3–R6: lo propio y lo del hogar se consultan aparte y ninguna cifra se mezcla", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        const api = await accountsApi(request, s.ana);
        const account = await api.create({ name: "Cuenta solo mía", type: "DEBIT" });
        await api.move(account.id, "INCOME", 987_600);
        await api.move(account.id, "EXPENSE", 12_300);
        const queries: string[] = [];
        page.on("request", (r) => {
            if (r.url().includes("/api/v1/reportes/")) {
                queries.push(r.url());
            }
        });
        await open(page, s.ana, "/reportes");
        await expect(page.getByTestId("monthly-stats")).toContainText("$9,876.00");
        await page.getByRole("tab", { name: "Balance" }).click();
        await expect(page.getByTestId("balance-personal")).toContainText("Cuenta solo mía");
        await expect(page.getByRole("button", { name: "Últimos 3 meses" })).toHaveCount(0);
        await expect(page.getByTestId("updated-at")).toContainText("Actualizado a las");
        await page.getByRole("tab", { name: "Distribución" }).click();
        await expect(page.getByTestId("dist-personal")).toContainText("Cuenta solo mía");
        await expect(page.getByRole("main")).not.toContainText("Gasto del hogar");
        await expect(page.getByRole("main")).not.toContainText("$206.00");
        await expect(page.getByTestId("export-csv")).toHaveCount(0);
        expect(queries.filter((url) => url.includes("grupo="))).toEqual([]);

        await page.goto("/reportes-hogar");
        await expect(page.getByTestId("balance-household")).toContainText("$206.00");
        await expect(page.getByRole("main")).not.toContainText("Cuenta solo mía");
        await expect(page.getByRole("main")).not.toContainText("$9,876.00");
    });

    test("R7, R8: sin hogar las tres vistas propias funcionan y las del hogar piden crear uno", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        const api = await accountsApi(request, user);
        const account = await api.create({ name: "Cartera sola", type: "CASH" });
        await api.move(account.id, "INCOME", 50_000);
        await api.move(account.id, "EXPENSE", 2_500);
        await open(page, user, "/reportes");
        await expect(page.getByTestId("monthly-stats")).toContainText("$500.00");
        await page.getByRole("tab", { name: "Balance" }).click();
        await expect(page.getByTestId("balance-personal")).toContainText("Cartera sola");
        await page.getByRole("tab", { name: "Distribución" }).click();
        await expect(page.getByTestId("dist-personal")).toContainText("$25.00");
        await page.goto("/reportes-hogar");
        await expect(page.getByText("Todavía no tienes un hogar")).toBeVisible();
        await expect(page.getByRole("link", { name: "Ir a Grupo familiar" })).toBeVisible();
        await expect(page.getByTestId("export-csv")).toHaveCount(0);
        await expect(page.getByTestId("refresh")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Últimos 3 meses" })).toHaveCount(0);
    });

    test("R13, R14: Mis reportes se encuentra desde Movimientos en escritorio y desde «Más» en móvil, también sin hogar", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await open(page, user, "/movimientos");
        if (isDesktop(page)) {
            await page.getByRole("link", { name: "Ver reportes" }).click();
        } else {
            await expect(page.getByTestId("view-my-reports")).toBeHidden();
            const sheet = await openMoreSheet(page);
            await sheet.getByRole("link", { name: "Mis reportes", exact: true }).click();
        }
        await expect(page).toHaveURL("/reportes");
        await expect(page.getByRole("heading", { name: "Mis reportes", level: 1 })).toBeVisible();
        if (isDesktop(page)) {
            await expect(mainNav(page).getByRole("link", { name: "Hogar", exact: true })).not.toHaveAttribute(
                "aria-current",
                "page",
            );
        } else {
            await expect(page.getByTestId("header-title")).toHaveText("Mis reportes");
        }
    });

    test("R16: el enlace anterior de Analítica va al hogar sin quedar en el historial", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, "/presupuestos");
        await expect(cards(page)).toHaveCount(3);
        await page.goto("/reportes?vista=analitica&periodo=6m");
        await expect(page).toHaveURL("/reportes-hogar?vista=analitica&periodo=6m");
        await expect(page.locator("zx-column-chart tbody tr")).toHaveCount(6);
        await page.goBack();
        await expect(page).toHaveURL("/presupuestos");
    });

    test("R2, R17: «Últimos 6 meses» manda from y to con zona y marca el mes parcial; en Mis reportes avisa «Mensual»", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        const queries: string[] = [];
        page.on("request", (r) => {
            if (r.url().includes("/api/v1/reportes/")) {
                queries.push(r.url());
            }
        });
        await open(page, s.ana, "/reportes-hogar?vista=analitica");
        await page.getByRole("button", { name: "Últimos 6 meses" }).click();
        await expect(page).toHaveURL(/periodo=6m/);
        await expect(page.locator("zx-column-chart tbody tr")).toHaveCount(6);
        await expect(page.locator("zx-column-chart").getByText("parcial")).toHaveCount(1);
        const last = queries.at(-1) ?? "";
        expect(decodeURIComponent(last)).toMatch(/from=\d{4}-\d{2}-01T00:00:00-06:00/);
        expect(decodeURIComponent(last)).toMatch(/to=\d{4}-\d{2}-01T00:00:00-06:00/);
        await page.goto("/reportes?periodo=6m");
        await expect(page.getByTestId("monthly-window-note")).toBeVisible();
    });

    test("R19: las tres exportaciones del hogar se descargan con su nombre y contenido; el lector también", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.rea, "/reportes-hogar");
        const signatures = { csv: "Reporte ejecutivo del hogar", excel: "PK", pdf: "%PDF-" } as const;
        for (const format of ["csv", "excel", "pdf"] as const) {
            const waiting = page.waitForEvent("download");
            await page.getByTestId(`export-${format}`).click();
            const download = await waiting;
            expect(download.suggestedFilename()).toMatch(
                new RegExp(`^reporte-ejecutivo-\\d{8}-\\d{8}\\.${format === "excel" ? "xlsx" : format}$`),
            );
            const content = readFileSync(await download.path());
            expect(content.length).toBeGreaterThan(0);
            expect(content.toString("latin1")).toContain(signatures[format]);
            await expect(toast(page, "Informe descargado.")).toBeVisible();
        }
    });

    test("R11, R19: un 403 del hogar lo retira y un periodo sin datos exporta un archivo válido", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await open(page, s.ana, `/reportes-hogar?mes=${previousMonth()}`);
        await expect(page.getByTestId("balance-household")).toBeVisible();
        const waiting = page.waitForEvent("download");
        await page.getByTestId("export-csv").click();
        const download = await waiting;
        expect(readFileSync(await download.path()).length).toBeGreaterThan(0);
        await page.route("**/api/v1/reportes/balance**", (route) =>
            route.fulfill({ status: 403, json: { error: { code: "forbidden", message: "x" } } }),
        );
        await page.getByTestId("refresh").click();
        await expect(page.getByText("Todavía no tienes un hogar")).toBeVisible();
    });

    for (const scheme of ["light", "dark"] as const) {
        test(`R20: ambas páginas caben a 360, 412, 768 y 1280 px en el tema ${scheme}`, async ({ page, request }) => {
            test.setTimeout(120_000);
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, scheme);
            const s = await seedBudgetScenario(request, page);
            const api = await accountsApi(request, s.ana);
            const account = await api.create({ name: "n".repeat(60), type: "DEBIT" });
            await api.move(account.id, "INCOME", 100_000);
            await api.move(account.id, "EXPENSE", 5_000);
            await signIn(page, s.ana);
            for (const width of [360, 412, 768, 1280]) {
                await page.setViewportSize({ width, height: 900 });
                for (const [url, ready] of [
                    ["/reportes", "monthly-stats"],
                    ["/reportes?vista=balance", "balance-personal"],
                    ["/reportes?vista=distribucion", "dist-personal"],
                    ["/reportes-hogar", "balance-household"],
                    ["/reportes-hogar?vista=distribucion", "dist-household"],
                ] as const) {
                    await page.goto(url);
                    await expect(page.getByTestId(ready)).toBeVisible();
                    await expect.poll(() => overflow(page), `${url} @${String(width)}`).toBeLessThanOrEqual(0);
                }
                if (width < 768) {
                    for (const tab of await page.getByRole("tab").all()) {
                        await expectTouchTarget(tab, { axis: "height" });
                    }
                }
            }
        });
    }
});

const LONG = "n".repeat(200);

function longMonthlyReport() {
    const month = mexicoToday().slice(0, 7);
    const account = { accountId: "a0000000-0000-4000-8000-000000000001", name: LONG };
    const money = { reimbursementsInCents: 0, cashLoansInCents: 0, loanRepaymentsInCents: 0 };
    return {
        data: {
            month,
            from: `${month}-01T00:00:00-06:00`,
            to: `${month}-28T00:00:00-06:00`,
            timeZone: "America/Mexico_City",
            totalIncomeInCents: 4_800_000,
            totalExpensesInCents: 1_490_000,
            netInCents: 3_310_000,
            netAfterReimbursementsInCents: 3_310_000,
            netCashInCents: 3_090_000,
            ...money,
            byCategory: [
                { category: "GROCERIES", totalInCents: 200_000 },
                { category: "UTILITIES", totalInCents: 55_000 },
            ],
            byAccount: [{ ...account, type: "CREDIT", incomeInCents: 1_500_000, expensesInCents: 500_000, ...money }],
            byPerson: [],
            cardPayments: { totalInCents: 20_000, payments: [{ ...account, totalInCents: 20_000, count: 1 }] },
            cards: [
                {
                    ...account,
                    chargesInCents: 45_000,
                    paymentsInCents: 0,
                    balanceInCents: 1_845_000,
                    creditLimitInCents: 2_000_000,
                    installmentDebtInCents: 1_800_000,
                    totalDebtInCents: 1_845_000,
                },
            ],
        },
    };
}

test.describe("calca de Reportes (F46)", () => {
    test("R1: cabecera, periodo y exportación con las medidas del mockup", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await page.route("**/api/v1/reportes/mensual**", (route) => route.fulfill({ json: longMonthlyReport() }));
        await open(page, s.ana, "/reportes-hogar");
        await expect(page.getByRole("link", { name: "Volver al grupo" })).toBeVisible();
        await expect(page.getByTestId("kicker")).toContainText("Hogar ·");
        await expect(page.getByTestId("section-tab-reports")).toHaveAttribute("aria-selected", "true");
        const height = (locator: ReturnType<Page["locator"]>) => async () =>
            Math.round((await locator.boundingBox())?.height ?? 0);
        const chip = page.getByRole("button", { name: "Últimos 3 meses" });
        const format = page.getByTestId("export-csv");
        const arrow = page.getByRole("button", { name: "Mes anterior" });
        const desktop = (page.viewportSize()?.width ?? 0) >= 768;
        await expect.poll(height(chip)).toBe(desktop ? 40 : 44);
        await expect.poll(height(format)).toBe(desktop ? 36 : 44);
        await expect.poll(height(arrow)).toBe(desktop ? 36 : 44);
        for (const tab of await page.getByRole("tab").all()) {
            await expect.poll(height(tab)).toBeGreaterThanOrEqual(desktop ? 36 : 44);
        }
        await page.goto("/reportes");
        await expect(page.getByTestId("category-bar")).toHaveCount(2);
        await expect(page.getByRole("link", { name: "Volver al grupo" })).toHaveCount(0);
    });

    test("R1: a 360 px las tablas anchas y los nombres de 200 caracteres no desbordan la página", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await page.route("**/api/v1/reportes/mensual**", (route) => route.fulfill({ json: longMonthlyReport() }));
        await page.setViewportSize({ width: 360, height: 800 });
        await open(page, s.ana, "/reportes");
        await expect(page.getByRole("heading", { name: "Tarjetas" })).toBeVisible();
        await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
        const scroller = page.getByRole("region", { name: "Tarjetas", exact: true }).locator(".overflow-x-auto");
        expect(await scroller.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    });
});

test.describe("accesibilidad y movimiento", () => {
    for (const scheme of ["light", "dark"] as const) {
        test(`R14, R20: series de las gráficas con contraste suficiente en el tema ${scheme}`, async ({
            page,
            request,
        }) => {
            await page.addInitScript(
                (value) => {
                    localStorage.setItem("zx.theme", value);
                },
                scheme === "dark" ? "dark" : "light",
            );
            const s = await seedBudgetScenario(request, page);
            await open(page, s.ana, "/reportes-hogar?vista=distribucion");
            const donut = page.locator("zx-donut-chart").first();
            await expect(donut.getByTestId("chart-slice").first()).toBeVisible();
            const colors = await page.evaluate(() =>
                [1, 2, 3, 4, 5, 6].map((n) => {
                    const probe = document.createElement("span");
                    probe.style.color = `var(--zx-chart-${String(n)})`;
                    document.body.append(probe);
                    const value = getComputedStyle(probe).color;
                    probe.remove();
                    return value;
                }),
            );
            const surface = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
            for (const color of colors) {
                expect(contrast(color, surface)).toBeGreaterThanOrEqual(3);
            }
            const textColors = await page.evaluate(() => {
                const node = document.querySelector("main h1");
                return node
                    ? { fg: getComputedStyle(node).color, bg: getComputedStyle(document.body).backgroundColor }
                    : null;
            });
            expect(contrast(textColors?.fg ?? "", textColors?.bg ?? "")).toBeGreaterThanOrEqual(4.5);
        });
    }

    test("R19: con movimiento reducido no quedan animaciones largas ni elementos ocultos", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, s.ana, "/presupuestos");
        for (const url of ["/presupuestos", "/reportes-hogar?vista=distribucion"]) {
            await page.goto(url);
            await expect(page.locator("main")).toContainText(/\$/);
            await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
            const hidden = await page.evaluate(
                () =>
                    [...document.querySelectorAll("main *")].filter((node) => {
                        const style = getComputedStyle(node);
                        return style.opacity === "0" && style.display !== "none";
                    }).length,
            );
            expect(hidden).toBe(0);
        }
    });

    test("R19: sin movimiento reducido las tarjetas y las gráficas entran con animación", async ({ page, request }) => {
        const s = await seedBudgetScenario(request, page);
        await signIn(page, s.ana);
        await page.goto("/presupuestos");
        await expect(cards(page)).toHaveCount(3);
        await expect(page.locator(".zx-item-in").first()).toBeVisible();
        await page.goto("/reportes-hogar?vista=distribucion");
        await expect(page.locator(".zx-chart-in").first()).toBeVisible();
    });
});
