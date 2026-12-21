import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilNoon, civilToday, dayOfMonth } from "./support/accounts";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const inDays = (days: number) => dayOfMonth(civilToday(days));
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Alta deliberadamente fuera de orden alfabético y de tipo: efectivo, tarjetas con distintas fechas límite, débito.
async function seed(request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    const cash = await api.create({ name: "Efectivo", type: "CASH" });
    const visa = await api.create({
        name: "Visa Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: inDays(10),
        paymentDueDays: 5,
    });
    const nomina = await api.create({ name: "Nómina BBVA", type: "DEBIT" });
    const banorte = await api.create({
        name: "Banorte Platino",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: inDays(20),
        paymentDueDays: 1,
    });
    await api.create({ name: "Ahorro viaje", type: "DEBIT" });
    const amex = await api.create({
        name: "Amex Gold",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: inDays(5),
        paymentDueDays: 20,
    });
    const cobre = await api.create({
        name: "Cobre",
        type: "CREDIT",
        creditLimitInCents: 1_000_000,
        cutOffDay: inDays(2),
    });
    await api.move(visa.id, "EXPENSE", 800_000);
    await api.move(banorte.id, "EXPENSE", 300_000);
    return { user, api, cash, nomina, visa, banorte, amex, cobre };
}

async function open(page: Page, user: Awaited<ReturnType<typeof seed>>["user"], url = "/cuentas") {
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    await page.goto(url);
}

const creditTitle = (page: Page) => ((page.viewportSize()?.width ?? 0) < 768 ? "Tarjetas" : "Tarjetas de crédito");
const sectionHeadings = (page: Page) => page.locator("section[data-testid^='type-section-'] h2");
const sectionCounts = (page: Page) =>
    page
        .locator("section[data-testid^='type-section-']")
        .evaluateAll((sections) => sections.map((section) => section.querySelectorAll("zx-account-card").length));
const cardNames = (page: Page) => page.getByRole("article").getByRole("heading", { level: 3 });

async function readerSession(page: Page) {
    await page.route("**/api/v1/auth/me", async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as Record<string, unknown>;
        await route.fulfill({ response, json: { ...body, role: "READER" } });
    });
}

