import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { contactDebt, householdDebt } from "./support/dashboard";
import { DESKTOP_CONTROL_MIN, expectTouchTarget, TOUCH_TARGET_MIN } from "./support/geometry";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const BLOCKS = [
    "zx-dashboard-balance",
    "zx-dashboard-agenda",
    "zx-dashboard-recent",
    "zx-dashboard-people",
    "zx-dashboard-month-total",
    "zx-dashboard-accounts",
];

// Medido tras el rediseño (cabecera superior, contenedor de 1152 px): 3721, 2289, 1887 (x4); tope = medida x 1,05 redondeada a decenas.
const MAX_HEIGHT: Record<number, number> = { 412: 3910, 768: 2410, 1280: 1990, 1440: 1990, 1536: 1990, 1920: 1990 };
const CONTENT_WIDTH = 1152;
const SIDE_PADDING = 32;
const MAX_GAP = 48;
// A 768 px el desnivel mide 293 con la semilla; un renglón de 16 px más o menos (el título de «Crédito» y las líneas de deuda envuelven según la métrica de la fuente) lo lleva a 309, así que el tope es ese valor x 1,05 redondeado a decenas.
const MAX_COLUMN_DIFF = 320;
// Desde 1280 px las dos columnas 7/5 del mockup miden 317 px de desnivel con la semilla (1280 y 1440; a 768 px, 297); tope = medida x 1,05 redondeada a decenas.
const WIDE_COLUMN_DIFF = 340;
const columnDiffLimit = (width: number) => (width >= 1280 ? WIDE_COLUMN_DIFF : MAX_COLUMN_DIFF);

const board = (page: Page) => page.getByRole("region", { name: "Resumen de tus finanzas" });
const fontsReady = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Semilla de la auditoría del tablero: 4 cuentas, 2 tarjetas, una compra a 6 meses, un recurrente a 2 días, deuda de hogar de 600, deuda de contacto y 10 movimientos.
async function seed(page: Page, request: Request, api?: (session: AccountsApiSession) => Promise<void>) {
    const user = await registerViaApi(request, newUser());
    const session = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const nomina = await session.create({ name: "Nómina", type: "DEBIT" });
    const efectivo = await session.create({ name: "Efectivo", type: "CASH" });
    const visa = await session.create({
        name: "Visa Oro",
        type: "CREDIT",
        creditLimitInCents: 4_000_000,
        cutOffDay: dayOfMonth(civilToday(1)),
        paymentDueDays: 20,
    });
    const oro = await session.create({
        name: "Mastercard",
        type: "CREDIT",
        creditLimitInCents: 2_000_000,
        cutOffDay: dayOfMonth(civilToday(10)),
        paymentDueDays: 15,
    });
    await session.move(nomina.id, "INCOME", 5_000_000);
    await session.move(efectivo.id, "INCOME", 300_000);
    await session.addMovement(visa.id, { type: "EXPENSE", amountInCents: 120_000, description: "Súper" });
    await session.addMovement(oro.id, { type: "EXPENSE", amountInCents: 45_000, description: "Cena" });
    for (let index = 0; index < 6; index += 1) {
        await session.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 10_000 + index * 500,
            description: `Compra ${String(index + 1)}`,
        });
    }
    await session.createInstallment({
        accountId: visa.id,
        description: "Laptop",
        totalAmountInCents: 600_000,
        totalInstallments: 6,
    });
    await session.createRecurring({
        name: "Internet",
        amountInCents: 59_900,
        accountId: visa.id,
        payDay: dayOfMonth(civilToday()),
        category: "UTILITIES",
        processingDays: 2,
    });
    const creditor = await registerViaApi(request, newUser("Beto Casa"));
    await householdDebt(request, creditor, user, 120_000);
    await contactDebt(request, user, efectivo.id, "Tía Marta", 30_000);
    await api?.(session);
    await signIn(page, user);
    await expect(board(page)).toBeVisible();
    return { user, session, visa, oro, nomina };
}

