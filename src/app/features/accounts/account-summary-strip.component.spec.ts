import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import type { AccountTotals } from "./account-model";
import { AccountSummaryStripComponent } from "./account-summary-strip.component";

@Component({
    imports: [AccountSummaryStripComponent],
    template: `<zx-account-summary-strip [totals]="totals()" />`,
})
class HostComponent {
    readonly totals = signal<AccountTotals>({
        liquidityInCents: 3_335_000,
        chargedDebtInCents: 245_000,
        availableCreditInCents: 4_455_000,
        creditLimitInCents: 7_000_000,
        hasCredit: true,
    });
}

function setup(patch: Partial<AccountTotals> = {}) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.totals.update((totals) => ({ ...totals, ...patch }));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, text: () => spacedText(el) };
}

describe("AccountSummaryStripComponent", () => {
    it("muestra liquidez, deuda cargada y crédito disponible con sus importes", () => {
        const { el } = setup();
        expect(spacedText(query(el, "[data-testid='strip-liquidity']"))).toBe(
            "Liquidez disponible (débito + efectivo) $33,350.00",
        );
        expect(spacedText(query(el, "[data-testid='strip-debt']"))).toContain("$2,450.00");
        expect(spacedText(query(el, "[data-testid='strip-debt']"))).toContain("Deuda cargada en tarjetas");
        expect(spacedText(query(el, "[data-testid='strip-available']"))).toContain("$44,550.00");
        expect(spacedText(query(el, "[data-testid='strip-available']"))).toContain("Crédito disponible total");
    });

    it("lleva versión corta de las etiquetas para móvil, ocultas con CSS en escritorio y viceversa", () => {
        const { el } = setup();
        const debt = query(el, "[data-testid='strip-debt'] span");
        expect(query(debt, ".sm\\:hidden").textContent.trim()).toBe("Deuda en tarjetas");
        expect(query(debt, ".hidden").textContent.trim()).toBe("Deuda cargada en tarjetas");
        const available = query(el, "[data-testid='strip-available'] span");
        expect(query(available, ".sm\\:hidden").textContent.trim()).toBe("Crédito disponible");
    });

    it("sin tarjetas no aparecen «Deuda cargada» ni «Crédito disponible» y la franja queda en una columna", () => {
        const { el, text } = setup({ hasCredit: false, chargedDebtInCents: 0, availableCreditInCents: 0 });
        expect(el.querySelector("[data-testid='strip-debt']")).toBeNull();
        expect(el.querySelector("[data-testid='strip-available']")).toBeNull();
        expect(text()).not.toContain("Deuda");
        expect(text()).not.toContain("Crédito disponible");
        expect(query(el, "zx-account-summary-strip").className).not.toContain("sm:grid-cols-3");
    });

    it("con tarjetas reparte tres columnas desde sm y expone un grupo con nombre accesible", () => {
        const { el } = setup();
        const host = query(el, "zx-account-summary-strip");
        expect(host.className).toContain("sm:grid-cols-3");
        expect(host.getAttribute("role")).toBe("group");
        expect(host.getAttribute("aria-label")).toBe("Resumen de tus cuentas");
    });

    it("la deuda en cero no se pinta de error; con deuda sí", () => {
        const withDebt = setup();
        expect(query(withDebt.el, "[data-testid='strip-debt'] .font-mono").className).toContain("text-error");
        TestBed.resetTestingModule();
        const noDebt = setup({ chargedDebtInCents: 0 });
        expect(query(noDebt.el, "[data-testid='strip-debt'] .font-mono").className).not.toContain("text-error");
    });

    it("las cifras se actualizan al cambiar los totales", () => {
        const { fixture, host, el } = setup();
        host.totals.update((totals) => ({ ...totals, liquidityInCents: 100 }));
        fixture.detectChanges();
        expect(spacedText(query(el, "[data-testid='strip-liquidity']"))).toContain("$1.00");
    });
});
