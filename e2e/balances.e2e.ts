import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, selectHousehold, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import {
    anonymous,
    balancesViaApi,
    money,
    register,
    seedBalancesScenario,
    seedTriangle,
    settleViaApi,
} from "./support/balances";
import { contrast } from "./support/contrast";
import { controlMin, expectTouchTarget } from "./support/geometry";
import type { TestUser } from "./support/users";

const cards = (page: Page) => page.getByRole("list", { name: "Balance neto de cada miembro" }).getByRole("listitem");
const planRows = (page: Page) => page.getByRole("list", { name: "Pagos del plan mínimo" }).getByRole("listitem");
const lines = (page: Page) => page.getByRole("list", { name: "Movimientos de tu parte" }).getByRole("listitem");
const refresh = (page: Page) => page.getByRole("button", { name: "Actualizar" });
const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function useTheme(page: Page, dark: boolean) {
    await page.addInitScript(
        (theme) => {
            localStorage.setItem("zx.theme", theme);
        },
        dark ? "dark" : "light",
    );
}

test.describe("balances y plan", () => {
    test("tarjetas con signo, suma cero, plan con marcas y resumen del hogar", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/balances");
        await expect(page.getByRole("heading", { name: "Balances y plan", level: 1 })).toBeVisible();
        await expect(page).toHaveTitle("Balances y plan · Zephyrus");
        await expect(page.getByTestId("help")).toContainText("Familia Gómez");
        await expect(cards(page)).toHaveCount(4);
        await expect(cards(page).nth(0)).toContainText("Ana Gómez (tú)");
        await expect(cards(page).nth(0)).toContainText("A favor");
        await expect(cards(page).nth(0)).toContainText(money(8000).replace("$", "+$"));
        await expect(cards(page).nth(0)).toContainText("Pagó $120.00");
        await expect(cards(page).nth(1)).toContainText(anonymous(s.rea.id));
        await expect(cards(page).nth(1)).toContainText("Al corriente");
        await expect(cards(page).nth(2)).toContainText(anonymous(s.luis.id));
        await expect(cards(page).nth(2)).toContainText("Debe");
        await expect(cards(page).nth(2)).toContainText("-$25.00");
        await expect(cards(page).nth(2)).toContainText("Pagó $30.00");
        await expect(cards(page).nth(3)).toContainText(anonymous(s.mariana.id));
        await expect(cards(page).nth(3)).toContainText("-$55.00");
        await expect(page.getByTestId("sum-line")).toHaveText("La suma de los saldos es $0.00");

        await expect(page.getByTestId("plan-headline")).toHaveText("2 transferencias saldan el grupo");
        await expect(planRows(page)).toHaveCount(2);
        await expect(planRows(page).nth(0)).toContainText(`${anonymous(s.mariana.id)} → Tú`);
        await expect(planRows(page).nth(0)).toContainText("$55.00");
        await expect(planRows(page).nth(0)).toContainText("Saldo directo parcial: $40.00");
        await expect(planRows(page).nth(1)).toContainText(`${anonymous(s.luis.id)} → Tú`);
        await expect(planRows(page).nth(1)).toContainText("$25.00");
        await expect(planRows(page).nth(1)).toContainText("Se puede saldar directamente");
        await expect(page.getByTestId("plan-note")).toContainText("No crea liquidaciones ni mueve dinero.");
        await expect(page.getByRole("button", { name: /Saldar|Notificar/ })).toHaveCount(0);
        await expect(page.getByTestId("plan-settle-link")).toHaveAttribute("href", "/liquidaciones");
        await expect(page.getByTestId("plan-settle-link")).toContainText("Saldar o ver liquidaciones");

        await expect(page.getByTestId("summary-total")).toHaveText("$150.00");
        await expect(page.getByTestId("summary-count")).toHaveText("2 gastos");
        const categories = page.getByTestId("category-row");
        await expect(categories).toHaveCount(2);
        await expect(categories.nth(0)).toContainText("Renta");
        await expect(categories.nth(0)).toContainText("80%");
        await expect(categories.nth(1)).toContainText("Entretenimiento");
        await expect(categories.nth(1)).toContainText("20%");
        const payers = page.getByTestId("payer-row");
        await expect(payers).toHaveCount(2);
        await expect(payers.nth(0)).toContainText("Tú");
        await expect(payers.nth(0)).toContainText("$120.00");
        await expect(payers.nth(1)).toContainText(anonymous(s.luis.id));
        await expect(payers.nth(1)).toContainText("$30.00");
        await expect(page.getByTestId("summary-pending")).toContainText(/pago(s)? pendiente(s)?|Sin pagos pendientes/);

        await expectNavCurrent(page, "Balances");
    });

    test("un hogar sin gastos muestra el estado vacío y todos al corriente", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await open(page, s.ana, "/balances");
        await expect(cards(page)).toHaveCount(4);
        for (const index of [0, 1, 2, 3]) {
            await expect(cards(page).nth(index)).toContainText("Al corriente");
        }
        await expect(page.getByTestId("plan-empty")).toHaveText("Todos están al corriente");
        await expect(page.getByText("Aún no hay gastos en este hogar")).toBeVisible();
        const link = page.getByRole("link", { name: "Ir a Gastos del grupo" });
        await expect(link).toHaveAttribute("href", "/gastos-grupo");
        await expect(page.getByText("Agregar gasto")).toHaveCount(0);
        await link.click();
        await expect(page).toHaveURL("/gastos-grupo");
    });

    test("el triángulo muestra el plan sin saldo directo y el servidor rechaza saldar esa pareja", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedTriangle(s);
        await open(page, s.ana, "/balances");
        await expect(planRows(page)).toHaveCount(1);
        await expect(planRows(page).nth(0)).toContainText(`${anonymous(s.mariana.id)} → Tú`);
        await expect(planRows(page).nth(0)).toContainText("$9.99");
        await expect(planRows(page).nth(0)).toContainText("Sin saldo directo: se salda en pasos");
        const rejected = await settleViaApi(request, s.mariana, {
            groupId: s.group.id,
            fromUserId: s.mariana.id,
            toUserId: s.ana.id,
            amountInCents: 999,
        });
        expect(rejected.status).toBe(409);
    });

    test("tras un gasto registrado en la interfaz las cifras ya lo reflejan sin actualizar a mano", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await open(page, s.ana, "/gastos-grupo/nuevo");
        await page.getByLabel("Descripción", { exact: true }).fill("Despensa");
        await page.getByLabel("Monto total").fill("90.00");
        await page.getByRole("dialog").getByLabel("Categoría", { exact: true }).selectOption({ label: "Alimentos" });
        await page.getByRole("checkbox", { name: anonymous(s.rea.id) }).uncheck();
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/gastos-grupo");
        await page.goto("/balances");
        await expect(cards(page).nth(0)).toContainText("+$60.00");
        await expect(cards(page).filter({ hasText: anonymous(s.luis.id) })).toContainText("-$30.00");
        await expect(page.getByTestId("summary-total")).toHaveText("$90.00");
    });

    test("tras una liquidación por la API y «Actualizar» cambian los netos y aparece la línea de pago", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/balances");
        await expect(cards(page).nth(0)).toContainText("+$80.00");
        const paid = await settleViaApi(request, s.luis, {
            groupId: s.group.id,
            fromUserId: s.luis.id,
            toUserId: s.ana.id,
            amountInCents: 2500,
        });
        expect(paid.status).toBe(201);
        await refresh(page).click();
        await expect(cards(page).nth(0)).toContainText("+$55.00");
        await expect(cards(page).filter({ hasText: anonymous(s.luis.id) })).toContainText("$0.00");
        const nets = await balancesViaApi(request, s.ana, s.group.id);
        expect(nets.reduce((total, row) => total + row.netInCents, 0)).toBe(0);

        await tab(page, "Mi parte").click();
        await expect(page).toHaveURL("/balances/mi-parte");
        await expect(page.getByTestId("my-share-headline")).toHaveText("Te deben $55.00");
        const payment = lines(page).filter({ hasText: "Pago entre miembros" });
        await expect(payment).toContainText(`${anonymous(s.luis.id)} te pagó`);
        await expect(payment.getByTestId("line-amount")).toHaveClass(/text-on-surface/);
        await expect(payment.getByTestId("line-amount")).not.toContainText(/[+-]/);
    });

    test("quien no pertenece a ningún hogar ve el estado sin hogar y no pide balances", async ({ page, request }) => {
        const solo = await register(request, "Sofía Sola");
        await open(page, solo, "/balances");
        await expect(page.getByText("Todavía no tienes un hogar")).toBeVisible();
        await expect(page.getByRole("link", { name: "Ir a Grupo familiar" })).toHaveAttribute("href", "/grupo");
        await expect(page.getByRole("tab")).toHaveCount(0);
    });
});