interface Rect {
    name: string;
    left: number;
    right: number;
    top: number;
    bottom: number;
}

async function measure(page: Page) {
    return page.evaluate((selectors) => {
        const region = document.querySelector("[role='region'][aria-label='Resumen de tus finanzas']");
        const regionBox = region?.getBoundingClientRect();
        const rects = selectors.flatMap((name) => {
            const el = document.querySelector(name);
            const box = el?.getBoundingClientRect();
            return box && box.height > 0
                ? [
                      {
                          name,
                          left: box.left,
                          right: box.right,
                          top: box.top + window.scrollY,
                          bottom: box.bottom + window.scrollY,
                      },
                  ]
                : [];
        });
        return {
            docHeight: document.documentElement.scrollHeight,
            viewport: document.documentElement.clientWidth,
            area: document.documentElement.clientWidth,
            boardWidth: regionBox?.width ?? 0,
            rects,
        };
    }, BLOCKS);
}

function analyse(data: Awaited<ReturnType<typeof measure>>) {
    const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
    let widestGap = 0;
    for (const rect of data.rects) {
        const below = data.rects.filter(
            (other) =>
                other !== rect &&
                other.top >= rect.bottom - 1 &&
                overlap(rect.left, rect.right, other.left, other.right) > 2,
        );
        if (below.length > 0) {
            widestGap = Math.max(widestGap, Math.min(...below.map((other) => other.top)) - rect.bottom);
        }
        const beside = data.rects.filter(
            (other) =>
                other !== rect &&
                other.left >= rect.right - 1 &&
                overlap(rect.top, rect.bottom, other.top, other.bottom) > 2,
        );
        if (beside.length > 0) {
            widestGap = Math.max(widestGap, Math.min(...beside.map((other) => other.left)) - rect.right);
        }
    }
    const columns: Rect[][] = [];
    const partial = data.rects.filter((rect) => rect.right - rect.left < data.boardWidth - 2);
    for (const rect of [...partial].sort((a, b) => a.left - b.left || a.top - b.top)) {
        const column = columns.find((items) => Math.abs(items[0].left - rect.left) <= 2);
        if (column) {
            column.push(rect);
        } else {
            columns.push([rect]);
        }
    }
    const bottoms = columns.map((column) => Math.max(...column.map((item) => item.bottom)));
    return {
        columnCount: columns.length,
        widestGap,
        columnDiff: bottoms.length > 1 ? Math.max(...bottoms) - Math.min(...bottoms) : 0,
        blocks: data.rects.map(
            (rect) =>
                `${rect.name.replace("zx-dashboard-", "")}@${String(Math.round(rect.left))}:${String(Math.round(rect.top))}-${String(Math.round(rect.bottom))}`,
        ),
        band: (data.area - data.boardWidth) / data.area,
    };
}

