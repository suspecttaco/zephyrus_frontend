import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardOwesCardsComponent } from "./dashboard-owes-cards.component";
import { card, emptySummary, ORO, VISA } from "./dashboard-fixtures";
import type { DashboardCard } from "./dashboard-model";
import { buildOwesMonth, type CardMonthRow } from "./owes-month";

const DATES = {
    cutOffDay: 18,
    paymentDueDays: 10,
    currentPaymentDueDate: "2026-12-28",
    daysUntilPaymentDue: 9,
    nextCutOffDate: "2027-01-18",
    nextPaymentDueDate: "2027-01-28",
};

function rowsOf(cards: DashboardCard[]): { rows: CardMonthRow[]; outside: number; subtotal: number } {
    const base = emptySummary();
    const view = buildOwesMonth(
        emptySummary({
            today: "2026-12-19",
            owes: {
                ...base.owes,
                cards,
                month: {
                    month: "2026-12",
                    cardsInCents: cards.reduce((sum, item) => sum + item.dueThisMonthInCents, 0),
                    householdsInCents: 0,
                    totalInCents: 0,
                },
            },
        }),
    );
    return { rows: view.cards, outside: view.outsideMonthCards, subtotal: view.cardsInCents };
}

function setup(cards: DashboardCard[]) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-19T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardOwesCardsComponent);
    const data = rowsOf(cards);
    fixture.componentRef.setInput("rows", data.rows);
    fixture.componentRef.setInput("subtotal", data.subtotal);
    fixture.componentRef.setInput("outside", data.outside);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: () => spacedText(el), rows: () => [...el.querySelectorAll("[data-testid='owes-card-dates']")] };
}

describe("DashboardOwesCardsComponent", () => {
    it("caso base: el pago pendiente se rotula con el estado cerrado el 18 dic y su pago el 28 dic, con su cercanía", () => {
        const v = setup([card({ ...DATES, name: "Visa Oro", dueThisMonthInCents: 300_000 })]);
        const row = query(v.el, "ul > li");
        expect(spacedText(row)).toContain("Visa Oro");
        expect(query(row, "[data-testid='owes-card-dates']").textContent.trim()).toBe(
            "Estado cerrado el 18 dic · pago 28 dic",
        );
        expect(spacedText(query(row, "zx-badge"))).toBe("En 9 días");
        expect(query(row, "[data-testid='owes-card-amount']").textContent.trim()).toBe("$3,000.00");
        expect(v.text()).not.toContain("Corte 18 ene · pago 28 dic");
    });

    it("sin pago pendiente la fila es del ciclo abierto: «Corte 18 ene · pago 28 ene»", () => {
        const v = setup([
            card({ ...DATES, currentPaymentDueDate: null, daysUntilPaymentDue: null, dueThisMonthInCents: 100_000 }),
        ]);
        expect(v.rows().map((row) => row.textContent.trim())).toEqual(["Corte 18 ene · pago 28 ene"]);
    });

    it("el nombre enlaza al ciclo de la tarjeta y la cercanía de 3 días o menos lleva tono de aviso", () => {
        const v = setup([card({ ...DATES, daysUntilPaymentDue: 3, dueThisMonthInCents: 100_000 })]);
        expect(query(v.el, "[data-testid='owes-card-link']").getAttribute("href")).toBe(`/cortes/${VISA}`);
        expect(query(v.el, "zx-badge").className).toContain("bg-warning-container");
        expect(spacedText(query(v.el, "zx-badge"))).toBe("En 3 días");
    });

    it("una tarjeta sin fecha límite cuenta en el mes y dice «Sin fecha límite» sin insignia de días", () => {
        const v = setup([
            card({
                cutOffDay: null,
                paymentDueDays: null,
                currentPaymentDueDate: null,
                daysUntilPaymentDue: null,
                nextCutOffDate: null,
                nextPaymentDueDate: null,
                dueThisMonthInCents: 80_000,
            }),
        ]);
        expect(v.rows().map((row) => row.textContent.trim())).toEqual(["Sin fecha límite"]);
        expect(v.el.querySelector("zx-badge")).toBeNull();
    });

    it("las filas suman el subtotal que se muestra", () => {
        const v = setup([
            card({ ...DATES, dueThisMonthInCents: 250_000 }),
            card({ ...DATES, accountId: ORO, name: "Oro", dueThisMonthInCents: 50_000 }),
        ]);
        const amounts = [...v.el.querySelectorAll("[data-testid='owes-card-amount']")].map((el) =>
            el.textContent.trim(),
        );
        expect(amounts).toEqual(["$2,500.00", "$500.00"]);
        expect(query(v.el, "[data-testid='owes-cards-subtotal']").textContent.trim()).toBe("$3,000.00");
    });

    it("las tarjetas con pago fuera del mes se cuentan en una línea con enlace a Mis cuentas, sin listar sus montos", () => {
        const v = setup([
            card({ ...DATES, dueThisMonthInCents: 250_000 }),
            card({ accountId: ORO, name: "Oro", usedCreditInCents: 40_000, dueThisMonthInCents: 0 }),
        ]);
        const link = query(v.el, "[data-testid='owes-outside-month']");
        expect(link.textContent.trim()).toBe("1 tarjeta con pago fuera de este mes");
        expect(link.getAttribute("href")).toBe("/cuentas");
        expect(v.text()).not.toContain("$400.00");
        TestBed.resetTestingModule();
        const two = setup([
            card({ accountId: "a", usedCreditInCents: 1, dueThisMonthInCents: 0 }),
            card({ accountId: "b", usedCreditInCents: 2, dueThisMonthInCents: 0 }),
        ]);
        expect(query(two.el, "[data-testid='owes-outside-month']").textContent.trim()).toBe(
            "2 tarjetas con pago fuera de este mes",
        );
    });

    it("sin filas deja solo el subtotal y el enlace de fuera del mes no aparece con cero", () => {
        const v = setup([]);
        expect(v.el.querySelector("ul")).toBeNull();
        expect(v.el.querySelector("[data-testid='owes-outside-month']")).toBeNull();
        expect(query(v.el, "[data-testid='owes-cards-subtotal']").textContent.trim()).toBe("$0.00");
    });

    it("el nombre es un objetivo táctil de 44 px y las filas entran con la animación del sistema", () => {
        const v = setup([card({ ...DATES, dueThisMonthInCents: 100_000 })]);
        expect(query(v.el, "[data-testid='owes-card-link']").className).toContain("min-h-11");
        expect(query(v.el, "ul > li").classList.contains("zx-item-in")).toBe(true);
    });
});
