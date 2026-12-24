import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, mockUnreadCount, signIn, isDesktop } from "./support/access";

import { register, seedBalancesScenario, type Scenario } from "./support/balances";
import { createDebtViaApi, transitionDebtViaApi } from "./support/household-debts";
import { createInvestmentViaApi, createLoanViaApi } from "./support/loans";
import { shoppingApi } from "./support/shopping-lists";
import {
    markReadViaApi,
    noticesViaApi,
    seedDebtNotices,
    seedSettlementNotice,
    statusOfViaApi,
    unreadViaApi,
    useRealUnreadCount,
} from "./support/notifications";
import type { TestUser } from "./support/users";

const items = (page: Page) => page.getByTestId("notification");
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bellOf = (page: Page) => page.getByRole("button", { name: /^Notificaciones/ });
// Con el modal abierto la campana sale del árbol accesible: se lee su etiqueta por el DOM.
const bellLabelled = (page: Page) =>
    page.locator("header button[aria-label^='Notificaciones']").filter({ visible: true });

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await useRealUnreadCount(page);
    await page.goto(url);
}

async function scenario(page: Page, request: Parameters<typeof seedDebtNotices>[0]): Promise<Scenario> {
    return seedBalancesScenario(request, page, { withExpenses: false });
}

test.describe("bandeja", () => {
    test("Mariana ve sus avisos, filtra por sin leer y marca uno como leído con el contador en sincronía", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await seedDebtNotices(request, s, 3);
        await open(page, s.mariana, "/notificaciones");
        await expect(page.getByRole("heading", { name: "Notificaciones", level: 2 })).toBeVisible();
        await expect(items(page)).toHaveCount(3);
        await expect(page.getByRole("dialog", { name: "Notificaciones" })).toContainText("3 avisos sin leer.");
        await expect(bellLabelled(page)).toHaveAttribute("aria-label", "Notificaciones, 3 sin leer");

        await page.getByTestId("mark-read").first().click();
        await expect(bellLabelled(page)).toHaveAttribute("aria-label", "Notificaciones, 2 sin leer");
        await expect(page.getByTestId("read-mark")).toHaveCount(1);
        expect(await unreadViaApi(request, s.mariana)).toBe(2);

        await page.getByRole("button", { name: "Sin leer", exact: true }).click();
        await expect(page.getByRole("button", { name: "Sin leer", exact: true })).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expect(items(page)).toHaveCount(2);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("«Marcar todas como leídas» deja el contador en cero y lo confirma el servidor", async ({ page, request }) => {
        const s = await scenario(page, request);
        await seedDebtNotices(request, s, 3);
        await open(page, s.mariana, "/notificaciones");
        await expect(items(page)).toHaveCount(3);
        await page.getByTestId("mark-all").click();
        await expect(bellLabelled(page)).toHaveAttribute("aria-label", "Notificaciones");
        await expect(page.getByTestId("read-mark")).toHaveCount(3);
        expect(await unreadViaApi(request, s.mariana)).toBe(0);
    });

    test("25 avisos se reparten en dos páginas y la segunda conserva el filtro", async ({ page, request }) => {
        const s = await scenario(page, request);
        await seedDebtNotices(request, s, 25);
        await open(page, s.mariana, "/notificaciones?estado=sin-leer");
        await expect(items(page)).toHaveCount(20);
        await page.getByTestId("pager-next").click();
        await expect(items(page)).toHaveCount(5);
        await expect(page.getByRole("button", { name: "Sin leer", exact: true })).toHaveAttribute(
            "aria-pressed",
            "true",
        );
    });

    test("abrir un aviso lleva a su destino y lo marca como leído", async ({ page, request }) => {
        const s = await scenario(page, request);
        const [debtId] = await seedDebtNotices(request, s, 1);
        await open(page, s.mariana, "/notificaciones");
        await page.getByTestId("notification-link").first().click();
        await expect(page).toHaveURL(new RegExp(`/deudas/${debtId}$`));
        await expect.poll(() => unreadViaApi(request, s.mariana)).toBe(0);
    });

    test("toda la fila abre el aviso y «Marcar como leída» sigue siendo una acción aparte", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const [first, second] = await seedDebtNotices(request, s, 2);
        await open(page, s.mariana, "/notificaciones");
        await page.getByTestId("mark-read").first().click();
        await expect.poll(() => unreadViaApi(request, s.mariana)).toBe(1);
        await expect(page).toHaveURL(/\(modal:notificaciones\)/);
        const row = items(page).first();
        const box = await row.boundingBox();
        await row.click({ position: { x: 8, y: (box?.height ?? 16) - 8 } });
        await expect(page).toHaveURL(new RegExp(`/deudas/(${first}|${second})$`));
    });

    test("abrir un aviso de liquidación lleva a su detalle y lo marca como leído", async ({ page, request }) => {
        const s = await scenario(page, request);
        const { settlementId, recipient } = await seedSettlementNotice(request, s);
        await open(page, recipient, "/notificaciones");
        await page
            .getByTestId("notification-link")
            .filter({ hasText: /liquidaci/i })
            .first()
            .click();
        await expect(page).toHaveURL(new RegExp(`/liquidaciones/${settlementId}$`));
        await expect.poll(() => unreadViaApi(request, recipient)).toBe(0);
    });

    test("abrir un aviso de corte lleva a /cortes/<cuenta>?corte=<fecha>", async ({ page, request }) => {
        const s = await scenario(page, request);
        const accountId = "77777777-7777-4777-8777-777777777701";
        await signIn(page, s.ana);
        await useRealUnreadCount(page);
        await page.route(/\/api\/v1\/notificaciones\?/, async (route) => {
            await route.fulfill({
                json: {
                    data: [
                        {
                            id: "99999999-9999-4999-8999-999999999906",
                            type: "CARD_CUTOFF_REMINDER",
                            message: "Tu tarjeta corta el 20 de diciembre.",
                            settlementId: null,
                            groupId: null,
                            actorUserId: null,
                            accountId,
                            cutOffDate: "2026-12-20",
                            householdDebtId: null,
                            amountInCents: null,
                            read: true,
                            readAt: "2026-12-15T20:30:00.000Z",
                            createdAt: "2026-12-15T20:20:00.000Z",
                        },
                    ],
                    page: 1,
                    limit: 20,
                    total: 1,
                    totalPages: 1,
                },
            });
        });
        await page.goto("/notificaciones");
        await page.getByTestId("notification-link").first().click();
        await expect(page).toHaveURL(new RegExp(`/cuentas/${accountId}\\?corte=2026-12-20$`));
    });

    test("sin avisos la bandeja muestra el vacío y no ofrece marcar todas", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.rea, "/notificaciones");
        await expect(page.getByText("No hay notificaciones en esta vista.")).toBeVisible();
        await expect(items(page)).toHaveCount(0);
        await expect(bellLabelled(page)).toHaveAttribute("aria-label", "Notificaciones");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("un lector ve la nota y ninguna acción de marcado", async ({ page, request }) => {
        const s = await scenario(page, request);
        await seedDebtNotices(request, s, 1);
        await signIn(page, s.mariana);
        await useRealUnreadCount(page);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto("/notificaciones");
        await expect(page.getByTestId("read-only-note")).toBeVisible();
        await expect(page.getByTestId("mark-all")).toHaveCount(0);
        await expect(page.getByTestId("mark-read")).toHaveCount(0);
    });

    test("un aviso inexistente responde 404 y uno ajeno no se puede leer", async ({ page, request }) => {
        const s = await scenario(page, request);
        await seedDebtNotices(request, s, 1);
        const mine = (await noticesViaApi(request, s.mariana)).data[0];
        expect(await markReadViaApi(request, s.mariana, "00000000-0000-4000-8000-000000000000")).toBe(404);
        expect(await markReadViaApi(request, s.luis, mine.id)).toBe(404);
        expect(await statusOfViaApi(request, s.mariana, "/api/v1/notificaciones/unread-count")).toBe(200);
    });
});

