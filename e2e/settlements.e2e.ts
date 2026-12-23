import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, isDesktop, selectHousehold, signIn } from "./support/access";
import {
    anonymous,
    balancesViaApi,
    register,
    seedBalancesScenario,
    seedTriangle,
    settleViaApi,
    type Scenario,
} from "./support/balances";
import { contrast } from "./support/contrast";
import { controlMin, expectTouchTarget, MOCKUP_CHIP_MIN, TOUCH_TARGET_MIN } from "./support/geometry";
import { createViaApi, listViaApi, seed25, transitionViaApi } from "./support/settlements";
import type { TestUser } from "./support/users";

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const rows = (page: Page) => page.getByTestId("settlement-link");
const pairRows = (page: Page) => page.getByTestId("pair-row");
const planRows = (page: Page) => page.getByTestId("plan-row");
const refresh = (page: Page) => page.getByRole("button", { name: "Actualizar" });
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

const debt = (s: Scenario, from: "luis" | "mariana", to: "ana" | "luis", amountInCents: number, notes?: string) => ({
    groupId: s.group.id,
    fromUserId: s[from].id,
    toUserId: s[to].id,
    amountInCents,
    ...(notes === undefined ? {} : { notes }),
});

const dialogOf = (page: Page) => page.getByRole("dialog").or(page.getByRole("alertdialog"));

async function confirm(page: Page, name: string) {
    await dialogOf(page).getByRole("button", { name, exact: true }).click();
}

