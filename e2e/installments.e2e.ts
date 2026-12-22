import { expect, test, type Page } from "@playwright/test";
import { isDesktop, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, type SeededAccount } from "./support/accounts";
import { contrast } from "./support/contrast";
import { newUser, registerViaApi } from "./support/users";
import { expectTouchTarget } from "./support/geometry";

type Request = Parameters<typeof registerViaApi>[0];

// El corte nunca cae hoy: estos casos prueban la ventana de pago de un día cualquiera; el día del corte tiene su propio archivo (pay-installment-on-cutoff-day.e2e.ts).
const cutOffDay = () => (Number(civilToday().slice(-2)) === 10 ? 11 : 10);

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const oro = await api.create({
        name: "Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: cutOffDay(),
        paymentDueDays: 20,
    });
    return { user, api, oro };
}

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function seed(api: Awaited<ReturnType<typeof start>>["api"], oro: SeededAccount, description = "Refrigerador") {
    return api.createInstallment({
        accountId: oro.id,
        description,
        totalAmountInCents: 300_000,
        totalInstallments: 6,
    });
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const cards = (page: Page) => page.locator("zx-installment-card");
const card = (page: Page, description: string) => cards(page).filter({ hasText: description });
const chip = (page: Page, name: string) => page.getByTestId(`plan-filter-${name.toLowerCase()}`);
const calendarRows = (page: Page) => page.locator("zx-installment-calendar ol > li");

function recordAnimations(page: Page) {
    return page.addInitScript(() => {
        const names: string[] = [];
        (window as unknown as { __anim: string[] }).__anim = names;
        document.addEventListener("animationstart", (event) => {
            names.push(event.animationName);
        });
    });
}

const animations = (page: Page) => page.evaluate(() => (window as unknown as { __anim: string[] }).__anim);

async function confirmDialog(page: Page, title: string, button: string) {
    const dialog = page.getByRole(button === "Cancelar plan" ? "alertdialog" : "dialog", { name: title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await expect(dialog).toHaveCount(0);
}

test.describe("compras a plazos: lista y navegación", () => {
    test("/tarjetas redirige a la pestaña de plazos de /movimientos y traduce estado y página", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        await open(page, user, "/tarjetas?cuenta=descartada&estado=terminadas&pagina=1");
        await expect(page).toHaveURL("/movimientos?vista=plazos&estado=terminadas&pagina-plazos=1");
        await expect(page.getByRole("tab", { name: /^Compras a plazos/ })).toHaveAttribute("aria-selected", "true");
    });

    test("sin tarjetas de crédito la pestaña invita a crear una", async ({ page, request }) => {
        const user = await registerViaApi(request, newUser());
        await (await accountsApi(request, user)).create({ name: "Nómina", type: "DEBIT" });
        await mockUnreadCount(page, 0);
        await open(page, user, "/movimientos?vista=plazos");
        await expect(page.getByText("Primero crea una tarjeta de crédito")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("link", { name: "Crear tarjeta de crédito" }).click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
    });

    test("el detalle de cuenta enlaza cada compra desde su pestaña y «Ver todas las tarjetas»", async ({
        page,
        request,
    }) => {
        const { user, api, oro } = await start(page, request);
        const refri = await seed(api, oro);
        await open(page, user, `/cuentas/${oro.id}?vista=plazos`);
        if ((page.viewportSize()?.width ?? 0) >= 768) {
            await expect(page.getByRole("heading", { name: /^Compras a plazos de/ })).toBeVisible();
        }
        await page
            .getByTestId(/^purchase-detail(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(page).toHaveURL(new RegExp(`/tarjetas/${refri.id}$`));
        await page.goBack();
        if ((page.viewportSize()?.width ?? 0) >= 768) {
            await page.getByTestId("all-cards-link").click();
            await expect(page).toHaveURL("/movimientos?vista=plazos");
            await expect(cards(page)).toHaveCount(1);
        } else {
            await expect(page.getByTestId("all-cards-link")).toBeHidden();
        }
    });
});

const dialog = (page: Page) => page.getByRole("dialog", { name: "Nueva compra a plazos" });
const months = (page: Page) => page.getByLabel("Número de mensualidades");

async function openPurchaseModal(page: Page, oro: SeededAccount) {
    await page.goto(`/movimientos(modal:tarjeta/${oro.id}/nueva-compra)?vista=plazos`);
    await expect(dialog(page)).toBeVisible();
}

async function openDetailOf(page: Page, description: string) {
    await card(page, description)
        .getByRole("link", { name: /Ver detalle/ })
        .click();
    await expect(page.getByRole("heading", { name: description, level: 1 })).toBeVisible();
}

test.describe("compras a plazos: alta", () => {
    test("el resumen en vivo calcula la mensualidad y el registro cierra el modal con la lista al día", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await openPurchaseModal(page, oro);
        await expect(page).toHaveURL(`/movimientos(modal:tarjeta/${oro.id}/nueva-compra)?vista=plazos`);
        await expect(page.getByRole("radio")).toHaveCount(0);
        await expect(months(page)).toHaveValue("6");
        const summary = page.getByTestId("live-summary");
        await expect(summary).toContainText("Escribe el monto para ver la mensualidad.");
        await page.getByLabel("Descripción").fill("Refrigerador");
        await page.getByLabel("Monto total").fill("3,000");
        await expect(summary).toContainText("6 mensualidades de $500.00");
        await expect(summary).toContainText("Deuda a reservar: $3,000.00");
        await page.getByRole("group", { name: "Plazos comunes" }).getByRole("button", { name: "12 meses" }).click();
        await expect(months(page)).toHaveValue("12");
        await expect(summary).toContainText("12 mensualidades de $250.00");
        await page.getByRole("button", { name: "Aumentar mensualidades" }).click();
        await expect(summary).toContainText("13 mensualidades de $230.77");
        await months(page).fill("6");
        await months(page).blur();
        await expect(summary).toContainText("6 mensualidades de $500.00");
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(toast(page, "Compra a plazos registrada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/movimientos?vista=plazos");
        await expect(card(page, "Refrigerador")).toBeVisible();
        await openDetailOf(page, "Refrigerador");
        await expect(page.getByRole("heading", { name: "Calendario de mensualidades" })).toBeVisible();
        await expect(calendarRows(page)).toHaveCount(6);
        await expect(calendarRows(page).first()).toContainText("Próxima");
        await expect(calendarRows(page).first()).toContainText("$500.00");
        await expect(calendarRows(page).nth(1)).toContainText("Por cargar");
        await expect(page.locator("zx-installment-calendar")).toContainText(
            "Fechas previstas según el corte de la tarjeta",
        );
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("desde la pestaña de plazos de la tarjeta el modal se abre sobre ella y la lista se actualiza al registrar", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await page.goto(`/cuentas/${oro.id}?vista=plazos`);
        await page
            .getByTestId(/^new-purchase(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(dialog(page)).toBeVisible();
        await expect(page).toHaveURL(`/cuentas/${oro.id}(modal:tarjeta/${oro.id}/nueva-compra)?vista=plazos`);
        await page.getByLabel("Descripción").fill("Laptop");
        await page.getByLabel("Monto total").fill("12,000");
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/cuentas/${oro.id}?vista=plazos`);
        await expect(page.locator("zx-card-installment-item").filter({ hasText: "Laptop" }).first()).toBeAttached();
    });

    test("el teclado mueve las mensualidades y el calendario largo muestra una ventana de 12 filas", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await openPurchaseModal(page, oro);
        await page.getByLabel("Descripción").fill("Cocina");
        await page.getByLabel("Monto total").fill("24,000");
        await months(page).fill("24");
        await months(page).press("ArrowUp");
        await expect(months(page)).toHaveValue("25");
        await months(page).press("ArrowDown");
        await expect(page.getByTestId("live-summary")).toContainText("24 mensualidades de $1,000.00");
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await openDetailOf(page, "Cocina");
        await expect(calendarRows(page)).toHaveCount(12);
        const toggle = page.getByRole("button", { name: "Ver las 24 mensualidades" });
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await toggle.click();
        await expect(calendarRows(page)).toHaveCount(24);
        await expect(page.getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
    });

    test("un crédito insuficiente se rechaza con el texto literal, conserva lo escrito y deja el modal abierto", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await openPurchaseModal(page, oro);
        await page.getByLabel("Descripción").fill("Auto");
        await page.getByLabel("Monto total").fill("60,000");
        await expect(page.getByTestId("live-summary")).toContainText(
            "Esta compra excede tu crédito disponible actual.",
        );
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(
            page.getByText("No hay crédito suficiente en «Oro» para reservar $60,000.00. Disponible: $50,000.00."),
        ).toBeVisible();
        await expect(page.getByText("La deuda de la compra es mayor que el crédito disponible.")).toBeVisible();
        await expect(page.getByLabel("Monto total")).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByLabel("Monto total")).toHaveValue("60,000");
        await expect(page.getByLabel("Descripción")).toHaveValue("Auto");
        await expect(dialog(page)).toBeVisible();
        await expect(page).toHaveURL(/\(modal:tarjeta\/[^/]+\/nueva-compra\)/);
    });

    test("con datos inválidos muestra los mensajes y no envía nada; el enlace anterior abre el modal con la lista de tarjetas", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await page.goto("/tarjetas/nueva");
        await expect(page).toHaveURL("/movimientos(modal:compras/nueva)?vista=plazos");
        await expect(page.getByRole("radio", { name: /Oro/ })).toHaveAttribute("aria-checked", "true");
        await page.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(page.getByText("Escribe qué compraste.")).toBeVisible();
        await expect(page.getByText("Escribe un monto mayor que cero, por ejemplo 1,250.50.")).toBeVisible();
        await expect(page.getByLabel("Descripción")).toHaveAttribute("aria-invalid", "true");
        await expect(dialog(page)).toBeVisible();
    });

    test("el enlace anterior con `cuenta` abre el modal de esa tarjeta sobre la lista", async ({ page, request }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await page.goto(`/tarjetas/nueva?cuenta=${oro.id}`);
        await expect(page).toHaveURL(`/movimientos(modal:tarjeta/${oro.id}/nueva-compra)?vista=plazos`);
        await expect(dialog(page)).toBeVisible();
        await expect(page.getByRole("radio")).toHaveCount(0);
    });

    test("Cancelar con cambios pregunta y al descartar vuelve a la lista sin perder el origen", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await openPurchaseModal(page, oro);
        await page.getByLabel("Descripción").fill("Algo");
        await dialog(page).getByRole("button", { name: "Cancelar" }).click();
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar la compra a plazos?" });
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Descartar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/movimientos?vista=plazos");
    });

    test("Escape y el velo cierran sin preguntar y Atrás cierra el modal sin salir de la lista", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await openPurchaseModal(page, oro);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/movimientos?vista=plazos");
        await page
            .getByTestId(/^new-purchase(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(page).toHaveURL("/movimientos(modal:compras/nueva)?vista=plazos");
        await expect(dialog(page)).toBeVisible();
        await page.mouse.click(4, 4);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page
            .getByTestId(/^new-purchase(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(dialog(page)).toBeVisible();
        await page.goBack();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/movimientos?vista=plazos");
    });

    test("en móvil el modal es una hoja inferior de a lo más 92 % del alto y en escritorio un diálogo centrado de 42 rem como máximo", async ({
        page,
        request,
    }) => {
        const { user, oro } = await start(page, request);
        await signIn(page, user);
        await openPurchaseModal(page, oro);
        await page.waitForTimeout(600);
        const box = await dialog(page).boundingBox();
        const viewport = page.viewportSize();
        expect(box).not.toBeNull();
        if (!box || !viewport) {
            return;
        }
        if (viewport.width < 640) {
            expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
            expect(box.height).toBeLessThanOrEqual(viewport.height * 0.92 + 1);
        } else {
            expect(box.width).toBeLessThanOrEqual(42 * 16 + 1);
            expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(10);
        }
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("compras a plazos: acciones", () => {
    test("pagar la mensualidad actualiza las cifras, bloquea el segundo pago y explica por qué", async ({
        page,
        request,
    }) => {
        const { user, api, oro } = await start(page, request);
        await seed(api, oro);
        await open(page, user, "/movimientos?vista=plazos");
        const item = card(page, "Refrigerador");
        await item.getByRole("button", { name: /^Pagar mensualidad/ }).click();
        await confirmDialog(page, "Pagar la mensualidad 1 de 6", "Pagar mensualidad");
        await expect(toast(page, "Mensualidad 1 de 6 pagada: $500.00.")).toBeVisible();
        await expect(item).toContainText("Cubiertas 1 de 6");
        await expect(item).toContainText("$2,500.00");
        await expect(page.locator("zx-installments-summary")).toContainText("$2,500.00");
        const pay = item.getByRole("button", { name: /^Pagar mensualidad/ });
        await expect(pay).toHaveAttribute("aria-disabled", "true");
        await expect(item).toContainText("La mensualidad de este ciclo ya está cargada. Próximo cargo:");
        await pay.click({ force: true });
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await item.getByRole("link", { name: /Ver detalle/ }).click();
        await expect(calendarRows(page).first()).toContainText("Cargada");
        await expect(calendarRows(page).nth(1)).toContainText("Próxima");
    });

    test("«Volver a compras a plazos» regresa a la pestaña de plazos si se llegó desde ella y a la pestaña de plazos de /movimientos si no", async ({
        page,
        request,
    }) => {
        const { user, api, oro } = await start(page, request);
        const refri = await seed(api, oro);
        await open(page, user, `/cuentas/${oro.id}?vista=plazos`);
        await page
            .getByTestId(/^purchase-detail(-compact)?$/)
            .filter({ visible: true })
            .first()
            .click();
        await expect(page).toHaveURL(`/tarjetas/${refri.id}`);
        await expect(page.getByTestId("back-link")).toContainText("Volver a compras a plazos");
        await page.getByTestId("back-link").click();
        await expect(page).toHaveURL(`/cuentas/${oro.id}?vista=plazos`);
        await page.goto(`/tarjetas/${refri.id}`);
        await page.getByTestId("back-link").click();
        await expect(page).toHaveURL("/movimientos?vista=plazos");
    });

    test("rechazar la confirmación no paga nada", async ({ page, request }) => {
        const { user, api, oro } = await start(page, request);
        await seed(api, oro);
        await open(page, user, "/movimientos?vista=plazos");
        await card(page, "Refrigerador")
            .getByRole("button", { name: /^Pagar mensualidad/ })
            .click();
        const dialog = page.getByRole("dialog", { name: "Pagar la mensualidad 1 de 6" });
        await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(card(page, "Refrigerador")).toContainText("Cubiertas 0 de 6");
    });

    test("adelanta por mensualidades hasta liquidar, con el máximo igual a las que faltan", async ({
        page,
        request,
    }) => {
        const { user, api, oro } = await start(page, request);
        await seed(api, oro);
        await recordAnimations(page);
        await open(page, user, "/movimientos?vista=plazos");
        const item = card(page, "Refrigerador");
        const toggle = item.getByTestId("advance");
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect.poll(() => animations(page)).toContain("zx-pane-grow");
        const count = item.getByLabel("Mensualidades a adelantar");
        await expect(item).toContainText("Máximo disponible: 6 de 6");
        await expect(count).toHaveAttribute("aria-valuemax", "6");
        await item.getByRole("button", { name: "Sumar una mensualidad" }).click();
        await expect(item).toContainText(
            "Se cargarán $1,000.00 a «Oro» y se quitan las últimas 2 mensualidades del plan.",
        );
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantaron 2 mensualidades: $1,000.00.")).toBeVisible();
        await expect(item).toContainText("Cubiertas 2 de 6");
        await expect(item).toContainText("Cargadas 0 · Adelantadas 2");
        await expect(count).toHaveCount(0);

        await toggle.click();
        await expect(item).toContainText("Máximo disponible: 4 de 6");
        await count.press("End");
        await expect(count).toHaveValue("4");
        await expect(item.getByRole("button", { name: "Sumar una mensualidad" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
        await expect(item).toContainText("Esto liquida la compra.");
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantaron 4 mensualidades: $2,000.00.")).toBeVisible();
        await expect(page.getByText("No tienes compras a plazos activas")).toBeVisible();
        await chip(page, "Terminadas").click();
        await expect(card(page, "Refrigerador")).toContainText("Liquidada");
    });

    test("el panel de adelantar ocupa el ancho de la tarjeta debajo de las acciones a 360, 768 y 1280 px", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        const { user, api, oro } = await start(page, request);
        await seed(api, oro);
        await open(page, user, "/movimientos?vista=plazos");
        for (const width of [360, 768, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            const item = card(page, "Refrigerador");
            const toggle = item.getByTestId("advance");
            if ((await toggle.getAttribute("aria-expanded")) !== "true") {
                await toggle.click();
            }
            const panel = item.locator("zx-advance-panel");
            await expect(panel).toBeVisible();
            await page.waitForTimeout(500);
            const boxes = await item.evaluate((host) => {
                // El host es un bloque sin relleno: el relleno y el borde están en el article interior.
                const article = host.querySelector("article") ?? host;
                const rect = (el: Element | null) => el?.getBoundingClientRect();
                const art = rect(article);
                const style = getComputedStyle(article);
                const inner =
                    (art?.width ?? 0) -
                    parseFloat(style.paddingLeft) -
                    parseFloat(style.paddingRight) -
                    parseFloat(style.borderLeftWidth) -
                    parseFloat(style.borderRightWidth);
                const panelBox = rect(article.querySelector("zx-advance-panel"));
                const actions = rect(article.querySelector("[data-testid='advance']"));
                return {
                    article: art ? { left: art.left, width: art.width, inner } : null,
                    panel: panelBox ? { left: panelBox.left, width: panelBox.width, top: panelBox.top } : null,
                    actionsBottom: actions?.bottom ?? 0,
                };
            });
            expect(boxes.panel?.width ?? 0, `ancho del panel a ${String(width)}`).toBeGreaterThanOrEqual(
                (boxes.article?.inner ?? 0) * 0.98,
            );
            expect(boxes.panel?.top ?? 0, `el panel va bajo las acciones a ${String(width)}`).toBeGreaterThanOrEqual(
                boxes.actionsBottom,
            );
            expect(await overflow(page), `desborde a ${String(width)}`).toBeLessThanOrEqual(0);
        }
    });

    test("adelanta por monto con el abono parcial y respeta el máximo adelantable", async ({ page, request }) => {
        const { user, api, oro } = await start(page, request);
        await api.createInstallment({
            accountId: oro.id,
            description: "Laptop",
            totalAmountInCents: 300_000,
            totalInstallments: 10,
        });
        await open(page, user, "/movimientos?vista=plazos");
        const item = card(page, "Laptop");
        await item.getByRole("button", { name: /^Adelantar/ }).click();
        await item.getByRole("radio", { name: "Por monto" }).click();
        await expect(item).toContainText("Máximo adelantable: $2,700.00");
        const amount = item.getByLabel("Monto a adelantar");
        await amount.fill("3,000");
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(item).toContainText("El monto máximo que se puede adelantar es $2,700.00.");
        await amount.fill("2,600");
        await expect(item).toContainText("Cubre 8 mensualidades completas y deja un abono de $200.00 en la última.");
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantó $2,600.00.")).toBeVisible();
        await expect(item).toContainText("Cubiertas 8 de 10");
        await expect(item).toContainText("Abono de $200.00 en la última mensualidad");
    });

    test("cancelar el plan abona lo cargado como reembolso en los movimientos de la tarjeta", async ({
        page,
        request,
    }) => {
        const { user, api, oro } = await start(page, request);
        const refri = await seed(api, oro);
        await api.payInstallment(refri.id);
        await open(page, user, "/movimientos?vista=plazos");
        const item = card(page, "Refrigerador");
        await item.getByRole("button", { name: /^Cancelar plan/ }).click();
        await confirmDialog(page, "¿Cancelar «Refrigerador»?", "Cancelar plan");
        await expect(
            toast(page, "Plan cancelado. El reembolso aparece en los movimientos de la tarjeta."),
        ).toBeVisible();
        await expect(card(page, "Refrigerador")).toHaveCount(0);
        await expect(page.locator("[aria-live='polite']").filter({ hasText: "0 compras" })).toBeVisible();
        await page.goto(`/cuentas/${oro.id}`);
        await expect(
            page.locator("zx-account-movement-row").filter({ hasText: "Reembolso: Refrigerador" }),
        ).toBeVisible();
    });

    test("«Conservar plan» no cancela", async ({ page, request }) => {
        const { user, api, oro } = await start(page, request);
        await seed(api, oro);
        await open(page, user, "/movimientos?vista=plazos");
        await card(page, "Refrigerador")
            .getByRole("button", { name: /^Cancelar plan/ })
            .click();
        const dialog = page.getByRole("alertdialog", { name: "¿Cancelar «Refrigerador»?" });
        await dialog.getByRole("button", { name: "Conservar plan" }).click();
        await expect(card(page, "Refrigerador")).toContainText("Activa");
    });

    test("desde el detalle se paga, se adelanta y se cancela con el calendario al día", async ({ page, request }) => {
        const { user, api, oro } = await start(page, request);
        const refri = await seed(api, oro);
        await open(page, user, `/tarjetas/${refri.id}`);
        await expect(calendarRows(page)).toHaveCount(6);
        await page.getByRole("button", { name: /^Pagar mensualidad/ }).click();
        await confirmDialog(page, "Pagar la mensualidad 1 de 6", "Pagar mensualidad");
        await expect(calendarRows(page).first()).toContainText("Cargada");
        await expect(page.locator("zx-installment-actions")).toContainText(
            "La mensualidad de este ciclo ya está cargada.",
        );
        await page.getByRole("button", { name: /^Adelantar/ }).click();
        await page.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantó 1 mensualidad: $500.00.")).toBeVisible();
        await expect(calendarRows(page).last()).toContainText("Adelantada");
        await page.getByRole("button", { name: /^Cancelar plan/ }).click();
        await confirmDialog(page, "¿Cancelar «Refrigerador»?", "Cancelar plan");
        await expect(
            page.getByText("Cancelada: se liberó el crédito reservado y se abonó lo ya cargado"),
        ).toBeVisible();
        await expect(page.locator("zx-installment-actions button")).toHaveCount(0);
        await expect(calendarRows(page).nth(1)).toContainText("Cancelada");
        await page.getByRole("link", { name: "Ver movimientos de la tarjeta" }).click();
        await expect(page).toHaveURL(`/cuentas/${oro.id}`);
    });

    test("una compra inexistente muestra el aviso sin reintento", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user, "/tarjetas/00000000-0000-4000-8000-000000000000");
        await expect(page.locator("zx-error-state")).toContainText("No encontramos lo que buscas.");
        await expect(page.locator("zx-error-state").getByRole("button")).toHaveCount(0);
        await page.locator("zx-error-state").getByRole("link", { name: "Volver a tarjetas y plazos" }).click();
        await expect(page).toHaveURL("/movimientos?vista=plazos");
    });
});

test.describe("compras a plazos: movimiento, tema y contrato", () => {
    test("con movimiento reducido la lista, el panel y el calendario siguen operables sin traslación", async ({
        page,
        request,
    }) => {
        const { user, api, oro } = await start(page, request);
        const refri = await seed(api, oro);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, user, "/movimientos?vista=plazos");
        const item = cards(page).first();
        const row = page.locator("zx-installments-global-list ul > li").first();
        expect(await row.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
        await item.getByRole("button", { name: /^Adelantar/ }).click();
        const pane = item.locator(".zx-pane").first();
        await expect(pane).toBeVisible();
        expect(await pane.evaluate((el) => getComputedStyle(el).animationName)).toBe("zx-fade-in");
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantó 1 mensualidad: $500.00.")).toBeVisible();
        await page.goto(`/tarjetas/${refri.id}`);
        await expect(calendarRows(page)).toHaveCount(6);
        expect(
            await calendarRows(page)
                .first()
                .evaluate((el) => getComputedStyle(el).transform),
        ).toBe("none");
        await page.goto(`/tarjetas/nueva?cuenta=${oro.id}`);
        await expect(months(page)).toBeVisible();
    });

    test("el pago anima el valor que cambió", async ({ page, request }) => {
        const { user, api, oro } = await start(page, request);
        await seed(api, oro);
        await recordAnimations(page);
        await open(page, user, "/movimientos?vista=plazos");
        await card(page, "Refrigerador")
            .getByRole("button", { name: /^Pagar mensualidad/ })
            .click();
        await confirmDialog(page, "Pagar la mensualidad 1 de 6", "Pagar mensualidad");
        await expect.poll(() => animations(page)).toContain("zx-value-flash");
    });

    for (const dark of [false, true]) {
        test(`la lista, el detalle y el alta no desbordan y se leen en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const { user, api, oro } = await start(page, request);
            const refri = await api.createInstallment({
                accountId: oro.id,
                description: "Un refrigerador con un nombre bastante largo para probar el ajuste de línea de la lista",
                totalAmountInCents: 300_000,
                totalInstallments: 6,
            });
            await api.advanceInstallments(refri.id, { count: 1 });
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user, "/movimientos?vista=plazos");
            await expect(cards(page)).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const item = cards(page).first();
            const surface = await item.locator("article").evaluate((el) => getComputedStyle(el).backgroundColor);
            const figure = item.locator("span.font-mono").first();
            const color = await figure.evaluate((el) => getComputedStyle(el).color);
            expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
            const badge = item.locator("zx-badge").first();
            const pill = await badge.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(pill.color, pill.background)).toBeGreaterThanOrEqual(4.5);
            for (const control of [item.getByRole("button", { name: /^Pagar mensualidad/ }), chip(page, "Activas")]) {
                await expectTouchTarget(control, { axis: "height" });
            }
            if (!isDesktop(page)) {
                const frame = await item.locator("article").evaluate((el) => {
                    const box = el.getBoundingClientRect();
                    return { left: box.left, right: box.right };
                });
                const boxes = await item.locator("button, [data-testid='view-detail']").evaluateAll((els) =>
                    els.map((el) => {
                        const box = el.getBoundingClientRect();
                        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
                    }),
                );
                expect(boxes.length).toBeGreaterThanOrEqual(4);
                for (const box of boxes) {
                    expect(box.left).toBeGreaterThanOrEqual(frame.left - 1);
                    expect(box.right).toBeLessThanOrEqual(frame.right + 1);
                }
                for (const [index, first] of boxes.entries()) {
                    for (const second of boxes.slice(index + 1)) {
                        const apart =
                            first.right <= second.left + 1 ||
                            second.right <= first.left + 1 ||
                            first.bottom <= second.top + 1 ||
                            second.bottom <= first.top + 1;
                        expect(apart).toBe(true);
                    }
                }
            }
            await item.getByRole("button", { name: /^Adelantar/ }).click();
            await expect(item.getByLabel("Mensualidades a adelantar")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);

            await page.goto(`/tarjetas/${refri.id}`);
            await expect(calendarRows(page)).toHaveCount(6);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const rowSurface = await page
                .locator("zx-installment-calendar section")
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            const amountColor = await calendarRows(page)
                .nth(1)
                .locator("span.font-mono")
                .evaluate((el) => getComputedStyle(el).color);
            expect(contrast(amountColor, rowSurface)).toBeGreaterThanOrEqual(4.5);

            await openPurchaseModal(page, oro);
            await page.getByLabel("Monto total").fill("90,000");
            await expect(page.getByTestId("live-summary")).toContainText("Deuda a reservar: $90,000.00");
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const preview = await page.getByTestId("live-summary").evaluate((el) => ({
                color: getComputedStyle(el.querySelector("p") ?? el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(preview.color, preview.background)).toBeGreaterThanOrEqual(4.5);
        });
    }

    test("el backend responde 409 credit_limit_exceeded con el disponible y 409 conflict al pagar dos veces", async ({
        page,
        request,
    }) => {
        const { api, oro } = await start(page, request);
        const first = await seed(api, oro);
        const tooBig = await api.tryInstallment({
            accountId: oro.id,
            description: "Casa",
            totalAmountInCents: 9_000_000,
            totalInstallments: 6,
            monthlyPaymentInCents: 1_500_000,
        });
        expect(tooBig.status).toBe(409);
        expect(tooBig.body.error?.code).toBe("credit_limit_exceeded");
        expect(tooBig.body.error?.details?.[0]).toMatchObject({
            field: "amountInCents",
            availableInCents: 5_000_000 - 300_000,
        });
        await api.payInstallment(first.id);
        const second = await request.post(`/api/v1/compras-plazos/${first.id}/pagar`, {
            headers: { Authorization: `Bearer ${api.token}` },
            data: {},
        });
        expect(second.status()).toBe(409);
        expect(((await second.json()) as { error: { code: string } }).error.code).toBe("conflict");
        const mismatch = await api.tryInstallment({
            accountId: oro.id,
            description: "Raro",
            totalAmountInCents: 100_000,
            totalInstallments: 3,
            monthlyPaymentInCents: 33_333,
        });
        expect(mismatch.status).toBe(400);
        expect(mismatch.body.error?.details?.[0]).toMatchObject({
            field: "monthlyPaymentInCents",
            message: "Must equal the total amount divided by the installments, rounded up.",
        });
    });
});