test.describe("volver al grupo", () => {
    test("desde Balances y desde Mi parte el vínculo lleva al panel del hogar activo", async ({ page, request }) => {
        test.skip(test.info().project.name === "mobile", "En móvil el regreso es la flecha de la cabecera");
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/balances");
        await expect(page.getByTestId("back-to-group")).toHaveAttribute("href", `/grupo/${s.group.id}`);
        await expect(page.getByTestId("back-to-group")).toHaveText(/Volver al grupo/);
        await page.getByTestId("back-to-group").click();
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
        await page.goto("/balances/mi-parte");
        await expect(page.getByTestId("back-to-group")).toHaveAttribute("href", `/grupo/${s.group.id}`);
        await page.getByTestId("back-to-group").click();
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
    });

    test("en móvil la flecha de la cabecera regresa al panel del grupo", async ({ page, request }) => {
        test.skip(test.info().project.name !== "mobile", "La flecha de la cabecera solo existe en móvil");
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/balances");
        await expect(page.getByTestId("back-to-group")).toBeHidden();
        await page.getByRole("link", { name: "Volver a hogar" }).click();
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
    });
});

test.describe("mi parte", () => {
    test("la vista de Luis: lo que debe, sus contrapartes y sus pagos pendientes", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/balances");
        await tab(page, "Mi parte").click();
        await expect(page).toHaveTitle("Mi parte · Zephyrus");
        await expect(page.getByTestId("my-share-headline")).toHaveText("Debes $25.00");
        await expect(page.getByTestId("owed-to-me")).toHaveText("$15.00");
        await expect(page.getByTestId("i-owe")).toHaveText("$40.00");
        const people = page.getByTestId("person-link");
        await expect(people).toHaveCount(2);
        await expect(people.nth(0)).toContainText(`Le debes $40.00 a ${anonymous(s.ana.id)}`);
        await expect(people.nth(1)).toContainText(`${anonymous(s.mariana.id)} te debe $15.00`);
        await expect(page.getByTestId("pending-row")).toContainText(`Debes pagar $25.00 a ${anonymous(s.ana.id)}`);
        await expect(page.getByTestId("origin-link")).toHaveCount(1);
        await expect(page.getByTestId("origin-link")).toContainText("Gastos");
        await expect(page.getByRole("button", { name: /Saldar|Notificar/ })).toHaveCount(0);
    });

    test("el detalle de Mariana: dos líneas y el enlace al gasto", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.mariana, "/balances/mi-parte");
        await expect(lines(page)).toHaveCount(2);
        const rent = lines(page).filter({ hasText: "Renta" });
        await expect(rent).toContainText(`Le debes a ${anonymous(s.ana.id)}`);
        await expect(rent).toContainText("-$40.00");
        await expect(lines(page).filter({ hasText: "Cine" })).toContainText("-$15.00");
        await expect(lines(page).filter({ hasText: "Cine" })).toContainText(`Le debes a ${anonymous(s.luis.id)}`);
        await rent.getByRole("link").click();
        await expect(page).toHaveURL(/\/gastos-grupo\/[0-9a-f-]{36}$/);
        await expect(page.getByRole("heading", { name: "Renta", level: 1 })).toBeVisible();
    });

    test("filtros de origen, dirección y persona con la URL, y paginación con 25 líneas", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        for (let index = 1; index <= 25; index++) {
            await s.expenses.ana.create({
                groupId: s.group.id,
                categoryId: s.categories["Alimentos"] ?? "",
                description: `Gasto ${String(index).padStart(2, "0")}`,
                amountInCents: 1000,
                participants: [s.ana.id, s.luis.id],
            });
        }
        await open(page, s.luis, "/balances/mi-parte");
        await expect(lines(page)).toHaveCount(20);
        await expect(
            test.info().project.name === "mobile"
                ? page.getByText("Página 1 de 2")
                : page.getByRole("button", { name: "Página 2" }),
        ).toBeVisible();
        const next = page.getByRole("button", { name: "Siguiente" });
        await expectTouchTarget(next, { axis: "height", minimum: controlMin(test.info().project.name) });
        await next.click();
        await expect(page).toHaveURL(/pagina=2$/);
        await expect(lines(page)).toHaveCount(5);
        await expect(page.getByRole("heading", { name: "Detalle de tu parte" })).toBeFocused();

        await page.getByLabel("Origen", { exact: true }).selectOption({ label: "Gastos" });
        await expect(page).toHaveURL(/origen=EXPENSE$/);
        await expect(lines(page)).toHaveCount(20);
        await page.getByLabel("Origen", { exact: true }).selectOption({ label: "Pagos" });
        await expect(page.getByText("Ningún movimiento coincide con estos filtros")).toBeVisible();
        await page.getByRole("button", { name: "Limpiar filtros" }).first().click();
        await expect(page).toHaveURL("/balances/mi-parte");
        await expect(lines(page)).toHaveCount(20);

        await page.getByLabel("Dirección", { exact: true }).selectOption({ label: "Te deben" });
        await expect(page).toHaveURL(/direccion=owed_to_me$/);
        await expect(page.getByText("Ningún movimiento coincide con estos filtros")).toBeVisible();
        await page.getByLabel("Dirección", { exact: true }).selectOption({ label: "Debes" });
        await expect(lines(page)).toHaveCount(20);

        await page.getByLabel("Persona", { exact: true }).selectOption({ label: anonymous(s.ana.id) });
        await expect(page).toHaveURL(new RegExp(`persona=${s.ana.id}`));
        await expect(lines(page)).toHaveCount(20);
        await expect(page.getByRole("button", { name: "Limpiar filtros" })).toHaveCount(0);
        await page.getByLabel("Persona", { exact: true }).selectOption({ label: "Todas" });
        await page.getByLabel("Dirección", { exact: true }).selectOption({ label: "Todas" });
        await expect(page).toHaveURL("/balances/mi-parte");
    });

    test("una URL con filtros inválidos se normaliza y muestra todo", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.mariana, "/balances/mi-parte?origen=NADA&direccion=x&persona=abc&pagina=-4");
        await expect(lines(page)).toHaveCount(2);
        await expect(page.getByRole("button", { name: "Limpiar filtros" })).toHaveCount(0);
    });

    test("la lectora ve Balances y Mi parte sin acciones", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.rea, "/balances");
        await expect(cards(page)).toHaveCount(4);
        await expect(planRows(page)).toHaveCount(2);
        await expect(page.getByRole("link", { name: /Agregar gasto/ })).toHaveCount(0);
        const buttons = await page.getByRole("button").allTextContents();
        expect(buttons.filter((label) => /Saldar|Notificar|Pagar|Guardar/.test(label))).toEqual([]);
        await tab(page, "Mi parte").click();
        await expect(page.getByTestId("my-share-headline")).toHaveText("Estás al corriente");
        await expect(page.getByTestId("by-person-empty")).toBeVisible();
        await expect(page.getByTestId("pending-empty")).toBeVisible();
    });
});

