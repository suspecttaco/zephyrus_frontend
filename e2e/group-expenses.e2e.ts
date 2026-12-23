import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, selectHousehold, signIn } from "./support/access";
import { contrast } from "./support/contrast";
import {
    categoryIds,
    expensesApi,
    mexicoToday,
    noonMexico,
    previousMonthDay,
    type RawExpenseResponse,
} from "./support/expenses";
import { controlMin, expectTouchTarget } from "./support/geometry";
import { groupsApi, idOf, type GroupRole } from "./support/groups";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];
type Person = TestUser & { id: string };

async function register(request: Request, name: string): Promise<Person> {
    const user = await registerViaApi(request, newUser(name));
    return { ...user, id: await idOf(request, user) };
}

const suffix = (id: string) => id.slice(-4).toLowerCase();
const anonymous = (id: string) => `Miembro ·${suffix(id)}`;
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
const rows = (page: Page) => page.getByRole("list", { name: "Lista de gastos del grupo" }).getByRole("listitem");
const rowOf = (page: Page, text: string) => rows(page).filter({ hasText: text });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function home(request: Request, page: Page, reaRole: GroupRole = "MEMBER") {
    const ana = await register(request, "Ana Gómez");
    const luis = await register(request, "Luis Pérez");
    const rea = await register(request, "Rea Díaz");
    const api = await groupsApi(request, ana);
    const group = await api.create("Familia Gómez");
    await api.addMember(group.id, luis.id, "MEMBER");
    await api.addMember(group.id, rea.id, reaRole);
    const categories = await categoryIds(request, ana);
    await mockUnreadCount(page, 0);
    return { ana, luis, rea, api, group, categories, ana_api: await expensesApi(request, ana) };
}

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function fillForm(page: Page, description: string, amount: string, category = "Alimentos") {
    await page.getByLabel("Descripción", { exact: true }).fill(description);
    await page.getByLabel("Monto total").fill(amount);
    await page.getByRole("dialog").getByLabel("Categoría", { exact: true }).selectOption({ label: category });
}

function countPosts(page: Page): string[] {
    const bodies: string[] = [];
    page.on("request", (req) => {
        if (req.method() === "POST" && req.url().endsWith("/gastos/repartir")) {
            bodies.push(req.postData() ?? "");
        }
    });
    return bodies;
}

async function useTheme(page: Page, dark: boolean) {
    await page.addInitScript(
        (theme) => {
            localStorage.setItem("zx.theme", theme);
        },
        dark ? "dark" : "light",
    );
}

