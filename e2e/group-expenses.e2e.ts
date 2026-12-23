import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, selectHousehold, signIn } from "./support/access";
import { contrast } from "./support/contrast";
import { categoryIds, expensesApi, mexicoToday, noonMexico, previousMonthDay } from "./support/expenses";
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
        await expect(page.getByText("No se pudo registrar el gasto: revisa que la categoría exista")).toBeVisible();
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
        await expect(page.getByTestId("period-total")).toHaveText("3 gastos");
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
