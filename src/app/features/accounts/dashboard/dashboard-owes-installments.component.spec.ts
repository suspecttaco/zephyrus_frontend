import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardOwesInstallmentsComponent } from "./dashboard-owes-installments.component";
import { ORO, VISA } from "./dashboard-fixtures";
import type { InstallmentsView } from "./owes-month";

const VIEW: InstallmentsView = {
    totalInCents: 45_000,
    count: 3,
    coverage: { complete: true, throughDate: null },
    byCard: [
        {
            accountId: VISA,
            accountName: "Visa Clásica",
            subtotalInCents: 20_000,
            lines: [
                {
                    purchaseId: "c1",
                    description: "Televisión",
                    dueDate: "2026-12-10",
                    number: 2,
                    total: 12,
                    amountInCents: 10_000,
                    overdue: true,
                },
                {
                    purchaseId: "c1",
                    description: "Televisión",
                    dueDate: "2026-12-15",
                    number: 3,
                    total: 12,
                    amountInCents: 10_000,
                    overdue: false,
                },
            ],
        },
        {
            accountId: ORO,
            accountName: "Oro",
            subtotalInCents: 25_000,
            lines: [
                {
                    purchaseId: "c2",
                    description: "Laptop",
                    dueDate: "2026-12-20",
                    number: 1,
                    total: 6,
                    amountInCents: 25_000,
                    overdue: false,
                },
            ],
        },
    ],
};

function setup(view: InstallmentsView = VIEW) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardOwesInstallmentsComponent);
    fixture.componentRef.setInput("view", view);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: () => spacedText(el) };
}

describe("DashboardOwesInstallmentsComponent", () => {
    it("resume el total, el número de mensualidades y que no están incluidas en el total", () => {
        const v = setup();
        expect(query(v.el, "h3").textContent.trim()).toBe("Cuotas a plazos por cargar");
        expect(query(v.el, "[data-testid='installments-total']").textContent.trim()).toBe("$450.00");
        expect(query(v.el, "[data-testid='installments-summary']").textContent.trim()).toBe(
            "3 mensualidades · no incluidas en el total",
        );
        expect(v.el.querySelector("[data-testid='installments-coverage']")).toBeNull();
    });

    it("el detalle plegado lista por tarjeta cada mensualidad y suma el importe de la fila", () => {
        const v = setup();
        expect((query(v.el, "details") as HTMLDetailsElement).open).toBe(false);
        const groups = [...v.el.querySelectorAll("[data-testid='installments-card']")];
        expect(groups).toHaveLength(2);
        expect(query(groups[0], "a").getAttribute("href")).toBe(`/cortes/${VISA}`);
        const lines = [...v.el.querySelectorAll("[data-testid='installment-line']")].map((line) => spacedText(line));
        expect(lines[1]).toBe("Televisión · Mensualidad 3 de 12 · 15 dic $100.00");
        const amounts = [...v.el.querySelectorAll("[data-testid='installment-line'] > span:last-child")].map((el) =>
            el.textContent.trim(),
        );
        expect(amounts).toEqual(["$100.00", "$100.00", "$250.00"]);
        const sum = [10_000, 10_000, 25_000].reduce((a, b) => a + b, 0);
        expect(sum).toBe(VIEW.totalInCents);
    });

    it("una mensualidad con fecha pasada lleva «vencida»", () => {
        const v = setup();
        const first = query(v.el, "[data-testid='installment-line']");
        expect(spacedText(first)).toContain("vencida");
        expect(spacedText(first)).toContain("Mensualidad 2 de 12");
    });

    it("con cobertura parcial dice «Al menos» y declara hasta qué fecha se cuentan las cuotas", () => {
        const v = setup({ ...VIEW, coverage: { complete: false, throughDate: "2026-12-19" } });
        expect(query(v.el, "[data-testid='installments-total']").textContent.trim()).toBe("Al menos $450.00");
        expect(query(v.el, "[data-testid='installments-coverage']").textContent.trim()).toBe(
            "Hay más de 50 pagos próximos: se cuentan las cuotas hasta el 19 dic",
        );
    });

    it("una compra sin tarjeta no enlaza y un solo pago dice «1 mensualidad»", () => {
        const v = setup({
            ...VIEW,
            count: 1,
            byCard: [{ ...VIEW.byCard[0], accountId: null, accountName: "Sin tarjeta" }],
        });
        expect(v.el.querySelector("[data-testid='installments-card'] a")).toBeNull();
        expect(query(v.el, "[data-testid='installments-summary']").textContent).toContain("1 mensualidad ·");
    });
});
