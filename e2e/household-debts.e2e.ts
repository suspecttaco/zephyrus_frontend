import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, signIn } from "./support/access";
import { seedBalancesScenario, type Scenario } from "./support/balances";
import { contrast } from "./support/contrast";
import { expectTouchTarget, MOCKUP_CHIP_MIN, TOUCH_TARGET_MIN } from "./support/geometry";
import {
    collectViaApi,
    createDebtViaApi,
    getDebtViaApi,
    listDebtsViaApi,
    seed25Debts,
    transitionDebtViaApi,
} from "./support/household-debts";
import { civilToday } from "./support/accounts";
import { asReader } from "./support/people";
import type { TestUser } from "./support/users";

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const rows = (page: Page) => page.getByTestId("debt-link");
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const dialogOf = (page: Page) => page.getByRole("dialog").or(page.getByRole("alertdialog"));

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

type Seeded = Scenario & { request: Parameters<typeof createDebtViaApi>[0] };

async function rentExpenseId(s: Scenario): Promise<string> {
    const { data } = await s.expenses.ana.list(s.group.id);
    const found = data.find((expense) => expense.paidBy === s.ana.id);
    if (!found) {
        throw new Error("Sin gasto de Ana");
    }
    return found.id;
}

async function seedDebt(s: Seeded, amountInCents = 4000, concept = "Renta compartida") {
    const created = await createDebtViaApi(s.request, s.ana, {
        groupId: s.group.id,
        debtorId: s.mariana.id,
        concept,
        amountInCents,
        source: { type: "EXPENSE", expenseId: await rentExpenseId(s) },
    });
    expect(created.status).toBe(201);
    return created.id;
}

async function scenario(page: Page, request: Parameters<typeof createDebtViaApi>[0]): Promise<Seeded> {
    return { ...(await seedBalancesScenario(request, page)), request };
}

test.describe("lista y resumen", () => {
    test("Mariana ve el resumen, la fila con su insignia y los filtros por estado", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.mariana, "/deudas");
        await expect(page.getByRole("heading", { name: "Deudas del hogar", level: 1 })).toBeVisible();
        await expect(page).toHaveTitle("Deudas del hogar · Zaldeo");
        await expect(page.getByTestId("owe-amount")).toHaveText("$40.00");
        await expect(page.getByTestId("owe-count")).toHaveText("1 deuda abierta");
        await expect(rows(page)).toHaveCount(1);
        await expect(rows(page).first()).toContainText("Renta compartida");
        await expect(rows(page).first()).toContainText("Activa");
        await expect(rows(page).first()).toHaveAttribute("href", `/deudas/${id}`);
        await page.getByRole("button", { name: "En disputa", exact: true }).click();
        await expect(page).toHaveURL(/estado=disputa/);
        await expect(page.getByText("Ninguna deuda coincide con estos filtros")).toBeVisible();
        await page.getByRole("button", { name: "Quitar filtros" }).click();
        await expect(rows(page)).toHaveCount(1);
        await expectNavCurrent(page, "Deudas del hogar");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("un hogar sin deudas muestra el vacío y «Registrar deuda» a quien puede", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/deudas");
        await expect(page.getByText("Todavía no hay deudas en este hogar")).toBeVisible();
        await expect(page.getByTestId("owed-amount")).toHaveText("$0.00");
        await expect(page.getByTestId("owe-count")).toHaveText("0 deudas abiertas");
        await expect(page.getByRole("link", { name: "Registrar deuda" }).first()).toBeVisible();
    });

    test("25 deudas se reparten en dos páginas y la segunda conserva el filtro", async ({ page, request }) => {
        const s = await scenario(page, request);
        await seed25Debts(request, s.ana, {
            groupId: s.group.id,
            debtorId: s.mariana.id,
            source: {
                type: "NEW_EXPENSE",
                categoryId: s.categories["Renta"] ?? "",
                description: "Gasto",
                spentInCents: 1000,
            },
        });
        await open(page, s.ana, "/deudas?estado=activas");
        await expect(rows(page)).toHaveCount(20);
        await page
            .getByRole("button", { name: /Siguiente|2/ })
            .first()
            .click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(rows(page)).toHaveCount(5);
        await expect(page).toHaveURL(/estado=activas/);
    });

    test("el lector ve la nota de solo lectura y ninguna acción de registro", async ({ page, request }) => {
        const s = await scenario(page, request);
        await seedDebt(s);
        await open(page, s.rea, "/deudas");
        await expect(page.getByTestId("read-only-note")).toBeVisible();
        await expect(page.getByRole("link", { name: "Registrar deuda" })).toHaveCount(0);
        await page.goto("/deudas/nueva");
        await expect(page).toHaveURL("/deudas(modal:deuda-hogar/nueva)");
        const blocked = page.getByRole("dialog", { name: "Registrar deuda" });
        await expect(blocked.getByTestId("read-only")).toContainText(
            "Tu rol en este hogar es de solo lectura: no puedes registrar deudas.",
        );
        await expect(blocked.getByLabel("Concepto")).toHaveCount(0);
        await blocked.getByRole("button", { name: "Cerrar" }).first().click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/deudas");
        const forbidden = await createDebtViaApi(request, s.rea, {
            groupId: s.group.id,
            debtorId: s.mariana.id,
            concept: "No",
            amountInCents: 100,
            source: { type: "EXPENSE", expenseId: await rentExpenseId(s) },
        });
        expect(forbidden.status).toBe(403);
    });
});