test.describe("gastos del grupo: alta y lectura", () => {
    test("partes iguales entre tres: la vista previa coincide con la API y el gasto aparece en la lista y el detalle", async ({
        page,
        request,
    }) => {
        const { ana, luis, rea, group, ana_api } = await home(request, page);
        await open(page, ana, "/gastos-grupo");
        await expect(page.getByRole("heading", { name: "Gastos del grupo", level: 1 })).toBeAttached();
        await expect(page.getByTestId("expenses-kicker")).toHaveText("Hogar · Familia Gómez");
        await expect(
            page.getByText("Cuando alguien registre un gasto").or(page.getByText("Registra el primer gasto")),
        ).toBeVisible();
        await page.getByRole("link", { name: "Agregar gasto" }).first().click();
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)");
        await expect(page.getByRole("dialog", { name: "Registrar gasto compartido" })).toBeVisible();
        await expect(page).toHaveTitle("Gastos del grupo · Zephyrus");
        await fillForm(page, "Despensa", "100.00");
        await expect(page.getByRole("dialog").getByTestId("share")).toHaveText(["$33.34", "$33.33", "$33.33"]);
        await expect(page.getByTestId("split-exact")).toContainText("División exacta");
        await expect(page.getByTestId("cents-note")).toBeVisible();
        const posts = countPosts(page);
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/gastos-grupo");
        expect(posts).toHaveLength(1);

        const { data } = await ana_api.list(group.id);
        expect(data).toHaveLength(1);
        const parts = data[0]?.participations.map((part) => part.amountInCents);
        expect(parts).toEqual([3334, 3333, 3333]);
        expect(data[0]?.participations.map((part) => part.userId).sort()).toEqual([ana.id, luis.id, rea.id].sort());

        await expect(rowOf(page, "Despensa")).toBeVisible();
        await rows(page).getByRole("link").click();
        await expect(page.getByRole("heading", { name: "Despensa", level: 1 })).toBeVisible();
        await expect(page.getByTestId("my-share")).toHaveText("$33.34");
        await expect(page.getByTestId("participations-total")).toContainText("$100.00");
        await page.getByRole("link", { name: "Volver a gastos" }).first().click();
        const row = rowOf(page, "Despensa");
        await expect(row).toContainText("Pagaste tú");
        await expect(row).toContainText("Tu parte: $33.34");
        await expect(row).toContainText("$100.00");
        await expect(page.getByTestId("period-total")).toHaveText("$100.00");
        await expect(page.getByTestId("total-label")).toHaveText("Total del mes:");
    });

    test("«Volver al grupo» de la lista lleva al panel del hogar activo", async ({ page, request }) => {
        test.skip(test.info().project.name === "mobile", "En móvil el regreso es la flecha de la cabecera");
        const { ana, group } = await home(request, page);
        await open(page, ana, "/gastos-grupo");
        await expect(page.getByTestId("back-to-group")).toHaveAttribute("href", `/grupo/${group.id}`);
        await page.getByTestId("back-to-group").click();
        await expect(page).toHaveURL(`/grupo/${group.id}`);
    });

    test("personalizada: la suma incorrecta se explica y no envía; al corregirla se registra", async ({
        page,
        request,
    }) => {
        const { ana, luis, group, ana_api } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        const posts = countPosts(page);
        await fillForm(page, "Cena", "100.00");
        await page.getByRole("radio", { name: "Personalizada" }).click();
        await expect(page.getByLabel(`Monto de ${anonymous(luis.id)}`)).toHaveValue("33.33");
        await page.getByLabel(`Monto de ${anonymous(luis.id)}`).fill("40.00");
        const alert = page.getByTestId("split-error");
        await expect(alert).toContainText("La división debe sumar $100.00");
        await expect(alert).toContainText("Suma actual: $106.67");
        await expect(alert).toContainText("Sobran $6.67");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(alert).toBeFocused();
        expect(posts).toHaveLength(0);
        await page.getByLabel(`Monto de ${anonymous(luis.id)}`).fill("33.33");
        await expect(alert).toHaveCount(0);
        await expect(page.getByTestId("split-exact")).toContainText("División exacta");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        expect(posts).toHaveLength(1);
        expect(JSON.parse(posts[0] ?? "{}")).toMatchObject({ splitType: "exact" });
        const { data } = await ana_api.list(group.id);
        expect(data[0]?.participations.map((part) => part.amountInCents)).toEqual([3334, 3333, 3333]);
    });

    test("un doble clic envía una sola petición", async ({ page, request }) => {
        const { ana, group, ana_api } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        const posts = countPosts(page);
        await fillForm(page, "Gas", "50.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).dblclick();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        expect(posts).toHaveLength(1);
        expect((await ana_api.list(group.id)).total).toBe(1);
    });

    test("campos obligatorios: no llama a la API", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        const posts = countPosts(page);
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(page.getByText("Escribe la descripción del gasto.")).toBeVisible();
        await expect(page.getByText("Escribe un monto mayor que cero.")).toBeVisible();
        await expect(page.getByText("Elige una categoría.")).toBeVisible();
        expect(posts).toHaveLength(0);
    });

    test("la guarda de salida avisa con datos sin enviar", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        await page.getByLabel("Descripción", { exact: true }).fill("Borrador");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("alertdialog").getByText("¿Descartar el gasto?")).toBeVisible();
        await page.getByRole("alertdialog").getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)");
        await expect(page.getByLabel("Descripción", { exact: true })).toHaveValue("Borrador");
    });

    test("un 422 real: si alguien sale del hogar tras abrir el formulario, se explica y se conserva lo escrito", async ({
        page,
        request,
    }) => {
        const { ana, luis, group } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        await fillForm(page, "Despensa", "90.00");
        const luisApi = await groupsApi(request, luis);
        const left = await request.delete(`/api/v1/grupohogares/${group.id}/miembros/${luis.id}`, {
            headers: { Authorization: `Bearer ${luisApi.token}` },
        });
        expect(left.status()).toBe(204);
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(page.getByText(`${anonymous(luis.id)} ya no pertenece al hogar.`)).toBeVisible();
        await expect(page.getByTestId("split-blocking")).toBeFocused();
        await expect(page.getByRole("checkbox", { name: anonymous(luis.id) })).toHaveCount(0);
        await expect(page.getByLabel("Descripción", { exact: true })).toHaveValue("Despensa");
        await expect(page.getByLabel("Monto total")).toHaveValue("90.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });
});

test.describe("gastos del grupo: personas y permisos", () => {
    test("Luis ve «Pagó Miembro ·xxxx» y su parte; Ana ve «Pagaste tú»; el miembro no ve «Quién pagó»", async ({
        page,
        request,
    }) => {
        const { ana, luis, rea, group, categories, ana_api } = await home(request, page);
        await ana_api.create({
            groupId: group.id,
            categoryId: categories["Renta"] ?? "",
            description: "Renta",
            amountInCents: 186_000,
            participants: [ana.id, luis.id, rea.id],
        });
        await open(page, luis, "/gastos-grupo");
        const row = rowOf(page, "Renta");
        await expect(row).toContainText(`Pagó ${anonymous(ana.id)}`);
        await expect(row).toContainText("Tu parte: $620.00");
        await row.click();
        await expect(page.getByTestId("my-share")).toHaveText("$620.00");
        await expect(page.getByText("Pagó", { exact: true })).toBeVisible();
        await page.goto("/gastos-grupo/nuevo");
        await expect(page.getByLabel("Quién pagó")).toHaveCount(0);
        await expect(page.getByText("Pagas tú este gasto.")).toBeVisible();
        const posts = countPosts(page);
        await fillForm(page, "Luz", "30.00", "Servicios");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        expect(JSON.parse(posts[0] ?? "{}")).not.toHaveProperty("paidBy");
        await page.goto("/gastos-grupo");
        await expect(rowOf(page, "Luz")).toContainText("Pagaste tú");
        const paidByOther = await (
            await expensesApi(request, luis)
        ).tryCreate({
            groupId: group.id,
            categoryId: categories["Otros"],
            description: "Ajeno",
            amountInCents: 1000,
            paidBy: ana.id,
            splitType: "equal",
            participants: [{ userId: luis.id }],
        });
        expect(paidByOther.status).toBe(403);
    });

    test("el administrador fija otro pagador", async ({ page, request }) => {
        const { ana, luis, group, ana_api } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        await fillForm(page, "Gasolina", "200.00", "Transporte");
        await page.getByLabel("Quién pagó").selectOption(luis.id);
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        const { data } = await ana_api.list(group.id);
        expect(data[0]?.paidBy).toBe(luis.id);
        await page.goto("/gastos-grupo");
        await expect(rowOf(page, "Gasolina")).toContainText(`Pagó ${anonymous(luis.id)}`);
    });

    test("una lectora ve la lista y el detalle, no ve «Agregar gasto», la URL del modal muestra el aviso de solo lectura dentro del marco y la API responde 403", async ({
        page,
        request,
    }) => {
        const { ana, rea, group, categories, ana_api } = await home(request, page, "READER");
        const created = await ana_api.create({
            groupId: group.id,
            categoryId: categories["Salud"] ?? "",
            description: "Farmacia",
            amountInCents: 30_000,
            participants: [ana.id, rea.id],
        });
        await open(page, rea, "/gastos-grupo");
        await expect(rowOf(page, "Farmacia")).toContainText("Tu parte: $150.00");
        await expect(page.getByRole("link", { name: "Agregar gasto" })).toHaveCount(0);
        await page.goto(`/gastos-grupo/${created.id}`);
        await expect(page.getByRole("heading", { name: "Farmacia", level: 1 })).toBeVisible();
        await page.goto("/gastos-grupo/nuevo");
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)");
        const blocked = page.getByRole("dialog", { name: "Registrar gasto compartido" });
        await expect(blocked).toContainText("No puedes registrar gastos");
        await expect(blocked).toContainText("Tu rol en este hogar es de solo lectura");
        await expect(blocked.getByLabel("Descripción", { exact: true })).toHaveCount(0);
        await blocked.getByRole("button", { name: "Cerrar" }).first().click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const reaApi = await expensesApi(request, rea);
        const attempt = await reaApi.tryCreate({
            groupId: group.id,
            categoryId: categories["Otros"],
            description: "No",
            amountInCents: 100,
            splitType: "equal",
            participants: [{ userId: rea.id }],
        });
        expect(attempt.status).toBe(403);
    });

    test("el detalle de un gasto ajeno, inexistente o mal formado muestra el mismo estado", async ({
        page,
        request,
    }) => {
        const { ana, group, categories, ana_api } = await home(request, page);
        const created = await ana_api.create({
            groupId: group.id,
            categoryId: categories["Otros"] ?? "",
            description: "Privado",
            amountInCents: 1000,
            participants: [ana.id],
        });
        const diego = await register(request, "Diego Ruiz");
        await open(page, diego, `/gastos-grupo/${created.id}`);
        for (const id of [created.id, randomUUID(), "abc"]) {
            await page.goto(`/gastos-grupo/${id}`);
            await expect(page.getByText("No encontramos este gasto")).toBeVisible();
            await expect(page.getByText("Privado")).toHaveCount(0);
        }
        await page.goto("/gastos-grupo");
        await expect(page.getByText("Todavía no tienes un hogar")).toBeVisible();
        await expect(page.getByRole("link", { name: "Ir a Grupo familiar" })).toHaveAttribute("href", "/grupo");
    });
});

