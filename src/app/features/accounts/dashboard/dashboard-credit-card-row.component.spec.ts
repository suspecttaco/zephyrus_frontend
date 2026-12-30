import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardCreditCardRowComponent } from "./dashboard-credit-card-row.component";
import { card, fullSummary, overdueCard, payableCard, settledCard } from "./dashboard-fixtures";
import type { DashboardAccounts, DashboardCard } from "./dashboard-model";

type Item = DashboardAccounts["items"][number];

const visa = (patch: Partial<Item> = {}): Item => ({ ...fullSummary().accounts.items[2], ...patch });

function setup(
    account: Item = visa(),
    data: DashboardCard | null = card(),
    options: { canWrite?: boolean; today?: string; phone?: boolean } = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-19T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: options.phone === true, breakpoints: {} }) },
            },
        ],
    });
    const fixture = TestBed.createComponent(DashboardCreditCardRowComponent);
    fixture.componentRef.setInput("account", account);
    fixture.componentRef.setInput("card", data);
    fixture.componentRef.setInput("today", options.today ?? "2026-12-19");
    fixture.componentRef.setInput("canWrite", options.canWrite ?? true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        text: () => spacedText(el),
    };
}

const flatText = (el: Element) => el.textContent.replace(/\s+/g, " ").trim();

const BASE_DATES = {
    cutOffDay: 18,
    paymentDueDays: 10,
    currentPaymentDueDate: "2026-12-28",
    daysUntilPaymentDue: 9,
    nextCutOffDate: "2027-01-18",
    nextPaymentDueDate: "2027-01-28",
};

const SOLID = { installmentDebtInCents: 0, totalDebtInCents: 250_000, ownShareInCents: 250_000 };

