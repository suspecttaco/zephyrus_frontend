import { expect, test, type Page } from "@playwright/test";
import { isDesktop, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday } from "./support/accounts";
import { contrast } from "./support/contrast";
import {
    CLOSING_MESSAGE,
    CLOSING_NOTICE,
    CYCLE_MESSAGE,
    CYCLE_NOTICE,
    cutOffDayApi,
    cutOffToday,
    nearMidnight,
} from "./support/cutoff-day";
import { expectTouchTarget } from "./support/geometry";
import { peopleApi } from "./support/people";
import { preferencesApi } from "./support/preferences";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const MONTHLY = 50_000;
const NEAR_MIDNIGHT = "faltan menos de 3 minutos para medianoche: el día del corte cambiaría durante la prueba";

async function start(page: Page, request: Request, cutOffDay = cutOffToday()) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const card = await api.create({
        name: "Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay,
        paymentDueDays: 20,
    });
    return { user, api, card, raw: cutOffDayApi(request, api.token) };
}

const seed = (api: Awaited<ReturnType<typeof start>>["api"], accountId: string, description = "Refrigerador") =>
    api.createInstallment({ accountId, description, totalAmountInCents: 300_000, totalInstallments: 6 });

async function open(page: Page, user: Parameters<typeof signIn>[1], url: string) {
    await signIn(page, user);
    await page.goto(url);
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const card = (page: Page, description: string) => page.locator("zx-installment-card").filter({ hasText: description });
const payButton = (scope: ReturnType<typeof card>) => scope.getByRole("button", { name: /^Pagar mensualidad/ });
const legend = (scope: ReturnType<typeof card>) => scope.getByTestId("cycle-legend");

async function confirmPay(page: Page, number: number) {
    const dialog = page.getByRole("dialog", { name: `Pagar la mensualidad ${String(number)} de 6` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Pagar mensualidad", exact: true }).click();
    await expect(dialog).toHaveCount(0);
}

test.describe("pagar mensualidad el día del corte", () => {
    test("33.1 una compra del día del corte se paga ese mismo día y después queda bloqueada con su motivo", async ({
        page,
        request,
    }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro } = await start(page, request);
        const purchase = await seed(api, oro.id);
        expect(purchase.nextChargeDate?.slice(8)).toBe(civilToday().slice(8));
        expect(purchase.nextChargeDate).not.toBe(civilToday());
        await open(page, user, "/tarjetas");
        const item = card(page, "Refrigerador");
        await expect(payButton(item)).toBeVisible();
        await expect(payButton(item)).not.toHaveAttribute("aria-disabled", "true");
        await expect(legend(item)).toHaveCount(0);
        await expectTouchTarget(payButton(item), { axis: "height" });
        await payButton(item).click();
        await confirmPay(page, 1);
        await expect(toast(page, "Mensualidad 1 de 6 pagada: $500.00.")).toBeVisible();
        await expect(item).toContainText("Cubiertas 1 de 6");
        await expect(item).toContainText("$2,500.00");
        await expect(payButton(item)).toHaveAttribute("aria-disabled", "true");
        await expect(legend(item)).toContainText(`${CLOSING_NOTICE} Próximo cargo:`);
        await expect(legend(item)).toHaveAttribute("data-reason", "CHARGED_FOR_CLOSING_CYCLE");
        const described = await payButton(item).getAttribute("aria-describedby");
        expect(await legend(item).getAttribute("id")).toBe(described);
        await payButton(item).click({ force: true });
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(item.getByRole("button", { name: /^Adelantar/ })).not.toHaveAttribute("aria-disabled", "true");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("33.2 lo que predice el botón es lo que responde el servidor", async ({ page, request }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro, raw } = await start(page, request);
        const first = await seed(api, oro.id, "Pagada");
        await seed(api, oro.id, "Sin pagar");
        const other = await api.create({
            name: "Azul",
            type: "CREDIT",
            creditLimitInCents: 5_000_000,
            cutOffDay: cutOffToday() === 10 ? 11 : 10,
            paymentDueDays: 20,
        });
        const regular = await seed(api, other.id, "Otra tarjeta");
        expect((await raw.pay(regular.id)).status).toBe(200);
        expect((await raw.pay(first.id)).status).toBe(200);

        const closing = await raw.pay(first.id);
        expect(closing.status).toBe(409);
        expect(closing.body.error?.code).toBe("conflict");
        expect(closing.body.error?.details?.[0]).toEqual({ field: "installmentPurchase", message: CLOSING_MESSAGE });
        const cycle = await raw.pay(regular.id);
        expect(cycle.status).toBe(409);
        expect(cycle.body.error?.details?.[0]).toEqual({ field: "installmentPurchase", message: CYCLE_MESSAGE });

        await open(page, user, `/tarjetas?cuenta=${oro.id}`);
        await expect(payButton(card(page, "Pagada"))).toHaveAttribute("aria-disabled", "true");
        await expect(legend(card(page, "Pagada"))).toContainText(CLOSING_NOTICE);
        await expect(payButton(card(page, "Sin pagar"))).not.toHaveAttribute("aria-disabled", "true");
        await payButton(card(page, "Sin pagar")).click();
        await confirmPay(page, 1);
        await expect(toast(page, "Mensualidad 1 de 6 pagada: $500.00.")).toBeVisible();

        await page.goto(`/tarjetas?cuenta=${other.id}`);
        await expect(payButton(card(page, "Otra tarjeta"))).toHaveAttribute("aria-disabled", "true");
        await expect(legend(card(page, "Otra tarjeta"))).toContainText(CYCLE_NOTICE);
        await expect(legend(card(page, "Otra tarjeta"))).toHaveAttribute("data-reason", "CYCLE_CHARGED");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("33.3 con el estado desfasado el 409 explica el motivo en español y la compra se actualiza", async ({
        page,
        request,
    }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro, raw } = await start(page, request);
        const purchase = await seed(api, oro.id);
        const stale = await raw.list(oro.id);
        expect((await raw.pay(purchase.id)).status).toBe(200);
        await page.route(/\/api\/v1\/compras-plazos(\?.*)?$/, (route) => route.fulfill({ json: stale }));
        await open(page, user, "/tarjetas");
        const item = card(page, "Refrigerador");
        await expect(payButton(item)).not.toHaveAttribute("aria-disabled", "true");
        await payButton(item).click();
        await confirmPay(page, 1);
        await expect(toast(page, CLOSING_NOTICE)).toBeVisible();
        await expect(page.getByText(CLOSING_MESSAGE)).toHaveCount(0);
        await expect(payButton(item)).toHaveAttribute("aria-disabled", "true");
        await expect(legend(item)).toContainText(CLOSING_NOTICE);
        await expect(item).toContainText("Cubiertas 1 de 6");
    });

    test("33.4 la mensualidad del día del corte cuenta al ciclo que cierra hoy y no cambia la deuda de la cuenta", async ({
        page,
        request,
    }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro, raw } = await start(page, request);
        const purchase = await seed(api, oro.id);
        await api.create({ name: "Nómina", type: "DEBIT" });
        const people = await peopleApi(request, user);
        const contact = await people.createPerson("Sofía Prueba");
        await people.createDebt({
            contactId: contact.id,
            concept: "Mi parte del refrigerador",
            amountInCents: 120_000,
            source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: purchase.id },
        });
        const today = civilToday();
        const beforeSummary = await raw.summary(oro.id);
        const beforeCurrent = await raw.cycle(oro.id);
        const beforeClosing = await raw.cycle(oro.id, today);
        expect(beforeCurrent.projected).toHaveLength(1);
        expect(beforeClosing.totals.chargesInCents).toBe(0);

        expect((await raw.pay(purchase.id)).status).toBe(200);

        const afterClosing = await raw.cycle(oro.id, today);
        expect(afterClosing.cycle.status).toBe("CLOSED");
        expect(afterClosing.totals.chargesInCents).toBe(MONTHLY);
        expect(afterClosing.totals.cycleTotalInCents).toBe(MONTHLY);
        expect(afterClosing.totals.owedFromChargesInCents).toBeGreaterThan(0);
        const afterCurrent = await raw.cycle(oro.id);
        expect(afterCurrent.projected).toHaveLength(0);
        const afterSummary = await raw.summary(oro.id);
        expect(afterSummary.totalDebtInCents).toBe(beforeSummary.totalDebtInCents);
        expect(afterSummary.owedToMeInCents).toBe(beforeSummary.owedToMeInCents);
        expect(afterSummary.ownShareInCents).toBe(beforeSummary.ownShareInCents);

        await open(page, user, `/cortes/${oro.id}?corte=${today}`);
        await expect(page.getByTestId("total-charges")).toContainText("$500.00");
        await expect(page.getByTestId("total-cycle")).toContainText("$500.00");
        await expect(page.getByTestId("owed-charges")).toBeVisible();
        await expect(page.getByTestId("total-projected")).toContainText("$0.00");
    });

    test("33.5 una mensualidad adelantada no cambia la regla de la programada", async ({ page, request }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro, raw } = await start(page, request);
        const purchase = await seed(api, oro.id);
        await open(page, user, "/tarjetas");
        const item = card(page, "Refrigerador");
        const advance = item.getByRole("button", { name: /^Adelantar/ });
        await expect(advance).not.toHaveAttribute("aria-disabled", "true");
        await advance.click();
        await item.getByRole("button", { name: "Adelantar", exact: true }).click();
        await expect(toast(page, "Se adelantó 1 mensualidad: $500.00.")).toBeVisible();
        await expect(item).toContainText("Cargadas 0 · Adelantadas 1");
        await expect(payButton(item)).not.toHaveAttribute("aria-disabled", "true");
        await expect(advance).not.toHaveAttribute("aria-disabled", "true");
        await expect(legend(item)).toHaveCount(0);
        await payButton(item).click();
        await confirmPay(page, 1);
        await expect(toast(page, "Mensualidad 1 de 6 pagada: $500.00.")).toBeVisible();
        await expect(item).toContainText("Cargadas 1 · Adelantadas 1");
        await expect(advance).not.toHaveAttribute("aria-disabled", "true");
        const current = await raw.purchase(purchase.id);
        expect(current.paidInstallments).toBe(1);
        expect(current.advancedInstallments).toBe(1);
    });

    test("33.5b el servidor acepta pagar el día del corte con un adelanto previo", async ({ page, request }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { api, card: oro, raw } = await start(page, request);
        const purchase = await seed(api, oro.id);
        await api.advanceInstallments(purchase.id, { count: 2 });
        const paid = await raw.pay(purchase.id);
        expect(paid.status).toBe(200);
        expect(paid.body.purchase?.paidInstallments).toBe(1);
        expect(paid.body.purchase?.advancedInstallments).toBe(2);
    });
});

test.describe("pagar mensualidad: bordes del día con el reloj de la página", () => {
    async function staleList(request: Request, page: Page, zone?: string) {
        const { user, api, card: oro, raw } = await start(page, request, 18);
        if (zone !== undefined) {
            await (await preferencesApi(request, user)).set({ timeZone: zone });
        }
        const purchase = await seed(api, oro.id);
        const real = await raw.list(oro.id);
        const patched = {
            ...real,
            data: real.data.map((item) =>
                item.id === purchase.id ? { ...item, paidInstallments: 0, nextChargeDate: "2027-01-18" } : item,
            ),
        };
        await page.route(/\/api\/v1\/compras-plazos(\?.*)?$/, (route) => route.fulfill({ json: patched }));
        return { user };
    }

    const cases = [
        ["America/Mexico_City", undefined, "2026-12-18T05:59:00Z", "2026-12-18T06:00:00Z"],
        ["America/Mazatlan", "America/Mazatlan", "2026-12-18T06:59:00Z", "2026-12-18T07:00:00Z"],
    ] as const;
    for (const [name, zone, before, after] of cases) {
        test(`33.6 en ${name} el botón cambia de estado a la medianoche del corte`, async ({ page, request }) => {
            const { user } = await staleList(request, page, zone);
            await page.clock.setFixedTime(new Date(before));
            await open(page, user, "/tarjetas");
            const item = card(page, "Refrigerador");
            await expect(payButton(item)).toHaveAttribute("aria-disabled", "true");
            await expect(legend(item)).toContainText(CYCLE_NOTICE);
            await page.clock.setFixedTime(new Date(after));
            await page.reload();
            await expect(payButton(card(page, "Refrigerador"))).toBeVisible();
            await expect(payButton(card(page, "Refrigerador"))).not.toHaveAttribute("aria-disabled", "true");
            await expect(legend(card(page, "Refrigerador"))).toHaveCount(0);
        });
    }

    test("33.6b al mismo instante cada zona ve su propio día", async ({ page, request }) => {
        const { user } = await staleList(request, page, "America/Mazatlan");
        await page.clock.setFixedTime(new Date("2026-12-18T06:30:00Z"));
        await open(page, user, "/tarjetas");
        await expect(payButton(card(page, "Refrigerador"))).toHaveAttribute("aria-disabled", "true");
    });
});

test.describe("pagar mensualidad: movimiento y tema", () => {
    test("33.7 con movimiento reducido la leyenda aparece sin traslación y se lee", async ({ page, request }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro, raw } = await start(page, request);
        const purchase = await seed(api, oro.id);
        await raw.pay(purchase.id);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, user, "/tarjetas");
        const note = legend(card(page, "Refrigerador"));
        await expect(note).toContainText(CLOSING_NOTICE);
        expect(await note.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
        await expect(note).toBeVisible();
    });

    test("33.7b la leyenda lleva la animación de entrada del sistema", async ({ page, request }) => {
        test.skip(nearMidnight(), NEAR_MIDNIGHT);
        const { user, api, card: oro, raw } = await start(page, request);
        const purchase = await seed(api, oro.id);
        await raw.pay(purchase.id);
        await open(page, user, "/tarjetas");
        const note = legend(card(page, "Refrigerador"));
        await expect(note).toBeVisible();
        expect(await note.evaluate((el) => el.classList.contains("zx-content-in"))).toBe(true);
    });

    for (const dark of [false, true]) {
        test(`33.7c la leyenda del día de corte cumple contraste AA en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            test.skip(nearMidnight(), NEAR_MIDNIGHT);
            const { user, api, card: oro, raw } = await start(page, request);
            const purchase = await seed(api, oro.id);
            await raw.pay(purchase.id);
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user, "/tarjetas");
            const item = card(page, "Refrigerador");
            const note = legend(item);
            await expect(note).toBeVisible();
            const surface = await item.locator("article").evaluate((el) => getComputedStyle(el).backgroundColor);
            const color = await note.evaluate((el) => getComputedStyle(el).color);
            expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            if (!isDesktop(page)) {
                const box = await note.boundingBox();
                expect(box?.width ?? 0).toBeLessThanOrEqual(412);
            }
        });
    }
});
