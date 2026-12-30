import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday } from "./support/accounts";
import { budgetsApi, currentMonthRange } from "./support/budgets";
import { register, seedBalancesScenario } from "./support/balances";
import { expectTouchTarget } from "./support/geometry";
import { groupsApi } from "./support/groups";
import type { TestUser } from "./support/users";

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const row = (page: Page, name: string) => page.getByTestId("category-row").filter({ hasText: name });
const failure = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });
const rows = (page: Page) => page.getByTestId("category-row");
const heading = (page: Page) => page.getByRole("heading", { name: "Categorías", level: 2 });
const nameField = (page: Page) => page.getByRole("dialog").getByRole("textbox");
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function confirmRemoval(page: Page) {
    await page.getByRole("alertdialog").getByRole("button", { name: "Quitar", exact: true }).click();
}

async function createFromDialog(page: Page, name: string) {
    await page.getByTestId("new-category").click();
    await nameField(page).fill(name);
    await page.getByTestId("category-save").click();
}

// El foco se comprueba cuando la fila ya salió del documento: con la animación aún en curso no prueba nada.
async function expectFocusOnHeading(page: Page, rowsLeft: number) {
    await expect(rows(page)).toHaveCount(rowsLeft);
    await expect(heading(page)).toBeFocused();
}

async function seedPersonal(page: Page, request: APIRequestContext) {
    const user = await register(request, "Ana Gómez");
    const api = await accountsApi(request, user);
    const account = await api.create({ name: "Nómina", type: "DEBIT" });
    await api.move(account.id, "INCOME", 1_000_000);
    const headers = { Authorization: `Bearer ${api.token}` };
    await mockUnreadCount(page, 0);
    return {
        user,
        api,
        account,
        async category(name: string): Promise<string> {
            const response = await request.post("/api/v1/categorias", { headers, data: { name } });
            expect(response.status()).toBe(201);
            return ((await response.json()) as { id: string }).id;
        },
    };
}

async function openProfile(page: Page, user: TestUser) {
    await signIn(page, user);
    await page.goto("/perfil#categorias");
    await expect(rows(page).first()).toBeVisible();
}

