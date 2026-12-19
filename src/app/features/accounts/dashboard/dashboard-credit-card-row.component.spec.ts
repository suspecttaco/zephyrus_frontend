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
        detail: () => spacedText(query(el, "[data-testid='card-tiles']")),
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
        expect(v.text()).toContain("Crédito usado");
        expect(spacedText(query(v.el, "[data-testid='card-available']"))).toBe("Disponible $7,500.00");
        expect(spacedText(query(v.el, "[data-testid='card-limit']"))).toBe("Límite $10,000.00");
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
        expect(v.text()).not.toContain("Disponible");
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

    it("«Pagar» y «Cortes y pagos» enlazan a la tarjeta con regreso a inicio", () => {
        const v = setup();
        const pay = query(v.el, "[data-testid='card-pay-link']");
        expect(pay.getAttribute("href")).toBe(`/cortes/${visa().id}/pagar?origen=inicio`);
        expect(pay.textContent).toContain("Pagar");
        expect(pay.querySelector(".sr-only")?.textContent).toContain("Visa Clásica");
        const cutoffs = query(v.el, "[data-testid='card-cutoffs-link']");
        expect(cutoffs.getAttribute("href")).toBe(`/cortes/${visa().id}`);
        expect(cutoffs.className).toContain("min-h-11");
        expect(cutoffs.className).toContain("border");
        expect(pay.className).toContain("min-h-11");
    });

    it("un lector o una tarjeta sin deuda no ve «Pagar»", () => {
        expect(setup(visa(), card(), { canWrite: false }).el.querySelector("[data-testid='card-pay-link']")).toBeNull();
        TestBed.resetTestingModule();
        const empty = setup(visa({ usedCreditInCents: 0 }), card({ usedCreditInCents: 0 }));
        expect(empty.el.querySelector("[data-testid='card-pay-link']")).toBeNull();
    });

    it("sin día de corte «Cortes y pagos» va a la lista", () => {
        const v = setup(visa(), card({ cutOffDay: null, nextCutOffDate: null }));
        expect(query(v.el, "[data-testid='card-cutoffs-link']").getAttribute("href")).toBe("/cortes");
    });
});

describe("DashboardCreditCardRowComponent: mosaico de datos", () => {
    it("muestra deuda total y a plazos como bloques visibles, sin detalle plegable", () => {
        const v = setup();
        expect(v.el.querySelector("details")).toBeNull();
        expect(v.detail()).toContain("Deuda total $3,700.00");
        expect(v.detail()).toContain("A plazos $1,200.00");
    });

    it("caso base: fuera del mes lleva el par del estado cerrado y el del ciclo abierto, sin mezclarlos", () => {
        const v = setup(visa(), card({ ...BASE_DATES, dueThisMonthInCents: 0 }));
        expect(spacedText(query(v.el, "[data-testid='card-pending-dates']"))).toBe(
            "Pago pendiente Estado cerrado el 18 dic · pago 28 dic",
        );
        expect(spacedText(query(v.el, "[data-testid='card-open-dates']"))).toBe(
            "Ciclo abierto Corte 18 ene · pago 28 ene",
        );
        expect(v.detail()).not.toContain("corte 18 ene · pago 28 dic");
    });

    it("si la tarjeta está en «Debes este mes» el pago pendiente no se repite aquí", () => {
        const v = setup(visa(), card({ ...BASE_DATES, dueThisMonthInCents: 250_000 }));
        expect(v.el.querySelector("[data-testid='card-pending-dates']")).toBeNull();
        expect(v.text()).toContain("Corte 18 ene · pago 28 ene");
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

    it("«Nadie te debe» solo cuando la cifra se conoce y es cero", () => {
        expect(setup().detail()).toContain("Nadie te debe de esta tarjeta");
        TestBed.resetTestingModule();
        const unknown = setup(
            visa({ owedToMeInCents: undefined as unknown as number }),
            card({ owedToMeInCents: undefined as unknown as number }),
        );
        expect(unknown.el.querySelector("[data-testid='card-nobody-owes']")).toBeNull();
        TestBed.resetTestingModule();
        const owed = setup(
            visa({ owedToMeInCents: 100_000 }),
            card({ owedToMeInCents: 100_000, ownShareInCents: 270_000 }),
        );
        expect(owed.el.querySelector("[data-testid='card-nobody-owes']")).toBeNull();
    });
});
