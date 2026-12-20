import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardMonthTotalComponent } from "./dashboard-month-total.component";
import { emptySummary, fullSummary, overdueCard, payableCard, settledCard, upcoming } from "./dashboard-fixtures";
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

function withCards(cards: DashboardSummary["owes"]["cards"], householdsInCents: number): DashboardSummary {
    const base = emptySummary();
    const cardsInCents = cards.reduce((sum, item) => sum + item.dueThisMonthInCents, 0);
    return emptySummary({
        owes: {
            ...base.owes,
            month: {
                month: "2026-12",
                cardsInCents,
                householdsInCents,
                totalInCents: cardsInCents + householdsInCents,
            },
            cards,
        },
    });
}

describe("DashboardMonthTotalComponent", () => {
    it("muestra el título, el total y las líneas Hogares y Tu parte, sin secciones de tarjetas ni hogares", () => {
        const v = setup(fullSummary());
        expect(query(v.el, "h2").textContent.trim()).toBe("Debes este mes");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-month-title");
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$3,100.00");
        expect(query(v.el, "[data-testid='owes-households-total']").textContent.trim()).toBe("$600.00");
        expect(query(v.el, "[data-testid='owes-own']").textContent.trim()).toBe("$2,500.00");
        expect(v.el.querySelector("[data-testid='owes-owed-line']")).toBeNull();
        for (const gone of [
            "owes-cards",
            "owes-cards-subtotal",
            "owes-households",
            "owes-outside-month",
            "your-cards",
        ]) {
            expect(v.el.querySelector(`[data-testid='${gone}']`)).toBeNull();
        }
    });

    it("«Lo que debes» ya no está en este bloque", () => {
        expect(setup(fullSummary()).text()).not.toContain("Lo que debes");
    });

    it("Hogares + Tu parte + Te deben suman exactamente la cabecera, con lo que te deben topado al pago", () => {
        const base = fullSummary();
        const cards = [payableCard({ owedToMeInCents: 100_000 })];
        const v = setup({
            ...base,
            owes: { ...base.owes, cards },
        });
        const read = (id: string) => query(v.el, `[data-testid='${id}']`).textContent.trim();
        expect(read("owes-households-total")).toBe("$600.00");
        expect(read("owes-own")).toBe("$1,500.00");
        expect(read("owes-owed")).toBe("$1,000.00");
        expect(read("month-total")).toBe("$3,100.00");
    });

    it("un estado vencido de un mes anterior suma a la cabecera y a Tu parte", () => {
        const v = setup(withCards([overdueCard()], 60_000));
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$1,500.00");
        expect(query(v.el, "[data-testid='owes-own']").textContent.trim()).toBe("$900.00");
        expect(query(v.el, "[data-testid='owes-households-total']").textContent.trim()).toBe("$600.00");
    });

    it("el caso del humano (estado en cero con cargos posteriores) no aporta: sin línea Tu parte y aviso de nada pendiente", () => {
        const v = setup(withCards([settledCard()], 0));
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$0.00");
        expect(v.el.querySelector("[data-testid='owes-own-line']")).toBeNull();
        expect(v.el.querySelector("[data-testid='owes-owed-line']")).toBeNull();
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
    });

    it("cada línea se oculta solo cuando vale cero", () => {
        const noHouseholds = setup(withCards([payableCard()], 0));
        expect(noHouseholds.el.querySelector("[data-testid='owes-households-line']")).toBeNull();
        expect(noHouseholds.el.querySelector("[data-testid='owes-own-line']")).not.toBeNull();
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

    it("el orden es total, cuotas, hogares, tu parte, te deben, balance y «Cómo se calcula»", () => {
        const base = withInstallments(fullSummary());
        const v = setup({ ...base, owes: { ...base.owes, cards: [payableCard({ owedToMeInCents: 100_000 })] } });
        const ids = [
            "month-total",
            "owes-installments",
            "owes-households-line",
            "owes-own-line",
            "owes-owed-line",
            "net",
        ];
        const positions = ids.map((id) => {
            const nodes = [...v.el.querySelectorAll("[data-testid]")];
            return nodes.indexOf(query(v.el, `[data-testid='${id}']`));
        });
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        expect(new Set(positions).size).toBe(ids.length);
        expect(
            [...v.el.querySelectorAll("zx-disclosure")]
                .reverse()[0]
                .compareDocumentPosition(query(v.el, "[data-testid='net']")),
        ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    });

    it("el balance positivo es verde con signo, el cero queda en el color de texto", () => {
        const positive = setup({ ...fullSummary(), netInCents: 150_000 });
        const net = query(positive.el, "[data-testid='net']");
        expect(net.textContent).toContain("+$1,500.00");
        expect(net.className).toContain("text-success");
        TestBed.resetTestingModule();
        const zero = setup({ ...fullSummary(), netInCents: 0 });
        expect(query(zero.el, "[data-testid='net']").className).toContain("text-on-surface");
    });

    it("con total en cero y sin cuotas solo queda el aviso con el mes y ninguna línea de desglose", () => {
        const v = setup(emptySummary());
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$0.00");
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.text()).toContain("Mes de diciembre de 2026");
        expect(query(v.el, "[data-testid='month-total']").parentElement?.nextElementSibling?.className).toContain(
            "bg-primary-container",
        );
        for (const id of ["owes-households-line", "owes-own-line", "owes-owed-line", "owes-installments"]) {
            expect(v.el.querySelector(`[data-testid='${id}']`)).toBeNull();
        }
    });

    it("las cuotas del mes aparecen como fila propia y no cambian el total ni el balance", () => {
        const v = setup(withInstallments(fullSummary()));
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$3,100.00");
        expect(query(v.el, "[data-testid='net']").textContent).toContain("-$2,200.00");
        expect(query(v.el, "[data-testid='installments-total']").textContent.trim()).toBe("$200.00");
        expect(v.text()).toContain("no incluidas en el total");
    });

    it("con total en cero y cuotas por cargar muestra el aviso y la fila de cuotas", () => {
        const v = setup(withInstallments(emptySummary()));
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.el.querySelector("[data-testid='owes-installments']")).not.toBeNull();
        expect(v.el.querySelector("[data-testid='owes-own-line']")).toBeNull();
    });

    it("los importes resaltan solo cuando cambian", () => {
        const base = fullSummary();
        const v = setup(base);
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
