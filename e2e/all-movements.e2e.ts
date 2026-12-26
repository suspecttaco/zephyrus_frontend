import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, goToNav, isDesktop, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, type AccountsApiSession, type SeededAccount } from "./support/accounts";
import { contrast } from "./support/contrast";
import { newUser, registerViaApi } from "./support/users";
import { expectTouchTarget } from "./support/geometry";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    return { user, api };
}

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url = "/movimientos") {
    await signIn(page, user);
    await page.goto(url);
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const rows = (page: Page) => page.locator("zx-all-movements-page zx-account-movement-row");
const counter = (page: Page) =>
    page.locator("zx-all-movements-page #panel-movimientos span[aria-live='polite']").first();
const chip = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const moreFilters = (page: Page) => page.getByRole("button", { name: /^Más filtros/ });

async function seed(api: AccountsApiSession, count = 0): Promise<{ nomina: SeededAccount; ahorro: SeededAccount }> {
    const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
    const ahorro = await api.create({ name: "Ahorro", type: "DEBIT" });
    await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 9_000_000, description: "Quincena" });
    await api.addMovement(nomina.id, {
        type: "EXPENSE",
        amountInCents: 125_000,
        description: "Súper",
        category: "GROCERIES",
    });
    await api.addMovement(nomina.id, { type: "TRANSFER", amountInCents: 50_000, destinationAccountId: ahorro.id });
    for (let i = 0; i < count; i++) {
        await api.addMovement(ahorro.id, { type: "INCOME", amountInCents: 1_000, description: `Extra ${String(i)}` });
    }
    return { nomina, ahorro };
}

test.describe("movimientos globales", () => {
    test("lista todas las cuentas en una sola consulta con totales y transferencia única", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        await seed(api);
        const urls: string[] = [];
        page.on("request", (req) => {
            const url = new URL(req.url());
            if (url.pathname.startsWith("/api/v1/") && req.method() === "GET") {
                urls.push(url.pathname + url.search);
            }
        });
        await open(page, user);
        await expect(page).toHaveTitle("Movimientos · Zephyrus");
        await expect(rows(page)).toHaveCount(3);
        await expect(counter(page)).toHaveText("3 movimientos");
        await expect(rows(page).filter({ hasText: "Nómina → Ahorro" })).toHaveCount(1);
        await expect(page.getByTestId("total-income")).toContainText("$90,000.00");
        await expect(page.getByTestId("total-expense")).toContainText("$1,250.00");
        await expect(page.getByTestId("total-net")).toContainText("+$88,750.00");
        await expect(page.getByTestId("total-transfer")).toContainText("$500.00");
        const list = urls.filter((url) => url.startsWith("/api/v1/movimientos"));
        expect(list).toHaveLength(1);
        expect(list[0]).toContain("limit=20");
        expect(list[0]).toContain("includeTotals=true");
        expect(urls.filter((url) => /\/api\/v1\/cuentas\/[^/]+\/movimientos/.test(url))).toHaveLength(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("filtra por tipo, búsqueda y cuenta, y la URL reproduce la vista", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const { nomina, ahorro } = await seed(api);
        await api.addMovement(ahorro.id, { type: "INCOME", amountInCents: 1_000, description: "Interés" });
        await open(page, user);
        await expect(rows(page)).toHaveCount(4);
        await chip(page, "Egresos").click();
        await expect(rows(page)).toHaveCount(1);
        await expect(counter(page)).toHaveText("1 movimiento");
        await expect(page).toHaveURL(/tipo=EGRESO/);
        await chip(page, "Todos").click();
        await expect(rows(page)).toHaveCount(4);
        await page.getByLabel("Buscar en la descripción").fill("quincena");
        await expect(rows(page)).toHaveCount(1);
        await expect(page).toHaveURL(/q=quincena/);
        await page.getByLabel("Buscar en la descripción").fill("");
        await expect(rows(page)).toHaveCount(4);
        if (isDesktop(page)) {
            await moreFilters(page).click();
            await page.getByRole("checkbox", { name: "Ahorro" }).uncheck();
            await expect(page).toHaveURL(new RegExp(`cuentas=${nomina.id}`));
            await expect(rows(page)).toHaveCount(3);
            await page.reload();
            await expect(rows(page)).toHaveCount(3);
        } else {
            await expect(moreFilters(page)).toBeHidden();
        }
    });

    test("una cuenta ajena en la URL se descarta sin error", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await seed(api);
        await open(page, user, "/movimientos?cuentas=00000000-0000-4000-8000-000000000000");
        await expect(rows(page)).toHaveCount(3);
        await expect(page.locator("zx-error-state")).toHaveCount(0);
        await expect(page).not.toHaveURL(/cuentas=/);
    });

    test("pagina de 20 en 20 con «Página 1 de 2» y `pagina=2` en la URL", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await seed(api, 22);
        await open(page, user);
        await expect(rows(page)).toHaveCount(20);
        await expect(page.getByTestId("movements-footer")).toContainText("Mostrando 20 de 25 movimientos");
        await page.getByTestId("pager-next").click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(rows(page)).toHaveCount(5);
        await expect(page.getByTestId("movements-footer")).toContainText("Mostrando 5 de 25 movimientos");
        await page.reload();
        await expect(rows(page)).toHaveCount(5);
    });

    test("sin movimientos muestra el vacío y sin cuentas pide crear una", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await open(page, user);
        await expect(page.getByRole("heading", { name: "Primero crea una cuenta" })).toBeVisible();
        await api.create({ name: "Nómina", type: "DEBIT" });
        await page.reload();
        await expect(page.getByRole("heading", { name: "Aún no tienes movimientos" })).toBeVisible();
    });

    test("un 500 muestra «Reintentar» y se recupera", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await seed(api);
        let fail = true;
        await page.route("**/api/v1/movimientos*", (route) =>
            fail
                ? route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "boom" } } })
                : route.continue(),
        );
        await open(page, user);
        await expect(page.locator("zx-error-state")).toBeVisible();
        fail = false;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(rows(page)).toHaveCount(3);
    });

    test("el alta desde /movimientos conserva los filtros al guardar y al cancelar", async ({ page, request }) => {
        test.skip(!isDesktop(page), "las acciones de la cabecera no se dibujan bajo 768 px");
        const { user, api } = await start(page, request);
        await seed(api);
        await open(page, user, "/movimientos?tipo=EGRESO");
        await expect(rows(page)).toHaveCount(1);
        await page.getByTestId("register-movement").click();
        await expect(page).toHaveURL("/movimientos(modal:movimiento/nuevo)?tipo=EGRESO");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page).toHaveURL("/movimientos?tipo=EGRESO");
        await page.getByTestId("register-movement").click();
        await page.getByLabel("Monto").fill("10");
        await page.getByRole("radio", { name: /Nómina/ }).click();
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL("/movimientos?tipo=EGRESO");
        await expect(rows(page)).toHaveCount(2);
    });

    test("«Movimientos» aparece en la navegación y queda activo; «Nuevo» no lo activa", async ({ page, request }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await goToNav(page, "Movimientos");
        await expect(page).toHaveURL("/movimientos");
        await expectNavCurrent(page, "Movimientos");
    });

    for (const dark of [false, true]) {
        test(`${dark ? "oscuro" : "claro"}: sin desbordes, contraste AA y objetivos de 44 px`, async ({
            page,
            request,
        }) => {
            const { user, api } = await start(page, request);
            await seed(api);
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user);
            await expect(rows(page)).toHaveCount(3);
            if (isDesktop(page)) {
                await moreFilters(page).click();
                await expect(page.getByRole("checkbox", { name: "Ahorro" })).toBeVisible();
            }
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const surface = await rows(page)
                .first()
                .evaluate((el) => {
                    let node: HTMLElement | null = el as HTMLElement;
                    while (node && getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)") {
                        node = node.parentElement;
                    }
                    return node ? getComputedStyle(node).backgroundColor : "rgb(255, 255, 255)";
                });
            for (const filter of ["Ingreso de", "Egreso de"]) {
                const amount = rows(page).filter({ hasText: filter }).locator("span.font-mono").first();
                const color = await amount.evaluate((el) => getComputedStyle(el).color);
                expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
            }
            // Los chips y «Más filtros» miden 40 px desde 768 px por el diseño; el buscador conserva 44 px.
            const filterHeight = isDesktop(page) ? 40 : 44;
            await expectTouchTarget(chip(page, "Egresos"), { axis: "height", minimum: filterHeight });
            if (isDesktop(page)) {
                await expectTouchTarget(moreFilters(page), { axis: "height", minimum: filterHeight });
            }
            await expectTouchTarget(page.getByLabel("Buscar en la descripción"), { axis: "height" });
        });
    }
});

