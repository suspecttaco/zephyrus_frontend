import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { debt } from "@app/core/household-debts/household-debts-fixtures";
import { settlement } from "@app/core/settlements/settlements-fixtures";
import { NOW, setFormat, TIME_ZONE } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import { CUTOFF_TEXTS } from "./accounts/cutoffs/cutoffs-texts";
import { LI_TEXTS } from "./accounts/loans-investments/loans-investments-texts";
import { RECURRING_TEXTS } from "./accounts/recurring/recurring-texts";
import { REPORTS_TEXTS } from "./reports/reports-texts";
import { SHOPPING_TEXTS } from "./shopping-lists/shopping-texts";
import { cycleView, totals, VISA_ID } from "./accounts/cutoffs/cutoff-fixtures";
import { CycleCardComponent } from "./accounts/cutoffs/cycle-card.component";
import { CycleTotalsComponent } from "./accounts/cutoffs/cycle-totals.component";
import { investment, loan } from "./accounts/loans-investments/loans-investments-fixtures";
import { InvestmentCardComponent } from "./accounts/loans-investments/investment-card.component";
import { LoanRowComponent } from "./accounts/loans-investments/loan-row.component";
import { RecurringCardComponent } from "./accounts/recurring/recurring-card.component";
import { payment } from "./accounts/recurring/recurring-fixtures";
import { entry } from "./admin/audit/audit-fixtures";
import { AuditRowComponent } from "./admin/audit/audit-row.component";
import { DebtRowComponent } from "./household-debts/debt-row.component";
import { BudgetCardComponent } from "./reports/budget-card.component";
import { ReportMonthlyComponent } from "./reports/report-monthly.component";
import { budgetRow, monthlyReport } from "./reports/reports-fixtures";
import { ListCardComponent } from "./shopping-lists/list-card.component";
import { shoppingList } from "./shopping-lists/shopping-fixtures";
import { SettlementRowComponent } from "./settlements/settlement-row.component";

const digits = (text: string) => (text.match(/\d+/g) ?? []).join("");
const text = (fixture: ComponentFixture<unknown>) => spacedText(fixture.nativeElement as HTMLElement);

function providers() {
    return [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NOW, useValue: () => new Date("2026-12-16T18:00:00Z") },
        { provide: TIME_ZONE, useValue: "America/Mexico_City" },
    ];
}

// Cada plantilla se renderiza una vez con el formato por omisión y se vuelve a detectar tras cambiar la
// preferencia: debe seguirla sin recrearse, con las mismas cifras y sin una sola petición nueva.
function follows(fixture: ComponentFixture<unknown>, expected: { locale: string; currency: string; mark: string }) {
    const before = text(fixture);
    setFormat({ locale: expected.locale, currency: expected.currency });
    fixture.detectChanges();
    const after = text(fixture);
    expect(after).not.toBe(before);
    expect(after).toContain(expected.mark);
    expect(digits(after)).toBe(digits(before));
    TestBed.inject(HttpTestingController).verify();
    return { before, after };
}