test.describe("saldos, plan y lista", () => {
    test("la pantalla muestra saldos por pares, el plan con «Saldar» y la lista vacía", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/liquidaciones");
        await expect(
            page.getByRole("heading", { name: "Saldos, plan mínimo y liquidaciones", level: 1 }),
        ).toBeVisible();
        await expect(page).toHaveTitle("Liquidaciones · Zephyrus");
        await expect(pairRows(page)).toHaveCount(3);
        await expect(pairRows(page).filter({ hasText: "Debes a" })).toContainText("$40.00");
        await expect(
            pairRows(page).filter({ hasText: `${anonymous(s.mariana.id)} debe a ${anonymous(s.ana.id)}` }),
        ).toHaveCount(1);
        await expect(pairRows(page).filter({ hasText: `${anonymous(s.mariana.id)} te debe` })).toContainText("$15.00");
        await expect(page.getByTestId("plan-headline")).toHaveText("2 transferencias");
        await expect(planRows(page)).toHaveCount(2);
        await expect(page.getByRole("link", { name: "Saldar $25.00" })).toBeVisible();
        await expect(page.getByRole("link", { name: /^Saldar \$55\.00$/ })).toHaveCount(0);
        await expect(page.getByText("No hay liquidaciones pendientes")).toBeVisible();
        await expect(page.getByTestId("settlements-kicker")).toHaveText("Hogar · Familia Gómez");
        await expectNavCurrent(page, "Liquidaciones");
    });

    test("Luis salda $25.00 desde el plan: confirma, queda verificado y sus saldos cambian", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/liquidaciones");
        await page.getByRole("link", { name: "Saldar $25.00" }).click();
        await expect(page).toHaveURL(
            /\/liquidaciones\(modal:liquidacion\/nueva;de=[0-9a-f-]{36};a=[0-9a-f-]{36};monto=2500\)$/,
        );
        const form = page.getByRole("dialog", { name: "Registrar pago" });
        await expect(form.getByLabel("Monto")).toHaveValue("25.00");
        await expect(form.getByTestId("direct-balance")).toHaveText("Saldo directo: $40.00");
        await form.getByRole("button", { name: "Saldar ahora" }).click();
        const dialog = page.getByRole("dialog", { name: /^¿Saldar/ });
        await expect(dialog).toContainText("¿Saldar $25.00 con");
        await dialog.getByRole("button", { name: "Saldar", exact: true }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/liquidaciones");
        await expect(toast(page, "Pago registrado. Quedan $15.00 por saldar con")).toBeVisible();
        await expect(pairRows(page).filter({ hasText: "Debes a" })).toContainText("$15.00");
        const nets = await balancesViaApi(request, s.ana, s.group.id);
        expect(nets.find((row) => row.userId === s.luis.id)?.netInCents).toBe(0);
        expect(nets.reduce((total, row) => total + row.netInCents, 0)).toBe(0);
    });

    test("el lector no ve acciones, el servidor lo rechaza y el formulario lo devuelve a la lista", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.rea, "/liquidaciones");
        await expect(page.getByTestId("read-only-note")).toBeVisible();
        await expect(page.getByTestId("pair-settle")).toHaveCount(0);
        await expect(page.getByRole("link", { name: /^Saldar/ })).toHaveCount(0);
        const forbidden = await createViaApi(request, s.rea, debt(s, "mariana", "ana", 100));
        expect(forbidden.status).toBe(403);
        await page.goto(`/liquidaciones/nueva?de=${s.mariana.id}&a=${s.ana.id}`);
        await expect(page).toHaveURL(/\/liquidaciones\(modal:liquidacion\/nueva;/);
        const blocked = page.getByRole("dialog", { name: "Registrar pago" });
        await expect(blocked.getByTestId("read-only")).toContainText(
            "Tu rol en este hogar es de solo lectura: no puedes registrar pagos.",
        );
        await expect(blocked.getByLabel("Monto")).toHaveCount(0);
        await blocked.getByRole("button", { name: "Cerrar" }).first().click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/liquidaciones");
    });

    test("quien administra ve «Saldar» en las tres filas y registra en nombre de otra persona", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/liquidaciones");
        await expect(page.getByTestId("pair-settle")).toHaveCount(3);
        await page.getByTestId("pair-settle").first().click();
        await expect(page.getByRole("dialog", { name: "Registrar pago" }).getByTestId("on-behalf")).toContainText(
            "Registras este pago en nombre de",
        );
    });

    test("el triángulo no ofrece botón de pago y remite a los saldos por pares", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedTriangle(s);
        await open(page, s.mariana, "/liquidaciones");
        await expect(planRows(page)).toHaveCount(1);
        await expect(planRows(page).nth(0)).toContainText("Sin saldo directo: se salda en pasos");
        await expect(planRows(page).nth(0).getByRole("button")).toHaveCount(0);
        await expect(page.getByTestId("plan-settle")).toHaveCount(0);
        const anchor = page.getByRole("link", { name: "Ver saldos por pares" });
        await anchor.click();
        await expect(page.getByRole("heading", { name: "Saldos por pares" })).toBeFocused();
        const rejected = await settleViaApi(request, s.mariana, {
            groupId: s.group.id,
            fromUserId: s.mariana.id,
            toUserId: s.ana.id,
            amountInCents: 999,
        });
        expect(rejected.status).toBe(409);
    });

    test("un hogar sin saldos muestra los vacíos y quien no tiene hogar ve el estado sin hogar", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await open(page, s.ana, "/liquidaciones");
        await expect(page.getByText("No hay saldos pendientes entre personas")).toBeVisible();
        await expect(page.getByTestId("plan-empty")).toHaveText("Todos están al corriente");
        const solo = await register(request, "Sofía Sola");
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, solo, "/liquidaciones");
        await expect(page.getByText("Todavía no tienes un hogar")).toBeVisible();
    });

    test("desde «Balances y plan» el enlace lleva a las liquidaciones", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/balances");
        await page.getByRole("link", { name: "Saldar o ver liquidaciones" }).click();
        await expect(page).toHaveURL("/liquidaciones");
    });

    test("no se pide nada de cuentas, movimientos ni tablero", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const urls: string[] = [];
        await signIn(page, s.ana);
        page.on("request", (r) => urls.push(new URL(r.url()).pathname));
        await page.goto("/liquidaciones");
        await expect(pairRows(page)).toHaveCount(3);
        expect(urls.filter((url) => /\/(accounts|cuentas|movimientos|tablero|compras-plazos)/.test(url))).toEqual([]);
    });
});

