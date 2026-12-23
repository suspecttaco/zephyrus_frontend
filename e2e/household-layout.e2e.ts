import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { seedBalancesScenario, seedTriangle, type Scenario } from "./support/balances";
import type { SeededExpense } from "./support/expenses";
import { groupsApi, idOf } from "./support/groups";
import { collectViaApi, createDebtViaApi } from "./support/household-debts";
import { peopleApi } from "./support/people";
import { createViaApi, transitionViaApi } from "./support/settlements";
import { shoppingApi } from "./support/shopping-lists";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const WIDTHS = [412, 768, 1280, 1440, 1920];

type WidthCaps = Partial<Record<number, number>>;

// `content` compara el alto del primer al último texto de `main`: con poco contenido `docHeight` es el piso del viewport (900 px) y oculta el crecimiento.
interface Caps {
    doc?: WidthCaps;
    content?: WidthCaps;
}

interface Surface {
    name: string;
    url: string;
    ready: (page: Page) => Locator;
    caps?: Caps;
}

const mainContent = (page: Page) => page.locator("main");

// Solo mide: cada línea «MEDIDA» alimenta los topes que fija cada ronda; aquí nada falla por alto o por banda.
// «desborde» vale -15 desde 1280 px (barra de desplazamiento): solo > 0 es desborde real.
// La banda ignora lo que vive dentro de contenedores con desplazamiento horizontal propio, que se extienden fuera de la ventana por diseño.
async function measure(page: Page) {
    return page.evaluate(() => {
        const main = document.querySelector("main");
        const root = document.documentElement;
        const viewport = root.clientWidth;
        const rects: { top: number; bottom: number; left: number; right: number }[] = [];
        for (const element of Array.from(main?.querySelectorAll("*") ?? [])) {
            const style = getComputedStyle(element);
            if (style.visibility === "hidden" || style.display === "none") {
                continue;
            }
            const scroller = element.parentElement?.closest("*");
            let inScroller = false;
            for (let up: Element | null = scroller ?? null; up && up !== main; up = up.parentElement) {
                const overflowX = getComputedStyle(up).overflowX;
                if ((overflowX === "auto" || overflowX === "scroll") && up.scrollWidth > up.clientWidth) {
                    inScroller = true;
                    break;
                }
            }
            if (inScroller) {
                continue;
            }
            const own = Array.from(element.childNodes).some((node) => node.nodeType === 3 && node.textContent?.trim());
            const leaf = own || ["IMG", "INPUT", "SELECT", "TEXTAREA", "BUTTON", "SVG"].includes(element.tagName);
            if (!leaf) {
                continue;
            }
            const box = element.getBoundingClientRect();
            if (box.width > 0 && box.height > 0) {
                rects.push({
                    top: box.top + window.scrollY,
                    bottom: box.bottom + window.scrollY,
                    left: box.left,
                    right: box.right,
                });
            }
        }
        rects.sort((a, b) => a.top - b.top);
        let reach = rects[0]?.bottom ?? 0;
        let widestGap = 0;
        for (const box of rects) {
            widestGap = Math.max(widestGap, box.top - reach);
            reach = Math.max(reach, box.bottom);
        }
        const left = Math.min(...rects.map((box) => box.left), viewport);
        const right = Math.max(...rects.map((box) => box.right), 0);
        return {
            contentHeight: Math.round(reach - (rects[0]?.top ?? 0)),
            docHeight: root.scrollHeight,
            overflow: root.scrollWidth - viewport,
            leftBand: Math.round(left),
            rightBand: Math.round(viewport - right),
            widestGap: Math.round(widestGap),
        };
    });
}

