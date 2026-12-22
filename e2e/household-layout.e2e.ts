import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { seedBalancesScenario, seedTriangle, type Scenario } from "./support/balances";
import type { SeededExpense } from "./support/expenses";
import { createDebtViaApi } from "./support/household-debts";
import { peopleApi } from "./support/people";
import { createViaApi } from "./support/settlements";
import { shoppingApi } from "./support/shopping-lists";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const WIDTHS = [412, 768, 1280, 1440, 1920];

interface Surface {
    name: string;
    url: string;
    ready: (page: Page) => Locator;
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
            docHeight: root.scrollHeight,
            overflow: root.scrollWidth - viewport,
            leftBand: Math.round(left),
            rightBand: Math.round(viewport - right),
            widestGap: Math.round(widestGap),
        };
    });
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
            { name: "por-cobrar", url: "/personas/deudas", ready: mainContent },
            { name: "deuda-personal", url: `/personas/deudas/${personal.id}`, ready: mainContent },
            { name: "contactos", url: "/personas", ready: mainContent },
            { name: "contacto", url: `/personas/${marta.id}`, ready: mainContent },
            { name: "listas", url: "/listas", ready: mainContent },
            { name: "lista", url: `/listas/${list.id}`, ready: mainContent },
            { name: "formulario-grupo", url: "/grupo/nuevo", ready: mainContent },
            { name: "formulario-grupo-editar", url: `/grupo/${s.group.id}/editar`, ready: mainContent },
            { name: "formulario-miembro", url: `/grupo/${s.group.id}/miembros/nuevo`, ready: mainContent },
            { name: "formulario-gasto", url: "/gastos-grupo/nuevo", ready: mainContent },
            { name: "formulario-gasto-editar", url: `/gastos-grupo/${expense.id}/editar`, ready: mainContent },
            { name: "formulario-liquidacion", url: "/liquidaciones/nueva", ready: mainContent },
            { name: "formulario-deuda-hogar", url: "/deudas/nueva", ready: mainContent },
            { name: "formulario-contacto", url: "/personas/nueva", ready: mainContent },
            { name: "formulario-contacto-editar", url: `/personas/${marta.id}/editar`, ready: mainContent },
            { name: "formulario-deuda-personal", url: "/personas/deudas/nueva", ready: mainContent },
        ];
        const report: string[] = [];
        const measureAll = async (target: Page, list_: Surface[]) => {
            for (const surface of list_) {
                for (const width of WIDTHS) {
                    await target.setViewportSize({ width, height: 900 });
                    await target.goto(surface.url);
                    await expect(surface.ready(target).first()).toBeVisible();
                    await target.waitForLoadState("networkidle");
                    await target.waitForTimeout(500);
                    const data = await measure(target);
                    const line = `${surface.name} ${String(width)}: alto ${String(data.docHeight)}, banda ${String(data.leftBand)}/${String(data.rightBand)}, hueco ${String(data.widestGap)}, desborde ${String(data.overflow)}`;
                    report.push(line);
                    console.log(`MEDIDA ${line}`);
                }
            }
        };
        await signIn(page, s.ana);
        await measureAll(page, surfaces);

        const second = await browser.newContext({ baseURL: info.project.use.baseURL });
        const other = await second.newPage();
        await mockUnreadCount(other, 0);
        await signIn(other, empty);
        await measureAll(other, [{ name: "grupos-vacio", url: "/grupo", ready: mainContent }]);
        await second.close();

        info.annotations.push({ type: "medidas", description: report.join(" | ") });
    });
});
