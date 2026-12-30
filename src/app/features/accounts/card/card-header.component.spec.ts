import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { creditSummary, ID } from "../account-fixtures";
import type { AccountSummary } from "../account-model";
import { CardHeaderComponent } from "./card-header.component";
import { statementView } from "./card-model";
import type { CycleOwed } from "./card-own-share";

const OWED: CycleOwed = {
    currentOwedInCents: 30_000,
    closedOwedInCents: 20_000,
    closedPayableInCents: 100_000,
    nextOwedInCents: 0,
};

function render(
    data: AccountSummary,
    options: { canWrite?: boolean; view?: string; statement?: boolean; owed?: CycleOwed | null } = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(CardHeaderComponent);
    fixture.componentRef.setInput("data", data);
    fixture.componentRef.setInput("canWrite", options.canWrite ?? true);
    fixture.componentRef.setInput("view", options.view ?? "ciclo");
    fixture.componentRef.setInput("installmentsCount", 2);
    fixture.componentRef.setInput("cycleOwed", options.owed === undefined ? OWED : options.owed);
    fixture.componentRef.setInput(
        "statement",
        options.statement
            ? statementView({
                  statementCutOffDate: "2026-12-01",
                  statementDueDate: "2026-12-20",
                  daysUntilStatementDue: 14,
                  statementBalanceInCents: 100_000,
                  statementPaidInCents: 0,
                  payableInCents: 100_000,
                  unbilledInCents: 0,
              })
            : null,
    );
    const emitted = { views: [] as string[], removes: 0 };
    fixture.componentInstance.viewChange.subscribe((view) => emitted.views.push(view));
    fixture.componentInstance.remove.subscribe(() => emitted.removes++);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, emitted };
}

const CARD = creditSummary({
    accountId: ID,
    name: "Tarjeta Oro",
    balanceInCents: 1_230_000,
    creditLimitInCents: 4_000_000,
    nextCutOffDate: "2026-12-10",
    daysUntilCutOff: 4,
    owedToMeInCents: 5_000,
});

afterEach(() => {
    document.body.replaceChildren();
});

