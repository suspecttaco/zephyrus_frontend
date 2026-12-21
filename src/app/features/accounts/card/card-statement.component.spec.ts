import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { statementView } from "./card-model";
import { CardStatementComponent } from "./card-statement.component";

const SOURCE = {
    statementCutOffDate: "2026-12-10",
    statementDueDate: "2026-12-18",
    daysUntilStatementDue: 6,
    statementBalanceInCents: 100_000,
    statementPaidInCents: 40_000,
    payableInCents: 60_000,
    unbilledInCents: 15_000,
};

function render(patch: Partial<typeof SOURCE> = {}) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(CardStatementComponent);
    fixture.componentRef.setInput("statement", statementView({ ...SOURCE, ...patch }));
    fixture.componentRef.setInput("accountId", "card-1");
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("CardStatementComponent", () => {
    it("muestra saldo del estado, pagado, por pagar y no facturado con sus importes", () => {
        const el = render();
        expect(spacedText(query(el, "[data-testid='statement-balance']"))).toBe("Saldo del estado $1,000.00");
        expect(spacedText(query(el, "[data-testid='statement-paid']"))).toBe("Pagado $400.00");
        expect(spacedText(query(el, "[data-testid='statement-payable']"))).toBe("Por pagar $600.00");
        expect(spacedText(query(el, "[data-testid='statement-unbilled']"))).toBe("No facturado $150.00");
    });

    it("con por pagar muestra la fecha límite y el aviso de días", () => {
        const el = render();
        expect(el.textContent).toContain("18 dic 2026");
        expect(query(el, "[data-testid='statement-due']").textContent).toContain("6");
    });

    it("con por pagar en cero no hay fecha límite ni aviso de pago", () => {
        const el = render({ payableInCents: 0, statementPaidInCents: 100_000 });
        expect(el.querySelector("[data-testid='statement-due']")).toBeNull();
        expect(el.textContent).not.toContain("Vence");
        expect(spacedText(query(el, "[data-testid='statement-payable']"))).toBe("Por pagar $0.00");
    });

    it("sin estado cerrado no pinta nada", () => {
        const fixture = TestBed.createComponent(CardStatementComponent);
        fixture.componentRef.setInput("statement", null);
        fixture.componentRef.setInput("accountId", "card-1");
        fixture.detectChanges();
        expect((fixture.nativeElement as HTMLElement).querySelector("[data-testid='statement']")).toBeNull();
    });
});