test.describe("categorías personales (F69)", () => {
    test("R1, R3-R6, R8, R30: crear, renombrar, archivar, restaurar y nombre archivado con el foco a salvo", async ({
        page,
        request,
    }) => {
        const s = await seedPersonal(page, request);
        await openProfile(page, s.user);
        await expect(rows(page)).toHaveCount(6);
        await expect(heading(page)).toBeInViewport();

        await createFromDialog(page, "Mascotas");
        await expect(toast(page, "Categoría creada.")).toBeVisible();
        await expect(rows(page)).toHaveCount(7);
        await createFromDialog(page, "mascotas");
        await expect(page.getByRole("dialog").getByText("Ya existe una categoría con ese nombre.")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByTestId("new-category")).toBeFocused();

        await page.getByRole("button", { name: "Renombrar Mascotas" }).click();
        await nameField(page).fill("Veterinario");
        await page.getByTestId("category-save").click();
        await expect(toast(page, "Categoría renombrada.")).toBeVisible();
        await expect(row(page, "Veterinario")).toBeVisible();

        await createFromDialog(page, "Sin uso");
        await expect(rows(page)).toHaveCount(8);
        await page.getByRole("button", { name: "Quitar Sin uso" }).click();
        await confirmRemoval(page);
        await expectFocusOnHeading(page, 7);
        await expect(page.getByTestId("archived")).toHaveCount(0);

        const listed = await request.get("/api/v1/categorias", {
            headers: { Authorization: `Bearer ${s.api.token}` },
        });
        const { data } = (await listed.json()) as { data: { id: string; name: string }[] };
        await s.api.addMovement(s.account.id, {
            type: "EXPENSE",
            amountInCents: 5000,
            category: data.find((item) => item.name === "Veterinario")?.id,
        });
        await page.getByRole("button", { name: "Quitar Veterinario" }).click();
        await confirmRemoval(page);
        await expectFocusOnHeading(page, 6);
        await page.getByText("Archivadas (1)").click();
        await page.getByRole("button", { name: "Restaurar Veterinario" }).click();
        await expect(toast(page, "Categoría restaurada.")).toBeVisible();
        await expect(page.getByTestId("archived")).toHaveCount(0);
        await expectFocusOnHeading(page, 7);

        await page.getByRole("button", { name: "Quitar Veterinario" }).click();
        await confirmRemoval(page);
        await expectFocusOnHeading(page, 6);
        await createFromDialog(page, "Veterinario");
        await page.getByRole("button", { name: "Restaurar «Veterinario»" }).click();
        await expect(row(page, "Veterinario")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("R7, R9: en uso por un pago recurrente y tope de 15", async ({ page, request }) => {
        const s = await seedPersonal(page, request);
        const id = await s.category("Gimnasio");
        await s.api.createRecurring({
            name: "Mensualidad",
            amountInCents: 50_000,
            accountId: s.account.id,
            payDay: 12,
            startDate: civilToday(),
            category: id,
        });
        for (let i = 1; i <= 4; i++) {
            await s.category(`Extra ${String(i)}`);
        }
        await openProfile(page, s.user);
        await expect(rows(page)).toHaveCount(11);
        await expect(page.getByTestId("limit-notice")).toHaveCount(0);
        await page.getByRole("button", { name: "Quitar Gimnasio" }).click();
        await confirmRemoval(page);
        await expect(
            failure(page, "No se puede quitar: la usa 1 pago recurrente o compra a plazos activa."),
        ).toBeVisible();
        await expect(rows(page)).toHaveCount(11);

        await createFromDialog(page, "Doce");
        await expect(page.getByTestId("limit-notice")).toContainText("12 de 15");
        for (let i = 13; i <= 15; i++) {
            await s.category(`Extra ${String(i)}`);
        }
        await page.reload();
        await expect(rows(page)).toHaveCount(15);
        await expect(page.getByTestId("new-category")).toHaveAttribute("aria-disabled", "true");
        await expect(page.getByTestId("limit-notice").first()).toContainText("Llegaste al máximo de 15 categorías.");
    });

    test("R13, R17, R18, R20: la propia se usa en un movimiento, el filtro y el reporte", async ({ page, request }) => {
        const s = await seedPersonal(page, request);
        const id = await s.category("Mascotas");
        await (await groupsApi(request, s.user)).create("Casa");
        await signIn(page, s.user);
        await page.goto(`/cuentas/${s.account.id}`);
        await page.goto(`/cuentas/${s.account.id}(modal:movimiento/nuevo;cuenta=${s.account.id})`);
        const form = page.locator("zx-modal-frame");
        await form.getByLabel("Monto").fill("25.00");
        await form.getByLabel("Categoría").selectOption({ label: "Mascotas" });
        await form.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(toast(page, "Movimiento registrado.")).toBeVisible();
        const movement = page.locator("zx-account-movement-row").first();
        await expect(movement).toContainText("Mascotas");

        await page.goto(`/movimientos?categoria=${id}`);
        await expect(page.locator("zx-account-movement-row")).toHaveCount(1);
        await expect(page.locator("zx-account-movement-row").first()).toContainText("Mascotas");
        await expect(page.locator("body")).not.toContainText(id);

        await page.goto("/reportes?vista=distribucion");
        await expect(page.getByTestId("category-note")).toContainText("Usa tus categorías personales");
        await expect(page.getByRole("main")).toContainText("Mascotas");
    });
});

test.describe("categorías del hogar y disposición (F69)", () => {
    test("R7, R13, R14, R30: foco al quitar, en uso por un presupuesto y uso en un gasto", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await signIn(page, s.ana);
        await page.goto(`/grupo/${s.group.id}/ajustes`);
        await expect(rows(page)).toHaveCount(7);
        await createFromDialog(page, "Mascotas");
        await createFromDialog(page, "Jardín");
        await expect(rows(page)).toHaveCount(9);
        await page.getByRole("button", { name: "Quitar Jardín" }).click();
        await confirmRemoval(page);
        await expectFocusOnHeading(page, 8);

        const headers = { Authorization: `Bearer ${s.expenses.ana.token}` };
        const listed = await request.get(`/api/v1/grupos/${s.group.id}/categorias`, { headers });
        const { data } = (await listed.json()) as { data: { id: string; name: string }[] };
        const budgets = await budgetsApi(request, s.ana);
        const { periodStart, periodEnd } = currentMonthRange();
        const created = await budgets.create({
            groupId: s.group.id,
            categoryId: data.find((item) => item.name === "Mascotas")?.id ?? "",
            limitAmountInCents: 10_000,
            periodStart,
            periodEnd,
        });
        expect(created.status).toBe(201);
        await page.getByRole("button", { name: "Quitar Mascotas" }).click();
        await confirmRemoval(page);
        await expect(failure(page, "No se puede quitar: la usa 1 presupuesto vigente o futuro.")).toBeVisible();

        await page.goto("/gastos-grupo(modal:gasto-grupo/nuevo)");
        const form = page.getByRole("dialog", { name: "Registrar gasto compartido" });
        await expect(form.getByLabel("Categoría").locator("option", { hasText: "Mascotas" })).toHaveCount(1);
    });

    test("R29: 360, 768 y 1280 en claro y oscuro sin desbordar; iconos solo bajo 640 px", async ({ page, request }) => {
        const s = await seedPersonal(page, request);
        await s.category("x".repeat(40));
        await s.category("Vacaciones");
        await openProfile(page, s.user);
        const rename = page.getByRole("button", { name: "Renombrar Vacaciones" });
        const icon = rename.locator(".material-symbols-outlined");
        for (const width of [360, 768, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            for (const theme of ["light", "dark"]) {
                await page.evaluate((value) => {
                    document.documentElement.setAttribute("data-theme", value);
                }, theme);
                expect(await overflow(page), `${String(width)} ${theme}`).toBeLessThanOrEqual(0);
            }
            if (width < 640) {
                await expect(icon).toBeVisible();
                await expectTouchTarget(rename);
            } else {
                await expect(icon).toBeHidden();
                await expect(rename).toContainText("Renombrar");
            }
            await expectTouchTarget(page.getByTestId("new-category"), { axis: "height" });
        }
    });

    test("R29: con movimiento reducido la sección no deja animaciones largas", async ({ page, request }) => {
        const s = await seedPersonal(page, request);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openProfile(page, s.user);
        await createFromDialog(page, "Mascotas");
        await expect(rows(page)).toHaveCount(7);
        // Con movimiento reducido el sistema deja solo fundidos de 100 ms, que terminan enseguida.
        await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
        await page.getByRole("button", { name: "Quitar Mascotas" }).click();
        await confirmRemoval(page);
        await expectFocusOnHeading(page, 6);
    });
});
