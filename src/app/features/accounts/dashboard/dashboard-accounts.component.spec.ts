import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardAccountsComponent } from "./dashboard-accounts.component";
import { card, EFECTIVO, emptySummary, fullSummary, NOMINA, ORO, VISA } from "./dashboard-fixtures";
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

describe("DashboardAccountsComponent: secciones por tipo", () => {
    it("encabezado «Cuentas y tarjetas» con «Administrar» a /cuentas y una sección por tipo en la secuencia Crédito, Débito, Efectivo", () => {
        const v = setup(fullSummary().accounts);
        expect(query(v.el, "h2").textContent.trim()).toBe("Cuentas y tarjetas");
        expect(query(v.el, "[data-testid='manage-accounts']").getAttribute("href")).toBe("/cuentas");
        expect(query(v.el, "[data-testid='manage-accounts']").textContent.trim()).toBe("Administrar");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-accounts-title");
        expect(v.sections()).toEqual(["CREDIT", "DEBIT", "CASH"]);
        const headings = [...v.el.querySelectorAll("h3")].map((h) => spacedText(h));
        expect(headings).toEqual([
            "Crédito 1 cuenta · 25 % usado ($2,500.00 este mes)",
            "Débito 1 cuenta",
            "Efectivo 1 cuenta",
        ]);
    });

    it("la cabecera de Crédito dice solo lo que vence si no hay porcentaje y suma todas las tarjetas", () => {
        const base = fullSummary().accounts;
        const accounts = { ...base, creditUtilizationPercent: null, items: [...base.items, second()] };
        const cards = [card(), card({ accountId: ORO, name: "Oro", dueThisMonthInCents: 5_000 })];
        const v = setup(accounts, cards);
        expect(spacedText(query(v.el, "[data-testid='credit-heading']"))).toBe("· $2,550.00 este mes");
    });

    it("un tipo sin cuentas no muestra sección y el conteo se pluraliza", () => {
        const base = fullSummary().accounts;
        const v = setup({ ...base, items: [base.items[0], { ...base.items[0], id: "otra", name: "Ahorro" }] }, []);
        expect(v.sections()).toEqual(["DEBIT"]);
        expect(spacedText(query(v.el, "h3"))).toBe("Débito 2 cuentas");
    });

    it("el bloque «Por tarjeta» ya no existe", () => {
        const v = setup(fullSummary().accounts);
        expect(v.text()).not.toContain("Por tarjeta");
        expect(v.el.querySelector("zx-dashboard-cards")).toBeNull();
    });

    it("las tarjetas se ordenan por fecha límite de pago y las demás por nombre", () => {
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

describe("DashboardAccountsComponent: filas de débito y efectivo", () => {
    it("cada fila enlaza al detalle y muestra nombre y saldo", () => {
        const v = setup(fullSummary().accounts);
        const links = [...v.el.querySelectorAll("li > a[href^='/cuentas/']")];
        expect(links.map((a) => a.getAttribute("href"))).toEqual([`/cuentas/${NOMINA}`, `/cuentas/${EFECTIVO}`]);
        expect(spacedText(links[0])).toContain("Nómina BBVA");
        expect(spacedText(links[0])).toContain("$18,450.00");
    });

    it("un saldo negativo lleva signo y tono de error", () => {
        const v = setup(withItems({ [NOMINA]: { balanceInCents: -12_345 } }));
        const link = query(v.el, `a[href='/cuentas/${NOMINA}']`);
        expect(link.textContent).toContain("-$123.45");
        expect(link.innerHTML).toContain("text-error");
    });

    it.each([
        ["débito", NOMINA],
        ["efectivo", EFECTIVO],
    ])("%s con por cobrar: solo «Te deben $X» sin tu parte", (_name, id) => {
        const v = setup(withItems({ [id]: { owedToMeInCents: 30_000 } }));
        const row = query(v.el, `a[href='/cuentas/${id}']`);
        expect(spacedText(query(row, "[data-testid='account-owed']"))).toBe("Te deben $300.00");
        expect(row.textContent).not.toContain("Tu parte");
    });

    it("sin por cobrar no hay línea nueva", () => {
        const v = setup(fullSummary().accounts);
        expect(v.el.querySelectorAll("[data-testid='account-owed']")).toHaveLength(0);
    });
});

describe("DashboardAccountsComponent: tarjetas fusionadas y «Tus tarjetas»", () => {
    it("la tarjeta de crédito usa la fila fusionada con su tarjeta de resumen", () => {
        const v = setup(fullSummary().accounts);
        const rows = v.el.querySelectorAll("zx-dashboard-credit-card-row");
        expect(rows).toHaveLength(1);
        expect(spacedText(rows[0])).toContain("Visa Clásica");
        expect(spacedText(rows[0])).toContain("Crédito usado");
    });

    it("con por cobrar: «Tus tarjetas» en la sección Crédito con una barra y una leyenda con sus testids", () => {
        const v = setup(withItems({ [VISA]: { owedToMeInCents: 100_000, ownShareInCents: 270_000 } }), [
            card({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
        ]);
        const mine = query(v.el, "[data-testid='your-cards']");
        expect(mine.closest("[data-testid='type-section-CREDIT']")).not.toBeNull();
        expect(spacedText(mine)).toContain("Tus tarjetas");
        expect(query(mine, "[data-testid='your-cards-own']").textContent.trim()).toBe("$2,700.00");
        expect(query(mine, "[data-testid='your-cards-owed']").textContent.trim()).toBe("$1,000.00");
        expect(query(mine, "zx-split-bar").getAttribute("aria-label")).toBe(
            "Deuda de tus tarjetas: tu parte $2,700.00, te deben $1,000.00",
        );
    });

    it("sin deuda por cobrar no aparece «Tus tarjetas»", () => {
        const v = setup(fullSummary().accounts);
        expect(v.el.querySelector("[data-testid='your-cards']")).toBeNull();
    });

    it("la suma de «Tus tarjetas» cubre todas las tarjetas, no solo las del mes", () => {
        const base = fullSummary().accounts;
        const accounts = { ...base, items: [...base.items, second()] };
        const cards = [
            card({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
            card({
                accountId: ORO,
                name: "Oro",
                dueThisMonthInCents: 0,
                totalDebtInCents: 200_000,
                owedToMeInCents: 50_000,
                ownShareInCents: 150_000,
            }),
        ];
        const v = setup(accounts, cards);
        expect(query(v.el, "[data-testid='your-cards-own']").textContent.trim()).toBe("$4,200.00");
        expect(query(v.el, "[data-testid='your-cards-owed']").textContent.trim()).toBe("$1,500.00");
    });
});

describe("DashboardAccountsComponent: estados y entrada", () => {
    it("sin cuentas: estado vacío con «Crear cuenta» solo para quien escribe", () => {
        const writer = setup(emptySummary().accounts, [], true);
        expect(query(writer.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes cuentas");
        const create = [...writer.el.querySelectorAll("zx-empty-state a")].find(
            (a) => a.textContent.trim() === "Crear cuenta",
        );
        expect(create?.getAttribute("href")).toBe("/cuentas/nueva");
        expect(writer.sections()).toEqual([]);
        TestBed.resetTestingModule();
        const reader = setup(emptySummary().accounts, [], false);
        expect(reader.el.querySelector("zx-empty-state a")).toBeNull();
        expect(reader.text()).toContain("Aún no tienes cuentas");
    });

    it("una sola cuenta deja una sola sección y una sola fila", () => {
        const base = fullSummary().accounts;
        const v = setup({ ...base, items: [base.items[0]] }, []);
        expect(v.sections()).toEqual(["DEBIT"]);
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
        expect(query(v.el, "[data-testid='type-section-DEBIT'] ul").className).toContain("divide-y");
    });
});