test.describe("privacidad y hogar activo", () => {
    test("quien tiene una cuenta privada no ve rastro de ella en las peticiones ni en las respuestas", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        const accounts = await accountsApi(request, s.ana);
        const secret = await accounts.create({ name: "Cuenta secreta de Ana", type: "DEBIT" });
        await accounts.move(secret.id, "INCOME", 987_654);
        await signIn(page, s.ana);

        const urls: string[] = [];
        const bodies: string[] = [];
        page.on("request", (req) => {
            if (new URL(req.url()).pathname.startsWith("/api/")) {
                urls.push(new URL(req.url()).pathname);
            }
        });
        page.on("response", (response) => {
            if (new URL(response.url()).pathname.includes("/grupos/")) {
                void response.text().then((body) => bodies.push(body));
            }
        });
        await page.goto("/balances");
        await expect(cards(page)).toHaveCount(4);
        await tab(page, "Mi parte").click();
        await expect(page.getByTestId("my-share-headline")).toBeVisible();
        await expect(lines(page)).not.toHaveCount(0);

        const forbidden = urls.filter((url) => /\/(accounts|cuentas|movimientos|tablero|compras-plazos)/.test(url));
        expect(forbidden).toEqual([]);
        expect(bodies.length).toBeGreaterThan(0);
        for (const body of bodies) {
            expect(body).not.toContain("Cuenta secreta");
            expect(body).not.toContain("987654");
        }
        await expect(page.getByText("Cuenta secreta de Ana")).toHaveCount(0);
        await expect(page.getByText("9,876.54")).toHaveCount(0);
    });

    test("el cambio de hogar activo recarga las dos pestañas", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await s.groups.create("Zona norte");
        await open(page, s.ana, "/balances");
        await expect(page.getByTestId("help")).toContainText("Familia Gómez");
        await expect(cards(page)).toHaveCount(4);
        await selectHousehold(page, { label: "Zona norte" });
        await expect(page.getByTestId("help")).toContainText("Zona norte");
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page).nth(0)).toContainText("Al corriente");
        await tab(page, "Mi parte").click();
        await expect(page.getByTestId("my-share-headline")).toHaveText("Estás al corriente");
        await selectHousehold(page, { label: "Familia Gómez" });
        await expect(page.getByTestId("my-share-headline")).toHaveText("Te deben $80.00");
        await tab(page, "Balances y plan").click();
        await expect(cards(page)).toHaveCount(4);
    });

    test("desde el detalle del grupo, «Ver balances y plan» abre los balances de ese hogar", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page, { groupName: "Zeta familia" });
        await s.groups.create("Alfa casa");
        await open(page, s.ana, `/grupo/${s.group.id}`);
        await expect(page.getByTestId("group-header")).not.toContainText("Activo");
        await page.getByRole("link", { name: "Ver balances y plan" }).click();
        await expect(page).toHaveURL("/balances");
        await expect(page.getByRole("status").filter({ hasText: "Hogar activo: Zeta familia" })).toBeVisible();
        await expect(page.getByTestId("help")).toContainText("Zeta familia");
        await expect(cards(page)).toHaveCount(4);
    });
});

