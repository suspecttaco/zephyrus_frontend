import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardBalanceComponent } from "./dashboard-balance.component";
import { emptySummary, fullSummary } from "./dashboard-fixtures";
import type { DashboardAccounts } from "./dashboard-model";

function setup(accounts: DashboardAccounts, month = fullSummary().monthMovements, due = 300_000) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DashboardBalanceComponent);
    fixture.componentRef.setInput("accounts", accounts);
    fixture.componentRef.setInput("month", month);
    fixture.componentRef.setInput("dueInCents", due);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, boxes: () => [...el.querySelectorAll("[data-testid='type-boxes'] > li")].map((li) => spacedText(li)) };
}

describe("DashboardBalanceComponent", () => {
    it("muestra el saldo total con su encabezado y el enlace «Administrar cuentas»", () => {
        const v = setup(fullSummary().accounts);
        expect(query(v.el, "h2").textContent.trim()).toBe("Saldo total disponible");
        expect(query(v.el, "[data-testid='assets']").textContent.trim()).toBe("$20,000.00");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-balance-title");
        const link = [...v.el.querySelectorAll("a")].find((a) => a.textContent.includes("Administrar cuentas"));
        expect(link?.getAttribute("href")).toBe("/cuentas");
    });

    it("un recuadro por tipo presente, en la secuencia de las secciones, con el crédito disponible y su apoyo", () => {
        const v = setup(fullSummary().accounts);
        expect(v.boxes()).toEqual(["Crédito disponible $7,500.00", "Débito $18,450.00", "Efectivo $1,550.00"]);
    });

    it("sin tarjetas no hay recuadro de crédito y una sola cuenta deja un solo recuadro", () => {
        const base = fullSummary().accounts;
        const noCredit = setup({ ...base, byType: base.byType.filter((group) => group.type !== "CREDIT") });
        expect(noCredit.boxes()).toEqual(["Débito $18,450.00", "Efectivo $1,550.00"]);
        TestBed.resetTestingModule();
        const single = setup({ ...base, byType: [{ type: "DEBIT", count: 1, balanceInCents: 500 }] });
        expect(single.boxes()).toEqual(["Débito $5.00"]);
    });

    it("sin cuentas no pinta recuadros y los chips por tipo ya no existen", () => {
        const v = setup(emptySummary().accounts);
        expect(v.el.querySelector("[data-testid='type-boxes']")).toBeNull();
        expect(v.el.querySelector("[data-testid='type-chips']")).toBeNull();
    });

    it("el patrimonio neto y la deuda a plazos son líneas de definición, no recuadros", () => {
        const v = setup(fullSummary().accounts);
        const lines = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(lines).toEqual(["Patrimonio neto $16,300.00", "Deuda a plazos $1,200.00"]);
        expect(v.el.querySelectorAll("dl > div.bg-surface-container-low")).toHaveLength(0);
    });

    it("un saldo y un patrimonio negativos llevan signo y tono de error, no solo color", () => {
        const base = fullSummary().accounts;
        const v = setup({
            ...base,
            assetsInCents: -12_300,
            netWorthInCents: -50_000,
            byType: [{ type: "DEBIT", count: 1, balanceInCents: -12_300 }],
        });
        const assets = query(v.el, "[data-testid='assets']");
        expect(assets.textContent.trim()).toContain("-");
        expect(assets.className).toContain("text-error");
        expect(query(v.el, "[data-testid='net-worth']").className).toContain("text-error");
        expect(v.boxes()[0]).toContain("-$123.00");
    });

    it("los recuadros entran con la animación escalonada del sistema", () => {
        const v = setup(fullSummary().accounts);
        const items = [...v.el.querySelectorAll("[data-testid='type-boxes'] > li")];
        expect(items.every((li) => li.classList.contains("zx-item-in"))).toBe(true);
    });

    it("sin porcentaje de uso el recuadro de crédito conserva su apoyo y no hay anillo de crédito", () => {
        const base = fullSummary().accounts;
        const v = setup({ ...base, creditUtilizationPercent: null });
        expect(v.boxes()[0]).toBe("Crédito disponible $7,500.00 Usado $2,500.00 de $10,000.00");
        expect(v.el.querySelector("[data-testid=credit-panel]")).toBeNull();
    });

    it("el flujo del mes lleva las cuatro cifras con sus conteos y el porcentaje gastado al centro", () => {
        const v = setup(fullSummary().accounts);
        const panel = spacedText(query(v.el, "[data-testid=flow-panel]"));
        expect(spacedText(query(v.el, "[data-testid=total-income]"))).toBe("$5,000.00 · 1");
        expect(spacedText(query(v.el, "[data-testid=total-expense]"))).toBe("$1,250.00 · 2");
        expect(spacedText(query(v.el, "[data-testid=total-net]"))).toBe("+$3,750.00");
        expect(spacedText(query(v.el, "[data-testid=total-transfer]"))).toBe("$10.00 · 1");
        expect(panel).toContain("Ingresos del mes");
        expect(spacedText(query(v.el, "[data-testid=flow-percent]"))).toBe("25 %");
        const ring = query(v.el, "[data-testid=flow-panel] zx-ring-gauge");
        expect(ring.getAttribute("aria-label")).toBe(
            "Flujo del mes: gastaste 25 % de tus ingresos. Ingresos $5,000.00, gastos $1,250.00, neto $3,750.00",
        );
        expect(query(ring, "[data-testid=ring-segment]").getAttribute("stroke-dasharray")).toBe("25 75");
    });

    it("sin ingresos el flujo muestra un guion y con gastos mayores limita el anillo a una vuelta con tono de error", () => {
        const none = setup(fullSummary().accounts, emptySummary().monthMovements);
        expect(spacedText(query(none.el, "[data-testid=flow-percent]"))).toBe("—");
        expect(none.el.querySelectorAll("[data-testid=flow-panel] [data-testid=ring-segment]")).toHaveLength(0);
        TestBed.resetTestingModule();
        const over = setup(fullSummary().accounts, {
            ...emptySummary().monthMovements,
            incomeInCents: 100_000,
            expenseInCents: 125_000,
            netInCents: -25_000,
        });
        expect(spacedText(query(over.el, "[data-testid=flow-percent]"))).toBe("125 %");
        const segment = query(over.el, "[data-testid=flow-panel] [data-testid=ring-segment]");
        expect(segment.getAttribute("stroke-dasharray")).toBe("100 0");
        expect(segment.getAttribute("style")).toContain("--zx-error");
    });

    it("«Tras pagar lo de este mes» resta lo que vence al saldo, rotulado orientativo, y es error si queda negativo", () => {
        const v = setup(fullSummary().accounts);
        expect(spacedText(query(v.el, "[data-testid=after-month-box]"))).toContain(
            "Tras pagar lo de este mes · orientativo $17,000.00",
        );
        expect(query(v.el, "[data-testid=after-month]").className).toContain("text-on-surface");
        TestBed.resetTestingModule();
        const negative = setup(fullSummary().accounts, fullSummary().monthMovements, 2_500_000);
        const after = query(negative.el, "[data-testid=after-month]");
        expect(after.textContent).toContain("-");
        expect(after.className).toContain("text-error");
    });

    it("el uso del crédito es un anillo con el porcentaje al centro y usado, disponible y límite al lado", () => {
        const v = setup(fullSummary().accounts);
        expect(spacedText(query(v.el, "[data-testid=credit-percent]"))).toBe("25 %");
        expect(spacedText(query(v.el, "[data-testid=credit-used]"))).toBe("$2,500.00");
        expect(spacedText(query(v.el, "[data-testid=credit-available]"))).toBe("$7,500.00");
        expect(spacedText(query(v.el, "[data-testid=credit-limit]"))).toBe("$10,000.00");
        const ring = query(v.el, "[data-testid=credit-panel] zx-ring-gauge");
        expect(ring.getAttribute("aria-label")).toBe(
            "Uso del crédito: 25 % usado. Usado $2,500.00, disponible $7,500.00, límite $10,000.00",
        );
        expect(query(ring, "[data-testid=ring-segment]").getAttribute("stroke-dasharray")).toBe("25 75");
    });

    it("un uso del crédito de 125 % muestra el número real con el anillo en una vuelta y tono de error", () => {
        const v = setup({ ...fullSummary().accounts, creditUtilizationPercent: 125 });
        expect(spacedText(query(v.el, "[data-testid=credit-percent]"))).toBe("125 %");
        const segment = query(v.el, "[data-testid=credit-panel] [data-testid=ring-segment]");
        expect(segment.getAttribute("stroke-dasharray")).toBe("100 0");
        expect(segment.getAttribute("style")).toContain("--zx-error");
    });

    it("sin tarjetas no hay anillo de crédito", () => {
        const v = setup(emptySummary().accounts);
        expect(v.el.querySelector("[data-testid=credit-panel]")).toBeNull();
    });
});