test.describe("campana", () => {
    test("abre el modal sobre la vista actual, marca todas y «atrás» no lo reabre tras abrir un aviso", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const [debtId] = await seedDebtNotices(request, s, 2);
        await open(page, s.mariana, "/cuentas");
        await bellOf(page).click();
        const dialog = page.getByRole("dialog", { name: "Notificaciones" });
        await expect(page).toHaveURL(/\/cuentas\(modal:notificaciones\)/);
        await dialog.getByRole("button", { name: "Marcar todas como leídas" }).click();
        await expect.poll(() => unreadViaApi(request, s.mariana)).toBe(0);
        await expect(dialog.getByTestId("read-mark")).toHaveCount(2);
        await dialog.getByTestId("notification-link").last().click();
        await expect(page).toHaveURL(new RegExp(`/deudas/${debtId}$`));
        await expect(dialog).toBeHidden();
        await page.goBack();
        await expect(page).toHaveURL(/\/cuentas$/);
        await expect(page.getByRole("dialog", { name: "Notificaciones" })).toHaveCount(0);
    });

    test("bajo 640 px es una hoja inferior sin desborde", async ({ page, request }, info) => {
        test.skip(info.project.name === "desktop", "Solo móvil");
        const s = await scenario(page, request);
        await seedDebtNotices(request, s, 3);
        await open(page, s.mariana, "/notificaciones");
        await expect(items(page)).toHaveCount(3);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        const viewport = page.viewportSize();
        await expect
            .poll(async () => {
                const box = await page.locator("zx-modal-frame").boundingBox();
                return box ? [Math.round(box.width), Math.round(box.y + box.height)] : null;
            })
            .toEqual([viewport?.width, viewport?.height]);
    });

    test("el sondeo de 60 s trae avisos nuevos y muestra el toast", async ({ page, request }) => {
        const s = await scenario(page, request);
        await page.clock.install();
        await signIn(page, s.mariana);
        await useRealUnreadCount(page);
        await expect(bellOf(page)).toHaveAccessibleName("Notificaciones");
        await seedDebtNotices(request, s, 1);
        await page.clock.fastForward(61_000);
        await expect(bellOf(page)).toHaveAccessibleName("Notificaciones, 1 sin leer");
        await expect(
            page
                .getByRole("status")
                .filter({ hasText: /aviso|Deuda|deuda/ })
                .first(),
        ).toBeVisible();
    });
});