describe("DashboardCreditCardRowComponent: cifras y barra", () => {
    it("muestra la deuda, el límite y el porcentaje, el disponible y enlaza el nombre al detalle", () => {
        const v = setup();
        expect(query(v.el, "[data-testid='card-used']").textContent.trim()).toBe("$3,700.00");
        expect(v.text()).toContain("Deuda $3,700.00 / $10,000.00 (37%)");
        expect(spacedText(query(v.el, "[data-testid='card-available']"))).toBe("$7,500.00 disp.");
        expect(spacedText(query(v.el, "[data-testid='card-limit']"))).toBe("$10,000.00");
        expect(query(v.el, "a").getAttribute("href")).toBe(`/cuentas/${visa().id}`);
    });

    it("en móvil la deuda y el límite van en pesos enteros y el disponible conserva los centavos", () => {
        const v = setup(visa(), card(), { phone: true });
        expect(v.text()).toContain("Deuda $3,700 / $10,000 (37%)");
        expect(spacedText(query(v.el, "[data-testid='card-available']"))).toBe("$7,500.00 disp.");
        expect(v.el.querySelector("[data-testid='card-open-due']")?.classList.contains("hidden")).toBe(true);
    });

    it("con reserva de compras a plazos pinta tres tramos: tu parte, por cobrar y reservado a rayas", () => {
        const v = setup(
            visa({ owedToMeInCents: 100_000 }),
            card({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
        );
        const bar = query(v.el, "zx-split-bar");
        expect(bar.getAttribute("aria-label")).toBe(
            "Uso del límite: tu parte $1,500.00, te deben $1,000.00, reservado $1,200.00",
        );
        expect(bar.querySelector("[data-segment='own']")?.getAttribute("style")).toContain("15%");
        expect(bar.querySelector("[data-segment='owed']")?.getAttribute("style")).toContain("10%");
        expect(bar.querySelector("[data-segment='reserved']")?.getAttribute("style")).toContain("12%");
        expect(spacedText(query(v.el, "[data-testid='card-own']"))).toBe("$1,500.00");
        expect(spacedText(query(v.el, "[data-testid='card-owed']"))).toBe("$1,000.00");
        expect(spacedText(query(v.el, "[data-testid='card-reserved']"))).toBe("$1,200.00");
    });

    it("sin reserva ni deuda por cobrar usa la barra sencilla y no pinta leyenda", () => {
        const v = setup(visa(), card(SOLID));
        expect(query(v.el, "zx-progress-bar").getAttribute("aria-valuenow")).toBe("25");
        expect(v.el.querySelector("zx-split-bar")).toBeNull();
        expect(v.el.querySelector("zx-own-owed-legend [data-testid='card-owed']")).toBeNull();
    });

    it("sin deuda por cobrar y con reserva no pinta el tramo por cobrar ni su etiqueta", () => {
        const v = setup();
        expect(v.el.querySelector("[data-segment='owed']")).toBeNull();
        expect(v.el.querySelector("[data-testid='card-owed']")).toBeNull();
        expect(v.el.querySelector("[data-segment='reserved']")).not.toBeNull();
    });

    it("una tarjeta sin deuda muestra «Límite $X · Corte…, pago…» sin barra ni disponible", () => {
        const v = setup(
            visa({ usedCreditInCents: 0 }),
            card({
                ...BASE_DATES,
                usedCreditInCents: 0,
                totalDebtInCents: 0,
                installmentDebtInCents: 0,
                dueThisMonthInCents: 0,
            }),
        );
        expect(flatText(query(v.el, "[data-testid='card-open-dates']"))).toBe(
            "Límite $10,000.00 · Corte 18 ene, pago 28 ene",
        );
        expect(v.el.querySelector("zx-progress-bar")).toBeNull();
        expect(v.el.querySelector("zx-split-bar")).toBeNull();
        expect(v.el.querySelector("[data-testid='card-available']")).toBeNull();
    });

    it("sin límite muestra la deuda sin límite, porcentaje ni barra", () => {
        const v = setup(
            visa({ creditLimitInCents: null, availableCreditInCents: null }),
            card({ creditLimitInCents: null }),
        );
        expect(v.text()).toContain("Deuda $3,700.00");
        expect(v.text()).not.toContain("disp.");
        expect(v.el.querySelector("[data-testid='card-limit']")).toBeNull();
        expect(v.el.querySelector("zx-progress-bar")).toBeNull();
        expect(v.el.querySelector("zx-split-bar")).toBeNull();
    });

    it("la deuda resalta solo cuando cambia", () => {
        const v = setup();
        const used = query(v.el, "[data-testid='card-used']");
        expect(used.classList.contains("zx-value-flash")).toBe(false);
        v.fixture.componentRef.setInput("card", card({ totalDebtInCents: 400_000 }));
        v.fixture.detectChanges();
        expect(used.classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("DashboardCreditCardRowComponent: estado y acciones", () => {
    it("solo la tarjeta sin deuda lleva la insignia «Sin saldo»", () => {
        const withDebt = setup(visa(), card({ dueThisMonthInCents: 250_000 }));
        expect(withDebt.el.querySelector("zx-badge")).toBeNull();
        expect(withDebt.text()).not.toContain("Sin saldo");
        TestBed.resetTestingModule();
        const empty = setup(
            visa({ usedCreditInCents: 0 }),
            card({ totalDebtInCents: 0, usedCreditInCents: 0, dueThisMonthInCents: 0 }),
        );
        expect(empty.text()).toContain("Sin saldo");
        const badge = [...empty.el.querySelectorAll("span")].find((span) => span.textContent.trim() === "Sin saldo");
        expect(badge?.className).toContain("bg-success-container");
    });

    it("con estado por pagar y permiso hay un solo botón: «Pagar» relleno que abre el modal sobre el tablero, sin «Cortes»", () => {
        const v = setup(visa(), payableCard());
        const pay = query(v.el, "[data-testid='card-pay-link']");
        expect(pay.getAttribute("href")).toBe(`/(modal:tarjeta/${visa().id}/pagar)`);
        expect(pay.textContent).toContain("Pagar");
        expect(pay.querySelector(".sr-only")?.textContent).toContain("Visa Clásica");
        expect(pay.className).toContain("min-h-11");
        expect(pay.className).toContain("bg-primary");
        expect(v.el.querySelector("[data-testid='card-cutoffs-link']")).toBeNull();
    });

    it("estado vencido con payable > 0: «Pagar»", () => {
        const v = setup(visa(), overdueCard());
        expect(v.el.querySelector("[data-testid='card-pay-link']")).not.toBeNull();
        expect(v.el.querySelector("[data-testid='card-cutoffs-link']")).toBeNull();
    });

    it("estado cerrado en cero pero con deuda cargada (payable 0, usado > 0): «Pagar» y no «Cortes»", () => {
        const v = setup(visa({ usedCreditInCents: 182_483 }), settledCard());
        expect(v.el.querySelector("[data-testid='card-pay-link']")).not.toBeNull();
        expect(v.el.querySelector("[data-testid='card-cutoffs-link']")).toBeNull();
    });

    it("estado cerrado en cero y sin deuda cargada: solo «Cortes» con borde y nunca «Pagar»", () => {
        const v = setup(visa({ usedCreditInCents: 0 }), settledCard({ usedCreditInCents: 0, totalDebtInCents: 0 }));
        expect(v.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        const cutoffs = query(v.el, "[data-testid='card-cutoffs-link']");
        expect(cutoffs.getAttribute("href")).toBe(`/cuentas/${visa().id}`);
        expect(cutoffs.textContent).toContain("Cortes");
        expect(cutoffs.className).toContain("border");
        expect(cutoffs.className).toContain("min-h-11");
        expect(v.el.querySelectorAll("[data-testid='card-cutoffs-link']")).toHaveLength(1);
    });

    it("sin datos del estado (campos null) «Pagar» sigue la deuda cargada: crédito usado > 0", () => {
        const used = setup(visa(), card());
        expect(used.el.querySelector("[data-testid='card-pay-link']")).not.toBeNull();
        TestBed.resetTestingModule();
        const empty = setup(visa({ usedCreditInCents: 0 }), card({ usedCreditInCents: 0 }));
        expect(empty.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        expect(empty.el.querySelectorAll("[data-testid='card-cutoffs-link']")).toHaveLength(1);
    });

    it("un lector con estado por pagar ve solo «Cortes» y nunca «Pagar»", () => {
        const reader = setup(visa(), payableCard(), { canWrite: false });
        expect(reader.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        expect(reader.el.querySelector("[data-testid='card-cutoffs-link']")).not.toBeNull();
    });

    it("sin día de corte «Cortes» va a la lista", () => {
        const v = setup(
            visa({ usedCreditInCents: 0 }),
            card({ usedCreditInCents: 0, cutOffDay: null, nextCutOffDate: null }),
        );
        expect(query(v.el, "[data-testid='card-cutoffs-link']").getAttribute("href")).toBe("/cortes");
    });
});

describe("DashboardCreditCardRowComponent: detalle y fechas", () => {
    it("la tarjeta no lleva detalle plegable ni líneas de deuda total, a plazos o «nadie te debe»", () => {
        const v = setup();
        expect(v.el.querySelector("zx-disclosure")).toBeNull();
        expect(v.text()).not.toContain("Deuda total");
        expect(v.text()).not.toContain("A plazos");
        expect(v.text()).not.toContain("Nadie te debe");
    });

    it("con pago en el mes la línea de fechas empieza con «Mes: $X» (el payable del mes)", () => {
        const v = setup(visa(), card({ ...BASE_DATES, dueThisMonthInCents: 250_000 }));
        expect(flatText(query(v.el, "[data-testid='card-open-dates']"))).toBe(
            "Mes: $2,500.00 · Corte 18 ene, pago 28 ene",
        );
    });

    it("un estado vencido de un mes anterior también aporta a «Mes»", () => {
        const v = setup(visa(), overdueCard({ ...BASE_DATES }));
        expect(flatText(query(v.el, "[data-testid='card-open-dates']"))).toBe(
            "Mes: $900.00 · Corte 18 ene, pago 28 ene",
        );
    });

    it("con payable 0 y cargos posteriores, «Mes» lleva lo gastado después y las fechas son del ciclo abierto", () => {
        const v = setup(visa(), settledCard({ ...BASE_DATES }));
        expect(flatText(query(v.el, "[data-testid='card-open-dates']"))).toBe(
            "Mes: $1,824.83 · Corte 18 ene, pago 28 ene",
        );
    });

    it("sin pago pendiente solo queda el ciclo abierto y sin corte lo dice", () => {
        const only = setup(
            visa(),
            card({ ...BASE_DATES, currentPaymentDueDate: null, daysUntilPaymentDue: null, dueThisMonthInCents: 0 }),
        );
        expect(flatText(query(only.el, "[data-testid='card-open-dates']"))).toContain("Corte 18 ene, pago 28 ene");
        TestBed.resetTestingModule();
        const none = setup(
            visa(),
            card({
                cutOffDay: null,
                paymentDueDays: null,
                currentPaymentDueDate: null,
                daysUntilPaymentDue: null,
                nextCutOffDate: null,
                nextPaymentDueDate: null,
            }),
        );
        expect(none.text()).toContain("Sin corte configurado");
    });
});

describe("DashboardCreditCardRowComponent: crédito disponible negativo", () => {
    it("muestra el importe negativo sin errores", () => {
        const v = setup(visa({ availableCreditInCents: -50_000 }));
        expect(spacedText(query(v.el, "[data-testid='card-available']"))).toBe("-$500.00 disp.");
    });
});

describe("DashboardCreditCardRowComponent: crédito negativo", () => {
    it("muestra el disponible con signo y no pasa del 100 %", () => {
        const v = setup(visa({ availableCreditInCents: -24_500 }), null);
        expect(spacedText(query(v.el, "[data-testid='card-available']"))).toBe("-$245.00 disp.");
        expect(v.text()).toContain("(100%)");
    });
});