async function measureSurfaces(target: Page, surfaces: Surface[], report: string[]) {
    for (const surface of surfaces) {
        for (const width of WIDTHS) {
            await target.setViewportSize({ width, height: 900 });
            await target.goto(surface.url);
            await expect(surface.ready(target).first()).toBeVisible();
            await target.waitForLoadState("networkidle");
            await target.waitForTimeout(500);
            const data = await measure(target);
            const line = `${surface.name} ${String(width)}: alto ${String(data.docHeight)}, contenido ${String(data.contentHeight)}, banda ${String(data.leftBand)}/${String(data.rightBand)}, hueco ${String(data.widestGap)}, desborde ${String(data.overflow)}`;
            report.push(line);
            console.log(`MEDIDA ${line}`);
            const docCap = surface.caps?.doc?.[width];
            if (docCap !== undefined) {
                expect(data.docHeight, `${surface.name} a ${String(width)} px (documento)`).toBeLessThanOrEqual(docCap);
            }
            const contentCap = surface.caps?.content?.[width];
            if (contentCap !== undefined) {
                expect(data.contentHeight, `${surface.name} a ${String(width)} px (contenido)`).toBeLessThanOrEqual(
                    contentCap,
                );
            }
            if (surface.caps) {
                expect(data.overflow, `${surface.name} a ${String(width)} px`).toBeLessThanOrEqual(0);
            }
        }
    }
}

async function seedHousehold(page: Page, request: Request) {
    const s: Scenario = await seedBalancesScenario(request, page, { reaRole: "READER" });
    await seedTriangle(s);
    const listed = (await s.expenses.ana.list(s.group.id)).data as (SeededExpense & { description: string })[];
    const rent = listed.find((item) => item.description === "Renta");
    if (!rent) {
        throw new Error("Sin el gasto «Renta»");
    }
    const expense = rent;
    const settlement = await createViaApi(request, s.luis, {
        groupId: s.group.id,
        fromUserId: s.luis.id,
        toUserId: s.ana.id,
        amountInCents: 2500,
    });
    expect(settlement.status, "siembra de la liquidación").toBe(201);
    const debt = await createDebtViaApi(request, s.ana, {
        groupId: s.group.id,
        debtorId: s.mariana.id,
        concept: "Parte del súper",
        amountInCents: 4000,
        source: { type: "EXPENSE", expenseId: expense.id },
    });
    expect(debt.status, "siembra de la deuda del hogar").toBe(201);
    const shopping = await shoppingApi(request, s.ana);
    const list = await shopping.createList(s.group.id, "Despensa de la semana");
    await shopping.addItem(list.id, { name: "Huevos", quantity: 2, estimatedPriceInCents: 3500 });
    await shopping.addItem(list.id, { name: "Pan de caja", quantity: 1, estimatedPriceInCents: 4500 });
    const accounts = await accountsApi(request, s.ana);
    const nomina = await accounts.create({ name: "Nómina Ana", type: "DEBIT" });
    await accounts.move(nomina.id, "INCOME", 1_000_000);
    const people = await peopleApi(request, s.ana);
    const marta = await people.createPerson("Tía Marta", "marta@example.com");
    const personal = await people.createDebt({
        contactId: marta.id,
        concept: "Préstamo para la colegiatura",
        amountInCents: 300_000,
        source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 300_000, description: "Colegiatura" },
    });
    return { s, expense, settlement, debt, list, marta, personal };
}