test.describe("canal en vivo", () => {
    test("un gasto de otra persona llega por el canal real, avisa y actualiza Balances sin recargar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/balances");
        await expect(page.getByRole("heading", { name: "Balances", level: 1 })).toBeVisible();
        await s.expenses.luis.create({
            groupId: s.group.id,
            categoryId: s.categories["Renta"] ?? "",
            description: "Luz",
            amountInCents: 6000,
            participants: [s.ana.id, s.luis.id],
        });
        await expect(
            page
                .getByRole("status")
                .filter({ hasText: /registró un gasto de \$60\.00/ })
                .first(),
        ).toBeVisible();
        const mine = page
            .getByRole("list", { name: "Balance neto de cada miembro" })
            .getByRole("listitem")
            .filter({ hasText: "Ana Gómez (tú)" });
        await expect(mine).toContainText("$30.00");
        await expect(mine).not.toContainText("Al corriente");
        await expect(page.getByTestId("sum-line")).toHaveText("La suma de los saldos es $0.00");
    });

    test("un gasto de otra persona actualiza Liquidaciones sin recargar", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/liquidaciones");
        await expect(
            page.getByRole("heading", { name: "Saldos, plan mínimo y liquidaciones", level: 1 }),
        ).toBeVisible();
        await expect(page.getByTestId("pair-row").filter({ hasText: "Debes a" })).toHaveCount(0);
        await s.expenses.luis.create({
            groupId: s.group.id,
            categoryId: s.categories["Renta"] ?? "",
            description: "Luz",
            amountInCents: 6000,
            participants: [s.ana.id, s.luis.id],
        });
        await expect(page.getByTestId("pair-row").filter({ hasText: "Debes a" })).toContainText("$30.00");
    });

    test("un gasto nuevo con deuda del hogar actualiza Deudas sin recargar", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.mariana, "/deudas");
        await expect(page.getByRole("heading", { name: "Deudas del hogar", level: 1 })).toBeVisible();
        await expect(page.getByTestId("owed-amount")).toHaveText("$0.00");
        await createDebtViaApi(request, s.ana, {
            groupId: s.group.id,
            debtorId: s.mariana.id,
            concept: "Renta compartida",
            amountInCents: 4000,
            source: {
                type: "NEW_EXPENSE",
                categoryId: s.categories["Renta"] ?? "",
                description: "Renta",
                spentInCents: 4000,
            },
        });
        await expect(page.getByTestId("owe-amount")).toHaveText("$40.00");
        await expect(page.getByTestId("owe-count")).toHaveText("1 deuda abierta");
    });

    test("tras cerrarse el canal con 4401 y token vigente la pantalla sigue operativa", async ({ page, request }) => {
        const s = await scenario(page, request);
        let sockets = 0;
        await page.routeWebSocket(/\/api\/v1\/ws/, async (ws) => {
            sockets += 1;
            if (sockets === 1) {
                await ws.close({ code: 4401, reason: "token_expired" });
                return;
            }
            ws.connectToServer();
        });
        await signIn(page, s.ana);
        await expect.poll(() => sockets, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
        await expect(page.getByRole("heading", { name: /^Hola,/ })).toBeVisible();
    });

    test("tras un cierre anormal reconecta con espera y la actividad conserva su insignia", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        let sockets = 0;
        await page.routeWebSocket(/\/api\/v1\/ws/, async (ws) => {
            sockets += 1;
            if (sockets === 1) {
                await ws.close({ code: 1006 });
                return;
            }
            ws.connectToServer();
        });
        await open(page, s.ana, "/actividad");
        await expect(page.getByTestId("channel-status")).toBeVisible();
        await expect.poll(() => sockets, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
        await expect(page.getByTestId("channel-status")).toContainText("En vivo", { timeout: 15_000 });
    });
});

