import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardMonthTotalComponent } from "./dashboard-month-total.component";
import { card, emptySummary, fullSummary, upcoming } from "./dashboard-fixtures";
import type { DashboardSummary } from "./dashboard-model";

function setup(summary: DashboardSummary) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardMonthTotalComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, text: () => spacedText(el) };
}

const withInstallments = (base: DashboardSummary) =>
    ({
        ...base,
        upcoming: {
            ...base.upcoming,
            items: [
                ...base.upcoming.items,
                upcoming({ kind: "INSTALLMENT", sourceId: "p1", dueDate: "2026-12-20", amountInCents: 10_000 }),
            ],
        },
    }) satisfies DashboardSummary;

describe("DashboardMonthTotalComponent", () => {
    it("muestra el título, el total y las secciones Tarjetas y Hogares con sus subtotales", () => {
        const v = setup(fullSummary());
        expect(query(v.el, "h2").textContent.trim()).toBe("Debes este mes");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-month-title");
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$3,100.00");
        expect(query(v.el, "[data-testid='owes-cards-subtotal']").textContent.trim()).toBe("$2,500.00");
        expect(query(v.el, "[data-testid='owes-households-subtotal']").textContent.trim()).toBe("$600.00");
        expect(v.el.querySelectorAll("[data-testid='owes-card-amount']")).toHaveLength(1);
        expect(v.el.querySelectorAll("[data-testid='owes-household-amount']")).toHaveLength(1);
    });

    it("«Lo que debes» y «Tus tarjetas» ya no están en este bloque", () => {
        const v = setup(fullSummary());
        expect(v.text()).not.toContain("Lo que debes");
        expect(v.el.querySelector("[data-testid='your-cards']")).toBeNull();
    });

    it("Balance orientativo es una línea con su cifra firmada y tono, y las notas van plegadas", () => {
        const v = setup(fullSummary());
        expect(v.text()).toContain("Balance orientativo");
        const net = query(v.el, "[data-testid='net']");
        expect(net.textContent).toContain("-$2,200.00");
        expect(net.className).toContain("text-error");
        const notes = [...v.el.querySelectorAll("details")].find(
            (details) => spacedText(query(details, "summary")) === "Cómo se calcula",
        );
        if (!notes) {
            throw new Error("Sin el detalle «Cómo se calcula»");
        }
        expect(notes.open).toBe(false);
        expect(spacedText(query(notes, "summary"))).toBe("Cómo se calcula");
        expect(spacedText(notes)).toContain(
            "Lo que te deben hoy menos lo que vence este mes; es una cifra orientativa.",
        );
        expect(spacedText(notes)).toContain("Lo que vence este mes: tarjetas con fecha límite en el mes o sin fecha");
        expect(query(notes, "[data-testid='after-month-note']").textContent.trim()).toBe(
            "Saldo disponible menos lo que vence este mes; es una cifra orientativa.",
        );
    });

    it("el título usa la tipografía editorial y el total va en mono", () => {
        const v = setup(fullSummary());
        expect(query(v.el, "h2").className).toContain("font-headline");
        expect(query(v.el, "[data-testid='month-total']").className).toContain("font-mono");
    });

    it("el orden es total, desglose, cuotas, balance y «Cómo se calcula»", () => {
        const v = setup(withInstallments(fullSummary()));
        const order = ["month-total", "owes-cards", "owes-households", "owes-installments", "net"].map((id) => {
            const el = query(v.el, `[data-testid='${id}']`);
            return [id, v.el.textContent.indexOf(el.textContent.trim())] as const;
        });
        const positions = order.map(([, at]) => at);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        expect(
            [...v.el.querySelectorAll("zx-disclosure")]
                .reverse()[0]
                .compareDocumentPosition(query(v.el, "[data-testid='net']")),
        ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    });

    it("el balance positivo y el cero cambian icono y tono", () => {
        const positive = setup({ ...fullSummary(), netInCents: 150_000 });
        expect(query(positive.el, "[data-testid='net']").textContent).toContain("+$1,500.00");
        expect(query(positive.el, "[data-testid='net'] .material-symbols-outlined").textContent).toBe("trending_up");
        TestBed.resetTestingModule();
        const zero = setup({ ...fullSummary(), netInCents: 0 });
        expect(query(zero.el, "[data-testid='net'] .material-symbols-outlined").textContent).toBe("trending_flat");
    });

    it("con total en cero y sin cuotas solo queda el aviso con el mes y ninguna sección", () => {
        const v = setup(emptySummary());
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$0.00");
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.text()).toContain("Mes de diciembre de 2026");
        expect(query(v.el, "[data-testid='month-total']").parentElement?.nextElementSibling?.className).toContain(
            "bg-primary-container",
        );
        expect(v.el.querySelector("[data-testid='owes-cards']")).toBeNull();
        expect(v.el.querySelector("[data-testid='owes-households']")).toBeNull();
        expect(v.el.querySelector("[data-testid='owes-installments']")).toBeNull();
    });

    it("las cuotas del mes aparecen como sección propia y no cambian el total ni el balance", () => {
        const base = fullSummary();
        const v = setup(withInstallments(base));
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$3,100.00");
        expect(query(v.el, "[data-testid='net']").textContent).toContain("-$2,200.00");
        expect(query(v.el, "[data-testid='installments-total']").textContent.trim()).toBe("$200.00");
        expect(v.text()).toContain("no incluidas en el total");
    });

    it("con total en cero y cuotas por cargar muestra el aviso y la sección de cuotas", () => {
        const v = setup(withInstallments(emptySummary()));
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.el.querySelector("[data-testid='owes-installments']")).not.toBeNull();
        expect(v.el.querySelector("[data-testid='owes-cards']")).toBeNull();
    });

    it("las tarjetas de otro mes se cuentan y los importes resaltan solo cuando cambian", () => {
        const base = fullSummary();
        const v = setup({
            ...base,
            owes: { ...base.owes, cards: [...base.owes.cards, card({ accountId: "otra", dueThisMonthInCents: 0 })] },
        });
        expect(query(v.el, "[data-testid='owes-outside-month']").textContent.trim()).toBe(
            "1 tarjeta con pago fuera de este mes",
        );
        const total = query(v.el, "[data-testid='month-total']");
        expect(total.classList.contains("zx-value-flash")).toBe(false);
        v.fixture.componentRef.setInput("summary", {
            ...base,
            owes: { ...base.owes, month: { ...base.owes.month, totalInCents: 1 } },
        });
        v.fixture.detectChanges();
        expect(total.classList.contains("zx-value-flash")).toBe(true);
    });
});