test.describe("registro", () => {
    test("Luis registra una deuda con un gasto nuevo: el modal se cierra y la lista se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/deudas/nueva");
        const form = page.getByRole("dialog", { name: "Registrar deuda" });
        await expect(form).toBeVisible();
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("Cena en casa");
        await form.getByLabel("Monto de la deuda").fill("50.00");
        await form.getByLabel("Monto del gasto").fill("100.00");
        await form.getByLabel("Categoría").selectOption(s.categories["Alimentos"] ?? "");
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/deudas");
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page.getByText("Cena en casa").first()).toBeVisible();
    });

    test("sobre un gasto existente desde el detalle del gasto y con la deuda vista en la sección del gasto", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const expenseId = await rentExpenseId(s);
        await open(page, s.ana, `/gastos-grupo/${expenseId}`);
        await page.getByTestId("register-debt").click();
        await expect(page).toHaveURL(`/gastos-grupo/${expenseId}(modal:deuda-hogar/nueva;gasto=${expenseId})`);
        const form = page.getByRole("dialog", { name: "Registrar deuda" });
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("Parte de la renta");
        await form.getByLabel("Monto de la deuda").fill("30.00");
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page).toHaveURL(`/gastos-grupo/${expenseId}`);
        const list = await listDebtsViaApi(request, s.ana, s.group.id);
        expect(list.data.filter((debt) => debt.amountInCents === 3000)).toHaveLength(1);
    });

    test("un monto mayor al gasto no se envía y el formulario cabe en móvil", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/deudas/nueva");
        const form = page.getByRole("dialog", { name: "Registrar deuda" });
        await expect(form).toBeVisible();
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("x");
        await form.getByLabel("Monto de la deuda").fill("200.00");
        await form.getByLabel("Monto del gasto").fill("100.00");
        await form.getByLabel("Categoría").selectOption(s.categories["Alimentos"] ?? "");
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(page.getByText("La deuda no puede superar el monto del gasto.")).toBeVisible();
        await expect(page).toHaveURL("/deudas(modal:deuda-hogar/nueva)");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await expectTouchTarget(form.getByRole("button", { name: "Registrar deuda" }), { axis: "height" });
    });

    test("un doble clic envía una sola deuda", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/deudas/nueva");
        const form = page.getByRole("dialog", { name: "Registrar deuda" });
        await expect(form).toBeVisible();
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("Doble clic");
        await form.getByLabel("Monto de la deuda").fill("10.00");
        await form.getByLabel("Monto del gasto").fill("10.00");
        await form.getByLabel("Categoría").selectOption(s.categories["Alimentos"] ?? "");
        const button = form.getByRole("button", { name: "Registrar deuda" });
        await button.dblclick();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const list = await listDebtsViaApi(request, s.luis, s.group.id);
        expect(list.data.filter((debt) => debt.amountInCents === 1000)).toHaveLength(1);
    });

    test("si se corta la respuesta, el reintento no duplica la deuda", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/deudas/nueva");
        const form = page.getByRole("dialog", { name: "Registrar deuda" });
        await expect(form).toBeVisible();
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("Respuesta cortada");
        await form.getByLabel("Monto de la deuda").fill("12.00");
        await form.getByLabel("Monto del gasto").fill("12.00");
        await form.getByLabel("Categoría").selectOption(s.categories["Alimentos"] ?? "");
        let cut = true;
        await page.route("**/api/v1/deudas-hogar", async (route) => {
            if (route.request().method() === "POST" && cut) {
                cut = false;
                await route.fetch();
                await route.abort("failed");
                return;
            }
            await route.continue();
        });
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(form.getByTestId("unknown-panel")).toContainText("No pudimos confirmar si se registró");
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const list = await listDebtsViaApi(request, s.luis, s.group.id);
        expect(list.data.filter((debt) => debt.amountInCents === 1200)).toHaveLength(1);
    });
});

