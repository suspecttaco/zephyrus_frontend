import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import { DashboardAlertsComponent } from "./dashboard-alerts.component";
import { card, emptySummary, upcoming } from "./dashboard-fixtures";
import type { DashboardSummary } from "./dashboard-model";

function setup(summary: DashboardSummary) {
    const fixture = TestBed.createComponent(DashboardAlertsComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        alerts: () => [...el.querySelectorAll("zx-alert")],
        update(next: DashboardSummary) {
            fixture.componentRef.setInput("summary", next);
            fixture.detectChanges();
        },
    };
}

const board = (patch: Partial<DashboardSummary>) => emptySummary(patch);

describe("DashboardAlertsComponent", () => {
    it("sin alertas el bloque no pinta nada", () => {
        const v = setup(emptySummary());
        expect(v.el.querySelector("section")).toBeNull();
        expect(v.alerts()).toHaveLength(0);
    });

    it("pinta una zx-alert por variante con su rol", () => {
        const v = setup(
            board({
                reconciled: false,
                owes: { ...emptySummary().owes, cards: [card({ name: "Visa", daysUntilCutOff: 2 })] },
                upcoming: {
                    windowDays: 30,
                    truncated: false,
                    items: [
                        upcoming({ overdue: true, daysUntilDue: -1 }),
                        upcoming({ description: "Luz", daysUntilDue: 1 }),
                    ],
                },
            }),
        );
        const alerts = v.alerts();
        expect(alerts.map((alert) => spacedText(alert))).toEqual([
            "Tienes 1 pago vencido",
            "Luz vence mañana",
            "Corte de Visa en 2 días",
            "Algunos saldos de hogares podrían no estar al día; actualiza.",
        ]);
        expect(alerts.map((alert) => alert.querySelector(".material-symbols-outlined")?.textContent)).toEqual([
            "error",
            "warning",
            "notification_active",
            "warning",
        ]);
        expect(alerts[0].getAttribute("role")).toBe("alert");
        expect(alerts[0].classList.contains("bg-error-container")).toBe(true);
        expect(alerts[1].classList.contains("bg-warning-container")).toBe(true);
        expect(alerts[2].classList.contains("bg-surface-container-low")).toBe(true);
        expect(alerts[3].classList.contains("bg-warning-container")).toBe(true);
        expect(query(v.el, "h2").textContent.trim()).toBe("Alertas");
    });

    it("muestra máximo 5 y «y N más»", () => {
        const items = Array.from({ length: 8 }, (_, index) =>
            upcoming({ description: `Pago ${String(index)}`, sourceId: `s${String(index)}`, daysUntilDue: 2 }),
        );
        const v = setup(board({ upcoming: { windowDays: 30, truncated: false, items } }));
        expect(v.alerts()).toHaveLength(5);
        expect(v.el.textContent).toContain("y 3 más");
    });

    it("cada alerta entra escalonada con zx-item-in", () => {
        const v = setup(board({ reconciled: false }));
        expect(v.alerts()[0].classList.contains("zx-item-in")).toBe(true);
        expect((v.alerts()[0] as HTMLElement).style.getPropertyValue("--zx-index")).toBe("0");
    });

    it("una alerta que deja de aplicar sale del listado", () => {
        const v = setup(board({ reconciled: false }));
        expect(v.alerts()).toHaveLength(1);
        v.update(board({ reconciled: true }));
        expect(v.alerts().every((alert) => (alert as HTMLElement).inert || !alert.isConnected)).toBe(true);
    });
});