test.describe("lista de cuentas: secciones por tipo y orden", () => {
    test("las cuentas se separan en tarjetas de crédito, cuentas de débito y efectivo con su número y orden interno", async ({
        page,
        request,
    }) => {
        const { user } = await seed(request);
        await open(page, user);
        await expect(sectionHeadings(page)).toHaveText([creditTitle(page), "Cuentas de débito", "Efectivo en mano"], {
            useInnerText: true,
        });
        await expect.poll(() => sectionCounts(page)).toEqual([4, 2, 1]);
        await expect(cardNames(page)).toHaveText([
            "Visa Oro",
            "Banorte Platino",
            "Amex Gold",
            "Cobre",
            "Ahorro viaje",
            "Nómina BBVA",
            "Efectivo",
        ]);
        await expect(page.getByRole("heading", { name: "Mis cuentas privadas", level: 1 })).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("crédito ocupa la primera fila y débito y efectivo quedan debajo", async ({ page, request }) => {
        const { user } = await seed(request);
        await open(page, user);
        await expect(sectionHeadings(page)).toHaveCount(3);
        const tops = await sectionHeadings(page).evaluateAll((nodes) =>
            nodes.map((node) => node.getBoundingClientRect().top),
        );
        expect(tops[1]).toBeGreaterThan(tops[0] ?? 0);
        expect(tops[2]).toBeGreaterThan(tops[0] ?? 0);
    });

    test("solo la tarjeta con corte inminente lleva insignia: los cargos del ciclo abierto no son un pago por vencer", async ({
        page,
        request,
    }) => {
        const { user } = await seed(request);
        await open(page, user);
        const badge = (name: string) => page.getByRole("article").filter({ hasText: name }).getByTestId("due-badge");
        await expect(badge("Visa Oro")).toHaveCount(0);
        await expect(badge("Banorte Platino")).toHaveCount(0);
        await expect(badge("Cobre")).toContainText("Corte en 2 días");
        await expect(badge("Amex Gold")).toHaveCount(0);
        await expect(page.getByRole("article").filter({ hasText: "Nómina BBVA" }).getByTestId("due-badge")).toHaveCount(
            0,
        );
    });

    test("si falla /cuentas/cortes la lista se muestra con aviso, tarjetas por deuda y sin insignias", async ({
        page,
        request,
    }) => {
        const { user } = await seed(request);
        await page.route("**/api/v1/cuentas/cortes", async (route) => {
            await route.fulfill({
                status: 500,
                json: { error: { code: "internal_server_error", message: "x" } },
            });
        });
        await open(page, user);
        const notice = page.getByRole("status").filter({
            hasText: "No pudimos cargar los vencimientos; las tarjetas se ordenan por deuda.",
        });
        await expect(notice).toBeVisible();
        await expect(cardNames(page)).toHaveText([
            "Visa Oro",
            "Banorte Platino",
            "Amex Gold",
            "Cobre",
            "Ahorro viaje",
            "Nómina BBVA",
            "Efectivo",
        ]);
        await expect(page.getByTestId("due-badge")).toHaveCount(0);
    });

    test("eliminar una cuenta conserva el orden de las demás y retira la sección vacía", async ({
        page,
        request,
    }, info) => {
        test.skip(
            info.project.name === "mobile",
            "En móvil las filas de débito y efectivo solo traen «Detalle» (cuentas_m_vil); la baja se hace desde el detalle",
        );
        const { user } = await seed(request);
        await open(page, user);
        await page.getByRole("button", { name: "Eliminar Efectivo" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cuenta" }).click();
        await expect(page.getByRole("heading", { name: "Efectivo", level: 3 })).toHaveCount(0);
        await expect(sectionHeadings(page)).toHaveText([creditTitle(page), "Cuentas de débito"], {
            useInnerText: true,
        });
        await expect.poll(() => sectionCounts(page)).toEqual([4, 2]);
        await expect(cardNames(page)).toHaveText([
            "Visa Oro",
            "Banorte Platino",
            "Amex Gold",
            "Cobre",
            "Ahorro viaje",
            "Nómina BBVA",
        ]);
        await page.getByRole("button", { name: "Eliminar Ahorro viaje" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cuenta" }).click();
        await expect.poll(() => sectionCounts(page)).toEqual([4, 1]);
    });

    test("un lector ve el mismo orden y secciones sin acciones", async ({ page, request }) => {
        const { user } = await seed(request);
        await readerSession(page);
        await open(page, user);
        await expect(sectionHeadings(page)).toHaveText([creditTitle(page), "Cuentas de débito", "Efectivo en mano"], {
            useInnerText: true,
        });
        await expect(page.getByRole("link", { name: "Nueva cuenta" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: /^Editar / })).toHaveCount(0);
        await expect(page.getByRole("button", { name: /^Eliminar / })).toHaveCount(0);
        await expect(page.getByTestId("due-badge").first()).toBeVisible();
    });

    test("con movimiento reducido las tarjetas solo hacen fundido, sin traslación", async ({ page, request }) => {
        const { user } = await seed(request);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, user);
        await expect(cardNames(page)).toHaveCount(7);
        const names = await page
            .locator("zx-account-card")
            .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).animationName));
        expect(new Set(names)).toEqual(new Set(["zx-fade-in"]));
    });

    for (const dark of [false, true]) {
        test(`tema ${dark ? "oscuro" : "claro"}: sin desbordes, insignias legibles y objetivos táctiles del mockup`, async ({
            page,
            request,
        }, testInfo) => {
            const { user } = await seed(request);
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user);
            await expect(cardNames(page)).toHaveCount(7);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            for (const text of ["Corte en 2 días"]) {
                const pill = page.getByTestId("due-badge").filter({ hasText: text });
                const colors = await pill.evaluate((element) => ({
                    color: getComputedStyle(element).color,
                    background: getComputedStyle(element).backgroundColor,
                }));
                expect(contrast(colors.color, colors.background)).toBeGreaterThanOrEqual(4.5);
            }
            // Mockup: iconos de 44 px en móvil y de 36 px desde 768 (se comprimen a lo ancho en la celda 2/12, no a lo alto).
            const iconMin = testInfo.project.name === "mobile" ? 44 : 36;
            await expectTouchTarget(page.getByRole("button", { name: "Eliminar Visa Oro" }), {
                axis: "height",
                minimum: iconMin,
            });
            await expectTouchTarget(page.getByRole("link", { name: "Editar Visa Oro" }), {
                axis: "height",
                minimum: iconMin,
            });
            await testInfo.attach(`lista-${dark ? "oscuro" : "claro"}`, {
                body: await page.screenshot({ fullPage: true }),
                contentType: "image/png",
            });
        });
    }
});

test.describe("detalle de crédito: cabecera, métricas, parcialidades y movimientos", () => {
    test("corte y pago suben a la cabecera, hay tres tarjetas y los movimientos van tras las métricas", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await seed(request);
        await api.addMovement(visa.id, { type: "EXPENSE", amountInCents: 10_000, description: "Gasolina" });
        await open(page, user, `/cuentas/${visa.id}`);
        const header = page.locator("zx-account-detail-header");
        await expect(header.getByRole("heading", { name: "Visa Oro", level: 1 })).toBeVisible();
        await expect(header.locator("zx-badge").first()).toHaveText(/Crédito/);
        await expect(header.getByText("Próximo corte:")).toBeVisible();
        await expect(header.getByText("Fecha límite de pago:")).toBeVisible();
        await expect(header.getByRole("link", { name: "Ver ciclo" })).toBeVisible();
        await expect(header.getByRole("link", { name: "Registrar movimiento" })).toBeVisible();
        await expect(header.getByRole("link", { name: "Pagar tarjeta" })).toBeVisible();

        const metrics = page.getByRole("region", { name: "Resumen de la cuenta" });
        await expect(metrics.getByRole("article")).toHaveCount(3);
        await expect(metrics).toContainText("Deuda cargada");
        await expect(metrics).toContainText("Deuda total");
        await expect(metrics).toContainText("Crédito disponible");
        await expect(metrics).toContainText("Nadie te debe de esta tarjeta");

        const top = (locator: ReturnType<Page["locator"]>) =>
            locator.evaluate((node) => node.getBoundingClientRect().top);
        const [headerTop, metricsTop, installmentsTop, movementsTop] = await Promise.all([
            top(page.getByTestId("cutoff-lines")),
            top(metrics),
            top(page.locator("zx-account-installments")),
            top(page.locator("zx-movements-section")),
        ]);
        expect(headerTop).toBeLessThan(metricsTop);
        expect(metricsTop).toBeLessThan(installmentsTop);
        expect(installmentsTop).toBeLessThan(movementsTop);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("«Registrar movimiento» de la cabecera abre el formulario con la cuenta elegida", async ({
        page,
        request,
    }) => {
        const { user, visa } = await seed(request);
        await open(page, user, `/cuentas/${visa.id}`);
        await page.locator("zx-account-detail-header").getByRole("link", { name: "Registrar movimiento" }).click();
        await expect(page).toHaveURL(new RegExp(`/movimientos/nuevo\\?cuenta=${visa.id}`));
        await expect(page).toHaveTitle("Nuevo movimiento · Zephyrus");
    });

    test("con 3 compras a plazos las parcialidades empiezan plegadas y el botón las abre", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await seed(request);
        for (const description of ["Laptop", "Celular", "Sofá"]) {
            await api.createInstallment({
                accountId: visa.id,
                description,
                totalAmountInCents: 120_000,
                totalInstallments: 6,
            });
        }
        await open(page, user, `/cuentas/${visa.id}`);
        const toggle = page.getByRole("button", { name: /Próximas parcialidades/ });
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await expect(toggle).toContainText("3 compras");
        await expect(page.getByTestId("view-installments")).toHaveCount(0);
        await expectTouchTarget(toggle, { axis: "height" });

        await toggle.focus();
        await page.keyboard.press("Enter");
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(page.getByText("Laptop")).toBeVisible();
        await expect(page.getByTestId("view-installments")).toBeVisible();
        await page.keyboard.press("Space");
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await expect(page.getByText("Laptop")).toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("con 2 compras a plazos las parcialidades están abiertas", async ({ page, request }) => {
        const { user, api, visa } = await seed(request);
        for (const description of ["Laptop", "Celular"]) {
            await api.createInstallment({
                accountId: visa.id,
                description,
                totalAmountInCents: 120_000,
                totalInstallments: 6,
            });
        }
        await open(page, user, `/cuentas/${visa.id}`);
        await expect(page.getByRole("button", { name: /Próximas parcialidades/ })).toHaveAttribute(
            "aria-expanded",
            "true",
        );
        await expect(page.getByText("Laptop")).toBeVisible();
        await expect(page.getByText("Celular")).toBeVisible();
    });

    test("un lector ve la cabecera con corte y pago pero sin acciones", async ({ page, request }) => {
        const { user, visa } = await seed(request);
        await readerSession(page);
        await open(page, user, `/cuentas/${visa.id}`);
        const header = page.locator("zx-account-detail-header");
        await expect(header.getByText("Próximo corte:")).toBeVisible();
        await expect(header.getByRole("link", { name: "Registrar movimiento" })).toHaveCount(0);
        await expect(header.getByRole("link", { name: "Pagar tarjeta" })).toHaveCount(0);
        await expect(header.getByRole("link", { name: /^Editar / })).toHaveCount(0);
        await expect(header.getByRole("button", { name: /^Eliminar / })).toHaveCount(0);
    });

    test("el detalle de débito muestra una sola tarjeta de saldo y sin parcialidades", async ({ page, request }) => {
        const { user, nomina } = await seed(request);
        await open(page, user, `/cuentas/${nomina.id}`);
        await expect(page.getByTestId("balance-card")).toContainText("Saldo disponible");
        await expect(page.getByRole("region", { name: "Resumen de la cuenta" })).toHaveCount(0);
        await expect(page.locator("zx-account-installments")).toHaveCount(0);
        await expect(page.getByTestId("cutoff-lines")).toHaveCount(0);
    });

    for (const dark of [false, true]) {
        test(`tema ${dark ? "oscuro" : "claro"}: cabecera sin desbordes y acciones de 44 px`, async ({
            page,
            request,
        }, testInfo) => {
            const { user, visa } = await seed(request);
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user, `/cuentas/${visa.id}`);
            await expect(page.getByRole("heading", { name: "Visa Oro", level: 1 })).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expectTouchTarget(page.getByRole("link", { name: "Editar Visa Oro" }));
            await expectTouchTarget(page.getByRole("button", { name: "Eliminar Visa Oro" }));
            await expectTouchTarget(page.getByRole("link", { name: "Registrar movimiento" }), { axis: "height" });
            const bar = page.getByRole("progressbar", { name: "Uso del límite" });
            await expect(bar).toHaveAttribute("aria-valuenow", "16");
            const colors = await bar.evaluate((element) => ({
                track: getComputedStyle(element).backgroundColor,
                fill: getComputedStyle(element.children[0]).backgroundColor,
            }));
            expect(contrast(colors.fill, colors.track)).toBeGreaterThanOrEqual(3);
            await testInfo.attach(`detalle-${dark ? "oscuro" : "claro"}`, {
                body: await page.screenshot({ fullPage: true }),
                contentType: "image/png",
            });
        });
    }
});

test.describe("lista de cuentas: aviso de pago según el estado de cuenta", () => {
    async function card(
        page: Page,
        request: Request,
        spec: { name: string; cutOffAgo: number; dueDays: number; charges: { cents: number; daysAgo: number }[] },
    ) {
        const cutOffDay = dayOfMonth(civilToday(-spec.cutOffAgo));
        test.skip(cutOffDay > 28, "El día de corte máximo es 28");
        const user = await registerViaApi(request, newUser());
        const session = await accountsApi(request, user);
        const created = await session.create({
            name: spec.name,
            type: "CREDIT",
            creditLimitInCents: 2_000_000,
            cutOffDay,
            paymentDueDays: spec.dueDays,
        });
        for (const charge of spec.charges) {
            await session.addMovement(created.id, {
                type: "EXPENSE",
                amountInCents: charge.cents,
                description: "Cargo",
                ...(charge.daysAgo > 0 ? { date: civilNoon(-charge.daysAgo) } : {}),
            });
        }
        await open(page, user);
        return page.getByRole("article").filter({ hasText: spec.name }).getByTestId("due-badge");
    }

    test("estado cerrado en cero con cargos del ciclo siguiente: sin aviso de pago", async ({ page, request }) => {
        const badge = await card(page, request, {
            name: "BBVA Azul",
            cutOffAgo: 3,
            dueDays: 20,
            charges: [{ cents: 182_483, daysAgo: 0 }],
        });
        await expect(page.getByRole("heading", { name: "BBVA Azul", level: 3 })).toBeVisible();
        await expect(badge).toHaveCount(0);
    });

    test("estado por pagar: «Vence en N días»", async ({ page, request }) => {
        const badge = await card(page, request, {
            name: "Liverpool",
            cutOffAgo: 10,
            dueDays: 28,
            charges: [{ cents: 150_000, daysAgo: 14 }],
        });
        await expect(badge).toContainText("Vence en 18 días");
    });

    test("estado vencido: «Venció hace N días»", async ({ page, request }) => {
        const badge = await card(page, request, {
            name: "Liverpool",
            cutOffAgo: 10,
            dueDays: 5,
            charges: [{ cents: 150_000, daysAgo: 14 }],
        });
        await expect(badge).toContainText("Venció hace 5 días");
    });
});
