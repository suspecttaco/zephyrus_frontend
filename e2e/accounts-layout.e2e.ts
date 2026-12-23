import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const WIDTHS = [360, 390, 768, 1280, 1440];

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Seis cuentas como el diseño: tres tarjetas, dos de débito y una de efectivo; la tarjeta con deuda lleva cinco movimientos, una compra a plazos y un pago.
async function seed(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const session = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const fresh = await session.create({
        name: "Tarjeta Nueva",
        type: "CREDIT",
        creditLimitInCents: 1_000_000,
        cutOffDay: dayOfMonth(civilToday(9)),
        paymentDueDays: 20,
    });
    const visa = await session.create({
        name: "Visa Oro",
        type: "CREDIT",
        creditLimitInCents: 4_000_000,
        cutOffDay: dayOfMonth(civilToday(5)),
        paymentDueDays: 20,
    });
    const master = await session.create({
        name: "Mastercard Azul",
        type: "CREDIT",
        creditLimitInCents: 2_000_000,
        cutOffDay: dayOfMonth(civilToday(14)),
        paymentDueDays: 15,
    });
    const savings = await session.create({ name: "Ahorro", type: "DEBIT" });
    const payroll = await session.create({ name: "Nómina Ana", type: "DEBIT" });
    const cash = await session.create({ name: "Efectivo", type: "CASH" });
    await session.move(savings.id, "INCOME", 1_200_000);
    await session.move(payroll.id, "INCOME", 2_055_000);
    await session.move(cash.id, "INCOME", 80_000);
    for (let index = 0; index < 5; index += 1) {
        await session.addMovement(payroll.id, {
            type: "EXPENSE",
            amountInCents: 10_000 + index * 500,
            description: `Compra ${String(index + 1)}`,
        });
        await session.addMovement(visa.id, {
            type: "EXPENSE",
            amountInCents: 30_000 + index * 1_000,
            description: `Cargo ${String(index + 1)}`,
        });
    }
    await session.addMovement(master.id, { type: "EXPENSE", amountInCents: 45_000, description: "Cena" });
    const laptop = await session.createInstallment({
        accountId: visa.id,
        description: "Laptop",
        totalAmountInCents: 600_000,
        totalInstallments: 6,
    });
    await session.payCard(visa.id, { sourceAccountId: savings.id, amountInCents: 20_000, description: "Abono" });
    await signIn(page, user);
    return { user, session, fresh, visa, master, savings, payroll, cash, laptop };
}

interface Surface {
    name: string;
    url: string;
    ready: (page: Page) => ReturnType<Page["locator"]>;
    // Tope de alto del documento por ancho: la medida real por 1,05, redondeada a decenas.
    caps?: Record<number, number>;
    // Tope de alto del diálogo centrado (desde 640 px); bajo ese ancho es una hoja que se adapta a su contenido hasta 92 % del alto.
    dialogCap?: number;
}

async function measure(page: Page) {
    return page.evaluate(() => {
        const main = document.querySelector("main");
        const box = main?.getBoundingClientRect();
        const dialog = document.querySelector("[role='dialog']")?.getBoundingClientRect();
        return {
            docHeight: document.documentElement.scrollHeight,
            viewport: document.documentElement.clientWidth,
            contentWidth: box?.width ?? 0,
            dialogWidth: dialog?.width ?? 0,
            dialogHeight: dialog?.height ?? 0,
        };
    });
}

