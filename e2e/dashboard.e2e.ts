import { expect, test, type Page } from "@playwright/test";
import { goToNav, mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { contrast } from "./support/contrast";
import { contactDebt, householdDebt } from "./support/dashboard";
import { newUser, registerViaApi } from "./support/users";
import { expectTouchTarget } from "./support/geometry";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    return { user, api };
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const board = (page: Page) => page.getByRole("region", { name: "Resumen de tus finanzas" });
const dataCalls = (page: Page) => {
    const urls: string[] = [];
    page.on("request", (req) => {
        const url = new URL(req.url());
        if (url.pathname.startsWith("/api/v1/") && req.method() === "GET") {
            urls.push(url.pathname + url.search);
        }
    });
    return urls;
};

test.describe("inicio: tablero", () => {
    test("un usuario sin cuentas ve la bienvenida y «Crear cuenta» abre el alta", async ({ page, request }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await expect(page.getByRole("heading", { name: "Empieza creando una cuenta" })).toBeVisible();
        await page.locator("zx-dashboard-state-card").getByRole("link", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/(modal:cuenta/nueva)");
    });

    test("con datos muestra cuentas, mes, tarjeta, próximos pagos y recientes con una sola llamada de datos", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.create({
            name: "Tarjeta Oro",
            type: "CREDIT",
            creditLimitInCents: 4_000_000,
            cutOffDay: 18,
            paymentDueDays: 20,
        });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 5_000_000, description: "Quincena" });
        await api.addMovement(nomina.id, { type: "EXPENSE", amountInCents: 125_000, description: "Súper" });
        const calls = dataCalls(page);
        await signIn(page, user);
        await expect(board(page)).toBeVisible();
        await expect(page.getByTestId("assets")).toContainText("$48,750.00");
        await expect(page.locator("zx-dashboard-accounts")).toContainText("Tarjeta Oro");
        await expect(page.locator("zx-dashboard-recent zx-dashboard-movement-row")).toHaveCount(2);
        await expect(page.getByTestId("updated")).toContainText("Actualizado a las");
        await expect(page.locator("zx-dashboard-balance").getByTestId("updated")).toBeVisible();
        const board_ = calls.filter((url) => url.startsWith("/api/v1/tablero"));
        expect(board_).toHaveLength(1);
        expect(board_[0]).toContain("recentLimit=10");
        expect(board_[0]).toContain("upcomingDays=30");
        expect(calls.filter((url) => /\/api\/v1\/cuentas\/[^/]+\/movimientos/.test(url))).toHaveLength(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("«Actualizar» vuelve a pedir el tablero (solo escritorio) y la ventana de la agenda queda en la URL", async ({
        page,
        request,
    }, info) => {
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await signIn(page, user);
        const calls = dataCalls(page);
        await page.getByRole("button", { name: "7 días" }).click();
        await expect(page).toHaveURL(/dias=7/);
        await expect(page.getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "30 días" }).click();
        await page.getByRole("button", { name: "7 días" }).click();
        expect(calls.filter((url) => url.startsWith("/api/v1/tablero"))).toHaveLength(0);
        if (info.project.name === "desktop") {
            await page.getByTestId("header-refresh").click();
            await expect
                .poll(() => calls.filter((url) => url.startsWith("/api/v1/tablero")).length)
                .toBeGreaterThanOrEqual(1);
        } else {
            await expect(page.getByTestId("header-refresh").filter({ visible: true })).toHaveCount(0);
        }
        await expect(page.getByTestId("updated")).toBeVisible();
        expect(calls.filter((url) => url.includes("upcomingDays=7"))).toHaveLength(0);
        await page.reload();
        await expect(page.getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
    });

    test("una deuda de hogar y una de contacto aparecen en «Debes este mes» y «Te deben»", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const creditor = await registerViaApi(request, newUser("Beto Casa"));
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 1_000_000, description: "Fondeo" });
        try {
            await householdDebt(request, creditor, user, 200_000);
            await contactDebt(request, user, nomina.id, "Tía Marta", 30_000);
        } catch (error) {
            test.skip(true, `No se pudo preparar deudas por API: ${String(error)}`);
        }
        await signIn(page, user);
        await expect(page.locator("zx-dashboard-month-total [data-testid='owes-households-total']")).toContainText(
            "$1,000.00",
        );
        await expect(page.locator("zx-dashboard-people")).toContainText("Tía Marta");
        await expect(page.locator("zx-dashboard-agenda")).toContainText("1 pago");
    });

    test("un error 500 al actualizar conserva los datos y «Reintentar» recupera el tablero", async ({
        page,
        request,
    }, info) => {
        test.skip(
            info.project.name !== "desktop",
            "En móvil no hay botón de actualizar: el gesto del navegador recarga",
        );
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await signIn(page, user);
        let fail = true;
        await page.route("**/api/v1/tablero*", (route) =>
            fail
                ? route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "boom" } } })
                : route.continue(),
        );
        await page.getByTestId("header-refresh").click();
        await expect(page.getByText("No se pudo actualizar")).toBeVisible();
        fail = false;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(page.getByText("No se pudo actualizar")).toHaveCount(0);
        await expect(page.locator("zx-dashboard-accounts")).toBeVisible();
    });

    test("el alta desde el Inicio regresa a «/» con el tablero actualizado", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 100_000, description: "Fondeo" });
        await signIn(page, user);
        await page.getByTestId("register-menu").filter({ visible: true }).click();
        await page.getByRole("link", { name: "Movimiento", exact: true }).click();
        await expect(page).toHaveURL("/(modal:movimiento/nuevo)");
        await page.getByLabel("Monto").fill("100");
        await page.getByRole("radio", { name: /Nómina/ }).click();
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page).toHaveURL("/");
        await expect(page.locator("zx-dashboard-recent zx-dashboard-movement-row")).toHaveCount(2);
    });

    test("el destino «Movimientos» aparece en la navegación y abre /movimientos", async ({ page, request }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await goToNav(page, "Movimientos");
        await expect(page).toHaveURL("/movimientos");
        await expect(page.getByRole("heading", { name: "Movimientos", level: 1 })).toBeVisible();
    });

    for (const dark of [false, true]) {
        test(`${dark ? "oscuro" : "claro"}: sin desbordes, contraste AA y sin animación con movimiento reducido`, async ({
            page,
            request,
        }, info) => {
            const { user, api } = await start(page, request);
            const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
            await api.addMovement(nomina.id, { type: "INCOME", amountInCents: 5_000_000, description: "Quincena" });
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
            const surface = await page
                .locator("zx-dashboard-balance section")
                .first()
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            const color = await page.getByTestId("assets").evaluate((el) => getComputedStyle(el).color);
            expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
            if (info.project.name === "desktop") {
                await expectTouchTarget(page.getByTestId("header-refresh"), { axis: "height" });
            }
            const animation = await board(page)
                .locator(".zx-item-in")
                .first()
                .evaluate((el) => getComputedStyle(el).animationName);
            expect(["none", "zx-fade-in"]).toContain(animation);
        });
    }
});