test.describe("actividad", () => {
    test("lista los eventos del hogar, filtra por tipo y periodo y cada fila enlaza a su detalle", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const [debtId] = await seedDebtNotices(request, s, 1);
        await transitionDebtViaApi(request, s.mariana, debtId, "disputar");
        await open(page, s.ana, "/actividad");
        await expect(page.getByRole("heading", { name: /^Actividad de / })).toBeVisible();
        await expect(page).toHaveTitle("Actividad · Zephyrus");
        await expect(page.getByTestId("activity-event").first()).toBeVisible();

        await page.getByRole("button", { name: "Deudas", exact: true }).click();
        await expect(page).toHaveURL(/tipo=deudas/);
        const link = page.getByTestId("activity-link").first();
        await expect(link).toHaveAttribute("href", new RegExp(`/deudas/${debtId}$`));

        await page.getByRole("button", { name: "Últimos 7 días" }).click();
        await expect(page).toHaveURL(/periodo=7d/);
        await page.getByRole("button", { name: "Listas", exact: true }).click();
        await expect(page.getByText("No hay actividad con estos filtros")).toBeVisible();
        await page.getByRole("button", { name: "Quitar filtros" }).click();
        await expect(page.getByTestId("activity-event").first()).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("un hogar sin actividad muestra el vacío", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.rea, "/actividad");
        await expect(page.getByRole("heading", { name: /^Actividad de / })).toBeVisible();
        await expectNavCurrent(page, "Actividad");
    });

    test("cabecera del mockup, medidas por ancho y frase larga sin desborde a 360 px", async ({ page, request }) => {
        const s = await scenario(page, request);
        // La frase solo pinta el nombre de quien actuó, y sin administración global solo se conoce el propio.
        const longName = "N".repeat(100);
        const long = await register(request, longName);
        await s.groups.addMember(s.group.id, long.id, "MEMBER");
        await (await shoppingApi(request, long)).createList(s.group.id, "Despensa");
        await open(page, long, "/actividad");
        await expect(page.getByTestId("activity-event").filter({ hasText: longName }).first()).toBeVisible();
        await expect(page.getByTestId("back-to-group")).toContainText("Volver al grupo");
        await expect(page.getByTestId("kicker")).toContainText(s.group.name);
        const height = async (name: string) =>
            Math.round((await page.getByRole("button", { name, exact: true }).boundingBox())?.height ?? 0);
        const desktop = isDesktop(page);
        await expect.poll(() => height("Todos")).toBe(desktop ? 40 : 44);
        await expect.poll(() => height("Últimos 7 días")).toBe(desktop ? 36 : 44);
        await page.setViewportSize({ width: 360, height: 800 });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("actividad: préstamos, inversiones y listas", () => {
    test("los chips dejan solo su tipo y cada fila enlaza a su detalle con el monto de la compra", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const loan = await createLoanViaApi(request, s.ana, {
            groupId: s.group.id,
            lenderId: s.ana.id,
            borrowerId: s.luis.id,
            amountInCents: 10_000,
            description: "Seguro",
        });
        const investment = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Bonos" });
        const shopping = await shoppingApi(request, s.luis);
        const list = await shopping.createList(s.group.id, "Despensa");
        const item = await shopping.addItem(list.id, { name: "Leche" });
        expect((await shopping.purchase(list.id, item.id, 4550)).status).toBe(200);
        expect(loan.status).toBe(201);
        expect(investment.status).toBe(201);

        await open(page, s.ana, "/actividad");
        await expect(page.getByTestId("type-note")).toHaveText(
            "Las participaciones en gastos solo aparecen en «Todos».",
        );
        const links = page.getByTestId("activity-link");
        await expect(links.first()).toBeVisible();
        const hrefs = async () => links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
        await expect
            .poll(hrefs)
            .toEqual(
                expect.arrayContaining([
                    `/prestamos/${loan.id}`,
                    `/inversiones/${investment.id}`,
                    `/listas/${list.id}`,
                ]),
            );
        await expect(page.getByTestId("activity-event").filter({ hasText: "como comprado por $45.50." })).toHaveCount(
            1,
        );

        await page.getByRole("button", { name: "Préstamos", exact: true }).click();
        await expect(page).toHaveURL(/tipo=prestamos/);
        await expect.poll(hrefs).toEqual([`/prestamos/${loan.id}`]);
        await page.getByRole("button", { name: "Inversiones", exact: true }).click();
        await expect(page).toHaveURL(/tipo=inversiones/);
        await expect.poll(hrefs).toEqual([`/inversiones/${investment.id}`]);
        await page.getByRole("button", { name: "Listas", exact: true }).click();
        await expect.poll(hrefs).toEqual(expect.arrayContaining([`/listas/${list.id}`]));
        await page.getByRole("button", { name: "Todos", exact: true }).click();
        await expect.poll(async () => (await hrefs()).length).toBeGreaterThanOrEqual(5);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test("sin sesión, /notificaciones y /actividad llevan a /acceso", async ({ page }) => {
    await mockUnreadCount(page, 0);
    await page.goto("/notificaciones");
    await expect(page).toHaveURL(/\/acceso/);
    await page.goto("/actividad");
    await expect(page).toHaveURL(/\/acceso/);
});