test.describe("aspecto y movimiento", () => {
    for (const dark of [false, true]) {
        test(`sin desbordes, con objetivos de 44 px, contraste y teclado en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const s = await seedBalancesScenario(request, page, { groupName: "H".repeat(60), withExpenses: false });
            await s.expenses.ana.create({
                groupId: s.group.id,
                categoryId: s.categories["Alimentos"] ?? "",
                description: "D".repeat(200),
                amountInCents: 123_456,
                participants: [s.ana.id, s.luis.id, s.mariana.id],
            });
            await useTheme(page, dark);
            await open(page, s.luis, "/balances");
            await expect(cards(page)).toHaveCount(4);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const minimum = controlMin(test.info().project.name);
            for (const control of [tab(page, "Balances y plan"), tab(page, "Mi parte"), refresh(page)]) {
                await expectTouchTarget(control, { axis: "height", minimum });
            }

            const amount = cards(page).nth(1).getByTestId("net-amount");
            const colors = await amount.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el.closest("zx-member-balance-card") ?? document.body).backgroundColor,
            }));
            expect(contrast(colors.color, colors.background)).toBeGreaterThanOrEqual(4.5);
            const badge = cards(page).nth(1).locator("zx-badge");
            const badgeColors = await badge.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(badgeColors.color, badgeColors.background)).toBeGreaterThanOrEqual(4.5);
            const planColors = await planRows(page)
                .nth(0)
                .getByTestId("plan-amount")
                .evaluate((el) => ({
                    color: getComputedStyle(el).color,
                    background: getComputedStyle(document.body).backgroundColor,
                }));
            expect(contrast(planColors.color, planColors.background)).toBeGreaterThanOrEqual(4.5);

            await tab(page, "Mi parte").click();
            await expect(lines(page)).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expectTouchTarget(page.getByLabel("Origen", { exact: true }), { axis: "height", minimum });
            await expectTouchTarget(page.getByLabel("Dirección", { exact: true }), { axis: "height", minimum });
            await expectTouchTarget(page.getByLabel("Persona", { exact: true }), { axis: "height", minimum });
            await expectTouchTarget(page.getByTestId("person-link").first(), { axis: "height", minimum });
            await expectTouchTarget(lines(page).first().getByRole("link"), { axis: "height", minimum });
            const lineAmount = lines(page).first().getByTestId("line-amount");
            const lineColors = await lineAmount.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(document.body).backgroundColor,
            }));
            expect(contrast(lineColors.color, lineColors.background)).toBeGreaterThanOrEqual(4.5);

            await tab(page, "Mi parte").focus();
            await page.keyboard.press("ArrowLeft");
            await expect(tab(page, "Balances y plan")).toBeFocused();
            await expect(page).toHaveURL("/balances/mi-parte");
            await page.keyboard.press("Enter");
            await expect(page).toHaveURL("/balances");
            await expect(tab(page, "Balances y plan")).toHaveAttribute("aria-selected", "true");
            await tab(page, "Balances y plan").focus();
            await page.keyboard.press("ArrowRight");
            await expect(tab(page, "Mi parte")).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(page).toHaveURL("/balances/mi-parte");
        });
    }

    for (const [label, size] of [
        ["móvil", { width: 360, height: 800 }],
        ["escritorio", { width: 1280, height: 800 }],
    ] as const) {
        for (const dark of [false, true]) {
            test(`Balances y Mi parte no desbordan con nombres de 200 caracteres en ${label}, tema ${dark ? "oscuro" : "claro"}`, async ({
                page,
                request,
            }) => {
                await page.setViewportSize(size);
                const s = await seedBalancesScenario(request, page, {
                    groupName: "H".repeat(120),
                    withExpenses: false,
                });
                await s.expenses.ana.create({
                    groupId: s.group.id,
                    categoryId: s.categories["Alimentos"] ?? "",
                    description: "D".repeat(200),
                    amountInCents: 123_456,
                    participants: [s.ana.id, s.luis.id, s.mariana.id],
                });
                await useTheme(page, dark);
                await open(page, s.luis, "/balances");
                await expect(cards(page)).toHaveCount(4);
                expect(await overflow(page)).toBeLessThanOrEqual(0);
                await tab(page, "Mi parte").click();
                await expect(lines(page)).toHaveCount(1);
                expect(await overflow(page)).toBeLessThanOrEqual(0);
            });
        }
    }

    test("con movimiento reducido no quedan elementos retenidos al actualizar y cambiar de pestaña", async ({
        page,
        request,
    }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/balances");
        await expect(cards(page)).toHaveCount(4);
        await refresh(page).click();
        await expect(cards(page)).toHaveCount(4);
        await tab(page, "Mi parte").click();
        await expect(page.getByTestId("my-share-headline")).toBeVisible();
        await page.getByTestId("person-link").first().click();
        await expect(page).toHaveURL(/persona=/);
        await page.getByLabel("Persona", { exact: true }).selectOption({ label: "Todas" });
        await expect(page).toHaveURL("/balances/mi-parte");
        await tab(page, "Balances y plan").click();
        await expect(planRows(page)).toHaveCount(2);
        await expect(page.locator(".zx-item-out, .zx-pane-out-backward, .zx-pane-out-forward")).toHaveCount(0);
    });
});