test.describe("hogar: línea base de geometría", () => {
    test("medidas de las 17 vistas y de las 10 pantallas de formulario a cada ancho", async ({
        page,
        request,
        browser,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(900_000);
        const { s, expense, settlement, debt, list, marta, personal } = await seedHousehold(page, request);
        const empty = await registerViaApi(request, newUser("Eva Vacía"));
        const surfaces: Surface[] = [
            { name: "grupos", url: "/grupo", ready: mainContent },
            { name: "grupo", url: `/grupo/${s.group.id}`, ready: mainContent },
            { name: "gastos", url: "/gastos-grupo", ready: mainContent },
            { name: "gasto", url: `/gastos-grupo/${expense.id}`, ready: mainContent },
            { name: "balances", url: "/balances", ready: mainContent },
            { name: "mi-parte", url: "/balances/mi-parte", ready: mainContent },
            { name: "liquidaciones", url: "/liquidaciones", ready: mainContent },
            { name: "liquidacion", url: `/liquidaciones/${settlement.id}`, ready: mainContent },
            { name: "deudas", url: "/deudas", ready: mainContent },
            { name: "deuda", url: `/deudas/${debt.id}`, ready: mainContent },
            { name: "por-cobrar", url: "/contactos/deudas", ready: mainContent },
            { name: "deuda-personal", url: `/contactos/deudas/${personal.id}`, ready: mainContent },
            { name: "contactos", url: "/contactos", ready: mainContent },
            { name: "contacto", url: `/contactos/${marta.id}`, ready: mainContent },
            { name: "listas", url: "/listas", ready: mainContent },
            { name: "lista", url: `/listas/${list.id}`, ready: mainContent },
            { name: "formulario-grupo", url: "/grupo/nuevo", ready: mainContent },
            { name: "formulario-grupo-editar", url: `/grupo/${s.group.id}/editar`, ready: mainContent },
            { name: "formulario-miembro", url: `/grupo/${s.group.id}/miembros/nuevo`, ready: mainContent },
            { name: "formulario-gasto", url: "/gastos-grupo/nuevo", ready: mainContent },
            { name: "formulario-gasto-editar", url: `/gastos-grupo/${expense.id}/editar`, ready: mainContent },
            { name: "formulario-liquidacion", url: "/liquidaciones/nueva", ready: mainContent },
            { name: "formulario-deuda-hogar", url: "/deudas/nueva", ready: mainContent },
            { name: "formulario-contacto", url: "/contactos/nueva", ready: mainContent },
            { name: "formulario-contacto-editar", url: `/contactos/${marta.id}/editar`, ready: mainContent },
            { name: "formulario-deuda-personal", url: "/contactos/deudas/nueva", ready: mainContent },
        ];
        const report: string[] = [];
        const measureAll = (target: Page, list_: Surface[]) => measureSurfaces(target, list_, report);
        await signIn(page, s.ana);
        await measureAll(page, surfaces);

        const second = await browser.newContext({ baseURL: info.project.use.baseURL });
        const other = await second.newPage();
        await mockUnreadCount(other, 0);
        await signIn(other, empty);
        await measureAll(other, [{ name: "grupos-vacio", url: "/grupo", ready: mainContent, caps: EMPTY_CAPS }]);
        await second.close();

        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

// Topes = medida + 5 %. Documento donde crece sobre el viewport; contenido donde el documento mide solo 900 px.
const LIST_CAPS: Record<number, Caps> = {
    1: { content: { 412: 378, 768: 317, 1280: 317, 1440: 317, 1920: 317 } },
    3: {
        doc: { 412: 1076 },
        content: { 412: 826, 768: 544, 1280: 317, 1440: 317, 1920: 317 },
    },
    25: { doc: { 412: 4941, 768: 2717, 1280: 1949, 1440: 1949, 1920: 1949 } },
};
const EMPTY_CAPS: Caps = { content: { 412: 485, 768: 348, 1280: 348, 1440: 348, 1920: 348 } };
const DETAIL_CAPS: Record<"four" | "thirty", Caps> = {
    four: { doc: { 412: 1305, 768: 1168, 1280: 994, 1440: 994, 1920: 994 } },
    thirty: { doc: { 412: 5345, 768: 4007, 1280: 3833, 1440: 3833, 1920: 3833 } },
};

test.describe("hogar: medidas de grupos y miembros", () => {
    test("alto de /grupo con 1, 3 y 25 grupos y de /grupo/:id con 4 y 30 miembros, con topes", async ({
        request,
        browser,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(900_000);
        const report: string[] = [];
        const roster: { user: TestUser; id: string }[] = [];
        for (let index = 1; index <= 29; index++) {
            const user = await registerViaApi(request, newUser(`Miembro ${String(index)}`));
            roster.push({ user, id: await idOf(request, user) });
        }
        const lists: [number, string][] = [
            [1, "grupos-1"],
            [3, "grupos-3"],
            [25, "grupos-25"],
        ];
        const measureAs = async (user: TestUser, surfaces: Surface[]) => {
            const context = await browser.newContext({ baseURL: info.project.use.baseURL });
            const target = await context.newPage();
            await mockUnreadCount(target, 0);
            await signIn(target, user);
            await measureSurfaces(target, surfaces, report);
            await context.close();
        };
        for (const [count, name] of lists) {
            const owner = await registerViaApi(request, newUser(`Dueña ${String(count)}`));
            const api = await groupsApi(request, owner);
            for (let index = 1; index <= count; index++) {
                await api.create(`Grupo ${String(index).padStart(2, "0")}`);
            }
            await measureAs(owner, [{ name, url: "/grupo", ready: mainContent, caps: LIST_CAPS[count] }]);
        }
        const owner = await registerViaApi(request, newUser("Dueña de miembros"));
        const api = await groupsApi(request, owner);
        const four = await api.create("Cuatro miembros");
        const thirty = await api.create("Treinta miembros");
        for (const [index, member] of roster.entries()) {
            await api.addMember(thirty.id, member.id);
            if (index < 3) {
                await api.addMember(four.id, member.id);
            }
        }
        await measureAs(owner, [
            { name: "grupo-4", url: `/grupo/${four.id}`, ready: mainContent, caps: DETAIL_CAPS.four },
            { name: "grupo-30", url: `/grupo/${thirty.id}`, ready: mainContent, caps: DETAIL_CAPS.thirty },
        ]);
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

async function seedSharedExpenses(s: Scenario, count: number) {
    for (let index = 1; index <= count; index++) {
        await s.expenses.ana.create({
            groupId: s.group.id,
            categoryId: s.categories["Alimentos"] ?? "",
            description: `Gasto ${String(index).padStart(2, "0")}`,
            amountInCents: 1000,
            participants: [s.ana.id, s.luis.id, s.mariana.id],
        });
    }
}

// Topes = medida (con el vínculo «Volver al grupo» desde 768 px) + 5 %, redondeado hacia arriba.
const VOLUME_CAPS = {
    gastos3: { content: { 412: 592, 768: 627, 1280: 627, 1440: 627, 1920: 627 } },
    detalle: { content: { 412: 599, 768: 642, 1280: 642, 1440: 642, 1920: 642 } },
    gastos25: { doc: { 412: 2276, 768: 2318, 1280: 2234, 1440: 2234, 1920: 2234 } },
    balances25: { doc: { 412: 1921, 768: 1734, 1280: 1192, 1440: 1192, 1920: 1192 } },
    balances30: { doc: { 412: 1961, 768: 1774, 1280: 1192, 1440: 1192, 1920: 1192 } },
    miParte30: { doc: { 412: 2981, 768: 2977, 1280: 2679, 1440: 2679, 1920: 2679 } },
} satisfies Record<string, Caps>;

test.describe("hogar: medidas de gastos y balances con volumen", () => {
    test("alto de la lista, el detalle, Balances y Mi parte con 3, 25 y 30 gastos de tres participantes", async ({
        page,
        request,
        browser,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(900_000);
        const report: string[] = [];
        const seedExpenses = seedSharedExpenses;
        const measureAs = async (user: TestUser, surfaces: Surface[]) => {
            const context = await browser.newContext({ baseURL: info.project.use.baseURL });
            const target = await context.newPage();
            await mockUnreadCount(target, 0);
            await signIn(target, user);
            await measureSurfaces(target, surfaces, report);
            await context.close();
        };

        const few = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedExpenses(few, 3);
        const first = (await few.expenses.ana.list(few.group.id)).data[0];
        await measureAs(few.luis, [
            { name: "gastos-3", url: "/gastos-grupo", ready: mainContent, caps: VOLUME_CAPS.gastos3 },
            { name: "detalle", url: `/gastos-grupo/${first.id}`, ready: mainContent, caps: VOLUME_CAPS.detalle },
        ]);

        const many = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedExpenses(many, 25);
        await measureAs(many.luis, [
            { name: "gastos-25", url: "/gastos-grupo", ready: mainContent, caps: VOLUME_CAPS.gastos25 },
            { name: "balances-25", url: "/balances", ready: mainContent, caps: VOLUME_CAPS.balances25 },
        ]);

        const triangle = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedExpenses(triangle, 30);
        await seedTriangle(triangle);
        await measureAs(triangle.luis, [
            { name: "balances-30", url: "/balances", ready: mainContent, caps: VOLUME_CAPS.balances30 },
            { name: "mi-parte-30", url: "/balances/mi-parte", ready: mainContent, caps: VOLUME_CAPS.miParte30 },
        ]);
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

// Topes = medida de navegador + 5 %, redondeado hacia arriba. El detalle se mide con la referencia de pago «SPEI 1» en el historial.
const SETTLEMENT_CAPS = {
    few: {
        doc: { 412: 1915, 768: 1808, 1280: 1171, 1440: 1171, 1920: 1171 },
        content: { 412: 1659, 768: 1533, 1280: 999, 1440: 999, 1920: 999 },
    },
    detail: {
        doc: { 412: 1732, 768: 1268, 1280: 1169, 1440: 1169, 1920: 1169 },
        content: { 412: 1468, 768: 1003, 1280: 989, 1440: 989, 1920: 989 },
    },
    many: {
        doc: { 412: 4307, 768: 3807, 1280: 2914, 1440: 2914, 1920: 2914 },
        content: { 412: 4051, 768: 3533, 1280: 2724, 1440: 2724, 1920: 2724 },
    },
} satisfies Record<string, Caps>;

test.describe("hogar: medidas de liquidaciones con volumen", () => {
    test("alto de la lista con 3 y 20 liquidaciones con triángulo de tres participantes y del detalle con historial", async ({
        page,
        request,
        browser,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(900_000);
        const report: string[] = [];
        const measureAs = async (user: TestUser, surfaces: Surface[]) => {
            const context = await browser.newContext({ baseURL: info.project.use.baseURL });
            const target = await context.newPage();
            await mockUnreadCount(target, 0);
            await signIn(target, user);
            await measureSurfaces(target, surfaces, report);
            await context.close();
        };
        const seedSettlements = async (s: Scenario, count: number) => {
            const ids: string[] = [];
            for (let index = 1; index <= count; index++) {
                const created = await createViaApi(request, s.mariana, {
                    groupId: s.group.id,
                    fromUserId: s.mariana.id,
                    toUserId: s.ana.id,
                    amountInCents: 100 + index,
                });
                expect(created.status, `siembra de la liquidación ${String(index)}`).toBe(201);
                ids.push(created.id);
            }
            return ids;
        };

        const few = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedSharedExpenses(few, 3);
        await seedTriangle(few);
        const [firstId] = await seedSettlements(few, 3);
        expect((await transitionViaApi(request, few.ana, firstId, "notificada")).status).toBe(200);
        expect((await transitionViaApi(request, few.mariana, firstId, "pagada_en_revision", "SPEI 1")).status).toBe(
            200,
        );
        await measureAs(few.ana, [
            { name: "liquidaciones-3", url: "/liquidaciones", ready: mainContent, caps: SETTLEMENT_CAPS.few },
            {
                name: "liquidacion-detalle",
                url: `/liquidaciones/${firstId}`,
                ready: mainContent,
                caps: SETTLEMENT_CAPS.detail,
            },
        ]);

        const many = await seedBalancesScenario(request, page, { withExpenses: false });
        await seedSharedExpenses(many, 3);
        await seedTriangle(many);
        await seedSettlements(many, 20);
        await measureAs(many.ana, [
            { name: "liquidaciones-20", url: "/liquidaciones", ready: mainContent, caps: SETTLEMENT_CAPS.many },
        ]);
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

// Topes = medida de navegador + 5 %, redondeado hacia arriba (escritorio, ventana de 900 px).
const DEBT_CAPS = {
    list: {
        doc: { 412: 2537, 768: 1836, 1280: 1626, 1440: 1626, 1920: 1626 },
        content: { 412: 2264, 768: 1562, 1280: 1436, 1440: 1436, 1920: 1436 },
    },
    detail: {
        doc: { 412: 1181, 768: 1074, 1280: 969, 1440: 969, 1920: 969 },
        content: { 412: 917, 768: 809, 1280: 788, 1440: 788, 1920: 788 },
    },
    personalList: {
        doc: { 412: 1674, 768: 1368, 1280: 1263, 1440: 1263, 1920: 1263 },
        content: { 412: 1401, 768: 1070, 1280: 1049, 1440: 1049, 1920: 1049 },
    },
    personalDetail: {
        doc: { 412: 1227, 768: 1227, 1280: 1122, 1440: 1122, 1920: 1122 },
        content: { 412: 990, 768: 962, 1280: 941, 1440: 941, 1920: 941 },
    },
} satisfies Record<string, Caps>;

test.describe("hogar: medidas de deudas con volumen", () => {
    test("alto de las deudas del hogar y por cobrar con varias deudas y cobros, y de sus detalles con nota", async ({
        page,
        request,
        browser,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(900_000);
        const report: string[] = [];
        const s = await seedBalancesScenario(request, page);
        const concepts = ["Renta compartida", "Súper de la semana", "Luz y agua", "Internet", "Gas", "Cena del sábado"];
        const debtIds: string[] = [];
        for (const [index, concept] of concepts.entries()) {
            // El servidor limita lo que un gasto admite en deudas: cada deuda cuelga de su propio gasto.
            const paid = await s.expenses.ana.create({
                groupId: s.group.id,
                categoryId: s.categories["Alimentos"] ?? "",
                description: concept,
                amountInCents: 300_000,
                participants: [s.ana.id, s.mariana.id, s.luis.id],
            });
            const created = await createDebtViaApi(request, s.ana, {
                groupId: s.group.id,
                debtorId: index % 2 === 0 ? s.mariana.id : s.luis.id,
                concept,
                amountInCents: 4000 + index * 500,
                notes: index === 0 ? "Se acordó pagar la mitad esta quincena y el resto al cierre de mes." : undefined,
                source: { type: "EXPENSE", expenseId: paid.id },
            });
            expect(created.status, `siembra de la deuda ${concept}`).toBe(201);
            debtIds.push(created.id);
        }
        for (const id of debtIds.slice(0, 2)) {
            expect((await collectViaApi(request, s.ana, id, 1000)).status).toBe(201);
            expect((await collectViaApi(request, s.ana, id, 500)).status).toBe(201);
        }

        const accounts = await accountsApi(request, s.ana);
        const nomina = await accounts.create({ name: "Nómina Ana", type: "DEBIT" });
        await accounts.move(nomina.id, "INCOME", 2_000_000);
        const people = await peopleApi(request, s.ana);
        const marta = await people.createPerson("Tía Marta", "marta@example.com");
        const luis = await people.createPerson("Luis Prieto");
        const personalIds: string[] = [];
        for (const [index, concept] of [
            "Colegiatura",
            "Despensa compartida",
            "Reparación del coche",
            "Boletos",
        ].entries()) {
            const debt = await people.createDebt({
                contactId: index % 2 === 0 ? marta.id : luis.id,
                concept,
                amountInCents: 100_000 + index * 20_000,
                source: {
                    type: "NEW_EXPENSE",
                    accountId: nomina.id,
                    spentInCents: 100_000 + index * 20_000,
                    description: concept,
                },
            });
            personalIds.push(debt.id);
        }
        for (const id of personalIds.slice(0, 2)) {
            expect((await people.collect(id, 10_000, nomina.id, undefined, "Primer abono")).status).toBe(201);
            expect((await people.collect(id, 5_000, nomina.id)).status).toBe(201);
        }

        const context = await browser.newContext({ baseURL: info.project.use.baseURL });
        const target = await context.newPage();
        await mockUnreadCount(target, 0);
        await signIn(target, s.ana);
        await measureSurfaces(
            target,
            [
                { name: "deudas-6", url: "/deudas", ready: mainContent, caps: DEBT_CAPS.list },
                {
                    name: "deuda-con-cobros-y-nota",
                    url: `/deudas/${debtIds[0]}`,
                    ready: mainContent,
                    caps: DEBT_CAPS.detail,
                },
                { name: "por-cobrar-4", url: "/contactos/deudas", ready: mainContent, caps: DEBT_CAPS.personalList },
                {
                    name: "deuda-personal-con-cobros",
                    url: `/contactos/deudas/${personalIds[0]}`,
                    ready: mainContent,
                    caps: DEBT_CAPS.personalDetail,
                },
            ],
            report,
        );
        await context.close();
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});

// Topes = medida de navegador + 5 %.
const SHOPPING_CAPS = {
    lists: {
        doc: { 412: 1792, 768: 1271, 1280: 1145, 1440: 1145, 1920: 1145 },
        content: { 412: 1537, 768: 1015, 1280: 973, 1440: 973, 1920: 973 },
    },
    detail: {
        doc: { 412: 3051, 768: 2484, 1280: 2358, 1440: 2358, 1920: 2358 },
        content: { 412: 2804, 768: 2228, 1280: 2186, 1440: 2186, 1920: 2186 },
    },
    contact: {
        doc: { 412: 1713, 768: 1452, 1280: 1368, 1440: 1368, 1920: 1368 },
        content: { 412: 1439, 768: 1178, 1280: 1178, 1440: 1178, 1920: 1178 },
    },
    contacts: {
        doc: { 412: 2021, 768: 1466, 1280: 1323, 1440: 1323, 1920: 1323 },
        content: { 412: 1749, 768: 1169, 1280: 1110, 1440: 1110, 1920: 1110 },
    },
} satisfies Record<string, Caps>;

test.describe("hogar: medidas de listas y contactos con volumen", () => {
    test("alto de las listas y su detalle con varias listas y productos, y de los contactos y su ficha con deudas y nombres largos", async ({
        page,
        request,
        browser,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(900_000);
        const report: string[] = [];
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        const shopping = await shoppingApi(request, s.ana);
        const buyer = await shoppingApi(request, s.luis);
        const names = [
            "Despensa de la semana",
            "Fiesta de cumpleaños",
            "Material de la escuela",
            "Farmacia",
            "Mercado",
        ];
        const lists = [];
        for (const name of names) {
            lists.push(await shopping.createList(s.group.id, name));
        }
        const detail = lists[0];
        for (let index = 1; index <= 12; index++) {
            const item = await shopping.addItem(detail.id, {
                name: index === 3 ? `Producto con un nombre muy largo ${"x".repeat(60)}` : `Producto ${String(index)}`,
                quantity: (index % 3) + 1,
                estimatedPriceInCents: 1500 * index,
            });
            if (index <= 4) {
                expect((await buyer.purchase(detail.id, item.id, 2000 * index)).status).toBe(200);
            }
        }

        const accounts = await accountsApi(request, s.ana);
        const nomina = await accounts.create({ name: "Nómina Ana", type: "DEBIT" });
        await accounts.move(nomina.id, "INCOME", 5_000_000);
        const people = await peopleApi(request, s.ana);
        const contacts = [];
        for (const name of [
            "Tía Marta",
            "Luis Prieto",
            "Sofía Ramírez",
            "Mario Vega",
            "Contacto con un nombre completo bastante largo para probar el ajuste",
        ]) {
            const slug = name.normalize("NFD").replace(/\p{M}/gu, "").split(" ")[0]?.toLowerCase();
            contacts.push(await people.createPerson(name, `${slug}@example.com`));
        }
        for (const [index, contact] of contacts.entries()) {
            for (let debt = 1; debt <= (index === 0 ? 4 : 1); debt++) {
                const created = await people.createDebt({
                    contactId: contact.id,
                    concept: `Préstamo ${String(debt)}`,
                    amountInCents: 40_000 + index * 10_000 + debt * 1_000,
                    source: {
                        type: "NEW_EXPENSE",
                        accountId: nomina.id,
                        spentInCents: 40_000 + index * 10_000 + debt * 1_000,
                        description: `Préstamo ${String(debt)}`,
                    },
                });
                if (index === 0 && debt === 1) {
                    expect((await people.collect(created.id, 41_000, nomina.id)).status).toBe(201);
                }
            }
        }
        const first = contacts[0];

        const context = await browser.newContext({ baseURL: info.project.use.baseURL });
        const target = await context.newPage();
        await mockUnreadCount(target, 0);
        await signIn(target, s.ana);
        await measureSurfaces(
            target,
            [
                { name: "listas-5", url: "/listas", ready: mainContent, caps: SHOPPING_CAPS.lists },
                { name: "lista-12", url: `/listas/${detail.id}`, ready: mainContent, caps: SHOPPING_CAPS.detail },
                { name: "contactos-5", url: "/contactos", ready: mainContent, caps: SHOPPING_CAPS.contacts },
                {
                    name: "contacto-4-deudas",
                    url: `/contactos/${first.id}`,
                    ready: mainContent,
                    caps: SHOPPING_CAPS.contact,
                },
            ],
            report,
        );
        await context.close();
        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});
