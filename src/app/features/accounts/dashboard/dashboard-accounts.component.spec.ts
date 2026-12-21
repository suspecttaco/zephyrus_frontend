import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardAccountsComponent } from "./dashboard-accounts.component";
import {
    card,
    EFECTIVO,
    emptySummary,
    fullSummary,
    NOMINA,
    ORO,
    overdueCard,
    payableCard,
    settledCard,
    VISA,
} from "./dashboard-fixtures";
import type { DashboardAccounts, DashboardCard } from "./dashboard-model";

function setup(accounts: DashboardAccounts, cards: readonly DashboardCard[] = [card()], canWrite = true) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DashboardAccountsComponent);
    fixture.componentRef.setInput("accounts", accounts);
    fixture.componentRef.setInput("cards", cards);
    fixture.componentRef.setInput("today", "2026-12-12");
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        text: () => spacedText(el),
        sections: () =>
            [...el.querySelectorAll("[data-testid^='type-section-']")].map((section) =>
                section.getAttribute("data-testid")?.replace("type-section-", ""),
            ),
    };
}

function withItems(patches: Record<string, Record<string, unknown>>): DashboardAccounts {
    const base = fullSummary().accounts;
    return { ...base, items: base.items.map((item) => ({ ...item, ...(patches[item.id] ?? {}) })) };
}

const second = (): DashboardAccounts["items"][number] => ({
    ...fullSummary().accounts.items[2],
    id: ORO,
    name: "Oro",
});