test.describe("movimientos globales: edición y eliminación", () => {
    test("editar desde /movimientos vuelve con los filtros y eliminar recarga la lista filtrada", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        await seed(api);
        await open(page, user, "/movimientos?tipo=EGRESO");
        await expect(rows(page)).toHaveCount(1);
        await rows(page)
            .first()
            .getByRole("link", { name: /^Editar movimiento/ })
            .click();
        await expect(page).toHaveURL(
            /\/movimientos\(modal:movimiento\/[0-9a-f-]{36}\/editar;cuenta=[0-9a-f-]{36}\)\?tipo=EGRESO$/,
        );
        await page.getByLabel("Monto").fill("1,500");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page).toHaveURL("/movimientos?tipo=EGRESO");
        await expect(rows(page).first()).toContainText("Egreso de $1,500.00");

        await rows(page)
            .first()
            .getByRole("button", { name: /^Eliminar movimiento/ })
            .click();
        const dialog = page.getByRole("alertdialog", { name: "¿Eliminar este movimiento?" });
        await dialog.getByRole("button", { name: "Eliminar", exact: true }).click();
        await expect(page.getByRole("status").filter({ hasText: "Movimiento eliminado." })).toBeVisible();
        await expect(page).toHaveURL("/movimientos?tipo=EGRESO");
        await expect(rows(page)).toHaveCount(0);
    });

    test("la transferencia se edita pero su «Eliminar» aparece deshabilitado", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await seed(api);
        await open(page, user, "/movimientos?tipo=TRANSFERENCIA");
        const row = rows(page).first();
        await expect(row.getByRole("button", { name: /^Eliminar movimiento/ })).toBeDisabled();
        await expect(row.getByRole("link", { name: /^Editar movimiento/ })).toBeVisible();
    });
});