test.describe("inicio: geometría del tablero", () => {
    test("la altura, el ancho del tablero, los huecos y el desnivel de columnas cumplen las metas en cada ancho", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(120_000);
        await seed(page, request);
        const report: string[] = [];
        for (const width of [412, 768, 1280, 1440, 1536, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            await expect(board(page)).toBeVisible();
            await page.waitForTimeout(700);
            await fontsReady(page);
            const data = await measure(page);
            const result = analyse(data);
            report.push(
                `${String(width)}: alto ${String(data.docHeight)}, banda ${(result.band * 100).toFixed(1)} %, ` +
                    `huecos ${result.widestGap.toFixed(0)}, columnas ${String(result.columnCount)}, ` +
                    `desnivel ${result.columnDiff.toFixed(0)} [${result.blocks.join(" ")}]`,
            );
            console.log(`MEDIDA ${report[report.length - 1]}`);
            expect(data.docHeight, `alto a ${String(width)}`).toBeLessThanOrEqual(MAX_HEIGHT[width]);
            expect(data.boardWidth, `ancho del tablero a ${String(width)}`).toBeGreaterThanOrEqual(
                Math.min(CONTENT_WIDTH, data.viewport - SIDE_PADDING) - 1,
            );
            expect(data.boardWidth, `ancho del tablero a ${String(width)}`).toBeLessThanOrEqual(CONTENT_WIDTH + 1);
            expect(result.widestGap, `hueco a ${String(width)}`).toBeLessThanOrEqual(MAX_GAP);
            expect(result.columnDiff, `desnivel a ${String(width)}`).toBeLessThanOrEqual(columnDiffLimit(width));
            expect(await overflow(page), `desborde a ${String(width)}`).toBeLessThanOrEqual(0);
        }
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
        console.log(`MEDIDAS ${report.join(" | ")}`);
    });

    test("desde 768 px el tablero es apertura arriba y dos columnas 7/5 (agenda, recientes y Te deben; Debes y cuentas) sin huecos grandes", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(120_000);
        await seed(page, request);
        const report: string[] = [];
        for (const width of [768, 1280, 1440, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            await expect(board(page)).toBeVisible();
            await expect.poll(async () => analyse(await measure(page)).columnCount).toBe(2);
            await page.waitForTimeout(700);
            await fontsReady(page);
            const box = async (name: string) => {
                const found = await page.locator(name).boundingBox();
                return {
                    x: found?.x ?? -1,
                    width: found?.width ?? 0,
                    top: found?.y ?? -1,
                    bottom: (found?.y ?? 0) + (found?.height ?? 0),
                };
            };
            const balance = await box("zx-dashboard-balance");
            const agenda = await box("zx-dashboard-agenda");
            const recent = await box("zx-dashboard-recent");
            const month = await box("zx-dashboard-month-total");
            const accounts = await box("zx-dashboard-accounts");
            const people = await box("zx-dashboard-people");
            expect(month.x, `derecha a ${String(width)}`).toBeGreaterThan(agenda.x + 1);
            expect(Math.abs(recent.x - agenda.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(accounts.x - month.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(people.x - agenda.x)).toBeLessThanOrEqual(1);
            expect(agenda.top).toBeGreaterThanOrEqual(balance.bottom);
            expect(recent.top).toBeGreaterThanOrEqual(agenda.bottom);
            expect(accounts.top).toBeGreaterThanOrEqual(month.bottom);
            expect(people.top).toBeGreaterThanOrEqual(recent.bottom);
            expect(agenda.width).toBeGreaterThan(month.width);
            const unevenness = Math.abs(people.bottom - accounts.bottom);
            report.push(
                `${String(width)}: desnivel ${unevenness.toFixed(1)}, principal ${agenda.width.toFixed(0)} px, lateral ${month.width.toFixed(0)} px`,
            );
            expect(unevenness, `desnivel a ${String(width)}`).toBeLessThanOrEqual(columnDiffLimit(width));
        }
        console.log(`COLUMNAS ${report.join(" | ")}`);
    });

    test("el orden del DOM es apertura, agenda, recientes, Te deben, Debes y cuentas", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "El orden del DOM es el mismo en ambos proyectos");
        await seed(page, request);
        const order = await board(page).evaluate((region) =>
            [
                ...region.querySelectorAll(
                    "zx-dashboard-balance, zx-dashboard-agenda, zx-dashboard-recent, zx-dashboard-people, zx-dashboard-month-total, zx-dashboard-accounts",
                ),
            ].map((el) => el.tagName.toLowerCase().replace("zx-dashboard-", "")),
        );
        expect(order).toEqual(["balance", "agenda", "recent", "people", "month-total", "accounts"]);
    });

    test("en móvil el orden es apertura, Debes este mes, Agenda, Recientes, Cuentas y Te deben", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "mobile", "El orden de una columna solo se comprueba en el proyecto móvil");
        await seed(page, request);
        const data = await measure(page);
        const order = [...data.rects].sort((a, b) => a.top - b.top).map((rect) => rect.name);
        expect(order).toEqual([
            "zx-dashboard-balance",
            "zx-dashboard-month-total",
            "zx-dashboard-agenda",
            "zx-dashboard-recent",
            "zx-dashboard-accounts",
            "zx-dashboard-people",
        ]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        expect(data.docHeight).toBeLessThanOrEqual(MAX_HEIGHT[412]);
    });

    for (const width of [390, 360]) {
        test(`el tablero móvil sigue las medidas del mockup a ${String(width)} px`, async ({ page, request }, info) => {
            test.skip(info.project.name !== "mobile", "Las medidas móviles se leen en el proyecto móvil");
            await page.setViewportSize({ width, height: 900 });
            await seed(page, request, async (session) => {
                const card = await session.create({
                    name: "Tarjeta Medida",
                    type: "CREDIT",
                    creditLimitInCents: 2_000_000,
                    cutOffDay: dayOfMonth(civilToday(3)),
                    paymentDueDays: 20,
                });
                await session.addMovement(card.id, {
                    type: "EXPENSE",
                    amountInCents: 500_000,
                    description: "Compra",
                    date: civilNoon(-1),
                });
            });
            const hero = page.locator("zx-dashboard-balance");
            await expect(hero).toBeVisible();

            const title = await page.locator("#dash-hero-title").evaluate((el) => {
                const style = getComputedStyle(el);
                return [style.fontSize, style.lineHeight, style.fontWeight, style.letterSpacing];
            });
            expect(title).toEqual(["28px", "34px", "600", "-0.25px"]);

            const sideBySide = async (selector: string) => {
                const boxes = await page.locator(selector).evaluateAll((els) =>
                    els.map((el) => {
                        const r = el.getBoundingClientRect();
                        return { top: Math.round(r.top), left: Math.round(r.left) };
                    }),
                );
                return boxes.length === 2 && boxes[0].top === boxes[1].top && boxes[0].left < boxes[1].left;
            };
            expect(await sideBySide("[data-testid='balance-rings'] > *")).toBe(true);

            const flow = page.getByTestId("flow-percent");
            await expect(flow).toHaveText(/\d+% gastado/);
            const barHeight = await page
                .locator("zx-dashboard-credit-card-row zx-split-bar, zx-dashboard-credit-card-row zx-progress-bar")
                .first()
                .evaluate((el) => el.getBoundingClientRect().height);
            expect(barHeight).toBe(8);

            const padding = await page
                .locator("main")
                .first()
                .evaluate((el) => getComputedStyle(el).paddingBottom);
            expect(padding).toBe("112px");

            const nav = page.locator("zx-bottom-nav");
            const navBox = await nav.evaluate((el) => {
                const style = getComputedStyle(el);
                return { height: el.getBoundingClientRect().height, border: style.borderTopWidth };
            });
            expect(navBox).toEqual({ height: 64, border: "1px" });
            for (const id of [
                "total-net",
                "credit-available",
                "credit-ring-amount",
                "flow-ring-amount",
                "type-box-DEBIT",
                "type-box-CASH",
                "after-month",
            ]) {
                const lines = await page
                    .getByTestId(id)
                    .evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
                expect(lines, `${id} en una sola línea a ${String(width)}`).toBeLessThan(1.5);
            }
            const heroHeight = await hero
                .locator("section")
                .first()
                .evaluate((el) => el.getBoundingClientRect().height);
            expect(heroHeight).toBeLessThanOrEqual(width === 360 ? 500 : 480);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        });
    }

    for (const width of [360, 412, 1280]) {
        test(`tarjeta con nombre largo e importe grande no desborda a ${String(width)} px`, async ({
            page,
            request,
        }) => {
            await page.setViewportSize({ width, height: 900 });
            await seed(page, request, async (session) => {
                const big = await session.create({
                    name: "Tarjeta Platino Internacional Corporativa Extendida Premier",
                    type: "CREDIT",
                    creditLimitInCents: 99_999_999_900,
                    cutOffDay: dayOfMonth(civilToday(3)),
                    paymentDueDays: 20,
                });
                await session.addMovement(big.id, {
                    type: "EXPENSE",
                    amountInCents: 87_654_321_000,
                    description: "Grande",
                    date: civilNoon(-40),
                });
            });
            const card = page.locator("zx-dashboard-credit-card-row", { hasText: "Tarjeta Platino" });
            await expect(card).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const escapes = await card.evaluate((host) => {
                const box = host.getBoundingClientRect();
                return [...host.querySelectorAll("*")].filter((el) => {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1);
                }).length;
            });
            expect(escapes).toBe(0);
            await expectTouchTarget(card.getByTestId("card-pay-link"), {
                minimum: width < 768 ? TOUCH_TARGET_MIN : DESKTOP_CONTROL_MIN,
            });
        });
    }

    test("los botones, pastillas y resúmenes del tablero miden al menos 44 px de alto en móvil", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "mobile", "Los objetivos táctiles se miden en el proyecto móvil");
        await seed(page, request);
        const region = board(page);
        const targets = region
            .locator("button, summary")
            .or(region.getByTestId("card-pay-link"))
            .or(region.getByTestId("card-cutoffs-link"))
            .or(region.getByTestId("agenda-action"))
            .or(region.getByTestId("balances-link"))
            .filter({ visible: true });
        const count = await targets.count();
        expect(count).toBeGreaterThan(5);
        for (let index = 0; index < count; index += 1) {
            await expectTouchTarget(targets.nth(index), { axis: "height" });
        }
    });

    test("el tablero mide 1152 px (max-w-6xl) a 1920 px y /cuentas conserva su ancho de contenido", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Se fija el ancho con setViewportSize");
        await seed(page, request);
        await page.setViewportSize({ width: 1920, height: 900 });
        await expect(board(page)).toBeVisible();
        await expect(page.locator("main")).toHaveAttribute("data-layout", "default");
        const dashboard = await page.locator("zx-dashboard-page").boundingBox();
        expect(Math.round(dashboard?.width ?? 0)).toBe(1152);
        await page.goto("/cuentas");
        const narrow = await page.locator("main").boundingBox();
        expect(narrow?.width ?? 0).toBeLessThanOrEqual(1281);
    });
});