test.describe("ciclo de vida", () => {
    test("creación, rechazo, nuevo intento y verificación hasta saldar", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 1500, "Transferencia"));
        expect(created.status).toBe(201);
        await open(page, s.ana, `/liquidaciones/${created.id}`);
        await expect(page.getByTestId("detail-amount")).toHaveText("$15.00");
        await expect(page.getByTestId("notes")).toHaveText("Nota: Transferencia");
        await page.getByTestId("action-notify").click();
        await expect(toast(page, "Cobro notificado.")).toBeVisible();
        await expect(page.getByTestId("action-declare")).toBeVisible();
        expect((await transitionViaApi(request, s.mariana, created.id, "pagada_en_revision", "SPEI 1")).status).toBe(
            200,
        );
        await page.reload();
        await page.getByTestId("action-reject").click();
        await page.getByLabel("Motivo del rechazo").fill("No llegó");
        await page.getByTestId("panel-confirm").click();
        await expect(toast(page, "Pago rechazado.")).toBeVisible();
        await expect(page.getByTestId("step").first()).toHaveAttribute("aria-current", "step");
        await expect(page.getByTestId("rejected-note")).toHaveText("Motivo: No llegó");
        await expect(page.getByTestId("history-note").filter({ hasText: "No llegó" })).toBeVisible();
        await page.getByTestId("action-notify").click();
        await expect(toast(page, "Cobro notificado.").last()).toBeVisible();
        expect((await transitionViaApi(request, s.mariana, created.id, "pagada_en_revision")).status).toBe(200);
        await page.reload();
        await expect(page.getByTestId("rejected-note")).toHaveCount(0);
        await expect(page.getByTestId("step").nth(2)).toHaveAttribute("aria-current", "step");
        await expect(page.getByTestId("verify-hint")).toContainText("Saldo directo: $40.00");
        await page.getByTestId("action-verify").click();
        await expect(dialogOf(page)).toContainText("reduce el saldo directo entre");
        await confirm(page, "Verificar y saldar");
        await expect(toast(page, "Liquidación verificada y saldada.")).toBeVisible();
        await expect(page.getByTestId("action-verify")).toHaveCount(0);
        await expect(page.getByTestId("history-row")).toHaveCount(7);
        const nets = await balancesViaApi(request, s.ana, s.group.id);
        expect(nets.reduce((total, row) => total + row.netInCents, 0)).toBe(0);
    });

    test("Mariana, deudora sin gestión, crea, declara y elimina por la interfaz", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.mariana, `/liquidaciones/nueva?de=${s.mariana.id}&a=${s.ana.id}`);
        const form = page.getByRole("dialog", { name: "Registrar pago" });
        await form.getByRole("radio", { name: "Crear liquidación" }).click();
        await form.getByLabel("Monto").fill("12.00");
        await form.getByLabel("Nota (opcional)").fill("Primera parte");
        await form.getByRole("button", { name: "Crear liquidación" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(toast(page, "Liquidación creada.")).toBeVisible();
        await expect(page).toHaveURL("/liquidaciones");
        const view = page.getByTestId("toast-action");
        await expect(view).toHaveText("Ver liquidación");
        await expectTouchTarget(view, { axis: "height" });
        await view.click();
        await expect(page).toHaveURL(/\/liquidaciones\/[0-9a-f-]{36}$/);
        const id = page.url().split("/").at(-1) ?? "";
        await expect(page.getByTestId("detail-amount")).toHaveText("$12.00");
        await expect(page.getByTestId("notes")).toHaveText("Nota: Primera parte");
        await expect(page.getByTestId("waiting")).toContainText("notifique el cobro");
        await expect(page.getByTestId("action-declare")).toHaveCount(0);
        await expect(page.getByTestId("action-cancel")).toHaveCount(0);
        expect((await transitionViaApi(request, s.ana, id, "notificada")).status).toBe(200);
        await page.reload();
        await page.getByTestId("action-declare").click();
        await page.getByLabel("Referencia del pago").fill("SPEI 7788");
        await page.getByTestId("panel-confirm").click();
        await expect(toast(page, "Pago declarado.")).toBeVisible();
        await expect(page.getByTestId("waiting")).toContainText("verifique o rechace tu pago");
        await expect(page.getByTestId("history-note").filter({ hasText: "SPEI 7788" })).toBeVisible();
        expect((await transitionViaApi(request, s.ana, id, "anulada", "Duplicado")).status).toBe(200);
        await page.reload();
        await expect(page.getByTestId("cancelled-note")).toHaveText("Motivo de la cancelación: Duplicado");
        await expect(page.getByTestId("action-remove")).toBeVisible();
        await page.getByTestId("action-remove").click();
        await confirm(page, "Eliminar");
        await expect(page).toHaveURL("/liquidaciones");
        await expect(toast(page, "Liquidación eliminada.")).toBeVisible();
        const left = await listViaApi(request, s.ana, s.group.id);
        expect(left.data.find((row) => row.id === id)).toBeUndefined();
    });

    test("Diego, que no pertenece al hogar, no ve la liquidación por URL directa", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 900));
        const diego = await register(request, "Diego Ajeno");
        await open(page, diego, `/liquidaciones/${created.id}`);
        await expect(page.getByText("No encontramos esta liquidación")).toBeVisible();
        await expect(page.locator("button[data-testid^='action-']")).toHaveCount(0);
        await expect(page.getByTestId("detail-amount")).toHaveCount(0);
        expect((await transitionViaApi(request, diego, created.id, "notificada")).status).toBe(403);
    });

    test("cancelar y eliminar: la lista deja de mostrar la liquidación", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 700));
        await open(page, s.ana, `/liquidaciones/${created.id}`);
        await page.getByTestId("action-cancel").click();
        await page.getByLabel("Motivo de la cancelación").fill("Ya no aplica");
        await page.getByTestId("panel-confirm").click();
        await expect(toast(page, "Liquidación cancelada.")).toBeVisible();
        await expect(page.getByTestId("action-remove")).toBeVisible();
        await page.getByTestId("action-remove").click();
        await confirm(page, "Eliminar");
        await expect(page).toHaveURL("/liquidaciones");
        await expect(toast(page, "Liquidación eliminada.")).toBeVisible();
        await expect(rows(page)).toHaveCount(0);
        const gone = await listViaApi(request, s.ana, s.group.id);
        expect(gone.data.find((row) => row.id === created.id)).toBeUndefined();
    });

    test("verificar con el saldo directo agotado explica el motivo con el saldo actual", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 4000));
        await transitionViaApi(request, s.ana, created.id, "notificada");
        await transitionViaApi(request, s.mariana, created.id, "pagada_en_revision");
        const instant = await settleViaApi(request, s.mariana, {
            groupId: s.group.id,
            fromUserId: s.mariana.id,
            toUserId: s.ana.id,
            amountInCents: 4000,
        });
        expect(instant.status).toBe(201);
        await open(page, s.ana, `/liquidaciones/${created.id}`);
        await expect(page.getByTestId("verify-hint")).toContainText("ya no cubre esta liquidación");
        await page.getByTestId("action-verify").click();
        await confirm(page, "Verificar y saldar");
        await expect(page.getByTestId("notice")).toContainText("ya no cubre $40.00 (saldo actual: $0.00)");
        await expect(page.getByTestId("notice")).toContainText("Puedes rechazar o cancelar esta liquidación.");
        await expect(page.getByTestId("action-reject")).toBeVisible();
    });

    test("Luis, que no es parte, ve el detalle sin acciones y la deudora no puede cancelar ni repetir", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 900));
        await open(page, s.luis, `/liquidaciones/${created.id}`);
        await expect(page.getByTestId("detail-amount")).toHaveText("$9.00");
        await expect(page.locator("button[data-testid^='action-']")).toHaveCount(0);
        expect((await transitionViaApi(request, s.mariana, created.id, "anulada")).status).toBe(403);
        expect((await transitionViaApi(request, s.ana, created.id, "notificada")).status).toBe(200);
        expect((await transitionViaApi(request, s.ana, created.id, "notificada")).status).toBe(409);
    });

    test("la administración actúa en nombre de otros y la pantalla lo avisa", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "luis", 500));
        await open(page, s.ana, `/liquidaciones/${created.id}`);
        await expect(page.getByTestId("acting-as-manager")).toContainText("Actúas como administración del hogar.");
        await page.getByTestId("action-notify").click();
        await expect(toast(page, "Cobro notificado.")).toBeVisible();
    });

    test("un identificador inexistente muestra «No encontramos esta liquidación»", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/liquidaciones/11111111-1111-4111-8111-111111111199");
        await expect(page.getByText("No encontramos esta liquidación")).toBeVisible();
        await page.getByRole("link", { name: "Ir a Liquidaciones" }).click();
        await expect(page).toHaveURL("/liquidaciones");
    });
});