async function surfaces(page: Page, request: Request): Promise<Surface[]> {
    const { visa, payroll, laptop } = await seed(page, request);
    return [
        {
            name: "lista",
            url: "/cuentas",
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 3 }),
            // La app suma el relleno inferior del shell al alto del mockup (1024 a 1280, 1751 a 768); a 768 px se suma además la barra inferior.
            caps: { 360: 1770, 390: 1690, 768: 1930, 1280: 1010, 1440: 1010 },
        },
        {
            name: "detalle de débito",
            url: `/cuentas/${payroll.id}`,
            ready: (p) => p.getByRole("heading", { name: "Nómina Ana", level: 1 }),
            caps: { 360: 1360, 390: 1360, 768: 1350, 1280: 1270, 1440: 1270 },
        },
        {
            name: "ciclo de tarjeta",
            url: `/cuentas/${visa.id}?vista=ciclo`,
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 1 }),
            caps: { 360: 2070, 390: 2070, 768: 2360, 1280: 2070, 1440: 2070 },
        },
        {
            name: "plazos de tarjeta",
            url: `/cuentas/${visa.id}?vista=plazos`,
            ready: (p) => p.getByText("Laptop").filter({ visible: true }).first(),
            caps: { 360: 1520, 390: 1480, 768: 1470, 1280: 1250, 1440: 1250 },
        },
        {
            name: "pagos de tarjeta",
            url: `/cuentas/${visa.id}?vista=pagos`,
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 1 }),
            caps: { 360: 1100, 390: 1100, 768: 1120, 1280: 950, 1440: 950 },
        },
        {
            name: "detalle de compra",
            url: `/tarjetas/${laptop.id}`,
            ready: (p) => p.getByText("Laptop").filter({ visible: true }).first(),
            caps: { 360: 1930, 390: 1860, 768: 1620, 1280: 1410, 1440: 1410 },
        },
        {
            name: "alta de cuenta",
            url: "/cuentas(modal:cuenta/nueva)",
            ready: (p) => p.getByLabel("Nombre de la cuenta"),
            dialogCap: 450,
        },
        {
            name: "edición de cuenta",
            url: `/cuentas/${visa.id}(modal:cuenta/${visa.id}/editar)`,
            ready: (p) => p.getByLabel("Nombre de la cuenta"),
            dialogCap: 780,
        },
        {
            name: "nueva compra a plazos",
            url: `/movimientos(modal:tarjeta/${visa.id}/nueva-compra)?vista=plazos`,
            ready: (p) => p.getByRole("heading", { name: "Nueva compra a plazos" }).first(),
            // Mide 560 px porque la tarjeta fija se dibuja en lectura (antes no se pintaba); tope = medida + 5 %.
            dialogCap: 590,
        },
        {
            name: "pagar tarjeta",
            url: `/cuentas/${visa.id}(modal:tarjeta/${visa.id}/pagar)`,
            ready: (p) => p.getByRole("dialog", { name: "Pagar tarjeta" }),
            dialogCap: 615,
        },
    ];
}