test.describe("gastos del grupo: filtros, total y paginación", () => {
    test("mes anterior, categoría y total del periodo coinciden con la API", async ({ page, request }) => {
        const { ana, luis, group, categories, ana_api } = await home(request, page);
        const previous = previousMonthDay();
        await ana_api.create({
            groupId: group.id,
            categoryId: categories["Renta"] ?? "",
            description: "Renta vieja",
            amountInCents: 500_000,
            participants: [ana.id, luis.id],
            date: noonMexico(previous.civil),
        });
        await ana_api.create({
            groupId: group.id,
            categoryId: categories["Renta"] ?? "",
            description: "Renta actual",
            amountInCents: 600_000,
            participants: [ana.id, luis.id],
        });
        await ana_api.create({
            groupId: group.id,
            categoryId: categories["Alimentos"] ?? "",
            description: "Despensa actual",
            amountInCents: 123_456,
            participants: [ana.id, luis.id],
        });
        await open(page, ana, "/gastos-grupo");
        await expect(rows(page)).toHaveCount(2);
        const current = await ana_api.list(group.id, { mes: mexicoToday().slice(0, 7) });
        const sum = current.data.reduce((total, item) => total + item.amountInCents, 0);
        await expect(page.getByTestId("period-total")).toHaveText(money(sum));

        await page.getByLabel("Categoría", { exact: true }).selectOption({ label: "Renta" });
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByTestId("period-total")).toHaveText("$6,000.00");
        await expect(page.getByTestId("total-label")).toHaveText("Total de Renta:");
        await page.getByLabel("Categoría", { exact: true }).selectOption({ label: "Todas" });

        await page.getByRole("button", { name: "Mes anterior" }).click();
        await expect(page).toHaveURL(`/gastos-grupo?mes=${previous.month}`);
        await expect(rowOf(page, "Renta vieja")).toBeVisible();
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByTestId("period-total")).toHaveText("$5,000.00");

        await page.getByRole("button", { name: "Todos", exact: true }).click();
        await expect(page.getByTestId("period-total")).toHaveText("$12,234.56");
        await expect(page.getByTestId("total-label")).toHaveText("Total:");
        await expect(rows(page)).toHaveCount(3);
    });

    test("21 gastos se reparten en dos páginas", async ({ page, request }) => {
        const { ana, group, categories, ana_api } = await home(request, page);
        for (let i = 1; i <= 21; i++) {
            await ana_api.create({
                groupId: group.id,
                categoryId: categories["Otros"] ?? "",
                description: `Gasto ${String(i)}`,
                amountInCents: i * 100,
                participants: [ana.id],
            });
        }
        await open(page, ana, "/gastos-grupo");
        await expect(rows(page)).toHaveCount(20);
        await expect(page.getByTestId("period-total")).toHaveText("$231.00");
        await page.getByRole("button", { name: /^Siguiente/ }).click();
        await expect(page).toHaveURL("/gastos-grupo?pagina=2");
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByTestId("period-total")).toHaveText("$231.00");
    });

    test("el cambio de hogar activo recarga la lista", async ({ page, request }) => {
        const { ana, api, categories, ana_api } = await home(request, page);
        const beta = await api.create("Zeta");
        await ana_api.create({
            groupId: beta.id,
            categoryId: categories["Otros"] ?? "",
            description: "Solo en Zeta",
            amountInCents: 7000,
            participants: [ana.id],
        });
        await open(page, ana, "/gastos-grupo");
        await expect(page.getByTestId("expenses-kicker")).toHaveText("Hogar · Familia Gómez");
        await expect(page.getByText("No hay gastos en")).toBeVisible();
        await selectHousehold(page, beta.id);
        await expect(page.getByTestId("expenses-kicker")).toHaveText("Hogar · Zeta");
        await expect(rowOf(page, "Solo en Zeta")).toBeVisible();
    });

    test("un usuario sin hogar ve el estado vacío con el enlace a Grupo familiar", async ({ page, request }) => {
        const lone = await register(request, "Sola Pérez");
        await mockUnreadCount(page, 0);
        await open(page, lone, "/gastos-grupo");
        await expect(page.getByText("Todavía no tienes un hogar")).toBeVisible();
        await page.getByRole("link", { name: "Ir a Grupo familiar" }).click();
        await expect(page).toHaveURL("/grupo");
    });
});