test.describe("filtros y paginación", () => {
    test("25 liquidaciones: dos páginas, filtros por participación y pestaña de cerradas", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await seed25(request, s.mariana, debt(s, "mariana", "ana", 100));
        await open(page, s.ana, "/liquidaciones");
        await expect(rows(page)).toHaveCount(20);
        await expect(
            isDesktop(page) ? page.getByRole("button", { name: "Página 2" }) : page.getByText("Página 1 de 2"),
        ).toBeVisible();
        const next = page.getByRole("button", { name: "Siguiente" });
        await expectTouchTarget(next, { axis: "height", minimum: controlMin(test.info().project.name) });
        await next.click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(rows(page)).toHaveCount(5);
        await page.getByRole("button", { name: "Las que cobro" }).click();
        await expect(page).toHaveURL(/participacion=cobro/);
        await expect(page).not.toHaveURL(/pagina=/);
        await expect(rows(page)).toHaveCount(20);
        await page.getByRole("button", { name: "Las que pago" }).click();
        await expect(page.getByText("Ninguna liquidación coincide con este filtro")).toBeVisible();
        await page.getByRole("button", { name: "Quitar filtro" }).click();
        await expect(rows(page)).toHaveCount(20);
        await page.getByRole("tab", { name: "Cerradas" }).click();
        await expect(page.getByText("Todavía no hay liquidaciones cerradas")).toBeVisible();
        await page.goto("/liquidaciones?pagina=9");
        await expect(page).toHaveURL(/pagina=2/);
        await expect(rows(page)).toHaveCount(5);
    });

    test("cambiar de hogar recarga saldos, plan y lista", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await s.groups.create("Zona norte");
        await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 1000));
        await open(page, s.ana, "/liquidaciones");
        await expect(pairRows(page)).toHaveCount(3);
        await expect(rows(page)).toHaveCount(1);
        await selectHousehold(page, { label: "Zona norte" });
        await expect(page.getByTestId("settlements-kicker")).toHaveText("Hogar · Zona norte");
        await expect(page.getByText("No hay saldos pendientes entre personas")).toBeVisible();
        await expect(page.getByText("No hay liquidaciones pendientes")).toBeVisible();
        await selectHousehold(page, { label: "Familia Gómez" });
        await expect(pairRows(page)).toHaveCount(3);
        await expect(rows(page)).toHaveCount(1);
    });
});

