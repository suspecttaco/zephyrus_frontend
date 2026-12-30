import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const WIDTHS = [360, 412, 768, 1280, 1440, 1920];

// Línea base medida en la ronda de pagos recurrentes + 5 %.
const CAPS: Record<string, Record<number, number>> = {
    lista: { 360: 1586, 412: 1536, 768: 1474, 1280: 1369, 1440: 1369, 1920: 1369 },
    calendario: { 360: 945, 412: 945, 768: 1416, 1280: 1256, 1440: 1256, 1920: 1256 },
    detalle: { 360: 1880, 412: 1880, 768: 2749, 1280: 2607, 1440: 2607, 1920: 2607 },
};

// Contenedor del mockup (max-w-6xl + relleno), medido en las pantallas de pagos recurrentes.
const MAX_CONTENT = 1280;

// Diálogo centrado de tamaño 2xl: 672 px de ancho; el alto tope de cada modal es su medida a 900 px de alto de ventana + 5 %.
// «Transferir» se queda en 868 px porque el marco limita a 100dvh - 2rem.
const DIALOG_WIDTH = 672;

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function seed(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const visa = await api.create({
        name: "Visa Oro",
        type: "CREDIT",
        creditLimitInCents: 4_000_000,
        cutOffDay: dayOfMonth(civilToday(5)),
        paymentDueDays: 20,
    });
    const nomina = await api.create({ name: "Nómina Ana", type: "DEBIT" });
    const internet = await api.createRecurring({
        name: "Internet",
        amountInCents: 59_900,
        accountId: visa.id,
        payDay: dayOfMonth(civilToday()),
        category: "UTILITIES",
        processingDays: 2,
    });
    await api.createRecurring({
        name: "Gimnasio",
        amountInCents: 49_900,
        accountId: visa.id,
        payDay: dayOfMonth(civilToday(4)),
        category: "OTHER",
    });
    await api.createRecurring({
        name: "Renta del depa",
        amountInCents: 850_000,
        accountId: nomina.id,
        payDay: dayOfMonth(civilToday(9)),
        category: "RENT",
    });
    return { user, internet };
}

async function measure(page: Page) {
    return page.evaluate(() => {
        const main = document.querySelector("main");
        const box = main?.getBoundingClientRect();
        return {
            docHeight: document.documentElement.scrollHeight,
            viewport: document.documentElement.clientWidth,
            contentWidth: box?.width ?? 0,
        };
    });
}

