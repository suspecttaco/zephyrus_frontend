import { expect, test, type Page } from "@playwright/test";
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