test.describe("aspecto y movimiento", () => {
    for (const dark of [false, true]) {
        test(`sin desbordes con un hogar de 200 caracteres, objetivos del mockup y contraste en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const s = await seedBalancesScenario(request, page, { groupName: "H".repeat(200) });
            await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 1234, "N".repeat(1000)));
            await useTheme(page, dark);
            await open(page, s.mariana, "/liquidaciones");
            await expect(pairRows(page)).toHaveCount(3);
            await expect(rows(page)).toHaveCount(1);
            await expect(page.getByTestId("settlements-kicker")).toContainText("HHHH");
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const project = test.info().project.name;
            await expectTouchTarget(refresh(page), { axis: "height" });
            await expectTouchTarget(page.getByTestId("pair-settle").first(), {
                axis: "height",
                minimum: project === "mobile" ? 44 : 36,
            });
            const small = project === "mobile" ? TOUCH_TARGET_MIN : MOCKUP_CHIP_MIN;
            await expectTouchTarget(page.getByRole("tab", { name: "Pendientes" }), { axis: "height", minimum: small });
            await expectTouchTarget(page.getByRole("button", { name: "Las que pago" }), {
                axis: "height",
                minimum: small,
            });
            await expectTouchTarget(rows(page).first(), { axis: "height", minimum: controlMin(project) });
            const amount = await page
                .getByTestId("settlement-amount")
                .first()
                .evaluate((el) => ({
                    color: getComputedStyle(el).color,
                    background: getComputedStyle(document.body).backgroundColor,
                }));
            expect(contrast(amount.color, amount.background)).toBeGreaterThanOrEqual(4.5);
            await rows(page).first().click();
            await expect(page.getByTestId("detail-amount")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const progress = page.getByRole("list", { name: "Avance de la liquidación" });
            await expect(progress.getByTestId("step")).toHaveCount(5);
            const columns = await progress.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
            expect(columns).toBe(isDesktop(page) ? 5 : 1);
            await expect(page.getByTestId("history-row")).toHaveCount(1);
            await page.keyboard.press("Tab");
            await expect(page.locator(":focus")).toBeVisible();
        });
    }

    for (const dark of [false, true]) {
        test(`las notas de 200 caracteres no desbordan el resumen ni el historial en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const s = await seedBalancesScenario(request, page);
            const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 1234, "N".repeat(200)));
            expect((await transitionViaApi(request, s.ana, created.id, "notificada")).status).toBe(200);
            expect(
                (await transitionViaApi(request, s.mariana, created.id, "pagada_en_revision", "R".repeat(200))).status,
            ).toBe(200);
            await useTheme(page, dark);
            await open(page, s.ana, `/liquidaciones/${created.id}`);
            await expect(page.getByTestId("notes")).toHaveText(`Nota: ${"N".repeat(200)}`);
            await expect(page.getByTestId("history-note").first()).toHaveText("R".repeat(200));
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            for (const id of ["notes", "history-note"]) {
                const box = await page.getByTestId(id).first().boundingBox();
                const viewport = page.viewportSize();
                expect(box).not.toBeNull();
                expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport?.width ?? 0);
            }
        });
    }

    test("el control de estado cambia con las flechas y el foco sigue la pestaña", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/liquidaciones");
        const pending = page.getByRole("tab", { name: "Pendientes" });
        await pending.focus();
        await page.keyboard.press("ArrowRight");
        await expect(page).toHaveURL(/vista=cerradas/);
        await expect(page.getByRole("tab", { name: "Cerradas" })).toBeFocused();
        await expect(page.getByRole("tab", { name: "Cerradas" })).toHaveAttribute("aria-selected", "true");
    });

    test("«Volver al grupo» abre el panel del hogar en escritorio y la flecha de la cabecera lo hace en móvil", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.ana, "/liquidaciones");
        await expect(page.getByTestId("pair-row").first()).toBeVisible();
        if (isDesktop(page)) {
            await expect(page.getByTestId("back-to-group")).toHaveAttribute("href", `/grupo/${s.group.id}`);
            await page.getByTestId("back-to-group").click();
        } else {
            await expect(page.getByTestId("back-to-group")).toBeHidden();
            await page.getByRole("link", { name: "Volver a hogar" }).click();
        }
        await expect(page).toHaveURL(new RegExp(`/grupo/${s.group.id}$`));
    });

    test("el detalle conserva «Volver a liquidaciones» hacia su lista", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        const created = await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 900));
        await open(page, s.ana, `/liquidaciones/${created.id}`);
        await expect(page.getByTestId("detail-amount")).toBeVisible();
        if (isDesktop(page)) {
            await page.getByTestId("back-to-settlements").click();
        } else {
            await expect(page.getByTestId("back-to-settlements")).toBeHidden();
            await page.getByRole("link", { name: "Volver a liquidaciones" }).click();
        }
        await expect(page).toHaveURL("/liquidaciones");
    });

    test("con movimiento reducido no quedan elementos retenidos al actualizar y navegar", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const s = await seedBalancesScenario(request, page);
        await createViaApi(request, s.mariana, debt(s, "mariana", "ana", 1000));
        await open(page, s.ana, "/liquidaciones");
        await expect(pairRows(page)).toHaveCount(3);
        await refresh(page).click();
        await expect(pairRows(page)).toHaveCount(3);
        await rows(page).first().click();
        await expect(page.getByTestId("detail-amount")).toBeVisible();
        await page.getByTestId("action-notify").click();
        await expect(toast(page, "Cobro notificado.")).toBeVisible();
        await expect(page.locator(".zx-item-out, .zx-pane-out-backward, .zx-pane-out-forward")).toHaveCount(0);
    });
});