describe("las demás pantallas siguen la preferencia sin cambiar cifras ni peticiones (R13)", () => {
    beforeEach(() => {
        TestBed.configureTestingModule({ providers: providers() });
    });

    it("ciclo de corte: sus fechas cambian de idioma y los totales de moneda", () => {
        const card = TestBed.createComponent(CycleCardComponent);
        card.componentRef.setInput("view", cycleView());
        card.detectChanges();
        expect(text(card)).toContain("dic");
        const { after } = follows(card, { locale: "en-US", currency: "USD", mark: "Dec" });
        expect(after).not.toContain("dic");

        const sums = TestBed.createComponent(CycleTotalsComponent);
        sums.componentRef.setInput("totals", totals());
        sums.componentRef.setInput("accountId", VISA_ID);
        sums.detectChanges();
        expect(text(sums)).toContain("$1,200.00");
        follows(sums, { locale: "es-ES", currency: "EUR", mark: "€" });
    });

    it("pago recurrente: importe y próxima fecha", () => {
        const fixture = TestBed.createComponent(RecurringCardComponent);
        fixture.componentRef.setInput("payment", payment());
        fixture.componentRef.setInput("accountName", "Visa");
        fixture.detectChanges();
        expect(text(fixture)).toContain("$599.00");
        const { after } = follows(fixture, { locale: "pt-BR", currency: "BRL", mark: "R$" });
        expect(after).toContain("599,00");
    });

    it("tarjeta de préstamo: restante, inicial y fecha", () => {
        const fixture = TestBed.createComponent(LoanRowComponent);
        fixture.componentRef.setInput("loan", loan());
        fixture.detectChanges();
        expect(text(fixture)).toContain("$2,000.00");
        const { after } = follows(fixture, { locale: "es-ES", currency: "EUR", mark: "€" });
        expect(after).toContain("2000,00");
    });

    it("tarjeta de inversión: aportado y valor", () => {
        const fixture = TestBed.createComponent(InvestmentCardComponent);
        fixture.componentRef.setInput("investment", investment());
        fixture.detectChanges();
        expect(text(fixture)).toContain("$");
        follows(fixture, { locale: "en-GB", currency: "GBP", mark: "£" });
    });

    it("tarjeta de presupuesto: gastado y límite", () => {
        const fixture = TestBed.createComponent(BudgetCardComponent);
        fixture.componentRef.setInput("row", budgetRow());
        fixture.detectChanges();
        expect(text(fixture)).toMatch(/\$[\d,]+\.\d{2}/);
        follows(fixture, { locale: "es-ES", currency: "EUR", mark: "€" });
    });

    it("tarjeta de lista de compras: gastado y fecha", () => {
        const fixture = TestBed.createComponent(ListCardComponent);
        fixture.componentRef.setInput("list", shoppingList({ itemCount: 5, purchasedCount: 2, spentInCents: 123_456 }));
        fixture.detectChanges();
        expect(text(fixture)).toContain("$1,234.56");
        const { after } = follows(fixture, { locale: "pt-BR", currency: "BRL", mark: "R$" });
        expect(after).toContain("1.234,56");
    });

    it("fila de bitácora: fecha y hora con el idioma vigente", () => {
        const fixture = TestBed.createComponent(AuditRowComponent);
        fixture.componentRef.setInput("entry", entry({ occurredAt: "2026-12-15T20:00:00.000Z" }));
        fixture.detectChanges();
        expect(text(fixture)).toContain("dic");
        const { after } = follows(fixture, { locale: "en-US", currency: "USD", mark: "Dec" });
        expect(after).not.toContain("dic");
    });

    it("deuda del hogar: restante, cobrado y fecha", () => {
        const fixture = TestBed.createComponent(DebtRowComponent);
        fixture.componentRef.setInput("debt", debt());
        fixture.detectChanges();
        expect(text(fixture)).toMatch(/\$[\d,]+\.\d{2}/);
        follows(fixture, { locale: "es-ES", currency: "EUR", mark: "€" });
    });

    it("liquidación: importe y fecha", () => {
        const fixture = TestBed.createComponent(SettlementRowComponent);
        fixture.componentRef.setInput("settlement", settlement());
        fixture.componentRef.setInput("ctx", { me: null, canWrite: true, manager: false });
        fixture.detectChanges();
        expect(text(fixture)).toMatch(/\$[\d,]+\.\d{2}/);
        follows(fixture, { locale: "pt-BR", currency: "BRL", mark: "R$" });
    });

    it("reporte mensual: cifras, tablas y gráfica", () => {
        const fixture = TestBed.createComponent(ReportMonthlyComponent);
        fixture.componentRef.setInput("state", { status: "ready", data: monthlyReport(), error: null });
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector("zx-column-chart")).not.toBeNull();
        expect(text(fixture)).toContain("$28,500.00");
        const { after } = follows(fixture, { locale: "es-ES", currency: "EUR", mark: "€" });
        expect(after).toContain("28.500,00");
        expect(el.querySelector("zx-column-chart")?.textContent).toContain("€");
    });
});

// Los textos con importe son getters o funciones: un valor escrito al cargar el módulo quedaría fijo con el
// formato de ese instante y seguiría igual tras cambiar la preferencia.
describe("ningún texto de estas áreas queda fijo con el formato del momento de carga (R13)", () => {
    const FORMATTED = /[$€£]\s?\d|\d[.,]\d{2}(?!\d)/;

    function collect(value: unknown, path: string, into: Map<string, string>): Map<string, string> {
        if (typeof value === "string") {
            into.set(path, value);
        } else if (value !== null && typeof value === "object") {
            for (const [key, child] of Object.entries(value)) {
                collect(child, `${path}.${key}`, into);
            }
        }
        return into;
    }

    it.each([
        ["CUTOFF_TEXTS", CUTOFF_TEXTS],
        ["RECURRING_TEXTS", RECURRING_TEXTS],
        ["LI_TEXTS", LI_TEXTS],
        ["REPORTS_TEXTS", REPORTS_TEXTS],
        ["SHOPPING_TEXTS", SHOPPING_TEXTS],
    ])("%s escribe sus importes de ejemplo con la preferencia vigente", (name, texts) => {
        const mexican = collect(texts, name, new Map());
        setFormat({ locale: "es-ES", currency: "EUR" });
        const spanish = collect(texts, name, new Map());
        const withAmount = [...mexican].filter(([, value]) => FORMATTED.test(value));
        for (const [path, value] of withAmount) {
            expect(spanish.get(path), path).not.toBe(value);
            expect(spanish.get(path), path).not.toContain("$");
        }
        expect(withAmount.length).toBeGreaterThan(0);
    });
});
