import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardCardsComponent } from "./dashboard-cards.component";
import { card } from "./dashboard-fixtures";
import type { DashboardCard } from "./dashboard-model";

function setup(cards: DashboardCard[], canWrite = false) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardCardsComponent);
    fixture.componentRef.setInput("cards", cards);
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const items = () => [...el.querySelectorAll<HTMLElement>("ul[role='list'] > li")];
    return { el, items, text: (index = 0) => spacedText(items()[index]) };
}

describe("DashboardCardsComponent", () => {
    it("tarjeta con corte y límite este mes: «Vence este mes», fechas, días y cifras", () => {
        const v = setup([card()]);
        expect(query(v.el, "h2").textContent.trim()).toBe("Por tarjeta");
        const text = v.text();
        expect(text).toContain("Visa Clásica");
        expect(text).toContain("Vence este mes");
        expect(text).toContain("Debes $2,500.00");
        expect(text).toContain("Límite de pago 20 dic 2026 En 8 días");
        expect(text).toContain("Corte 15 dic 2026 En 3 días");
        expect(text).toContain("A plazos $1,200.00");
        expect(text).toContain("Deuda total $3,700.00");
        expect(text).toContain("Disponible $7,500.00");
    });

    it("con límite el mes siguiente usa nextPaymentDueDate y «Fuera de este mes»", () => {
        const v = setup([
            card({
                dueThisMonthInCents: 0,
                currentPaymentDueDate: null,
                nextPaymentDueDate: "2027-01-04",
                daysUntilPaymentDue: 23,
            }),
        ]);
        expect(v.text()).toContain("Fuera de este mes");
        expect(v.text()).toContain("Límite de pago 4 ene 2027 En 23 días");
    });

    it("con fecha límite pero sin días del backend muestra la fecha sin inventar los días", () => {
        const v = setup([
            card({ currentPaymentDueDate: null, nextPaymentDueDate: "2027-01-04", daysUntilPaymentDue: null }),
        ]);
        expect(v.text()).toContain("Límite de pago 4 ene 2027");
        expect(v.text()).not.toContain("Venció");
    });

    it("sin saldo: «Sin saldo»", () => {
        const v = setup([
            card({ usedCreditInCents: 0, dueThisMonthInCents: 0, totalDebtInCents: 0, installmentDebtInCents: 0 }),
        ]);
        expect(v.text()).toContain("Sin saldo");
        expect(v.text()).not.toContain("Vence este mes");
    });

    it("sin corte configurado: «Sin corte configurado», sin fechas y sin fallar con null", () => {
        const v = setup([
            card({
                cutOffDay: null,
                nextCutOffDate: null,
                daysUntilCutOff: null,
                paymentDueDays: null,
                currentPaymentDueDate: null,
                nextPaymentDueDate: null,
                daysUntilPaymentDue: null,
            }),
        ]);
        expect(v.text()).toContain("Sin corte configurado");
        expect(v.text()).not.toContain("Límite de pago");
        expect(v.text()).not.toMatch(/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\b/);
    });

    it.each([
        [0, "Hoy"],
        [1, "Mañana"],
        [5, "En 5 días"],
        [-3, "Venció hace 3 días"],
    ])("daysUntilPaymentDue %i se muestra como «%s»", (days, label) => {
        const v = setup([card({ daysUntilPaymentDue: days })]);
        expect(v.text()).toContain(`Límite de pago 20 dic 2026 ${label}`);
    });

    it("el vencido lleva el texto de error además del color", () => {
        const v = setup([card({ daysUntilPaymentDue: -3 })]);
        const overdue = [...v.el.querySelectorAll("dd span")].find((span) => span.textContent.includes("Venció"));
        expect(overdue?.classList.contains("text-error")).toBe(true);
    });

    it("la barra de uso lleva el nombre «Uso del límite (N %)» con el porcentaje entero", () => {
        const v = setup([card({ usedCreditInCents: 333_333 })]);
        const bar = query(v.el, "[role='progressbar']");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite (33 %)");
        expect(bar.getAttribute("aria-valuenow")).toBe("33");
    });

    it("sin límite no hay barra", () => {
        const v = setup([card({ creditLimitInCents: null, availableCreditInCents: null })]);
        expect(v.el.querySelector("[role='progressbar']")).toBeNull();
    });

    it("con deuda a plazos muestra el importe de «A plazos»", () => {
        const v = setup([card({ installmentDebtInCents: 480_000 })]);
        expect(v.text()).toContain("A plazos $4,800.00");
    });

    it("el pie enlaza «Cortes y pagos» con nombre accesible y no ofrece «Pagar tarjeta» ni botones", () => {
        const v = setup([card({ accountId: "c1", name: "Visa" })]);
        const link = query(v.el, "[data-testid='card-cutoffs-link']");
        expect(link.getAttribute("href")).toBe("/cortes/c1");
        expect(link.textContent.replace(/\s+/g, " ").trim()).toBe("Cortes y pagos de Visa");
        expect(v.el.textContent).not.toContain("Pagar tarjeta");
        expect(v.el.querySelector("button")).toBeNull();
    });

    it("sin día de corte el enlace va a la lista /cortes", () => {
        const v = setup([card({ cutOffDay: null, nextCutOffDate: null, daysUntilCutOff: null })]);
        expect(query(v.el, "[data-testid='card-cutoffs-link']").getAttribute("href")).toBe("/cortes");
    });

    it("«Pagar» aparece solo si puede escribir y la tarjeta tiene deuda, con origen=inicio", () => {
        const writable = setup([card({ accountId: "c1", name: "Visa" })], true);
        expect(query(writable.el, "[data-testid='card-pay-link']").getAttribute("href")).toBe(
            "/cortes/c1/pagar?origen=inicio",
        );
        TestBed.resetTestingModule();
        const reader = setup([card()], false);
        expect(reader.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        TestBed.resetTestingModule();
        const noDebt = setup([card({ usedCreditInCents: 0 })], true);
        expect(noDebt.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
    });

    it("lista las tarjetas en el orden recibido con entrada escalonada", () => {
        const v = setup([card({ accountId: "a", name: "Uno" }), card({ accountId: "b", name: "Dos" })]);
        expect(v.items().map((item) => item.querySelector("h3")?.textContent.trim())).toEqual(["Uno", "Dos"]);
        expect(v.items().map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
    });

    it("sin tarjetas dice que aún no hay tarjetas de crédito", () => {
        const v = setup([]);
        expect(v.el.textContent).toContain("Aún no tienes tarjetas de crédito");
    });
});
