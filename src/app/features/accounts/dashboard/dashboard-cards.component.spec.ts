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

describe("DashboardCardsComponent: lo que te deben y tu parte", () => {
    const OWED = { owedToMeInCents: 100_000, ownShareInCents: 270_000 };
    const bar = (el: HTMLElement) => el.querySelector("zx-split-bar");
    const segment = (el: HTMLElement, name: string) => el.querySelector<HTMLElement>(`[data-segment='${name}']`);

    it("con por cobrar muestra «Te deben» y «Tu parte», la barra segmentada y su leyenda", () => {
        const v = setup([card(OWED)]);
        expect(spacedText(query(v.el, "[data-testid='card-owed']"))).toBe("$1,000.00");
        expect(spacedText(query(v.el, "[data-testid='card-own']"))).toBe("$2,700.00");
        expect(v.text()).toContain("Deuda total $3,700.00");
        expect(bar(v.el)?.getAttribute("aria-label")).toBe("Uso del límite: tu parte $2,700.00, te deben $1,000.00");
        expect(segment(v.el, "own")?.style.width).toBe("18.24%");
        expect(segment(v.el, "owed")?.style.width).toBe("6.76%");
        expect(v.el.querySelector("zx-progress-bar")).toBeNull();
        expect(spacedText(query(v.el, "zx-split-legend"))).toBe("Tu parte $2,700.00 Te deben $1,000.00");
        expect(v.el.querySelector("[data-testid='card-nobody-owes']")).toBeNull();
    });

    it("con 0 por cobrar conserva la barra sencilla y dice «Nadie te debe de esta tarjeta»", () => {
        const v = setup([card()]);
        const progress = query(v.el, "zx-progress-bar");
        expect(progress.getAttribute("aria-valuenow")).toBe("25");
        expect(progress.getAttribute("aria-label")).toBe("Uso del límite (25 %)");
        expect(bar(v.el)).toBeNull();
        expect(spacedText(query(v.el, "[data-testid='card-nobody-owes']"))).toBe("Nadie te debe de esta tarjeta");
        expect(v.el.querySelector("[data-testid='card-owed']")).toBeNull();
    });

    it("por cobrar mayor que la deuda: tu parte 0, el tramo se acota y la cifra muestra el valor recibido", () => {
        const v = setup([card({ owedToMeInCents: 900_000, ownShareInCents: 0 })]);
        expect(spacedText(query(v.el, "[data-testid='card-owed']"))).toBe("$9,000.00");
        expect(spacedText(query(v.el, "[data-testid='card-own']"))).toBe("$0.00");
        expect(segment(v.el, "own")).toBeNull();
        expect(segment(v.el, "owed")?.style.width).toBe("25%");
    });

    it("sin límite muestra las cifras pero no hay barra", () => {
        const v = setup([card({ ...OWED, creditLimitInCents: null })]);
        expect(v.el.querySelector("[data-testid='card-owed']")).not.toBeNull();
        expect(bar(v.el)).toBeNull();
        expect(v.el.querySelector("zx-progress-bar")).toBeNull();
    });

    it("un backend anterior sin los campos no rompe ni muestra nada nuevo", () => {
        const old = { ...card() } as Partial<DashboardCard>;
        delete old.owedToMeInCents;
        delete old.ownShareInCents;
        const v = setup([old as DashboardCard]);
        expect(v.text()).not.toContain("Te deben");
        expect(v.text()).not.toContain("Nadie te debe");
        expect(v.el.querySelector("zx-progress-bar")).not.toBeNull();
    });

    it("las cifras nuevas entran con animación y resaltan al cambiar", () => {
        const v = setup([card(OWED)]);
        const owed = query(v.el, "[data-testid='card-owed']");
        expect(owed.closest("div")?.classList.contains("zx-content-in")).toBe(true);
        expect(segment(v.el, "owed")?.classList.contains("transition-[width]")).toBe(true);
        expect(owed.classList.contains("zx-value-flash")).toBe(false);
    });
});
