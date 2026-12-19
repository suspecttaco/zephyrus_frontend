import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardAlertsComponent } from "./dashboard-alerts.component";
import { card, emptySummary, upcoming } from "./dashboard-fixtures";
import type { DashboardSummary } from "./dashboard-model";

function setup(summary: DashboardSummary, canWrite = false) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DashboardAlertsComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.componentRef.setInput("canWrite", canWrite);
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
            "Pago de Visa Clásica, estado cerrado el 30 nov, vence mañana Ver cortes Visa Clásica",
            "Corte de Visa en 2 días Ver ciclo Visa",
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

    describe("enlaces a cortes y pagos", () => {
        const links = (el: HTMLElement) => [...el.querySelectorAll<HTMLAnchorElement>("zx-alert a")];

        it("la alerta de corte enlaza «Ver ciclo» a /cortes/{tarjeta} con nombre accesible de la tarjeta", () => {
            const v = setup(
                board({
                    owes: {
                        ...emptySummary().owes,
                        cards: [card({ accountId: "c1", name: "Visa", daysUntilCutOff: 2 })],
                    },
                }),
            );
            const [link] = links(v.el);
            expect(link.getAttribute("href")).toBe("/cortes/c1");
            expect(link.textContent.replace(/\s+/g, " ").trim()).toBe("Ver ciclo Visa");
        });

        it("la alerta de un pago CARD_PAYMENT enlaza «Pagar» con origen=inicio si puede escribir", () => {
            const v = setup(
                board({
                    upcoming: {
                        windowDays: 30,
                        truncated: false,
                        items: [upcoming({ sourceId: "c1", description: "Visa", daysUntilDue: 1 })],
                    },
                }),
                true,
            );
            const [link] = links(v.el);
            expect(link.getAttribute("href")).toBe("/cortes/c1/pagar?origen=inicio");
            expect(link.textContent).toContain("Pagar");
            expect(link.getAttribute("class")).toContain("min-h-11");
        });

        it("para un lector la alerta de pago ofrece «Ver cortes» sin pagar", () => {
            const v = setup(
                board({
                    upcoming: {
                        windowDays: 30,
                        truncated: false,
                        items: [upcoming({ sourceId: "c1", description: "Visa", daysUntilDue: 1 })],
                    },
                }),
                false,
            );
            const [link] = links(v.el);
            expect(link.getAttribute("href")).toBe("/cortes/c1");
            expect(link.textContent).toContain("Ver cortes");
            expect(links(v.el)).toHaveLength(1);
        });

        it("las alertas de mensualidad, vencidos y conciliación no llevan enlace, y la recurrente lleva «Confirmar»", () => {
            const v = setup(
                board({
                    reconciled: false,
                    upcoming: {
                        windowDays: 30,
                        truncated: false,
                        items: [
                            upcoming({ kind: "INSTALLMENT", description: "TV", daysUntilDue: 1 }),
                            upcoming({ overdue: true, daysUntilDue: -1 }),
                        ],
                    },
                }),
                true,
            );
            expect(links(v.el)).toHaveLength(0);
        });

        it("la alerta de un pago recurrente enlaza a su confirmación con la ocurrencia", () => {
            const v = setup(
                board({
                    upcoming: {
                        windowDays: 30,
                        truncated: false,
                        items: [
                            upcoming({
                                kind: "RECURRING_PAYMENT",
                                sourceId: "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01",
                                description: "Netflix",
                                dueDate: "2026-12-14",
                                daysUntilDue: 2,
                            }),
                        ],
                    },
                }),
                true,
            );
            const [link] = links(v.el);
            expect(spacedText(link)).toContain("Confirmar");
            expect(link.getAttribute("href")).toBe(
                "/pagos-recurrentes/7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01/confirmar?ocurrencia=2026-12-14&origen=inicio",
            );
        });
    });
});