describe("CardHeaderComponent", () => {
    it("tiene un único h1 con el nombre de la tarjeta", () => {
        const { el } = render(CARD);
        const headings = el.querySelectorAll("h1");
        expect(headings).toHaveLength(1);
        expect(headings[0].textContent).toContain("Tarjeta Oro");
    });

    it("muestra las tres cifras: deuda cargada, crédito disponible y lo que te deben", () => {
        const { el } = render(CARD);
        expect(spacedText(query(el, "[data-testid='debt-card']"))).toContain("Deuda cargada");
        expect(spacedText(query(el, "[data-testid='debt-card']"))).toContain("$12,300.00");
        expect(spacedText(query(el, "[data-testid='available-card']"))).toContain("Crédito disponible");
        expect(spacedText(query(el, "[data-testid='owed-card']"))).toContain("$50.00");
    });

    it("la barra de uso es un progressbar con el porcentaje del límite", () => {
        const { el } = render(CARD);
        const bar = query(el, "[data-testid='usage-track']");
        expect(bar.getAttribute("role")).toBe("progressbar");
        expect(bar.getAttribute("aria-valuenow")).toBe("31");
    });

    it("las tres pestañas llevan el conteo de compras a plazos y la activa está seleccionada", () => {
        const { el } = render(CARD, { view: "plazos" });
        const tabs = [...el.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => spacedText(tab))).toEqual([
            "Ciclo y movimientos",
            "Compras a plazos (2)",
            "Historial de pagos",
        ]);
        expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
    });

    it("elegir una pestaña emite viewChange", () => {
        const { el, emitted } = render(CARD);
        el.querySelectorAll<HTMLElement>("[role='tab']")[2].click();
        expect(emitted.views).toEqual(["pagos"]);
    });

    it("la fila móvil solo trae «Pagar» (con deuda) y «Detalles», sin «Cortes y pagos»", () => {
        const { el } = render(CARD);
        expect(el.querySelector("[data-testid='cycle-shortcut']")).toBeNull();
        expect(el.textContent).not.toContain("Cortes y pagos");
        expect(el.querySelector("[data-testid='pay-card-compact']")).not.toBeNull();
        expect(el.querySelector("[data-testid='details-toggle']")).not.toBeNull();
    });

    it("«Detalles» abre y cierra el panel con Editar y Eliminar", () => {
        const { fixture, el } = render(CARD);
        const toggle = query(el, "[data-testid='details-toggle']");
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        toggle.click();
        fixture.detectChanges();
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        expect(el.querySelector("#card-details")).not.toBeNull();
    });

    it("«Pagar tarjeta» aparece con por pagar o con deuda cargada, y no con ninguno", () => {
        const paid = { statement: true } as const;
        const link = render(CARD, paid).el.querySelector("[data-testid='pay-card']");
        expect(link).not.toBeNull();
        expect(link?.getAttribute("href")).toContain(`(modal:tarjeta/${CARD.accountId}/pagar)`);
        expect(link?.getAttribute("href")).not.toContain("origen");
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const debt = render(CARD);
        expect(debt.el.querySelector("[data-testid='pay-card']")).not.toBeNull();
        expect(debt.el.querySelector("[data-testid='pay-card-compact']")).not.toBeNull();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const none = render({ ...CARD, balanceInCents: 0 });
        expect(none.el.querySelector("[data-testid='pay-card']")).toBeNull();
        expect(none.el.querySelector("[data-testid='pay-card-compact']")).toBeNull();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        expect(render(CARD, { canWrite: false }).el.querySelector("[data-testid='pay-card']")).toBeNull();
    });

    it("con lo ajeno del ciclo muestra «Tu parte de este ciclo» y el enlace a las deudas de la cuenta", () => {
        const { el } = render(CARD);
        const row = query(el, "[data-testid='own-card']");
        expect(spacedText(row)).toBe("Tu parte de este ciclo $11,800.00");
        expect(row.classList.contains("zx-content-in")).toBe(true);
        expect(query(el, "[data-testid='owed-card']").contains(row)).toBe(true);
        const link = query(el, "[data-testid='owed-debts-link']");
        expect(link.getAttribute("href")).toBe(`/contactos/deudas?cuenta=${ID}`);
        expect(link.textContent).toContain("Ver las deudas de esta cuenta");
    });

    it("«Tu parte» puede ser $0.00 y la fila se mantiene", () => {
        const { el } = render({ ...CARD, balanceInCents: 40_000 });
        expect(query(el, "[data-testid='own-amount']").textContent.trim()).toBe("$0.00");
    });

    it.each([
        ["sin ciclos (cargando, error o sin corte)", null],
        ["sin nada ajeno en el ciclo", { ...OWED, currentOwedInCents: 0, closedOwedInCents: 0 }],
    ])("%s no hay fila pero sigue el enlace", (_case, owed) => {
        const { el } = render(CARD, { owed });
        expect(el.querySelector("[data-testid='own-card']")).toBeNull();
        expect(el.textContent).not.toContain("Tu parte");
        expect(el.querySelector("[data-testid='owed-debts-link']")).not.toBeNull();
    });

    it("no cambia las demás cifras ni añade «Tu parte» a la vista móvil", () => {
        const { el } = render(CARD);
        expect(query(el, "[data-testid='charged-debt']").textContent.trim()).toBe("$12,300.00");
        expect(query(el, "[data-testid='owed-amount']").textContent.trim()).toBe("$50.00");
        expect(spacedText(query(el, "[data-testid='owed-card-compact']"))).not.toContain("Tu parte");
    });

    it("«Mensualidades próximo corte» muestra el total que entrega la API, sin sumar en el cliente", () => {
        const item = (nextChargeDate: string, nextChargeAmountInCents: number) =>
            ({
                purchaseId: nextChargeDate,
                nextChargeDate,
                nextChargeAmountInCents,
            }) as AccountSummary["pendingInstallments"][number];
        const { el } = render({
            ...CARD,
            cutOffDay: 10,
            nextCutOffDate: "2026-12-10",
            nextInstallmentsTotalInCents: 70_000,
            pendingInstallments: [item("2027-01-10", 50_000), item("2027-03-10", 90_000)],
        });
        expect(spacedText(query(el, "[data-testid='owed-card']"))).toContain("Mensualidades próximo corte");
        expect(spacedText(query(el, "[data-testid='owed-card']"))).toContain("$700.00");
        expect(spacedText(query(el, "[data-testid='owed-card']"))).not.toContain("$1,400.00");
    });

    it("sin lo que te deben ni ciclo con ajeno no hay «Tu parte» ni enlace", () => {
        const { el } = render({ ...CARD, owedToMeInCents: 0 }, { owed: null });
        expect(el.querySelector("[data-testid='own-card']")).toBeNull();
        expect(el.querySelector("[data-testid='owed-debts-link']")).toBeNull();
    });

    it("el bloque del estado cerrado aparece solo si hay estado", () => {
        expect(render(CARD, { statement: true }).el.querySelector("[data-testid='statement']")).not.toBeNull();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        expect(render(CARD).el.querySelector("[data-testid='statement']")).toBeNull();
    });
});

describe("CardHeaderComponent: crédito disponible negativo", () => {
    it("muestra el importe negativo y topa la barra en 100 %", () => {
        const { el } = render({ ...CARD, availableCreditInCents: -50_000 });
        expect(spacedText(query(el, "[data-testid='available-card']"))).toContain("-$500.00");
        expect(query(el, "[data-testid='usage-track']").getAttribute("aria-valuenow")).toBe("100");
    });
});

describe("CardHeaderComponent: crédito negativo", () => {
    it("muestra la cifra con signo, la nota en ambas tarjetas y la barra sigue dentro de 0 a 100", () => {
        const { el } = render({ ...CARD, availableCreditInCents: -24_500 });
        const note = "Sin crédito para gastos nuevos hasta que los cargos consuman lo reservado.";
        expect(spacedText(el)).toContain("-$245.00");
        expect([...el.querySelectorAll("[data-testid='no-credit']")].map((node) => node.textContent.trim())).toEqual([
            note,
            note,
        ]);
        expect(query(el, "[data-testid='usage-track']").getAttribute("aria-valuenow")).toBe("100");
    });

    it("con crédito en cero o más no hay nota", () => {
        const { el } = render({ ...CARD, availableCreditInCents: 0 });
        expect(el.querySelector("[data-testid='no-credit']")).toBeNull();
    });
});