test.describe("cobros, disputa y anulación", () => {
    test("Ana cobra en dos partes y la deuda queda cobrada", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s, 4000);
        await open(page, s.ana, `/deudas/${id}`);
        await page.getByTestId("action-collect").click();
        await page.getByLabel("Monto del cobro").fill("15.00");
        await page.getByTestId("panel-confirm").click();
        await expect(toast(page, "Cobro registrado. Quedan $25.00.")).toBeVisible();
        await expect(page.getByTestId("detail-pending")).toHaveText("Pendiente $25.00");
        await expect(page.getByTestId("collection-row")).toHaveCount(1);
        await page.getByTestId("action-collect").click();
        await page.getByTestId("collect-all").click();
        await page.getByTestId("panel-confirm").click();
        await expect(toast(page, "Deuda cobrada por completo.")).toBeVisible();
        await expect(page.getByTestId("collection-row")).toHaveCount(2);
        await expect(page.locator("zx-debt-status")).toContainText("Cobrada");
        const fresh = await getDebtViaApi(request, s.ana, id);
        expect(fresh.remainingInCents).toBe(0);
    });

    test("ciclo de disputa: Mariana disputa, Ana mantiene y ya no puede disputar de nuevo", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.mariana, `/deudas/${id}`);
        await page.getByTestId("action-dispute").click();
        await page.getByLabel("Motivo de la disputa").fill("No fui a esa cena");
        await page.getByTestId("panel-confirm").click();
        await expect(toast(page, "Disputa registrada.")).toBeVisible();
        await expect(page.getByTestId("dispute-reason")).toHaveText("No fui a esa cena");
        await expect(page.getByTestId("waiting")).toContainText("Esperando a que");
        const resolved = await transitionDebtViaApi(request, s.ana, id, "resolver-disputa", { action: "KEEP" });
        expect(resolved.status).toBe(200);
        await page.reload();
        await expect(page.getByTestId("waiting")).toContainText("no se puede disputar de nuevo");
        await expect(page.getByTestId("action-dispute")).toHaveCount(0);
        const again = await transitionDebtViaApi(request, s.mariana, id, "disputar", { reason: "otra vez" });
        expect(again.status).toBe(409);
    });

    test("Mariana retira su disputa y la deuda vuelve a estar activa", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await transitionDebtViaApi(request, s.mariana, id, "disputar", { reason: "Error" });
        await open(page, s.mariana, `/deudas/${id}`);
        await page.getByTestId("action-withdraw").click();
        await expect(toast(page, "Disputa retirada. La deuda vuelve a estar activa.")).toBeVisible();
        await expect(page.getByTestId("previous-title")).toContainText("retirada");
    });

    test("anular pide confirmación, revierte el saldo y la lista la muestra anulada", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.ana, `/deudas/${id}`);
        await page.getByTestId("action-cancel").click();
        await expect(dialogOf(page)).toContainText("¿Anular la deuda «Renta compartida» de $40.00");
        await dialogOf(page).getByRole("button", { name: "Anular deuda", exact: true }).click();
        await expect(toast(page, "Deuda anulada.")).toBeVisible();
        await expect(page.getByTestId("cancelled-on")).toBeVisible();
        await page.goto("/deudas?estado=anuladas");
        await expect(rows(page)).toHaveCount(1);
    });

    test("con cobros no se puede anular: no hay botón y el servidor responde 409", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        expect((await collectViaApi(request, s.ana, id, 1000)).status).toBe(201);
        await open(page, s.ana, `/deudas/${id}`);
        await expect(page.getByTestId("action-cancel")).toHaveCount(0);
        await expect(page.getByTestId("cancel-note")).toBeVisible();
        const rejected = await transitionDebtViaApi(request, s.ana, id, "anular");
        expect(rejected.status).toBe(409);
    });

    test("un tercero que no participa ve «No encontramos esta deuda»", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.luis, `/deudas/${id}`);
        await expect(page.getByText("No encontramos esta deuda")).toBeVisible();
    });

    test("otra sesión cambia la deuda y la acción obsoleta explica el estado actual", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.ana, `/deudas/${id}`);
        await page.getByTestId("action-collect").waitFor();
        await collectViaApi(request, s.ana, id, 4000);
        await page.getByTestId("action-cancel").click();
        await dialogOf(page).getByRole("button", { name: "Anular deuda", exact: true }).click();
        await expect(page.getByTestId("notice")).toContainText("Otra persona ya cambió esta deuda a Cobrada.");
    });
});