test.describe("cuentas: geometría", () => {
    test("medidas de la lista, los detalles y los formularios a cada ancho", async ({ page, request }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(240_000);
        const all = await surfaces(page, request);
        const report: string[] = [];
        for (const surface of all) {
            for (const width of WIDTHS) {
                await page.setViewportSize({ width, height: 900 });
                await page.goto(surface.url);
                await expect(surface.ready(page)).toBeVisible();
                await page.waitForTimeout(500);
                const data = await measure(page);
                const line = `${surface.name} ${String(width)}: alto ${String(data.docHeight)}, contenido ${data.contentWidth.toFixed(0)}, modal ${data.dialogWidth.toFixed(0)}x${data.dialogHeight.toFixed(0)}, desborde ${String(await overflow(page))}`;
                report.push(line);
                console.log(`MEDIDA ${line}`);
                expect(await overflow(page), `desborde de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(0);
                expect(data.contentWidth, `ancho de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(
                    data.viewport,
                );
                expect(data.dialogHeight, `alto del modal de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(
                    width < 640 ? 900 * 0.92 + 1 : 900,
                );
                if (surface.dialogCap !== undefined && width >= 640) {
                    expect(
                        data.dialogHeight,
                        `alto del diálogo de ${surface.name} a ${String(width)}`,
                    ).toBeLessThanOrEqual(surface.dialogCap);
                }
                const cap = surface.caps?.[width];
                if (cap !== undefined) {
                    expect(data.docHeight, `alto de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(cap);
                }
            }
        }
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

test.describe("cuentas: barra de uso con deudas enormes", () => {
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
        test(`la barra conserva su posición y su ancho con una deuda de siete cifras a ${String(width)} px`, async ({
            page,
            request,
        }) => {
            await page.setViewportSize({ width, height: 900 });
            const user = await registerViaApi(request, newUser());
            const session = await accountsApi(request, user);
            await mockUnreadCount(page, 0);
            // La tercera tarjeta ya cerró su estado: lleva el aviso «Vence en N días» y el importe a pagar.
            for (const [name, spent, cutOff, daysAgo] of [
                ["Tarjeta Chica", 45_000, 9, 0],
                ["Tarjeta Grande", 123_456_789, 9, 0],
                ["Tarjeta Por Pagar", 7_654_321, -14, 20],
            ] as const) {
                const card = await session.create({
                    name,
                    type: "CREDIT",
                    creditLimitInCents: 200_000_000,
                    cutOffDay: dayOfMonth(civilToday(cutOff)),
                    paymentDueDays: 20,
                });
                await session.addMovement(card.id, {
                    type: "EXPENSE",
                    amountInCents: spent,
                    description: "Cargo",
                    ...(daysAgo > 0 ? { date: civilNoon(-daysAgo) } : {}),
                });
            }
            await session.create({ name: "Nómina", type: "DEBIT" });
            await signIn(page, user);
            await page.goto("/cuentas");
            // Los iconos son una fuente de ligaduras: hasta que carga, su texto da cajas de otra altura y los centros se desfasan.
            await expect(page.getByTestId("due-badge")).toHaveCount(1);
            await page.evaluate(() => document.fonts.ready.then(() => undefined));
            // Las filas entran desplazándose: medidas a media animación, cada caja es de un instante distinto.
            await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
            const bars = async () => {
                const boxes: { x: number; width: number; height: number }[] = [];
                for (const name of ["Tarjeta Chica", "Tarjeta Grande", "Tarjeta Por Pagar"]) {
                    const bar = page
                        .locator("zx-account-card", { hasText: name })
                        .locator("[role='progressbar']")
                        .first();
                    await expect(bar).toBeVisible();
                    const box = await bar.boundingBox();
                    if (box === null) {
                        throw new Error(`Sin caja para la barra de ${name}`);
                    }
                    boxes.push({ x: box.x, width: box.width, height: box.height });
                }
                return boxes;
            };
            const [small, ...others] = await bars();
            expect(small.height).toBeCloseTo(8, 1);
            expect(others).toHaveLength(2);
            for (const other of others) {
                expect(Math.abs(other.x - small.x)).toBeLessThanOrEqual(1);
                expect(Math.abs(other.width - small.width)).toBeLessThanOrEqual(1);
                expect(other.height).toBeCloseTo(8, 1);
            }
            await expect(page.getByTestId("due-badge")).toHaveCount(1);
            const card = page.locator("zx-account-card", { hasText: "Tarjeta Chica" });
            const edit = await card.getByRole("link", { name: /^Editar/ }).boundingBox();
            const remove = await card.getByRole("button", { name: /^Eliminar/ }).boundingBox();
            if (edit === null || remove === null) {
                throw new Error("Sin caja para los iconos de la tarjeta");
            }
            expect(Math.abs(edit.y - remove.y)).toBeLessThanOrEqual(1);
            expect(remove.x).toBeGreaterThan(edit.x);
            for (const name of ["Tarjeta Chica", "Tarjeta Grande", "Tarjeta Por Pagar", "Nómina"]) {
                const row = page.locator("zx-account-card", { hasText: name });
                const hasIcons = name !== "Nómina" || width >= 768;
                const controls = [row.getByRole("link", { name: /^Ver detalle/ })];
                if (hasIcons) {
                    controls.push(
                        row.getByRole("link", { name: /^Editar/ }),
                        row.getByRole("button", { name: /^Eliminar/ }),
                    );
                } else {
                    await expect(row.getByRole("link", { name: /^Editar/ })).toHaveCount(0);
                    await expect(row.getByRole("button", { name: /^Eliminar/ })).toHaveCount(0);
                }
                const centers: number[] = [];
                for (const control of controls) {
                    const box = await control.boundingBox();
                    if (box === null) {
                        throw new Error(`Sin caja para un control de ${name}`);
                    }
                    centers.push(box.y + box.height / 2);
                }
                for (const center of centers) {
                    expect(
                        Math.abs(center - centers[0]),
                        `fila de acciones de ${name} a ${String(width)}`,
                    ).toBeLessThanOrEqual(1);
                }
            }
            if (width >= 1024) {
                const first = page.locator("zx-account-card", { hasText: "Tarjeta Chica" }).locator("article");
                const article = await first.boundingBox();
                const track = await first.locator("[role='progressbar']").boundingBox();
                if (article === null || track === null) {
                    throw new Error("Sin caja para la fila de la tarjeta");
                }
                const padding = 24;
                const gap = 16;
                const column = (article.width - 2 * padding - 11 * gap) / 12;
                expect(Math.abs(track.width - (4 * column + 3 * gap))).toBeLessThanOrEqual(1);
            }
            if (width >= 768) {
                const row = await page
                    .locator("zx-account-card", { hasText: "Nómina" })
                    .locator("article")
                    .boundingBox();
                expect(row?.height ?? 0, `alto de la fila de débito a ${String(width)}`).toBeGreaterThanOrEqual(75);
                expect(row?.height ?? 0).toBeLessThanOrEqual(78);
                const credit = await page.locator("[data-testid='type-section-CREDIT']").boundingBox();
                const debit = await page.locator("[data-testid='type-section-DEBIT']").boundingBox();
                if (credit === null || debit === null) {
                    throw new Error("Sin caja para las secciones");
                }
                expect(Math.round(debit.y - (credit.y + credit.height)), `separación a ${String(width)}`).toBe(32);
            }
            if (width >= 1280) {
                const content = await page.locator("zx-accounts-page > div").boundingBox();
                expect(content?.width).toBe(1104);
            }
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        });
    }
});
