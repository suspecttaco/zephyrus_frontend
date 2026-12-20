import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardCreditCardRowComponent } from "./dashboard-credit-card-row.component";
import { card, fullSummary } from "./dashboard-fixtures";
import type { DashboardAccounts, DashboardCard } from "./dashboard-model";

type Item = DashboardAccounts["items"][number];

const visa = (patch: Partial<Item> = {}): Item => ({ ...fullSummary().accounts.items[2], ...patch });

function setup(
    account: Item = visa(),
    data: DashboardCard | null = card(),
    options: { canWrite?: boolean; today?: string } = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-19T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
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

const BASE_DATES = {
    cutOffDay: 18,
    paymentDueDays: 10,
    currentPaymentDueDate: "2026-12-28",
    daysUntilPaymentDue: 9,
    nextCutOffDate: "2027-01-18",
    nextPaymentDueDate: "2027-01-28",
};

describe("DashboardCreditCardRowComponent: cifras y barra", () => {
    it("muestra el crédito usado, el disponible de límite y enlaza el nombre al detalle de la cuenta", () => {
        const v = setup();
        expect(query(v.el, "[data-testid='card-used']").textContent.trim()).toBe("$2,500.00");
        expect(v.text()).toContain("Crédito usado $2,500.00 de $10,000.00 · 25 %");
        expect(spacedText(query(v.el, "[data-testid='card-available']"))).toBe("$7,500.00 disp.");
        expect(spacedText(query(v.el, "[data-testid='card-limit']"))).toBe("$10,000.00");
        expect(query(v.el, "a").getAttribute("href")).toBe(`/cuentas/${visa().id}`);
    });

    it("sin deuda por cobrar usa la barra sencilla y no pinta leyenda", () => {
        const v = setup();
        const bar = query(v.el, "zx-progress-bar");
        expect(bar.getAttribute("aria-valuenow")).toBe("25");
        expect(v.el.querySelector("zx-split-bar")).toBeNull();
        expect(v.el.querySelector("[data-testid='card-owed']")).toBeNull();
    });

    it("con deuda por cobrar: barra partida y una sola leyenda con los dos importes y sus testids", () => {
        const v = setup(
            visa({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
            card({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
        );
        const bar = query(v.el, "zx-split-bar");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite: tu parte $2,700.00, te deben $1,000.00");
        const own = Number.parseFloat(bar.querySelector<HTMLElement>("[data-segment='own']")?.style.width ?? "0");
        const owed = Number.parseFloat(bar.querySelector<HTMLElement>("[data-segment='owed']")?.style.width ?? "0");
        expect(own + owed).toBeCloseTo(25, 1);
        expect(v.el.querySelectorAll("zx-own-owed-legend")).toHaveLength(1);
        expect(query(v.el, "[data-testid='card-own']").textContent.trim()).toBe("$2,700.00");
        expect(query(v.el, "[data-testid='card-owed']").textContent.trim()).toBe("$1,000.00");
        expect(v.el.querySelector("zx-progress-bar")).toBeNull();
    });

    it("sin límite muestra «Crédito usado» sin «de límite» ni barra", () => {
        const v = setup(
            visa({ creditLimitInCents: null, availableCreditInCents: null }),
            card({ creditLimitInCents: null }),
        );
        expect(v.text()).toContain("Crédito usado");
        expect(v.text()).not.toContain("disp.");
        expect(v.el.querySelector("[data-testid='card-limit']")).toBeNull();
        expect(v.el.querySelector("zx-progress-bar")).toBeNull();
        expect(v.el.querySelector("zx-split-bar")).toBeNull();
    });

    it("el importe usado resalta solo cuando cambia", () => {
        const v = setup();
        const used = query(v.el, "[data-testid='card-used']");
        expect(used.classList.contains("zx-value-flash")).toBe(false);
        v.fixture.componentRef.setInput("account", visa({ usedCreditInCents: 300_000 }));
        v.fixture.detectChanges();
        expect(used.classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("DashboardCreditCardRowComponent: estado y acciones", () => {
    it.each([
        [{ dueThisMonthInCents: 250_000 }, "Vence este mes"],
        [{ dueThisMonthInCents: 0 }, "Fuera de este mes"],
        [{ dueThisMonthInCents: 0, usedCreditInCents: 0 }, "Sin saldo"],
    ])("el estado de %j es «%s»", (patch, text) => {
        const v = setup(visa(), card(patch));
        expect(spacedText(query(v.el, "zx-badge"))).toBe(text);
    });

    it("con deuda y permiso hay un solo botón: «Pagar» relleno a la tarjeta con regreso a inicio, sin «Cortes»", () => {
        const v = setup();
        const pay = query(v.el, "[data-testid='card-pay-link']");
        expect(pay.getAttribute("href")).toBe(`/cortes/${visa().id}/pagar?origen=inicio`);
        expect(pay.textContent).toContain("Pagar");
        expect(pay.querySelector(".sr-only")?.textContent).toContain("Visa Clásica");
        expect(pay.className).toContain("min-h-11");
        expect(pay.className).toContain("bg-primary");
        expect(v.el.querySelector("[data-testid='card-cutoffs-link']")).toBeNull();
    });

    it("un lector o una tarjeta sin deuda ve solo «Cortes» con borde y nunca «Pagar»", () => {
        const reader = setup(visa(), card(), { canWrite: false });
        expect(reader.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        const cutoffs = query(reader.el, "[data-testid='card-cutoffs-link']");
        expect(cutoffs.getAttribute("href")).toBe(`/cortes/${visa().id}`);
        expect(cutoffs.textContent).toContain("Cortes");
        expect(cutoffs.className).toContain("border");
        expect(cutoffs.className).toContain("min-h-11");
        TestBed.resetTestingModule();
        const empty = setup(visa({ usedCreditInCents: 0 }), card({ usedCreditInCents: 0 }));
        expect(empty.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        expect(empty.el.querySelectorAll("[data-testid='card-cutoffs-link']")).toHaveLength(1);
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

    it("con tarjeta en el mes la línea de fechas empieza con «Mes: $X»", () => {
        const v = setup(visa(), card({ ...BASE_DATES, dueThisMonthInCents: 250_000 }));
        expect(spacedText(query(v.el, "[data-testid='card-open-dates']"))).toBe(
            "Mes: $2,500.00 · Corte 18 ene · pago 28 ene",
        );
    });

    it("caso base: fuera del mes lleva el par del estado cerrado y el del ciclo abierto, sin mezclarlos", () => {
        const v = setup(visa(), card({ ...BASE_DATES, dueThisMonthInCents: 0 }));
        expect(spacedText(query(v.el, "[data-testid='card-pending-dates']"))).toBe(
            "Estado cerrado el 18 dic · pago 28 dic",
        );
        expect(spacedText(query(v.el, "[data-testid='card-open-dates']"))).toBe("Corte 18 ene · pago 28 ene");
    });

    it("si la tarjeta está en «Debes este mes» el pago pendiente no se repite aquí", () => {
        const v = setup(visa(), card({ ...BASE_DATES, dueThisMonthInCents: 250_000 }));
        expect(v.el.querySelector("[data-testid='card-pending-dates']")).toBeNull();
        expect(v.text()).toContain("Mes: $2,500.00 · Corte 18 ene · pago 28 ene");
    });

    it("sin pago pendiente solo queda el ciclo abierto y sin corte lo dice", () => {
        const only = setup(
            visa(),
            card({ ...BASE_DATES, currentPaymentDueDate: null, daysUntilPaymentDue: null, dueThisMonthInCents: 0 }),
        );
        expect(only.el.querySelector("[data-testid='card-pending-dates']")).toBeNull();
        expect(only.text()).toContain("Corte 18 ene · pago 28 ene");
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
