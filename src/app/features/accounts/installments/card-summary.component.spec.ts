import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { creditSummary } from "../account-fixtures";
import type { AccountSummary } from "../account-model";
import { CardSummaryComponent } from "./card-summary.component";

const SUMMARY = creditSummary({
    accountId: "c1",
    balanceInCents: 210_000,
    installmentDebtInCents: 90_000,
    totalDebtInCents: 300_000,
    availableCreditInCents: 700_000,
    creditLimitInCents: 1_000_000,
    nextCutOffDate: "2026-12-15",
    daysUntilCutOff: 9,
    nextInstallmentsTotalInCents: 100_000,
    pendingInstallments: [
        { purchaseId: "p1" } as AccountSummary["pendingInstallments"][number],
        { purchaseId: "p2" } as AccountSummary["pendingInstallments"][number],
    ],
});

function setup(summary: AccountSummary | null, error = false) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(CardSummaryComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.componentRef.setInput("error", error);
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, retry, text: () => el.textContent.replace(/\s+/g, " ") };
}

describe("CardSummaryComponent", () => {
    it("muestra las cuatro cifras con sus leyendas", () => {
        const { el, text } = setup(SUMMARY);
        expect(el.querySelectorAll("article")).toHaveLength(4);
        expect(text()).toContain("Deuda total $3,000.00 Cargada $2,100.00 + a meses $900.00");
        expect(text()).toContain("Crédito disponible $7,000.00 Límite de $10,000.00");
        expect(text()).toContain("Próximo corte 15 dic");
        expect(text()).toContain("Faltan 9 días");
        expect(text()).toContain("Mensualidades del próximo corte $1,000.00 2 planes activos");
    });

    it("no lee el estado de pago de la tarjeta: con por pagar y fecha límite en el resumen no pinta aviso ni importe de pago", () => {
        const withStatement = {
            ...SUMMARY,
            payableInCents: 100_000,
            statementDueDate: "2026-12-18",
            daysUntilStatementDue: 12,
            currentPaymentDueDate: "2026-12-18",
        } as AccountSummary;
        const baseline = setup(SUMMARY).text();
        TestBed.resetTestingModule();
        const { text } = setup(withStatement);
        expect(text()).toBe(baseline);
        expect(text()).not.toContain("Por pagar");
        expect(text()).not.toContain("Vence");
        expect(text()).not.toContain("Pago límite");
    });

    it("la deuda va en tono de error y el crédito en tono de éxito", () => {
        const { el } = setup(SUMMARY);
        expect(query(el, "article:nth-child(1) p").classList.contains("text-error")).toBe(true);
        expect(query(el, "article:nth-child(2) p").classList.contains("text-success")).toBe(true);
    });

    it("insignia de corte: «Hoy», aviso a 3 días o menos, y sin día de corte", () => {
        const today = setup({ ...SUMMARY, daysUntilCutOff: 0, nextCutOffDate: "2026-12-06" });
        expect(today.text()).toContain("Hoy");
        expect(today.el.querySelector("zx-badge")?.className).toContain("bg-warning-container");
        TestBed.resetTestingModule();
        const far = setup(SUMMARY);
        expect(far.el.querySelector("zx-badge")?.className).toContain("bg-surface-container");
        TestBed.resetTestingModule();
        const none = setup({ ...SUMMARY, nextCutOffDate: null, daysUntilCutOff: null, cutOffDay: null });
        expect(none.text()).toContain("Sin día de corte");
        expect(none.el.querySelector("zx-badge")).toBeNull();
    });

    it("las tarjetas entran escalonadas y las cifras resaltan solo al cambiar", () => {
        const { fixture, el } = setup(SUMMARY);
        const cards = [...el.querySelectorAll("article")];
        expect(cards.map((card) => card.classList.contains("zx-item-in"))).toEqual([true, true, true, true]);
        expect(cards.map((card) => card.getAttribute("style"))).toEqual([
            "--zx-index: 0;",
            "--zx-index: 1;",
            "--zx-index: 2;",
            "--zx-index: 3;",
        ]);
        const debt = query(el, "article:nth-child(1) p");
        expect(debt.classList.contains("zx-value-flash")).toBe(false);
        fixture.componentRef.setInput("summary", { ...SUMMARY, totalDebtInCents: 250_000 });
        fixture.detectChanges();
        expect(debt.classList.contains("zx-value-flash")).toBe(true);
    });

    it("el error muestra su propio aviso con «Reintentar»", () => {
        const { el, retry } = setup(null, true);
        expect(el.textContent).toContain("No pudimos cargar el resumen de la tarjeta");
        queryButton(el, "button").click();
        expect(retry).toHaveBeenCalled();
    });

    it("mientras carga muestra marcadores", () => {
        const { el } = setup(null);
        expect(el.querySelectorAll(".zx-skeleton-block")).toHaveLength(4);
        expect(el.querySelectorAll("article")).toHaveLength(0);
    });

    describe("enlace a cortes y pagos", () => {
        it("con día de corte enlaza «Cortes y pagos» a /cuentas/{tarjeta} junto a «Próximo corte»", () => {
            const { el } = setup(SUMMARY);
            const link = query(el, "[data-testid='summary-cutoffs-link']");
            expect(link.getAttribute("href")).toBe("/cuentas/c1");
            expect(link.textContent.replace(/\s+/g, " ").trim()).toBe("Cortes y pagos de Tarjeta Oro");
            expect(link.closest("article")?.textContent).toContain("Próximo corte");
        });

        it("sin día de corte no hay enlace", () => {
            const { el } = setup({ ...SUMMARY, cutOffDay: null, nextCutOffDate: null, daysUntilCutOff: null });
            expect(el.querySelector("[data-testid='summary-cutoffs-link']")).toBeNull();
        });
    });
});
