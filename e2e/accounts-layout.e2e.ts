import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const WIDTHS = [412, 768, 1280, 1440, 1920];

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
    await session.createInstallment({
        accountId: visa.id,
        description: "Laptop",
        totalAmountInCents: 600_000,
        totalInstallments: 6,
    });
    await session.payCard(visa.id, { sourceAccountId: savings.id, amountInCents: 20_000, description: "Abono" });
    await signIn(page, user);
    return { user, session, fresh, visa, master, savings, payroll, cash };
}

interface Surface {
    name: string;
    url: string;
    ready: (page: Page) => ReturnType<Page["locator"]>;
    // Tope de alto del documento por ancho: la medida real por 1,05, redondeada a decenas.
    caps?: Record<number, number>;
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
    const { visa, payroll } = await seed(page, request);
    return [
        {
            name: "lista",
            url: "/cuentas",
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 3 }),
            caps: { 412: 1880, 768: 1550, 1280: 950, 1440: 950, 1920: 950 },
        },
        {
            name: "detalle de débito",
            url: `/cuentas/${payroll.id}`,
            ready: (p) => p.getByRole("heading", { name: "Nómina Ana", level: 1 }),
        },
        {
            name: "detalle de tarjeta",
            url: `/cuentas/${visa.id}`,
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 1 }),
        },
        {
            name: "ciclo de tarjeta",
            url: `/cortes/${visa.id}`,
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 1 }),
        },
        {
            name: "plazos de tarjeta",
            url: `/tarjetas?cuenta=${visa.id}`,
            ready: (p) => p.getByText("Laptop").first(),
        },
        {
            name: "pagos de tarjeta",
            url: `/cortes/${visa.id}?vista=pagos`,
            ready: (p) => p.getByRole("heading", { name: "Visa Oro", level: 1 }),
        },
        {
            name: "alta de cuenta",
            url: "/cuentas(modal:cuenta/nueva)",
            ready: (p) => p.getByLabel("Nombre de la cuenta"),
        },
        {
            name: "edición de cuenta",
            url: `/cuentas/${visa.id}(modal:cuenta/${visa.id}/editar)`,
            ready: (p) => p.getByLabel("Nombre de la cuenta"),
        },
        {
            name: "nueva compra a plazos",
            url: `/tarjetas/nueva?cuenta=${visa.id}`,
            ready: (p) => p.getByRole("heading", { name: "Nueva compra a plazos" }).first(),
        },
        {
            name: "pagar tarjeta",
            url: `/cortes/${visa.id}/pagar`,
            ready: (p) => p.getByRole("heading", { name: "Pagar tarjeta" }).first(),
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
                    900,
                );
                const cap = surface.caps?.[width];
                if (cap !== undefined) {
                    expect(data.docHeight, `alto de ${surface.name} a ${String(width)}`).toBeLessThanOrEqual(cap);
                }
            }
        }
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});