test.describe("enlaces desde otras pantallas", () => {
    test("el tablero del acreedor enlaza a las deudas del hogar con ?hogar= y la lista pide ese hogar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await seedDebt(s);
        await open(page, s.ana, "/");
        const link = page.locator("zx-dashboard-people").getByTestId("house-debts-link").first();
        await expect(link).toBeVisible();
        await link.click();
        await expect(page).toHaveURL("/deudas");
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByTestId("debts-kicker")).toHaveText(`Hogar · ${s.group.name}`);
    });

    test("Mi parte enlaza la línea de la deuda a su detalle", async ({ page, request }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.mariana, "/balances/mi-parte");
        await page.getByTestId("debt-line-link").first().click();
        await expect(page).toHaveURL(`/deudas/${id}`);
    });
});

test.describe("textos largos", () => {
    const LONG = "L".repeat(200);
    for (const dark of [false, true]) {
        test(`un concepto y unas notas de 200 caracteres no desbordan en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const s = await scenario(page, request);
            const created = await createDebtViaApi(request, s.ana, {
                groupId: s.group.id,
                debtorId: s.mariana.id,
                concept: LONG,
                amountInCents: 4000,
                notes: LONG,
                source: { type: "EXPENSE", expenseId: await rentExpenseId(s) },
            });
            expect(created.status).toBe(201);
            expect((await collectViaApi(request, s.ana, created.id, 1000)).status).toBe(201);
            await open(page, s.ana, "/deudas");
            await expect(rows(page)).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await page.goto(`/deudas/${created.id}`);
            await expect(page.getByTestId("detail-concept")).toHaveText(LONG);
            await expect(page.getByTestId("notes")).toContainText(LONG);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        });
    }
});

test.describe("accesibilidad y tema", () => {
    for (const dark of [false, true]) {
        test(`el contraste de las insignias y el texto cumple AA en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const s = await scenario(page, request);
            await seedDebt(s);
            await open(page, s.mariana, "/deudas");
            const badge = page.locator("zx-debt-status [data-testid='status-badge']").first();
            await expect(badge).toBeVisible();
            const colors = await badge.evaluate((node) => {
                const style = getComputedStyle(node);
                return { fg: style.color, bg: style.backgroundColor };
            });
            expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
        });
    }

    test("las filas son objetivos de 44 px, los chips miden lo del mockup y no hay desbordamiento", async ({
        page,
        request,
    }, testInfo) => {
        const s = await scenario(page, request);
        await seedDebt(s);
        await open(page, s.mariana, "/deudas");
        await expectTouchTarget(rows(page).first(), { axis: "height" });
        const chip = testInfo.project.name === "mobile" ? TOUCH_TARGET_MIN : MOCKUP_CHIP_MIN;
        await expectTouchTarget(page.getByRole("button", { name: "En disputa", exact: true }), {
            axis: "height",
            minimum: chip,
        });
        await expectTouchTarget(page.getByRole("button", { name: "Las que debo", exact: true }), {
            axis: "height",
            minimum: chip,
        });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("vencimiento", () => {
    const line = (page: Page) => page.getByTestId("due-date");
    const edit = (page: Page) => page.getByTestId("due-date-edit");
    const panel = (page: Page) => page.getByTestId("due-date-panel");

    test("alta con fecha, el deudor solo la ve y el acreedor la cambia y la quita", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/deudas/nueva");
        const form = page.getByRole("dialog", { name: "Registrar deuda" });
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("Con vencimiento");
        await form.getByLabel("Monto de la deuda").fill("10.00");
        await form.getByLabel("Monto del gasto").fill("10.00");
        await form.getByLabel("Categoría").selectOption(s.categories["Alimentos"] ?? "");
        const due = form.getByLabel("Vence (opcional)");
        await expect(due).toHaveAttribute("min", civilToday());
        await due.fill(civilToday(-1));
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(form).toContainText("La fecha debe ser hoy o posterior.");
        await due.fill(civilToday(10));
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const { data } = await listDebtsViaApi(request, s.luis, s.group.id);
        const id = data.find((item) => item.amountInCents === 1000)?.id ?? "";
        await expect(rows(page).filter({ hasText: "Con vencimiento" })).toContainText("Vence el");

        await page.goto(`/deudas/${id}`);
        await expect(line(page)).toContainText("Vence el");
        await edit(page).click();
        await panel(page).getByLabel("Fecha de vencimiento").fill(civilToday(20));
        await panel(page).getByTestId("due-date-save").click();
        await expect(toast(page, "Fecha guardada.")).toBeVisible();
        await expect(panel(page)).toHaveCount(0);
        await expect(edit(page)).toBeFocused();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await edit(page).click();
        await panel(page).getByTestId("due-date-remove").click();
        await expect(toast(page, "Fecha quitada.")).toBeVisible();
        await expect(line(page)).toHaveText("Sin fecha de vencimiento");
    });

    test("el deudor y un lector del hogar no tienen botón", async ({ page, request, browser }) => {
        const s = await scenario(page, request);
        const id = await seedDebt(s);
        await open(page, s.mariana, `/deudas/${id}`);
        await expect(line(page)).toHaveText("Sin fecha de vencimiento");
        await expect(edit(page)).toHaveCount(0);
        const context = await browser.newContext();
        const reader = await context.newPage();
        await asReader(reader);
        await open(reader, s.ana, `/deudas/${id}`);
        await expect(line(reader)).toHaveText("Sin fecha de vencimiento");
        await expect(edit(reader)).toHaveCount(0);
        await context.close();
    });
});