describe("DashboardAccountsComponent: secciones", () => {
    it("encabezado «Cuentas y tarjetas» con «Administrar» a /cuentas y dos secciones: Crédito y Débito y efectivo", () => {
        const v = setup(fullSummary().accounts);
        expect(query(v.el, "h2").textContent.trim()).toBe("Cuentas y tarjetas");
        expect(query(v.el, "[data-testid='manage-accounts']").getAttribute("href")).toBe("/cuentas");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-accounts-title");
        expect(v.sections()).toEqual(["CREDIT", "DEBIT_CASH"]);
        const headings = [...v.el.querySelectorAll("h3")].map((h) => spacedText(h));
        expect(headings).toEqual(["Crédito · 25% usado ($2,500.00 este mes)", "Débito (1) y efectivo (1)"]);
    });

    it("sin tarjetas solo queda la sección de débito, sin conteo de cuentas", () => {
        const base = fullSummary().accounts;
        const v = setup({ ...base, items: [base.items[0], { ...base.items[0], id: "otra", name: "Ahorro" }] }, []);
        expect(v.sections()).toEqual(["DEBIT_CASH"]);
        expect(spacedText(query(v.el, "h3"))).toBe("Débito (2)");
    });

    it("la cabecera de Crédito dice solo lo que vence si no hay porcentaje y suma todas las tarjetas", () => {
        const base = fullSummary().accounts;
        const accounts = { ...base, creditUtilizationPercent: null, items: [...base.items, second()] };
        const cards = [card(), card({ accountId: ORO, name: "Oro", dueThisMonthInCents: 5_000 })];
        const v = setup(accounts, cards);
        expect(spacedText(query(v.el, "[data-testid='credit-heading']"))).toBe("· $2,550.00 este mes");
    });

    it("no hay «Por tarjeta» ni «Tus tarjetas»; la barra de tres tramos vive en la propia tarjeta", () => {
        const v = setup(withItems({ [VISA]: { owedToMeInCents: 100_000, ownShareInCents: 270_000 } }), [
            card({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
        ]);
        expect(v.text()).not.toContain("Por tarjeta");
        expect(v.text()).not.toContain("Tus tarjetas");
        expect(v.el.querySelector("[data-testid='your-cards']")).toBeNull();
        const bars = v.el.querySelectorAll("zx-dashboard-credit-card-row zx-split-bar");
        expect(bars).toHaveLength(1);
        expect(v.el.querySelectorAll("zx-split-bar")).toHaveLength(1);
    });

    it("las tarjetas se ordenan por fecha límite de pago", () => {
        const base = fullSummary().accounts;
        const accounts = { ...base, items: [...base.items, second()] };
        const cards = [
            card({ accountId: VISA, currentPaymentDueDate: "2026-12-30" }),
            card({ accountId: ORO, name: "Oro", currentPaymentDueDate: "2026-12-20" }),
        ];
        const v = setup(accounts, cards);
        const credit = query(v.el, "[data-testid='type-section-CREDIT']");
        const names = [...credit.querySelectorAll("zx-dashboard-credit-card-row a")]
            .filter((a) => a.getAttribute("href")?.startsWith("/cuentas/"))
            .map((a) => a.textContent.trim());
        expect(names).toEqual(["Oro", "Visa Clásica"]);
    });
});

describe("DashboardAccountsComponent: estado cerrado de las tarjetas", () => {
    const twoCards = () => {
        const base = fullSummary().accounts;
        return { ...base, items: [...base.items, second()] };
    };
    const names = (el: HTMLElement) =>
        [...query(el, "[data-testid='type-section-CREDIT']").querySelectorAll("zx-dashboard-credit-card-row a")]
            .filter((a) => a.getAttribute("href")?.startsWith("/cuentas/"))
            .map((a) => a.textContent.trim());

    it("el estado por pagar va primero y la tarjeta ya pagada (payable 0) después, aunque su fecha sea anterior", () => {
        const cards = [
            payableCard({ accountId: VISA, statementDueDate: "2026-12-26", daysUntilStatementDue: 14 }),
            settledCard({
                accountId: ORO,
                name: "Oro",
                currentPaymentDueDate: "2026-12-14",
                nextPaymentDueDate: "2027-01-14",
            }),
        ];
        expect(names(setup(twoCards(), cards).el)).toEqual(["Visa Clásica", "Oro"]);
    });

    it("un estado vencido sin pagar encabeza el orden", () => {
        const cards = [
            payableCard({ accountId: VISA, statementDueDate: "2026-12-26" }),
            overdueCard({ accountId: ORO, name: "Oro" }),
        ];
        expect(names(setup(twoCards(), cards).el)).toEqual(["Oro", "Visa Clásica"]);
    });

    it("cada tarjeta decide su botón: «Pagar» con por pagar, vencido o deuda cargada y «Cortes» solo sin deuda", () => {
        const cards = [payableCard({ accountId: VISA }), settledCard({ accountId: ORO, name: "Oro" })];
        const v = setup(twoCards(), cards);
        const rows = [...v.el.querySelectorAll("zx-dashboard-credit-card-row")];
        const byName = (name: string) => rows.find((row) => spacedText(row).includes(name));
        expect(byName("Visa Clásica")?.querySelector("[data-testid='card-pay-link']")).not.toBeNull();
        expect(byName("Visa Clásica")?.querySelector("[data-testid='card-cutoffs-link']")).toBeNull();
        expect(byName("Oro")?.querySelector("[data-testid='card-pay-link']")).not.toBeNull();
        expect(byName("Oro")?.querySelector("[data-testid='card-cutoffs-link']")).toBeNull();
        TestBed.resetTestingModule();
        const overdue = setup(twoCards(), [overdueCard({ accountId: VISA })]);
        expect(overdue.el.querySelector("[data-testid='card-pay-link']")).not.toBeNull();
        TestBed.resetTestingModule();
        const noDebt = twoCards();
        const clear = setup(
            {
                ...noDebt,
                items: noDebt.items.map((item) => (item.id === ORO ? { ...item, usedCreditInCents: 0 } : item)),
            },
            [settledCard({ accountId: ORO, usedCreditInCents: 0, totalDebtInCents: 0, ownShareInCents: 0 })],
        );
        const oro = [...clear.el.querySelectorAll("zx-dashboard-credit-card-row")].find((row) =>
            spacedText(row).includes("Oro"),
        );
        expect(oro?.querySelector("[data-testid='card-pay-link']")).toBeNull();
        expect(oro?.querySelector("[data-testid='card-cutoffs-link']")).not.toBeNull();
    });

    it("«este mes» de Crédito suma el payable del mes con el vencido incluido y no el de payable 0", () => {
        const cards = [
            payableCard({ accountId: VISA }),
            overdueCard({ accountId: ORO, name: "Oro" }),
            settledCard({ accountId: "otra" }),
        ];
        const v = setup(twoCards(), cards);
        expect(spacedText(query(v.el, "[data-testid='credit-heading']"))).toBe("· 25% usado ($3,400.00 este mes)");
    });
});

describe("DashboardAccountsComponent: filas de débito y efectivo", () => {
    it("cada fila enlaza al detalle y muestra nombre, tipo de la cuenta de débito y saldo, débito primero y luego efectivo", () => {
        const v = setup(fullSummary().accounts);
        const links = [...v.el.querySelectorAll("li > a[href^='/cuentas/']")];
        expect(links.map((a) => a.getAttribute("href"))).toEqual([`/cuentas/${NOMINA}`, `/cuentas/${EFECTIVO}`]);
        expect(spacedText(links[0])).toBe("Nómina BBVA Cuenta de débito $18,450.00");
        expect(spacedText(links[1])).toBe("Efectivo $1,550.00");
    });

    it("un saldo negativo lleva signo y tono de error", () => {
        const v = setup(withItems({ [NOMINA]: { balanceInCents: -12_345 } }));
        const link = query(v.el, `a[href='/cuentas/${NOMINA}']`);
        expect(link.textContent).toContain("-$123.45");
        expect(link.innerHTML).toContain("text-error");
    });

    it("no hay línea «Te deben» por cuenta aunque haya por cobrar", () => {
        const v = setup(withItems({ [NOMINA]: { owedToMeInCents: 30_000 }, [EFECTIVO]: { owedToMeInCents: 30_000 } }));
        expect(v.el.querySelectorAll("[data-testid='account-owed']")).toHaveLength(0);
        expect(v.text()).not.toContain("Te deben");
    });
});

describe("DashboardAccountsComponent: tarjetas", () => {
    it("la tarjeta de crédito usa la fila fusionada con su tarjeta de resumen", () => {
        const v = setup(fullSummary().accounts);
        const rows = v.el.querySelectorAll("zx-dashboard-credit-card-row");
        expect(rows).toHaveLength(1);
        expect(spacedText(rows[0])).toContain("Visa Clásica");
        expect(spacedText(rows[0])).toContain("Deuda $3,700.00");
    });
});

describe("DashboardAccountsComponent: estados y entrada", () => {
    it("sin cuentas: estado vacío con «Crear cuenta» solo para quien escribe", () => {
        const writer = setup(emptySummary().accounts, [], true);
        expect(query(writer.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes cuentas");
        const create = [...writer.el.querySelectorAll("zx-empty-state a")].find(
            (a) => a.textContent.trim() === "Crear cuenta",
        );
        expect(create?.getAttribute("href")).toBe("/(modal:cuenta/nueva)");
        expect(writer.sections()).toEqual([]);
        TestBed.resetTestingModule();
        const reader = setup(emptySummary().accounts, [], false);
        expect(reader.el.querySelector("zx-empty-state a")).toBeNull();
        expect(reader.text()).toContain("Aún no tienes cuentas");
    });

    it("una sola cuenta deja una sola sección y una sola fila", () => {
        const base = fullSummary().accounts;
        const v = setup({ ...base, items: [base.items[0]] }, []);
        expect(v.sections()).toEqual(["DEBIT_CASH"]);
        expect(v.el.querySelectorAll("ul[role='list'] > li")).toHaveLength(1);
    });

    it("las filas entran escalonadas con --zx-index continuo entre secciones", () => {
        const v = setup(fullSummary().accounts);
        const rows = [...v.el.querySelectorAll<HTMLElement>("ul[role='list'] > li")];
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
        expect(rows.every((row) => row.classList.contains("zx-item-in"))).toBe(true);
    });

    it("las tarjetas de crédito van en una columna y las demás cuentas en una lista con divisores", () => {
        const v = setup(fullSummary().accounts);
        expect(query(v.el, "[data-testid='type-section-CREDIT'] ul").className).toContain("flex-col");
        expect(query(v.el, "[data-testid='type-section-DEBIT_CASH'] ul").className).toContain("flex-col");
        expect(query(v.el, "[data-testid='type-section-DEBIT_CASH']").className).toContain("border-t");
    });
});