test.describe("gastos del grupo: aspecto y movimiento", () => {
    for (const dark of [false, true]) {
        test(`sin desbordes, con objetivos de 44 px, contraste y teclado en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const ana = await register(request, "Ana Gómez");
            const luis = await register(request, "Luis Pérez");
            const api = await groupsApi(request, ana);
            const group = await api.create("H".repeat(120));
            await api.addMember(group.id, luis.id);
            const categories = await categoryIds(request, ana);
            const expenses = await expensesApi(request, ana);
            await expenses.create({
                groupId: group.id,
                categoryId: categories["Alimentos"] ?? "",
                description: "D".repeat(200),
                amountInCents: 123_456,
                participants: [ana.id, luis.id],
            });
            await mockUnreadCount(page, 0);
            await useTheme(page, dark);
            await open(page, ana, "/gastos-grupo");
            await expect(rows(page)).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            for (const control of [
                page.getByRole("button", { name: "Mes anterior" }),
                page.getByRole("button", { name: "Mes siguiente" }),
                page.getByLabel("Categoría", { exact: true }),
                page.getByRole("link", { name: "Agregar gasto" }),
            ]) {
                await expectTouchTarget(control, { axis: "height", minimum: controlMin(test.info().project.name) });
            }
            const row = rows(page);
            const colors = await row.evaluate((el) => {
                const title = el.querySelector("span.truncate");
                return {
                    color: title ? getComputedStyle(title).color : "",
                    background: getComputedStyle(document.body).backgroundColor,
                };
            });
            expect(contrast(colors.color, colors.background)).toBeGreaterThanOrEqual(4.5);

            await page.goto("/gastos-grupo/nuevo");
            await expect(page.getByRole("heading", { name: "Registrar gasto compartido", level: 2 })).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await page.getByLabel("Monto total").fill("100.00");
            await page.getByRole("radio", { name: "Personalizada" }).click();
            await page.getByLabel("Monto de Tú").fill("90.00");
            await expect(page.getByTestId("split-error")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const alert = page.getByTestId("split-error");
            const alertColors = await alert.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(alertColors.color, alertColors.background)).toBeGreaterThanOrEqual(4.5);
            const minimum = controlMin(test.info().project.name);
            await expectTouchTarget(page.getByRole("checkbox", { name: "Tú" }).locator("xpath=ancestor::label"), {
                axis: "height",
                minimum,
            });
            await expectTouchTarget(page.getByRole("radio", { name: "Partes iguales" }), { axis: "height", minimum });
            await expectTouchTarget(page.getByRole("dialog").getByLabel("Categoría", { exact: true }), {
                axis: "height",
                minimum,
            });
            await expectTouchTarget(page.getByRole("button", { name: "Guardar gasto del grupo" }), {
                axis: "height",
                minimum,
            });

            await page.getByRole("radio", { name: "Personalizada" }).focus();
            await page.keyboard.press("ArrowLeft");
            await expect(page.getByRole("radio", { name: "Partes iguales" })).toHaveAttribute("aria-checked", "true");
            await expect(page.getByRole("dialog").getByTestId("share")).toHaveCount(2);
        });
    }

    for (const [label, size] of [
        ["móvil", { width: 360, height: 800 }],
        ["escritorio", { width: 1280, height: 800 }],
    ] as const) {
        for (const dark of [false, true]) {
            test(`la lista y el detalle no desbordan con nombres de 200 caracteres en ${label}, tema ${dark ? "oscuro" : "claro"}`, async ({
                page,
                request,
            }) => {
                await page.setViewportSize(size);
                const ana = await register(request, "A".repeat(60));
                const luis = await register(request, "L".repeat(60));
                const api = await groupsApi(request, ana);
                const group = await api.create("H".repeat(120));
                await api.addMember(group.id, luis.id);
                const categories = await categoryIds(request, ana);
                const expenses = await expensesApi(request, luis);
                await expenses.create({
                    groupId: group.id,
                    categoryId: categories["Alimentos"] ?? "",
                    description: "D".repeat(200),
                    amountInCents: 123_456,
                    participants: [ana.id, luis.id],
                });
                await mockUnreadCount(page, 0);
                await useTheme(page, dark);
                await open(page, ana, "/gastos-grupo");
                await expect(rows(page)).toBeVisible();
                expect(await overflow(page)).toBeLessThanOrEqual(0);
                await rows(page).getByRole("link").click();
                await expect(page.getByTestId("expense-folio")).toBeVisible();
                await expect(page.getByTestId("participation-row").first()).toBeVisible();
                expect(await overflow(page)).toBeLessThanOrEqual(0);
            });
        }
    }

    test("con movimiento reducido no quedan elementos retenidos al cambiar de modo y desmarcar", async ({
        page,
        request,
    }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const { ana, luis } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        await page.getByLabel("Monto total").fill("100.00");
        await page.getByRole("radio", { name: "Personalizada" }).click();
        await page.getByLabel(`Monto de ${anonymous(luis.id)}`).fill("1.00");
        await expect(page.getByTestId("split-error")).toBeVisible();
        await page.getByRole("checkbox", { name: anonymous(luis.id) }).uncheck();
        await page.getByRole("radio", { name: "Partes iguales" }).click();
        await expect(page.getByTestId("split-error")).toHaveCount(0);
        await expect(page.locator(".zx-item-out, .zx-pane-out-backward, .zx-pane-out-forward")).toHaveCount(0);
    });
});

test.describe("gastos del grupo: edición y eliminación", () => {
    const dialog = (page: Page) => page.getByRole("alertdialog", { name: "¿Eliminar este gasto?" });

    async function household(request: Request, page: Page) {
        const env = await home(request, page);
        const expense = await env.ana_api.create({
            groupId: env.group.id,
            categoryId: env.categories["Alimentos"] ?? "",
            description: "Despensa",
            amountInCents: 186_000,
            participants: [env.ana.id, env.luis.id, env.rea.id],
            paidBy: env.luis.id,
            date: noonMexico(mexicoToday()),
        });
        return { ...env, expense };
    }

    async function addDebt(request: Request, env: Awaited<ReturnType<typeof household>>) {
        const token = (await expensesApi(request, env.luis)).token;
        const response = await request.post("/api/v1/deudas-hogar", {
            headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": randomUUID() },
            data: {
                groupId: env.group.id,
                debtorId: env.ana.id,
                concept: "Parte de la despensa",
                amountInCents: 40_000,
                source: { type: "EXPENSE", expenseId: env.expense.id },
            },
        });
        expect(response.status()).toBe(201);
    }

    test("el administrador edita el gasto de otra persona: el pagador queda de solo lectura y la suma se ve en vivo", async ({
        page,
        request,
    }) => {
        const env = await household(request, page);
        await open(page, env.ana, `/gastos-grupo/${env.expense.id}`);
        await expect(page.getByRole("heading", { name: "Despensa", level: 1 })).toBeVisible();
        await page.getByRole("link", { name: "Editar", exact: true }).click();
        await expect(page).toHaveURL(`/gastos-grupo/${env.expense.id}(modal:gasto-grupo/${env.expense.id}/editar)`);
        await expect(page.getByRole("dialog", { name: "Editar gasto compartido" })).toBeVisible();
        await expect(page.getByLabel("Descripción", { exact: true })).toHaveValue("Despensa");
        await expect(page.getByLabel("Quién pagó")).toHaveCount(0);
        await expect(page.getByTestId("fixed-payer")).toHaveText(anonymous(env.luis.id));
        await page.getByLabel("Descripción", { exact: true }).fill("Despensa de diciembre");
        await page.getByLabel("Monto total").fill("3000.00");
        await expect(page.getByRole("dialog").getByTestId("share")).toHaveText(["$1,000.00", "$1,000.00", "$1,000.00"]);
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Gasto actualizado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/gastos-grupo/${env.expense.id}`);
        await expect(page.getByRole("heading", { name: "Despensa de diciembre", level: 1 })).toBeVisible();
        await expect(page.getByTestId("my-share")).toHaveText("$1,000.00");
        const { data } = await env.ana_api.list(env.group.id);
        expect(data[0]?.paidBy).toBe(env.luis.id);
        expect(data[0]?.amountInCents).toBe(300_000);
    });

    test("la guarda de salida avisa con cambios sin guardar y una división desajustada no envía", async ({
        page,
        request,
    }) => {
        const env = await household(request, page);
        await open(page, env.ana, `/gastos-grupo/${env.expense.id}/editar`);
        await page.getByLabel("Monto total").fill("3000.00");
        await page.getByRole("radio", { name: "Personalizada", exact: true }).click();
        const patches: string[] = [];
        page.on("request", (req) => {
            if (req.method() === "PATCH") {
                patches.push(req.url());
            }
        });
        await page
            .getByLabel(/^Monto de /)
            .first()
            .fill("1");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByTestId("split-error")).toContainText("La división debe sumar $3,000.00");
        expect(patches).toHaveLength(0);
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("alertdialog", { name: "¿Descartar el gasto?" })).toBeVisible();
    });

    test("eliminar pide confirmación y borra el gasto: la lista y la API lo reflejan", async ({ page, request }) => {
        const env = await household(request, page);
        await open(page, env.luis, `/gastos-grupo/${env.expense.id}`);
        await page.getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(dialog(page)).toContainText("«Despensa» por $1,860.00");
        await dialog(page).getByRole("button", { name: "Conservar" }).click();
        await expect(page).toHaveURL(`/gastos-grupo/${env.expense.id}`);
        await page.getByRole("button", { name: "Eliminar", exact: true }).click();
        await dialog(page).getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(toast(page, "Gasto eliminado.")).toBeVisible();
        await expect(page).toHaveURL("/gastos-grupo");
        await expect(rowOf(page, "Despensa")).toHaveCount(0);
        expect(await (await expensesApi(request, env.luis)).status(env.expense.id)).toBe(404);
    });

    test("con deudas del hogar el backend rechaza eliminar y editar a la baja: se explica sin perder el contexto", async ({
        page,
        request,
    }) => {
        const env = await household(request, page);
        await addDebt(request, env);
        await open(page, env.luis, `/gastos-grupo/${env.expense.id}`);
        await page.getByRole("button", { name: "Eliminar", exact: true }).click();
        await dialog(page).getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(page.getByTestId("action-error")).toContainText(
            "No se puede eliminar este gasto porque tiene deudas del hogar pendientes.",
        );
        await expect(page).toHaveURL(`/gastos-grupo/${env.expense.id}`);
        expect(await (await expensesApi(request, env.luis)).status(env.expense.id)).toBe(200);

        await page.getByRole("link", { name: "Editar", exact: true }).click();
        await page.getByLabel("Monto total").fill("100.00");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByRole("alert")).toContainText(
            "No se puede guardar este cambio porque deja deudas del hogar sin respaldo.",
        );
        await expect(page.getByLabel("Monto total")).toHaveValue("100.00");
    });

    test("quien no pagó ni administra no ve las acciones y la URL de edición abre el aviso de que no puede editar sobre el detalle", async ({
        page,
        request,
    }) => {
        const env = await household(request, page);
        await open(page, env.rea, `/gastos-grupo/${env.expense.id}`);
        await expect(page.getByRole("heading", { name: "Despensa", level: 1 })).toBeVisible();
        await expect(page.getByRole("link", { name: "Editar", exact: true })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Eliminar", exact: true })).toHaveCount(0);
        await page.goto(`/gastos-grupo/${env.expense.id}/editar`);
        const blocked = page.getByRole("dialog", { name: "Editar gasto compartido" });
        await expect(blocked).toContainText("No puedes editar este gasto");
        await expect(blocked).toContainText("No puedes editar este gasto con tu rol en el hogar.");
        await expect(blocked.getByLabel("Descripción", { exact: true })).toHaveCount(0);
        await blocked.getByRole("button", { name: "Cerrar" }).first().click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/gastos-grupo/${env.expense.id}`);
    });

    test("un id ajeno o mal formado en la URL de edición muestra «No encontramos este gasto»", async ({
        page,
        request,
    }) => {
        const env = await household(request, page);
        await open(page, env.ana, "/gastos-grupo/no-es-un-id/editar");
        await expect(page.getByRole("dialog").getByText("No encontramos este gasto")).toBeVisible();
        await page.goto(`/gastos-grupo/${randomUUID()}/editar`);
        await expect(page.getByRole("dialog").getByText("No encontramos este gasto")).toBeVisible();
    });
});

const UUID_KEY = /^[A-Za-z0-9_-]{36}$/;
const ENGLISH_MESSAGE = /\b(The|Every|Changing|does not|not a member)\b/;

async function contractHome(request: Request) {
    const ana = await register(request, "Ana Gómez");
    const luis = await register(request, "Luis Pérez");
    const rea = await register(request, "Rea Díaz");
    const outsider = await register(request, "Fuera Soto");
    const api = await groupsApi(request, ana);
    const group = await api.create("Familia Gómez");
    await api.addMember(group.id, luis.id, "MEMBER");
    await api.addMember(group.id, rea.id, "MEMBER");
    const categories = await categoryIds(request, ana);
    const ana_api = await expensesApi(request, ana);
    const body = (patch: object = {}) => ({
        groupId: group.id,
        categoryId: categories["Alimentos"] ?? "",
        description: "Despensa",
        amountInCents: 9000,
        splitType: "equal",
        participants: [{ userId: ana.id }, { userId: luis.id }],
        ...patch,
    });
    return { ana, luis, rea, outsider, api, group, categories, ana_api, body };
}

const detail = (response: RawExpenseResponse) => response.body.error?.details?.[0];

test.describe("gastos del grupo: contrato de repartir con clave de idempotencia", () => {
    test("la alta responde 201; la misma clave y cuerpo, 200 con Idempotent-Replayed y el mismo gasto, sin duplicar", async ({
        request,
    }) => {
        const { group, ana_api, body } = await contractHome(request);
        const key = randomUUID();
        const first = await ana_api.splitRaw(body(), key);
        expect(first.status).toBe(201);
        expect(first.headers["idempotent-replayed"]).toBeUndefined();
        const replay = await ana_api.splitRaw(body(), key);
        expect(replay.status).toBe(200);
        expect(replay.headers["idempotent-replayed"]).toBe("true");
        expect(replay.body.id).toBe(first.body.id);
        expect(replay.body.folio).toBe(first.body.folio);
        expect((await ana_api.list(group.id)).total).toBe(1);
    });

    test("la misma clave con otro cuerpo, o con el gasto ya eliminado, responde 409 sin detalles", async ({
        request,
    }) => {
        const { ana_api, body } = await contractHome(request);
        const key = randomUUID();
        const first = await ana_api.splitRaw(body(), key);
        const other = await ana_api.splitRaw(body({ amountInCents: 9100 }), key);
        expect(other.status).toBe(409);
        expect(other.body.error?.code).toBe("conflict");
        expect(other.body.error?.details).toBeUndefined();
        expect(await ana_api.remove(first.body.id ?? "")).toBe(204);
        const deleted = await ana_api.splitRaw(body(), key);
        expect(deleted.status).toBe(409);
        expect(deleted.body.error?.details).toBeUndefined();
    });

    for (const [length, status] of [
        [7, 400],
        [8, 201],
        [64, 201],
        [65, 400],
    ] as const) {
        test(`una clave de ${String(length)} caracteres responde ${String(status)}`, async ({ request }) => {
            const { ana_api, body } = await contractHome(request);
            const response = await ana_api.splitRaw(body(), "k".repeat(length));
            expect(response.status).toBe(status);
            if (status === 400) {
                expect(detail(response)).toEqual({ field: "Idempotency-Key", message: "The value is invalid." });
            }
        });
    }

    test("un carácter fuera de [A-Za-z0-9_-] responde 400 con el detalle de la cabecera", async ({ request }) => {
        const { ana_api, body } = await contractHome(request);
        const response = await ana_api.splitRaw(body(), "clave con espacios");
        expect(response.status).toBe(400);
        expect(detail(response)?.field).toBe("Idempotency-Key");
    });

    test("POST /gastos no admite la clave: la ignora aunque venga mal formada", async ({ request }) => {
        const { ana, luis, group, categories, ana_api } = await contractHome(request);
        const response = await ana_api.createRaw(
            {
                groupId: group.id,
                categoryId: categories["Alimentos"] ?? "",
                description: "Directo",
                amountInCents: 1000,
                split: [
                    { userId: ana.id, amountInCents: 400 },
                    { userId: luis.id, amountInCents: 600 },
                ],
            },
            "mal formada!",
        );
        expect(response.status).toBe(201);
    });

    test("un 422 no consume la clave: el mismo valor sirve después con un cuerpo válido", async ({ request }) => {
        const { ana_api, body } = await contractHome(request);
        const key = randomUUID();
        const rejected = await ana_api.splitRaw(body({ categoryId: randomUUID() }), key);
        expect(rejected.status).toBe(422);
        const accepted = await ana_api.splitRaw(body(), key);
        expect(accepted.status).toBe(201);
    });

    test("los gastos traen categoryName y la lista totalInCents de todo lo filtrado", async ({ request }) => {
        const { ana, luis, group, categories, ana_api } = await contractHome(request);
        const previous = previousMonthDay();
        const seed = (description: string, category: string, amountInCents: number, date?: string) =>
            ana_api.create({
                groupId: group.id,
                categoryId: categories[category] ?? "",
                description,
                amountInCents,
                participants: [ana.id, luis.id],
                ...(date === undefined ? {} : { date }),
            });
        const renta = await seed("Renta vieja", "Renta", 500_000, noonMexico(previous.civil));
        await seed("Renta actual", "Renta", 600_000);
        await seed("Despensa", "Alimentos", 123_456);
        expect(renta.categoryName).toBe("Renta");
        const all = await ana_api.list(group.id, { limit: "1" });
        expect(all.data).toHaveLength(1);
        expect(all.total).toBe(3);
        expect(all.totalInCents).toBe(1_223_456);
        const month = await ana_api.list(group.id, { mes: mexicoToday().slice(0, 7), limit: "1" });
        expect(month.totalInCents).toBe(723_456);
        const byCategory = await ana_api.list(group.id, { categoria: categories["Renta"] ?? "", limit: "1" });
        expect(byCategory.totalInCents).toBe(1_100_000);
        const both = await ana_api.list(group.id, {
            mes: mexicoToday().slice(0, 7),
            categoria: categories["Renta"] ?? "",
        });
        expect(both.totalInCents).toBe(600_000);
        expect(both.data.every((item) => item.categoryName === "Renta")).toBe(true);
    });
});

test.describe("gastos del grupo: cada reason del 422 por la API", () => {
    const expectRejection = (response: RawExpenseResponse, reason: string, field: string) => {
        expect(response.status).toBe(422);
        expect(response.body.error?.details).toHaveLength(1);
        expect(detail(response)).toMatchObject({ field, reason });
        expect(detail(response)?.message).toMatch(ENGLISH_MESSAGE);
    };

    test("split_mismatch lleva participants en repartir y split en el alta directa y en la edición", async ({
        request,
    }) => {
        const { ana, luis, group, categories, ana_api, body } = await contractHome(request);
        expectRejection(
            await ana_api.splitRaw(
                body({
                    splitType: "exact",
                    participants: [
                        { userId: ana.id, amountInCents: 100 },
                        { userId: luis.id, amountInCents: 100 },
                    ],
                }),
            ),
            "split_mismatch",
            "participants",
        );
        const direct = {
            groupId: group.id,
            categoryId: categories["Alimentos"] ?? "",
            description: "Directo",
            amountInCents: 9000,
            split: [{ userId: ana.id, amountInCents: 100 }],
        };
        expectRejection(await ana_api.createRaw(direct), "split_mismatch", "split");
        const created = await ana_api.splitRaw(body());
        expectRejection(
            await ana_api.updateRaw(created.body.id ?? "", {
                amountInCents: 9500,
                split: [{ userId: ana.id, amountInCents: 100 }],
            }),
            "split_mismatch",
            "split",
        );
    });

    test("unknown_category lleva categoryId en repartir y en la edición", async ({ request }) => {
        const { ana_api, body } = await contractHome(request);
        expectRejection(await ana_api.splitRaw(body({ categoryId: randomUUID() })), "unknown_category", "categoryId");
        const created = await ana_api.splitRaw(body());
        expectRejection(
            await ana_api.updateRaw(created.body.id ?? "", { categoryId: randomUUID() }),
            "unknown_category",
            "categoryId",
        );
    });

    test("not_a_member lleva paidBy, participants.<i>.userId y split.<i>.userId con el índice de la lista enviada", async ({
        request,
    }) => {
        const { ana, luis, outsider, ana_api, body } = await contractHome(request);
        expectRejection(await ana_api.splitRaw(body({ paidBy: outsider.id })), "not_a_member", "paidBy");
        expectRejection(
            await ana_api.splitRaw(body({ participants: [{ userId: ana.id }, { userId: outsider.id }] })),
            "not_a_member",
            "participants.1.userId",
        );
        expectRejection(
            await ana_api.splitRaw(body({ participants: [{ userId: outsider.id }, { userId: luis.id }] })),
            "not_a_member",
            "participants.0.userId",
        );
        const created = await ana_api.splitRaw(body());
        expectRejection(
            await ana_api.updateRaw(created.body.id ?? "", {
                amountInCents: 9000,
                split: [
                    { userId: ana.id, amountInCents: 4500 },
                    { userId: outsider.id, amountInCents: 4500 },
                ],
            }),
            "not_a_member",
            "split.1.userId",
        );
    });

    test("group_deleted: 422 con groupId para un miembro y 403 sin detalles para quien no pertenece", async ({
        request,
    }) => {
        const { luis, outsider, api, group, body } = await contractHome(request);
        const removed = await request.delete(`/api/v1/grupohogares/${group.id}`, {
            headers: { Authorization: `Bearer ${api.token}` },
        });
        expect(removed.status()).toBe(204);
        const member = await (await expensesApi(request, luis)).splitRaw(body({ participants: [{ userId: luis.id }] }));
        expectRejection(member, "group_deleted", "groupId");
        const stranger = await (
            await expensesApi(request, outsider)
        ).splitRaw(body({ participants: [{ userId: outsider.id }] }));
        expect(stranger.status).toBe(403);
        expect(stranger.body.error?.details).toBeUndefined();
    });

    test("unknown_shopping_list y split_required llegan en la edición", async ({ request }) => {
        const { ana_api, body } = await contractHome(request);
        const created = await ana_api.splitRaw(body());
        expectRejection(
            await ana_api.updateRaw(created.body.id ?? "", { shoppingListId: randomUUID() }),
            "unknown_shopping_list",
            "shoppingListId",
        );
        expectRejection(
            await ana_api.updateRaw(created.body.id ?? "", { amountInCents: 9500 }),
            "split_required",
            "split",
        );
    });

    test("share_below_minimum con partes iguales: 2 centavos entre 2 se acepta; 1 entre 2 y 2 entre 3 no; 3 entre 3 se acepta", async ({
        request,
    }) => {
        const { ana, luis, rea, ana_api, body } = await contractHome(request);
        const two = [{ userId: ana.id }, { userId: luis.id }];
        const three = [...two, { userId: rea.id }];
        expect((await ana_api.splitRaw(body({ amountInCents: 2, participants: two }))).status).toBe(201);
        expectRejection(
            await ana_api.splitRaw(body({ amountInCents: 1, participants: two })),
            "share_below_minimum",
            "participants",
        );
        expectRejection(
            await ana_api.splitRaw(body({ amountInCents: 2, participants: three })),
            "share_below_minimum",
            "participants",
        );
        expect((await ana_api.splitRaw(body({ amountInCents: 3, participants: three }))).status).toBe(201);
    });

    test("la edición con una parte de 0 responde 400 y no 422", async ({ request }) => {
        const { ana, luis, ana_api, body } = await contractHome(request);
        const created = await ana_api.splitRaw(body());
        const response = await ana_api.updateRaw(created.body.id ?? "", {
            amountInCents: 9000,
            split: [
                { userId: ana.id, amountInCents: 9000 },
                { userId: luis.id, amountInCents: 0 },
            ],
        });
        expect(response.status).toBe(400);
        expect(detail(response)?.field).toBe("split.1.amountInCents");
    });
});

test.describe("gastos del grupo: contrato en la interfaz", () => {
    test("el total sale de totalInCents: 25 gastos en dos páginas dan la misma cifra y con categoría y mes coincide con la API", async ({
        page,
        request,
    }) => {
        const { ana, group, categories, ana_api } = await home(request, page);
        for (let i = 1; i <= 25; i++) {
            await ana_api.create({
                groupId: group.id,
                categoryId: categories[i <= 5 ? "Renta" : "Otros"] ?? "",
                description: `Gasto ${String(i)}`,
                amountInCents: i * 100,
                participants: [ana.id],
            });
        }
        const reportCalls: string[] = [];
        page.on("request", (req) => {
            if (req.url().includes("/reportes/distribucion-gastos")) {
                reportCalls.push(req.url());
            }
        });
        await open(page, ana, "/gastos-grupo");
        await expect(rows(page)).toHaveCount(20);
        await expect(page.getByTestId("period-total")).toHaveText("$325.00");
        await page.getByRole("button", { name: /^Siguiente/ }).click();
        await expect(rows(page)).toHaveCount(5);
        await expect(page.getByTestId("period-total")).toHaveText("$325.00");
        await page.getByLabel("Categoría", { exact: true }).selectOption({ label: "Renta" });
        const filtered = await ana_api.list(group.id, {
            mes: mexicoToday().slice(0, 7),
            categoria: categories["Renta"] ?? "",
        });
        expect(filtered.totalInCents).toBe(1500);
        await expect(page.getByTestId("period-total")).toHaveText("$15.00");
        expect(reportCalls).toHaveLength(0);
    });

    test("la categoría se ve en la lista y en el detalle aunque el catálogo no responda", async ({ page, request }) => {
        const { ana, group, categories, ana_api } = await home(request, page);
        const expense = await ana_api.create({
            groupId: group.id,
            categoryId: categories["Renta"] ?? "",
            description: "Despensa del mes",
            amountInCents: 50_000,
            participants: [ana.id],
        });
        await page.route("**/api/v1/categoriagastos**", (route) => route.abort());
        await open(page, ana, "/gastos-grupo");
        await expect(rowOf(page, "Despensa del mes")).toContainText("Renta");
        await page.goto(`/gastos-grupo/${expense.id}`);
        await expect(page.getByTestId("expense-category")).toHaveText("Renta");
    });

    test("una categoría «Unknown» del servidor no se muestra en la lista ni en el detalle", async ({
        page,
        request,
    }) => {
        const { ana, group, categories, ana_api } = await home(request, page);
        const expense = await ana_api.create({
            groupId: group.id,
            categoryId: categories["Renta"] ?? "",
            description: "Sin nombre de categoría",
            amountInCents: 50_000,
            participants: [ana.id],
        });
        await page.route(/\/api\/v1\/gastos(\/[0-9a-f-]{36})?(\?.*)?$/, async (route) => {
            const response = await route.fetch();
            const data = (await response.json()) as { data?: object[]; categoryName?: string };
            const patched =
                data.data === undefined
                    ? { ...data, categoryName: "Unknown" }
                    : { ...data, data: data.data.map((item) => ({ ...item, categoryName: "Unknown" })) };
            await route.fulfill({ response, json: patched });
        });
        await open(page, ana, "/gastos-grupo");
        await expect(rowOf(page, "Sin nombre de categoría")).toBeVisible();
        await expect(page.locator("body")).not.toContainText("Unknown");
        await page.goto(`/gastos-grupo/${expense.id}`);
        await expect(page.getByRole("heading", { name: "Sin nombre de categoría", level: 1 })).toBeVisible();
        await expect(page.getByTestId("expense-category")).toHaveText("");
        await expect(page.locator("body")).not.toContainText("Unknown");
    });

    test("$0.02 entre tres personas no envía y muestra la frase; $0.03 sí envía", async ({ page, request }) => {
        const { ana, group, ana_api } = await home(request, page);
        await open(page, ana, "/gastos-grupo/nuevo");
        const posts = countPosts(page);
        await fillForm(page, "Chicle", "0.02");
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByTestId("split-blocking")).toHaveText(/Cada persona debe recibir al menos \$0\.01\./);
        await expect(page.getByTestId("zero-note")).toHaveCount(0);
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(dialog.getByTestId("split-blocking")).toBeFocused();
        expect(posts).toHaveLength(0);
        await page.getByLabel("Monto total").fill("0.03");
        await expect(dialog.getByTestId("split-blocking")).toHaveCount(0);
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        expect(posts).toHaveLength(1);
        expect((await ana_api.list(group.id)).data[0]?.participations.map((part) => part.amountInCents)).toEqual([
            1, 1, 1,
        ]);
    });

    test("un 422 unknown_category simulado enlaza el select con su texto y lo enfoca", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await page.route("**/api/v1/gastos/repartir", (route) =>
            route.fulfill({
                status: 422,
                json: {
                    error: {
                        code: "unprocessable_entity",
                        message: "The request parameters could not be processed.",
                        details: [
                            {
                                field: "categoryId",
                                reason: "unknown_category",
                                message: "The category does not exist.",
                            },
                        ],
                    },
                },
            }),
        );
        await open(page, ana, "/gastos-grupo/nuevo");
        await fillForm(page, "Cena", "90.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        const dialog = page.getByRole("dialog");
        const select = dialog.getByLabel("Categoría", { exact: true });
        await expect(dialog.getByText("Esa categoría ya no existe. Elige otra.")).toBeVisible();
        await expect(select).toHaveAttribute("aria-invalid", "true");
        await expect(select).toBeFocused();
        await expect(dialog).not.toContainText("The category does not exist.");
    });

    test("tras perder la respuesta el reintento reutiliza la clave, el servidor devuelve el gasto y queda uno solo", async ({
        page,
        request,
    }) => {
        const { ana, group, ana_api } = await home(request, page);
        const keys: string[] = [];
        let attempts = 0;
        await page.route("**/api/v1/gastos/repartir", async (route) => {
            keys.push(route.request().headers()["idempotency-key"] ?? "");
            attempts += 1;
            if (attempts === 1) {
                await route.fetch();
                await route.abort("connectionreset");
                return;
            }
            await route.continue();
        });
        await open(page, ana, "/gastos-grupo/nuevo");
        await fillForm(page, "Gas", "50.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(
            page.getByText("No pudimos confirmar si el gasto se guardó. Puedes volver a enviarlo"),
        ).toBeVisible();
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        expect(keys).toHaveLength(2);
        expect(keys[0]).toMatch(UUID_KEY);
        expect(keys[1]).toBe(keys[0]);
        expect((await ana_api.list(group.id)).total).toBe(1);
    });

    test("un 409 simulado muestra el aviso y deja reenviar con otra clave", async ({ page, request }) => {
        const { ana } = await home(request, page);
        const keys: string[] = [];
        let attempts = 0;
        await page.route("**/api/v1/gastos/repartir", async (route) => {
            keys.push(route.request().headers()["idempotency-key"] ?? "");
            attempts += 1;
            if (attempts === 1) {
                await route.fulfill({
                    status: 409,
                    json: { error: { code: "conflict", message: "The request conflicts with the current state." } },
                });
                return;
            }
            await route.continue();
        });
        await open(page, ana, "/gastos-grupo/nuevo");
        await fillForm(page, "Gas", "50.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByText("Este envío ya se había guardado y el gasto cambió o se eliminó.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Guardar gasto del grupo" })).not.toHaveAttribute(
            "aria-disabled",
            "true",
        );
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        expect(keys[1]).not.toBe(keys[0]);
    });
});