test.describe("inicio: desgloses y petición única", () => {
    test("«Cómo se calcula» se abre con teclado, conserva el foco y movimiento reducido acorta el cuerpo a un fundido", async ({
        page,
        request,
    }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await seed(page, request);
        const summary = page.locator("summary").filter({ hasText: "Cómo se calcula" });
        await summary.focus();
        await expect(summary).toBeFocused();
        await page.keyboard.press("Enter");
        const details = page.locator("details").filter({ has: summary });
        await expect(details).toHaveAttribute("open", "");
        await expect(summary).toBeFocused();
        const animation = await details
            .locator(".zx-details-body")
            .first()
            .evaluate((el) => getComputedStyle(el).animationName);
        expect(["none", "zx-fade-in"]).toContain(animation);
        const duration = await details
            .locator(".zx-details-body")
            .first()
            .evaluate((el) => getComputedStyle(el).animationDuration);
        expect(Number.parseFloat(duration)).toBeLessThanOrEqual(0.2);
        await page.keyboard.press("Space");
        await expect(details).not.toHaveAttribute("open", "");
    });

    test("el tablero se pide una sola vez con upcomingDays=30 aunque se elija 7 y se alterne la ventana", async ({
        page,
        request,
    }) => {
        const calls: string[] = [];
        page.on("request", (req) => {
            const url = new URL(req.url());
            if (url.pathname === "/api/v1/tablero") {
                calls.push(url.search);
            }
        });
        await seed(page, request);
        await page.getByRole("button", { name: "7 días" }).click();
        await page.getByRole("button", { name: "30 días" }).click();
        await page.getByRole("button", { name: "7 días" }).click();
        await expect(page).toHaveURL(/dias=7/);
        expect(calls).toHaveLength(1);
        expect(calls[0]).toContain("upcomingDays=30");
        await page.getByRole("button", { name: "90 días" }).click();
        await expect.poll(() => calls.filter((search) => search.includes("upcomingDays=90")).length).toBe(1);
    });

    test("el estado cerrado por pagar y el ciclo abierto de una tarjeta llevan cada fecha con su propio corte", async ({
        page,
        request,
    }) => {
        const cutOffDay = dayOfMonth(civilToday(-1));
        test.skip(cutOffDay > 28, "El día de corte máximo es 28");
        const fmt = (iso: string) =>
            new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })
                .format(new Date(`${iso}T12:00:00Z`))
                .replace(/\./g, "");
        const addDays = (iso: string, days: number) =>
            new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
        const yesterday = civilToday(-1);
        await seed(page, request, async (session) => {
            const card = await session.create({
                name: "Tarjeta Fechas",
                type: "CREDIT",
                creditLimitInCents: 3_000_000,
                cutOffDay,
                paymentDueDays: 10,
            });
            await session.addMovement(card.id, {
                type: "EXPENSE",
                amountInCents: 70_000,
                description: "Antes del corte",
                date: civilNoon(-3),
            });
        });
        const payment = page
            .locator("zx-dashboard-agenda [data-kind='CARD_PAYMENT']")
            .filter({ hasText: "Tarjeta Fechas" });
        await expect(payment).toContainText(`Estado cerrado el ${fmt(yesterday)}`);
        await expect(payment.getByTestId("agenda-amount")).toHaveText("$700.00");
        const flat = ((await board(page).textContent()) ?? "").replace(/\s+/g, " ").replace(/\./g, "");
        expect(flat).toMatch(/Corte \d{1,2} \p{L}{3,4}, pago \d{1,2} \p{L}{3,4}/u);
        expect(flat).not.toContain(`Corte ${fmt(yesterday)}, pago ${fmt(addDays(yesterday, 10))}`);
    });

    test("con más de 50 pagos próximos las cuotas dicen «Al menos» y declaran hasta qué fecha se cuentan", async ({
        page,
        request,
    }) => {
        test.skip(civilToday(1).slice(0, 7) !== civilToday().slice(0, 7), "Mañana cae en el mes siguiente");
        await page.route("**/api/v1/tablero*", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as {
                upcoming: { items: Record<string, unknown>[]; truncated: boolean };
            };
            const tomorrow = civilToday(1);
            const template = body.upcoming.items.find((item) => item["kind"] === "RECURRING_PAYMENT") ?? {};
            const extra = Array.from({ length: 50 }, (_, index) => ({
                ...template,
                kind: "RECURRING_PAYMENT",
                sourceId: `extra-${String(index)}`,
                description: `Relleno ${String(index)}`,
            }));
            body.upcoming.items = [...body.upcoming.items, ...extra].map((item) => ({
                ...item,
                dueDate: tomorrow,
                daysUntilDue: 1,
                overdue: false,
            }));
            body.upcoming.truncated = true;
            await route.fulfill({ response, json: body });
        });
        await seed(page, request);
        await expect(page.getByTestId("installments-total")).toContainText("Al menos");
        await expect(page.getByTestId("installments-coverage")).toContainText("Hay más de 50 pagos próximos");
    });

    test("el contenedor de la cabecera mide y se ubica igual en /, /cuentas y /movimientos a 1280 y 1920 px", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Se fija el ancho con setViewportSize");
        await seed(page, request);
        for (const width of [1280, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            const boxes: { path: string; x: number; width: number }[] = [];
            for (const path of ["/", "/cuentas", "/movimientos"]) {
                await page.goto(path);
                const inner = page.getByTestId("header-desktop");
                await expect(inner).toBeVisible();
                const box = await inner.boundingBox();
                boxes.push({ path, x: box?.x ?? -1, width: box?.width ?? -1 });
            }
            for (const box of boxes) {
                expect(box.x, `x de la cabecera en ${box.path} a ${String(width)}`).toBe(boxes[0]?.x);
                expect(box.width, `ancho de la cabecera en ${box.path} a ${String(width)}`).toBe(boxes[0]?.width);
            }
            expect(boxes[0]?.width ?? 0, `ancho a ${String(width)}`).toBeLessThanOrEqual(1280);
        }
    });
});