test.describe("pagos recurrentes: geometría", () => {
    test("medidas de la lista, el calendario y el detalle a cada ancho", async ({ page, request }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(240_000);
        const { user, internet } = await seed(page, request);
        await signIn(page, user);
        const surfaces = [
            {
                name: "lista",
                url: "/pagos-recurrentes",
                ready: page.locator("zx-recurring-card").first(),
            },
            {
                name: "calendario",
                url: "/pagos-recurrentes?vista=calendario",
                ready: page.locator("[data-testid='occurrence-row']").first(),
            },
            {
                name: "detalle",
                url: `/pagos-recurrentes/${internet.id}`,
                ready: page.getByRole("heading", { name: "Ocurrencias" }),
            },
        ];
        const report: string[] = [];
        for (const surface of surfaces) {
            for (const width of WIDTHS) {
                await page.setViewportSize({ width, height: 900 });
                await page.goto(surface.url);
                await expect(surface.ready).toBeVisible();
                await page.waitForTimeout(500);
                const data = await measure(page);
                const line = `${surface.name} ${String(width)}: alto ${String(data.docHeight)}, contenido ${data.contentWidth.toFixed(0)}, desborde ${String(await overflow(page))}`;
                report.push(line);
                console.log(`MEDIDA ${line}`);
                expect(await overflow(page), `desborde de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(0);
                expect(data.contentWidth, `ancho de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(
                    data.viewport,
                );
                expect(data.docHeight, `alto de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(
                    CAPS[surface.name][width],
                );
            }
        }
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

interface Surface {
    name: string;
    url: string;
    ready: (page: Page) => Locator;
    // Tope de alto del documento por ancho: medida de referencia + 5 %.
    caps?: Record<number, number>;
}

async function seedMovements(page: Page, request: Request, count: number, plans: number) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const payroll = await api.create({ name: "Nómina Ana", type: "DEBIT" });
    await api.move(payroll.id, "INCOME", 5_000_000);
    // Los cargos a plazos se fechan a mediodía: con compras de ayer quedan arriba a cualquier hora.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    for (let index = 0; index < count; index += 1) {
        await api.addMovement(payroll.id, {
            type: "EXPENSE",
            amountInCents: 10_000 + index * 100,
            description: `Compra ${String(index + 1)}`,
            date: yesterday,
        });
    }
    const cards = [];
    for (const [name, cutOff] of [
        ["Visa Oro", 5],
        ["Mastercard Azul", 14],
        ["Amex Platino", 21],
    ] as const) {
        cards.push(
            await api.create({
                name,
                type: "CREDIT",
                creditLimitInCents: 4_000_000,
                cutOffDay: dayOfMonth(civilToday(cutOff)),
                paymentDueDays: 20,
            }),
        );
    }
    for (let index = 0; index < plans; index += 1) {
        await api.createInstallment({
            accountId: cards[index % cards.length].id,
            description: `Plan ${String(index + 1)}`,
            totalAmountInCents: 120_000,
            totalInstallments: 6,
        });
    }
    await signIn(page, user);
    return { user, api, payroll, cards };
}

async function runSurfaces(page: Page, surfaces: Surface[], widths: number[], report: string[]) {
    for (const surface of surfaces) {
        for (const width of widths) {
            await page.setViewportSize({ width, height: 900 });
            await page.goto(surface.url);
            await expect(surface.ready(page)).toBeVisible();
            await page.waitForTimeout(500);
            const data = await measure(page);
            const line = `${surface.name} ${String(width)}: alto ${String(data.docHeight)}, contenido ${data.contentWidth.toFixed(0)}, desborde ${String(await overflow(page))}`;
            report.push(line);
            console.log(`MEDIDA ${line}`);
            expect(await overflow(page), `desborde de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(0);
            expect(data.contentWidth, `ancho de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(
                Math.min(data.viewport, MAX_CONTENT),
            );
            const cap = surface.caps?.[width];
            if (cap !== undefined) {
                expect(data.docHeight, `alto de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(cap);
            }
        }
    }
}

test.describe("movimientos, plazos y cortes: geometría", () => {
    // Cada compra añade el egreso de su primera mensualidad: 5 movimientos propios dan las 7 filas que miden los topes.
    test("7 movimientos, dos de ellos de compras a plazos: medidas a cada ancho", async ({ page, request }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(240_000);
        await seedMovements(page, request, 5, 2);
        const report: string[] = [];
        await runSurfaces(
            page,
            [
                {
                    name: "movimientos (7)",
                    url: "/movimientos",
                    ready: (p) => p.locator("zx-account-movement-row").first(),
                    caps: { 360: 1893, 412: 1876, 768: 1955, 1280: 1686, 1440: 1686, 1920: 1686 },
                },
                {
                    name: "plazos (2)",
                    url: "/movimientos?vista=plazos",
                    ready: (p) => p.locator("zx-installment-card").first(),
                    caps: { 360: 2161, 412: 2008, 768: 1554, 1280: 1233, 1440: 1233, 1920: 1233 },
                },
                {
                    name: "cortes (3)",
                    url: "/cortes",
                    ready: (p) => p.getByRole("heading", { name: "Visa Oro" }).first(),
                    caps: { 360: 1554, 412: 1519, 768: 1519, 1280: 1435, 1440: 1435, 1920: 1435 },
                },
            ],
            WIDTHS,
            report,
        );
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });

    test("25 movimientos y 10 compras a plazos: la página trae 20 filas y no crece sin límite", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(240_000);
        await seedMovements(page, request, 25, 10);
        const report: string[] = [];
        await runSurfaces(
            page,
            [
                {
                    name: "movimientos (25)",
                    url: "/movimientos",
                    ready: (p) => p.locator("zx-account-movement-row").first(),
                    caps: { 360: 3581, 412: 3506, 768: 3278, 1280: 3009, 1440: 3009, 1920: 3009 },
                },
                {
                    name: "plazos (10)",
                    url: "/movimientos?vista=plazos",
                    ready: (p) => p.locator("zx-installment-card").first(),
                    caps: { 360: 5971, 412: 5326, 768: 3965, 1280: 3629, 1440: 3629, 1920: 3629 },
                },
            ],
            WIDTHS,
            report,
        );
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto("/movimientos");
        await expect(page.locator("zx-account-movement-row")).toHaveCount(20);
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

test.describe("movimientos y pagos: modales", () => {
    async function modalSurfaces(page: Page, request: Request) {
        const { user, api, payroll, cards } = await seedMovements(page, request, 2, 0);
        const rent = await api.createRecurring({
            name: "Renta del depa",
            amountInCents: 850_000,
            accountId: payroll.id,
            payDay: dayOfMonth(civilToday()),
            category: "RENT",
        });
        return {
            user,
            modals: [
                {
                    name: "nuevo movimiento",
                    url: "/movimientos(modal:movimiento/nuevo)",
                    title: "Nuevo movimiento",
                    cap: 727,
                },
                {
                    name: "transferir",
                    url: "/movimientos(modal:movimiento/nuevo;tipo=TRANSFERENCIA)",
                    title: "Nuevo movimiento",
                    cap: 868,
                },
                {
                    name: "nueva compra a plazos",
                    url: `/movimientos(modal:tarjeta/${cards[0].id}/nueva-compra)?vista=plazos`,
                    title: "Nueva compra a plazos",
                    cap: 690,
                },
                {
                    name: "nuevo pago recurrente",
                    url: "/pagos-recurrentes(modal:pago-recurrente/nuevo)",
                    title: "Nuevo pago recurrente",
                    cap: 809,
                },
                {
                    name: "confirmar pago",
                    url: `/pagos-recurrentes(modal:pago-recurrente/${rent.id}/confirmar)`,
                    title: "Confirmar pago",
                    cap: 735,
                },
            ],
        };
    }

    test("escritorio: tarjeta centrada de 672 px y alto topado por modal; móvil: hoja pegada abajo de a lo más 92 %", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(240_000);
        const { modals } = await modalSurfaces(page, request);
        const report: string[] = [];
        for (const modal of modals) {
            for (const width of [360, 412, 768, 1280, 1440, 1920]) {
                await page.setViewportSize({ width, height: 900 });
                await page.goto(modal.url);
                await expect(page.getByRole("heading", { name: modal.title }).first()).toBeVisible();
                await page.waitForTimeout(500);
                const box = await page.locator("[role='dialog']").evaluate((el) => {
                    const rect = el.getBoundingClientRect();
                    return { width: rect.width, height: rect.height, bottom: rect.bottom };
                });
                const line = `${modal.name} ${String(width)}: modal ${box.width.toFixed(0)}x${box.height.toFixed(0)}, desborde ${String(await overflow(page))}`;
                report.push(line);
                console.log(`MEDIDA ${line}`);
                expect(await overflow(page), `desborde de ${modal.name} a ${String(width)}`).toBeLessThanOrEqual(0);
                if (width < 640) {
                    expect(box.height, `alto de la hoja de ${modal.name} a ${String(width)}`).toBeLessThanOrEqual(
                        900 * 0.92 + 1,
                    );
                    expect(
                        Math.abs(box.bottom - 900),
                        `la hoja de ${modal.name} queda pegada abajo`,
                    ).toBeLessThanOrEqual(1);
                } else {
                    expect(box.width, `ancho del diálogo de ${modal.name} a ${String(width)}`).toBeLessThanOrEqual(
                        DIALOG_WIDTH + 1,
                    );
                    expect(box.height, `alto del diálogo de ${modal.name} a ${String(width)}`).toBeLessThanOrEqual(
                        modal.cap,
                    );
                }
            }
        }
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });

    test("móvil: «x», «Cancelar» y la acción principal del pie miden 44 px", async ({ page, request }, info) => {
        test.skip(info.project.name !== "mobile", "Los objetivos de la hoja solo existen bajo 640 px");
        const { modals } = await modalSurfaces(page, request);
        for (const modal of modals) {
            await page.goto(modal.url);
            await expect(page.getByRole("heading", { name: modal.title }).first()).toBeVisible();
            await page.waitForTimeout(500);
            const heights = await page.locator("[role='dialog']").evaluate((frame) => {
                const height = (label: string) =>
                    [...frame.querySelectorAll("button")]
                        .filter((button) => (button.getAttribute("aria-label") ?? button.textContent).trim() === label)
                        .map((button) => button.getBoundingClientRect().height);
                return { close: height("Cerrar modal"), cancel: height("Cancelar") };
            });
            for (const value of [...heights.close, ...heights.cancel]) {
                expect(value, `objetivo táctil en ${modal.name}`).toBeGreaterThanOrEqual(44);
            }
            expect(heights.close.length + heights.cancel.length, `controles medidos en ${modal.name}`).toBe(2);
        }
    });

    for (const dark of [false, true]) {
        test(`${dark ? "oscuro" : "claro"} y con movimiento reducido: el modal entra con un fundido y sin desbordes`, async ({
            page,
            request,
        }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const { modals } = await modalSurfaces(page, request);
            for (const modal of modals) {
                await page.goto(modal.url);
                await expect(page.getByRole("heading", { name: modal.title }).first()).toBeVisible();
                if (dark) {
                    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
                } else {
                    await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
                }
                const names = await page.evaluate(() => {
                    const animation = (selector: string) => {
                        const el = document.querySelector(selector);
                        return el === null ? null : getComputedStyle(el).animationName;
                    };
                    return {
                        panel: animation("zx-modal-frame"),
                        scrim: animation(".zx-scrim"),
                    };
                });
                expect(names.panel, `animación del modal ${modal.name}`).toBe("zx-fade-in");
                expect(names.scrim, `animación del velo de ${modal.name}`).toBe("zx-fade-in");
                expect(await overflow(page), `desborde de ${modal.name}`).toBeLessThanOrEqual(0);
            }
        });
    }
});
